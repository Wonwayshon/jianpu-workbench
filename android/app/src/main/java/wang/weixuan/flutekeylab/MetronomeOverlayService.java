package wang.weixuan.flutekeylab;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.ResultReceiver;
import android.provider.Settings;
import android.hardware.display.DisplayManager;
import android.view.Display;
import android.view.Gravity;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import org.json.JSONObject;

public final class MetronomeOverlayService extends Service {
    private static final String ORIGIN = "https://appassets.androidplatform.net/metronome/";
    private static final String PAGE = ORIGIN + "metronome-overlay.html";
    private static final String CHANNEL = "metronome-overlay";
    private static final int TYPE = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
    private static final int NOTIFICATION = 208;
    private WindowManager windows;
    private WindowManager.LayoutParams position;
    private WebView page;
    private int dragX, dragY;
    private int requestedHeightDp = 118;

    private static void resolve(PluginCall call, String value) {
        JSObject result = new JSObject();
        result.put("value", value);
        call.resolve(result);
    }

    static void open(MainActivity activity, JSONObject settings, boolean dark, PluginCall call) {
        JSONObject data = new JSONObject();
        String time = settings.optString("time", "4/4"), pattern = settings.optString("pattern", "quarter");
        if (time.length() > 5 || pattern.length() > 30) { call.reject("节拍设置无效"); return; }
        String sound = switch (settings.optString("sound", "digital")) {
            case "wood" -> "wood";
            case "mechanical" -> "mechanical";
            case "soft" -> "soft";
            default -> "digital";
        };
        try {
            data.put("settings", new JSONObject()
                    .put("tempo", Math.max(30, Math.min(240, settings.optInt("tempo", 80))))
                    .put("time", time)
                    .put("pattern", pattern)
                    .put("sound", sound)
                    .put("accent", settings.optBoolean("accent", true)));
            data.put("dark", dark);
        } catch (org.json.JSONException error) {
            call.reject("节拍设置无效");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (!activity.trustedPage() || activity.isFinishing() || activity.isDestroyed()) {
                    call.reject("请在节拍器页面打开悬浮窗");
                    return;
                }
                if (!Settings.canDrawOverlays(activity)) {
                    activity.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:" + activity.getPackageName())));
                    resolve(call, "permission");
                    return;
                }
                ResultReceiver reply = new ResultReceiver(new Handler(Looper.getMainLooper())) {
                    @Override protected void onReceiveResult(int code, Bundle result) {
                        if (code == 1) resolve(call, "shown");
                        else call.reject("无法打开节拍器悬浮窗");
                    }
                };
                activity.startForegroundService(new Intent(activity, MetronomeOverlayService.class)
                        .putExtra("data", data.toString()).putExtra("reply", reply));
            } catch (RuntimeException error) {
                call.reject("无法打开节拍器悬浮窗，请检查系统权限");
            }
        });
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || "close".equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        @SuppressWarnings("deprecation") ResultReceiver reply = intent.getParcelableExtra("reply");
        try {
            if (!Settings.canDrawOverlays(this)) throw new SecurityException();
            NotificationManager manager = getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "节拍器悬浮窗", NotificationManager.IMPORTANCE_LOW));
            PendingIntent close = PendingIntent.getService(this, 0, new Intent(this, getClass())
                    .setAction("close"), PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_media_play)
                    .setContentTitle("节拍器悬浮窗").setOngoing(true).setShowWhen(false)
                    .addAction(new Notification.Action.Builder(null, "关闭节拍器", close).build()).build();
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION, notification);
            if (page == null) show(intent.getStringExtra("data"));
            else apply(intent.getStringExtra("data"));
            if (reply != null) reply.send(1, Bundle.EMPTY);
        } catch (RuntimeException error) {
            android.util.Log.w("MetronomeOverlay", "Could not attach the metronome overlay", error);
            if (reply != null) reply.send(0, Bundle.EMPTY);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void show(String data) {
        Display display = getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
        Context context = Build.VERSION.SDK_INT >= 30 ? createDisplayContext(display).createWindowContext(TYPE, null) : this;
        windows = context.getSystemService(WindowManager.class);
        page = new WebView(context);
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        page.addJavascriptInterface(new Controls(), "MetroFloat");
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
            @Override public void onPageFinished(WebView view, String url) { if (PAGE.equals(url)) apply(data); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String name = url.substring(ORIGIN.length());
                    String type = switch (name) {
                        case "metronome-overlay.html" -> "text/html";
                        case "metronome.css", "controls.css", "material.css" -> "text/css";
                        case "player.js", "metronome.js", "sheet-controls.js", "vendor/material/components.js" -> "application/javascript";
                        default -> null;
                    };
                    if (type != null) try {
                        return new WebResourceResponse(type, "UTF-8", getAssets().open("public/" + name));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", java.util.Map.of(),
                        new ByteArrayInputStream(new byte[0]));
            }
        });
        position = new WindowManager.LayoutParams(dp(232), dp(118), TYPE,
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.OPAQUE);
        position.gravity = Gravity.TOP | Gravity.LEFT;
        position.x = dp(12);
        position.y = dp(270);
        position.setTitle("节拍器悬浮窗");
        clamp();
        windows.addView(page, position);
        page.loadUrl(PAGE);
    }

    private void apply(String data) {
        if (page != null && data != null) page.evaluateJavascript(
                "window.applyMetronomeWindow?.(JSON.parse(" + JSONObject.quote(data) + "))", null);
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private void clamp() {
        android.graphics.Point size = new android.graphics.Point();
        windows.getDefaultDisplay().getSize(size);
        position.width = Math.min(dp(232), size.x);
        position.height = Math.min(dp(requestedHeightDp), size.y);
        position.x = Math.max(0, Math.min(size.x - position.width, position.x));
        position.y = Math.max(0, Math.min(size.y - position.height, position.y));
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        if (page != null) { clamp(); windows.updateViewLayout(page, position); }
    }

    public final class Controls {
        @JavascriptInterface public void close() { stopSelf(); }
        @JavascriptInterface public void resize(int height) {
            new Handler(Looper.getMainLooper()).post(() -> {
                if (page == null) return;
                requestedHeightDp = Math.max(80, Math.min(600, height));
                clamp();
                windows.updateViewLayout(page, position);
            });
        }
        @JavascriptInterface public void beginDrag() {
            new Handler(Looper.getMainLooper()).post(() -> { dragX = position.x; dragY = position.y; });
        }
        @JavascriptInterface public void move(int dx, int dy) {
            new Handler(Looper.getMainLooper()).post(() -> {
                if (page == null || Math.abs((long) dx) > 4000 || Math.abs((long) dy) > 4000) return;
                position.x = dragX + dp(dx);
                position.y = dragY + dp(dy);
                clamp();
                windows.updateViewLayout(page, position);
            });
        }
    }

    @Override public void onDestroy() {
        if (page != null) {
            windows.removeViewImmediate(page);
            page.destroy();
            page = null;
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
// Modified by AI on 2026-12-09 22:32:34
