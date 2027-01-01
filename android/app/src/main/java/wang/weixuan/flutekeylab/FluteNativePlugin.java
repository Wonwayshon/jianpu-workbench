package wang.weixuan.flutekeylab;

import android.content.Intent;
import android.provider.CalendarContract;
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
import android.content.Context;
import android.database.Cursor;
import android.net.wifi.WifiManager;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import org.json.JSONObject;
import java.util.concurrent.atomic.AtomicBoolean;

/** Narrow Capacitor bridge; secrets stay in the original Android Keystore vault. */
@CapacitorPlugin(name = "FluteNative")
public final class FluteNativePlugin extends Plugin {
    private final AtomicBoolean updating = new AtomicBoolean();
    private File pendingApk;
    private String pendingDigest;
    private String pendingVersion;

    private static native String lanNative(String request);
    private WifiManager.MulticastLock multicast;
    private boolean lanStarted;

    private JSONObject lanRequest(String action, String id) throws Exception {
        return new JSONObject().put("action", action).put("id", id)
                .put("dir", getContext().getFilesDir().getAbsolutePath())
                .put("cache", new File(getContext().getCacheDir(), "lan").getAbsolutePath())
                .put("alias", android.os.Build.MODEL);
    }

    private JSONObject runLan(JSONObject request) throws Exception {
        System.loadLibrary("jianpu_lan");
        JSONObject response = new JSONObject(lanNative(request.toString()));
        if (response.has("error")) throw new java.io.IOException(response.getString("error"));
        return response;
    }

    private synchronized JSONObject switchLan(String action) throws Exception {
        try {
            if (action.equals("start") && multicast == null) {
                WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                multicast = wifi.createMulticastLock("score-transfer");
                multicast.acquire();
            }
            JSONObject response = runLan(lanRequest(action, ""));
            lanStarted = action.equals("start");
            return response;
        } finally {
            if ((!lanStarted || action.equals("stop")) && multicast != null) {
                if (multicast.isHeld()) multicast.release();
                multicast = null;
            }
        }
    }

    @Override protected void handleOnDestroy() {
        super.handleOnDestroy();
        new Thread(() -> {
            synchronized (this) {
                if (lanStarted) try { switchLan("stop"); } catch (Exception ignored) { }
            }
        }, "lan-close").start();
    }

    @PluginMethod public void lanTransfer(PluginCall call) {
        if (!((MainActivity) getActivity()).trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        String action = call.getString("action", "");
        String id = call.getString("id", "");
        if ("send".equals(action)) {
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*"});
            startActivityForResult(call, pick, "lanDocument");
            return;
        }
        new Thread(() -> {
            try {
                JSONObject answer;
                switch (action) {
                    case "save":
                        JSONObject file = runLan(lanRequest("read", id)).getJSONObject("value");
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                                .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, file.getString("name"));
                        getActivity().runOnUiThread(() -> startActivityForResult(call, save, "lanDocument"));
                        return;
                    case "start": case "stop": answer = switchLan(action); break;
                    case "state": case "refresh": case "find": case "accept": case "decline": case "discard": case "cancel":
                        answer = runLan(lanRequest(action, id)); break;
                    default: call.reject("不支持的传输操作"); return;
                }
                call.resolve(new JSObject(answer.toString()));
            } catch (Exception e) { call.reject(e.getMessage()); }
        }, "lan-control").start();
    }

    @ActivityCallback private void lanDocument(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK) {
            call.resolve(new JSObject().put("value", false)); return;
        }
        if (!((MainActivity) getActivity()).trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null || !"content".equals(uri.getScheme())) { call.reject("无法访问所选文件"); return; }
        new Thread(() -> {
            File temp = null;
            String id = call.getString("id", "");
            try {
                android.content.ContentResolver resolver = getContext().getContentResolver();
                if ("save".equals(call.getString("action"))) {
                    JSONObject file = runLan(lanRequest("read", id)).getJSONObject("value");
                    try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
                        if (out == null) throw new java.io.IOException("无法打开目标文件");
                        Files.copy(new File(file.getString("path")).toPath(), out);
                    }
                } else {
                    String name;
                    try (Cursor row = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                        if (row == null || !row.moveToFirst()) throw new java.io.IOException("无法读取文件名");
                        name = row.getString(0);
                    }
                    temp = File.createTempFile("lan-out-", ".tmp", getContext().getCacheDir());
                    try (InputStream in = resolver.openInputStream(uri)) {
                        if (in == null) throw new java.io.IOException("无法读取文件");
                        Files.copy(in, temp.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    }
                    runLan(lanRequest("upload", id).put("name", name).put("path", temp.getAbsolutePath()));
                }
                call.resolve(new JSObject().put("value", true));
            } catch (Exception e) { call.reject(e.getMessage()); }
            finally { if (temp != null) temp.delete(); }
        }, "lan-document").start();
    }

    @PluginMethod public void installUpdate(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (!activity.trustedPage()) { call.reject("当前页面不能访问系统功能"); return; }
        if (!updating.compareAndSet(false, true)) { call.reject("已有更新正在安装"); return; }
        String version = call.getString("version", ""), hash = call.getString("hash", "");
        boolean universal = call.getBoolean("universal", false);
        long size = call.getInt("size", 0);
        new Thread(() -> {
            try {
                if (pendingApk == null || !pendingApk.isFile() || !hash.equals(pendingDigest) || !version.equals(pendingVersion)) {
                    pendingApk = AppUpdate.download(activity, version, size, hash, universal, (received, total) -> {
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
                case "shareConcertZip": {
                    Intent chooser = activity.concertShareIntent(a.getString(0), a.getString(1));
                    activity.runOnUiThread(() -> {
                        try {
                            activity.startActivity(chooser);
                            call.resolve(new JSObject().put("value", true));
                        } catch (RuntimeException error) {
                            call.reject("无法打开系统分享，请导出 ZIP 后分享");
                        }
                    });
                    return;
                }
                case "addCalendarEvent": {
                    org.json.JSONObject event = a.getJSONObject(0);
                    Intent insert = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, event.getLong("start"))
                            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, event.getLong("end"))
                            .putExtra(CalendarContract.Events.TITLE, event.getString("title"))
                            .putExtra(CalendarContract.Events.EVENT_LOCATION, event.optString("place"))
                            .putExtra(CalendarContract.Events.DESCRIPTION, event.optString("notes"));
                    activity.runOnUiThread(() -> {
                        try {
                            activity.startActivity(insert);
                            call.resolve(new JSObject().put("value", true));
                        } catch (RuntimeException error) {
                            call.reject("无法打开系统日历");
                        }
                    });
                    return;
                }
                case "credentialList": value = activity.vault.metadata(); break;
                case "storeCredential": value = tools.storeCredential(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.getString(4)); break;
                case "deleteCredential": value = tools.deleteCredential(a.getString(0)); break;
                case "copyText": tools.copyText(a.getString(0)); break;
                case "readClipboard": value = tools.readClipboard(); break;
                case "uploadChunk": value = tools.uploadChunk(a.getString(0), a.getString(1)); break;
                case "releaseTransfer": tools.releaseTransfer(a.getString(0)); break;
                case "takeIncomingFile": value = tools.takeIncomingFile(); break;
                case "takeIncomingShare": value = tools.takeIncomingShare(); break;
                case "vaultList": value = tools.vaultList(a.getString(0)); break;
                case "vaultReadText": value = tools.vaultReadText(a.getString(0)); break;
                case "vaultWriteText": value = tools.vaultWriteText(a.getString(0), a.getString(1)); break;
                case "vaultCommitUpload": value = tools.vaultCommitUpload(a.getString(0), a.getString(1)); break;
                case "vaultRemove": value = tools.vaultRemove(a.getString(0)); break;
                case "saveTransfer": tools.saveTransfer(a.getString(0), a.getString(1), a.optString(2, "application/octet-stream")); break;
                case "httpRequest": tools.httpRequest(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.optString(4, "")); break;
                case "httpFetch": tools.httpFetch(a.getString(0), a.getString(1), a.getString(2), a.getString(3), a.getString(4), a.optString(5, "")); break;
                case "printScoreTitled": tools.printScoreTitled(a.optString(0, "笛调之间")); break;
                case "printScore": tools.printScore(); break;
                case "updateAbi": value = AppUpdate.preferredAbi(); break;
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
// Modified by AI on 2027-01-01 00:42:01
