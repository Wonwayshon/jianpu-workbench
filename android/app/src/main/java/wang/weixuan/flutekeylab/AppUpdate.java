package wang.weixuan.flutekeylab;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.zip.ZipFile;
import javax.net.ssl.HttpsURLConnection;

public final class AppUpdate {
    public static final class Provider extends FileProvider {}

    interface Progress {
        void accept(long received, long total);
    }

    private static final String RELEASES = "https://github.com/Wonwayshon/jianpu-workbench/releases/download/";
    private static final long MAX_BYTES = 300L * 1024 * 1024;
    private static final String APK_TYPE = "application/vnd.android.package-archive";

    private AppUpdate() {}

    static String preferredAbi() {
        for (String abi : Build.SUPPORTED_64_BIT_ABIS) {
            if ("arm64-v8a".equals(abi) || "x86_64".equals(abi)) return abi;
        }
        return "";
    }

    static File download(MainActivity activity, String version, long size, String hash, boolean universal, Progress progress)
            throws Exception {
        if (!version.matches("(0|[1-9][0-9]{0,6})\\.(0|[1-9][0-9]{0,6})\\.(0|[1-9][0-9]{0,6})")
                || size <= 0 || size > MAX_BYTES || !hash.matches("[a-f0-9]{64}")) {
            throw new IOException("更新信息无效");
        }
        String abi = preferredAbi();
        if (abi.isEmpty()) throw new IOException("没有适合此设备的安装包");
        String prefix = universal ? "flute-key-lab-" : "flute-key-lab-android-" + abi + "-";
        File folder = new File(activity.getCacheDir(), "app-update");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("无法创建更新缓存");
        File apk = new File(folder, "update.apk");
        File temp = new File(folder, "update.part");
        URL url = new URL(RELEASES + "v" + version + "/" + prefix + version + ".apk");
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            HttpsURLConnection connection = connect(url);
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(temp)) {
                byte[] buffer = new byte[64 * 1024];
                long count = 0, nextProgress = 0;
                for (int read; (read = input.read(buffer)) != -1;) {
                    count += read;
                    if (count > size) throw new IOException("安装包大小与发布信息不符");
                    digest.update(buffer, 0, read);
                    output.write(buffer, 0, read);
                    long now = android.os.SystemClock.elapsedRealtime();
                    if (now >= nextProgress) {
                        progress.accept(count, size);
                        nextProgress = now + 180;
                    }
                }
                if (count != size || !MessageDigest.isEqual(digest.digest(), decodeHash(hash))) {
                    throw new IOException("安装包校验失败，请重新下载");
                }
            } finally {
                connection.disconnect();
            }
            if (!temp.renameTo(apk)) throw new IOException("无法保存安装包");
            try {
                verify(activity, apk, version, abi);
            } catch (Exception error) {
                apk.delete();
                throw error;
            }
            return apk;
        } finally {
            temp.delete();
        }
    }

    private static HttpsURLConnection connect(URL url) throws IOException {
        for (int i = 0; i < 5; i++) {
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(30000);
            connection.setInstanceFollowRedirects(false);
            boolean keep = false;
            try {
                int status = connection.getResponseCode();
                if (status == 200) {
                    keep = true;
                    return connection;
                }
                String location = connection.getHeaderField("Location");
                if (status < 300 || status >= 400 || location == null) throw new IOException("下载失败（HTTP " + status + "）");
                url = new URL(url, location);
                if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null || url.getPort() != -1
                        || !("release-assets.githubusercontent.com".equals(url.getHost())
                        || "objects.githubusercontent.com".equals(url.getHost()))) {
                    throw new IOException("发布包下载地址无效");
                }
            } finally {
                if (!keep) connection.disconnect();
            }
        }
        throw new IOException("发布包下载跳转过多");
    }

    private static byte[] decodeHash(String hash) {
        byte[] bytes = new byte[32];
        for (int i = 0; i < bytes.length; i++) {
            bytes[i] = (byte) Integer.parseInt(hash.substring(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }

    @SuppressWarnings("deprecation")
    private static void verify(MainActivity activity, File apk, String version, String abi) throws Exception {
        try (ZipFile archive = new ZipFile(apk)) {
            if (archive.getEntry("lib/" + abi + "/libjianpu_lan.so") == null) {
                throw new IOException("安装包与设备架构不匹配");
            }
        }
        PackageManager manager = activity.getPackageManager();
        int flags = PackageManager.GET_SIGNATURES;
        PackageInfo installed = manager.getPackageInfo(activity.getPackageName(), flags);
        PackageInfo incoming = manager.getPackageArchiveInfo(apk.getPath(), flags);
        if (incoming == null || !installed.packageName.equals(incoming.packageName)
                || !version.equals(incoming.versionName) || versionCode(incoming) <= versionCode(installed)
                || installed.signatures == null || installed.signatures.length == 0
                || !Arrays.equals(installed.signatures, incoming.signatures)) {
            throw new IOException("安装包版本、应用标识或签名与当前应用不匹配");
        }
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    static void launchInstaller(MainActivity activity, File apk) {
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".update", apk);
        activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, APK_TYPE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    }
}
// Modified by AI on 2026-12-21 16:06:33
