package wang.weixuan.flutekeylab;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.atomic.AtomicBoolean;

/** Narrow Capacitor bridge; secrets stay in the original Android Keystore vault. */
@CapacitorPlugin(name = "FluteNative")
public final class FluteNativePlugin extends Plugin {
    private final AtomicBoolean updating = new AtomicBoolean();
    private File pendingApk;
    private String pendingDigest;
    private String pendingVersion;

    @PluginMethod public void sendWithLocalSend(PluginCall call) {
        if (!((MainActivity) getActivity()).trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*"});
        startActivityForResult(call, pick, "localSendFile");
    }

    @ActivityCallback private void localSendFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject answer = new JSObject();
        if (result.getResultCode() != android.app.Activity.RESULT_OK) {
            answer.put("opened", false); call.resolve(answer); return;
        }
        if (!((MainActivity) getActivity()).trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null || !"content".equals(uri.getScheme())) { call.reject("无法读取所选文件"); return; }
        try {
            String mime = getContext().getContentResolver().getType(uri);
            Intent send = new Intent(Intent.ACTION_SEND).setPackage("org.localsend.localsend_app")
                    .setType(mime == null ? "application/octet-stream" : mime)
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(android.content.ClipData.newRawUri("曲谱", uri));
            getActivity().startActivity(send);
            answer.put("opened", true); call.resolve(answer);
        } catch (android.content.ActivityNotFoundException error) {
            call.reject("请先安装 LocalSend 客户端，再选择曲谱。");
        } catch (RuntimeException error) {
            call.reject("无法把曲谱交给 LocalSend，请重新选择文件。");
        }
    }

    @PluginMethod public void installUpdate(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (!activity.trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        if (!updating.compareAndSet(false, true)) { call.reject("已有更新正在安装"); return; }
        String version = call.getString("version", ""), hash = call.getString("hash", "");
        long size = call.getInt("size", 0);
        new Thread(() -> {
            try {
                if (pendingApk == null || !pendingApk.isFile() || !hash.equals(pendingDigest) || !version.equals(pendingVersion)) {
                    pendingApk = AppUpdate.download(activity, version, size, hash, (received, total) -> {
                        JSObject progress = new JSObject();
                        progress.put("stage", "downloading");
                        progress.put("received", received);
                        progress.put("total", total);
                        notifyListeners("updateProgress", progress);
                    });
                    pendingDigest = hash;
                    pendingVersion = version;
                }
                activity.runOnUiThread(() -> {
                    if (!activity.getPackageManager().canRequestPackageInstalls()) {
                        try {
                            JSObject progress = new JSObject();
                            progress.put("stage", "permission");
                            notifyListeners("updateProgress", progress);
                            startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName())), "updatePermission");
                        } catch (Exception error) {
                            updating.set(false);
                            call.reject("无法打开安装权限设置，请在系统设置中允许安装未知应用后重试");
                        }
                    } else {
                        openUpdateInstaller(call);
                    }
                });
            } catch (Exception error) {
                updating.set(false);
                call.reject("更新失败：" + error.getMessage());
            }
        }, "app-update-download").start();
    }

    @ActivityCallback private void updatePermission(PluginCall call, ActivityResult result) {
        if (call == null) { updating.set(false); return; }
        openUpdateInstaller(call);
    }

    private void openUpdateInstaller(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        try {
            if (!activity.trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                call.reject("允许安装未知应用后，可点「继续安装」");
                return;
            }
            if (pendingApk == null || !pendingApk.isFile()) {
                call.reject("安装包缓存已清理，请重试");
                return;
            }
            AppUpdate.launchInstaller(activity, pendingApk);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开系统安装界面，请从 GitHub 发布页下载安装");
        } finally {
            updating.set(false);
        }
    }

    @PluginMethod public void invoke(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (!activity.trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        String action = call.getString("action", "");
        JSArray a = call.getArray("args", new JSArray());
        MainActivity.NativeTools tools = activity.tools;
        Object value = true;
        try {
            switch (action) {
                case "credentialList": value = activity.vault.metadata(); break;
                case "storeCredential": value = tools.storeCredential(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.getString(4)); break;
                case "deleteCredential": value = tools.deleteCredential(a.getString(0)); break;
                case "copyText": tools.copyText(a.getString(0)); break;
                case "readClipboard": value = tools.readClipboard(); break;
                case "uploadChunk": value = tools.uploadChunk(a.getString(0), a.getString(1)); break;
                case "releaseTransfer": tools.releaseTransfer(a.getString(0)); break;
                case "saveTransfer": tools.saveTransfer(a.getString(0), a.getString(1), a.optString(2, "application/octet-stream")); break;
                case "httpRequest": tools.httpRequest(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.optString(4, "")); break;
                case "httpFetch": tools.httpFetch(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.getString(4), a.optString(5, "")); break;
                case "printScoreTitled": tools.printScoreTitled(a.optString(0, "笛调之间")); break;
                case "printScore": tools.printScore(); break;
                case "systemTheme": value = activity.systemTheme(); break;
                case "setTheme": tools.setTheme(a.getBoolean(0)); break;
                case "setImmersive": tools.setImmersive(a.getBoolean(0)); break;
                case "openExternal": tools.openExternal(a.getString(0)); break;
                case "showMetronomeOverlay":
                    MetronomeOverlayService.open(activity, a.getJSONObject(0), a.getBoolean(1), call);
                    return;
                case "showErhuOverlay":
                    ErhuOverlayService.openOrUpdate(activity, a.getJSONArray(0), a.getBoolean(1), a.optBoolean(2), call);
                    return;
                default: call.reject("不支持的系统操作"); return;
            }
            JSObject result = new JSObject();
            result.put("value", value);
            call.resolve(result);
        } catch (Exception error) { call.reject("系统操作失败：" + error.getMessage()); }
    }
}
// Modified by AI on 2026-12-04 18:00:07
