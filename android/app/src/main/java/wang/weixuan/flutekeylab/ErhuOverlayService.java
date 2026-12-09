package wang.weixuan.flutekeylab;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.ResultReceiver;
import android.provider.Settings;
import android.util.Log;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.WindowMetrics;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

import org.json.JSONArray;
import org.json.JSONException;

import java.util.HashSet;
import java.util.Set;

public final class ErhuOverlayService extends Service {
    private static final String CHANNEL = "erhu-overlay";
    private static final String CLOSE = "close";
    private static final int NOTIFICATION = 207;
    private static final int TYPE = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
    // Read and written on the Android main thread, so a preview can update the window without starting a service.
    private static ErhuOverlayService activeOverlay;
    private Context windowContext;
    private WindowManager windows;
    private WindowManager.LayoutParams position;
    private LinearLayout card;
    private LinearLayout table;
    private ScrollView scroll;
    private boolean collapsed;
    private boolean dark;

    private static void resolve(PluginCall call, String value) {
        JSObject result = new JSObject();
        result.put("value", value);
        call.resolve(result);
    }

    static void openOrUpdate(MainActivity activity, JSONArray rows, boolean dark, boolean onlyIfOpen, PluginCall call) throws JSONException {
        if (rows.length() < 1 || rows.length() > 14) throw new JSONException("请选择要显示的调");
        Set<String> labels = new HashSet<>();
        for (int i = 0; i < rows.length(); i++) {
            JSONArray row = rows.getJSONArray(i);
            if (row.length() != 3) throw new JSONException("弦法数据不正确");
            String label = row.getString(0);
            if (!label.matches("二泉调|1=[A-G][♯♭]?") || !labels.add(label)) throw new JSONException("调号不正确");
            for (int j = 1; j <= 2; j++) {
                if (!row.getString(j).matches("[♯♭]{0,2}[1-7][\u0323\u0307]?")) throw new JSONException("空弦音级不正确");
            }
        }
        String payload = rows.toString();
        activity.runOnUiThread(() -> {
            try {
                if (activity.isFinishing() || activity.isDestroyed() || !activity.trustedPage()) {
                    call.reject("请在二胡定弦页重新开启悬浮窗");
                    return;
                }
                if (onlyIfOpen) {
                    if (activeOverlay == null || !Settings.canDrawOverlays(activity)) {
                        resolve(call, "closed");
                    } else {
                        activeOverlay.updateRows(rows, dark);
                        resolve(call, "updated");
                    }
                    return;
                }
                if (!Settings.canDrawOverlays(activity)) {
                    activity.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:" + activity.getPackageName())));
                    resolve(call, "permission");
                    return;
                }
                ResultReceiver callback = new ResultReceiver(new Handler(Looper.getMainLooper())) {
                    @Override protected void onReceiveResult(int result, Bundle data) {
                        if (result == 1) resolve(call, "shown");
                        else call.reject("无法显示悬浮窗，请检查系统权限后重试");
                    }
                };
                activity.startForegroundService(new Intent(activity, ErhuOverlayService.class)
                        .putExtra("rows", payload).putExtra("dark", dark).putExtra("callback", callback));
            } catch (RuntimeException | JSONException error) {
                call.reject(onlyIfOpen ? "无法更新悬浮窗" : "无法开启悬浮窗，请检查系统设置后重试");
            }
        });
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || CLOSE.equals(intent.getAction())) {
            closeOverlay();
            return START_NOT_STICKY;
        }
        @SuppressWarnings("deprecation") ResultReceiver callback = intent.getParcelableExtra("callback");
        try {
            if (!Settings.canDrawOverlays(this)) throw new SecurityException();
            Notification notification = notification();
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION, notification);
            show(new JSONArray(intent.getStringExtra("rows")), intent.getBooleanExtra("dark", false), false);
            activeOverlay = this;
            if (callback != null) callback.send(1, Bundle.EMPTY);
        } catch (RuntimeException | JSONException error) {
            Log.w("ErhuOverlay", "Could not attach the tuning overlay", error);
            if (callback != null) callback.send(0, Bundle.EMPTY);
            closeOverlay();
        }
        return START_NOT_STICKY;
    }

    private Notification notification() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "二胡弦法悬浮窗", NotificationManager.IMPORTANCE_LOW));
        PendingIntent close = PendingIntent.getService(this, 0,
                new Intent(this, ErhuOverlayService.class).setAction(CLOSE), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_view)
                .setContentTitle("二胡弦法悬浮窗").setOngoing(true).setShowWhen(false)
                .addAction(new Notification.Action.Builder(null, "关闭悬浮窗", close).build()).build();
    }

    private int dp(int value) { return Math.round(value * windowContext.getResources().getDisplayMetrics().density); }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(windowContext);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER_VERTICAL);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private TextView control(String label, int color) {
        TextView button = text(label, 13, color, true);
        button.setGravity(Gravity.CENTER);
        button.setMinWidth(dp(48));
        button.setMinHeight(dp(48));
        button.setFocusable(true);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x267770D0), null, null));
        return button;
    }

    private void updateRows(JSONArray rows, boolean dark) throws JSONException {
        if (this.dark == dark) {
            renderRows(rows);
        } else {
            try { show(rows, dark, collapsed); }
            catch (RuntimeException | JSONException error) {
                closeOverlay();
                throw error;
            }
        }
    }

    private void show(JSONArray rows, boolean dark, boolean keepCollapsed) throws JSONException {
        if (windowContext == null) {
            Display display = getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
            windowContext = Build.VERSION.SDK_INT >= 30 ? createDisplayContext(display).createWindowContext(TYPE, null) : this;
            windows = windowContext.getSystemService(WindowManager.class);
        }
        int ink = dark ? 0xFFE8EAF0 : 0xFF181B25;
        int line = dark ? 0xFF3C4150 : 0xFFD8DBE5;
        removeCard();
        collapsed = keepCollapsed;
        this.dark = dark;
        card = new LinearLayout(windowContext);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable background = new GradientDrawable();
        background.setColor(dark ? 0xFF20232E : 0xFFFCFCFF);
        background.setCornerRadius(dp(14));
        background.setStroke(dp(1), line);
        card.setBackground(background);
        card.setClipToOutline(true);
        card.setPadding(dp(1), dp(1), dp(1), dp(1));

        LinearLayout header = new LinearLayout(windowContext);
        TextView title = text(collapsed ? "弦法" : "二胡弦法", 14, ink, true);
        title.setMinHeight(dp(48));
        title.setPadding(dp(12), 0, 0, 0);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        TextView fold = control(collapsed ? "展开" : "收起", ink), close = control("关闭", ink);
        header.addView(fold);
        header.addView(close);
        card.addView(header);

        int muted = dark ? 0xFFB4B9C8 : 0xFF535B6A;
        LinearLayout columns = row("调号", "内弦", "外弦", muted, false);
        columns.setVisibility(collapsed ? View.GONE : View.VISIBLE);
        card.addView(columns);
        table = new LinearLayout(windowContext);
        table.setOrientation(LinearLayout.VERTICAL);
        renderRows(rows);
        scroll = new ScrollView(windowContext) {
            @Override protected void onMeasure(int width, int height) {
                int limit = Math.max(dp(34), Math.min(dp(208), screen().y / 2) - dp(24));
                if (MeasureSpec.getMode(height) != MeasureSpec.UNSPECIFIED) limit = Math.min(limit, MeasureSpec.getSize(height));
                super.onMeasure(width, MeasureSpec.makeMeasureSpec(limit, MeasureSpec.AT_MOST));
            }
        };
        scroll.addView(table);
        scroll.setVisibility(collapsed ? View.GONE : View.VISIBLE);
        card.addView(scroll);

        if (position == null) {
            position = new WindowManager.LayoutParams(dp(194), -2, TYPE,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT);
            position.gravity = Gravity.TOP | Gravity.LEFT;
            position.setTitle("二胡弦法悬浮窗");
            position.x = screen().x - position.width - dp(12);
            position.y = dp(56);
        }
        position.width = Math.min(dp(collapsed ? 148 : 194), screen().x);
        clamp(estimatedHeight());
        windows.addView(card, position);
        card.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            if (v == card && b - t != oldB - oldT) reposition(card.getHeight());
        });
        title.setOnTouchListener(new View.OnTouchListener() {
            private float startX, startY;
            private int left, top;
            @Override public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = event.getRawX(); startY = event.getRawY(); left = position.x; top = position.y;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        position.x = left + Math.round(event.getRawX() - startX);
                        position.y = top + Math.round(event.getRawY() - startY);
                        reposition(card.getHeight());
                        return true;
                    default: return true;
                }
            }
        });
        fold.setOnClickListener(v -> {
            collapsed = !collapsed;
            columns.setVisibility(collapsed ? View.GONE : View.VISIBLE);
            scroll.setVisibility(collapsed ? View.GONE : View.VISIBLE);
            fold.setText(collapsed ? "展开" : "收起");
            title.setText(collapsed ? "弦法" : "二胡弦法");
            position.width = Math.min(dp(collapsed ? 148 : 194), screen().x);
            reposition(estimatedHeight());
        });
        close.setOnClickListener(v -> closeOverlay());
    }

    private void renderRows(JSONArray rows) throws JSONException {
        int ink = dark ? 0xFFE8EAF0 : 0xFF181B25;
        int muted = dark ? 0xFFB4B9C8 : 0xFF535B6A;
        int stripe = dark ? 0xFF292B37 : 0xFFF1F2F8;
        table.removeAllViews();
        for (int i = 0; i < rows.length(); i++) {
            JSONArray values = rows.getJSONArray(i);
            String key = values.getString(0);
            boolean erquan = key.equals("二泉调");
            LinearLayout entry = row(key, values.getString(1), values.getString(2), ink, true);
            if (erquan) entry.setContentDescription("二泉调，内弦 G3，外弦 D4");
            if (i % 2 == 0) entry.setBackgroundColor(stripe);
            table.addView(entry);
            if (erquan) table.addView(row("空弦", "G3", "D4", muted, false));
        }
    }

    private LinearLayout row(String key, String inner, String outer, int color, boolean notes) {
        LinearLayout row = new LinearLayout(windowContext);
        row.setPadding(dp(12), notes ? dp(4) : 0, dp(6), notes ? dp(4) : 0);
        row.setMinimumHeight(dp(notes ? 34 : 24));
        row.addView(text(key, notes ? 15 : 12, color, notes), new LinearLayout.LayoutParams(0, -1, 1.6f));
        for (String value : new String[]{inner, outer}) {
            TextView note = text(value, notes ? 17 : 12, color, notes);
            note.setGravity(Gravity.CENTER);
            row.addView(note, new LinearLayout.LayoutParams(0, -1, 1));
        }
        return row;
    }

    private Point screen() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowMetrics metrics = windows.getCurrentWindowMetrics();
            Insets inset = metrics.getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            return new Point(metrics.getBounds().width() - inset.left - inset.right,
                    metrics.getBounds().height() - inset.top - inset.bottom);
        }
        Point size = new Point();
        windows.getDefaultDisplay().getSize(size);
        return size;
    }

    private int estimatedHeight() {
        card.measure(View.MeasureSpec.makeMeasureSpec(position.width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        return card.getMeasuredHeight();
    }

    private void clamp(int height) {
        Point screen = screen();
        position.x = Math.max(0, Math.min(position.x, screen.x - position.width));
        position.y = Math.max(0, Math.min(position.y, screen.y - height));
    }

    private void reposition(int height) {
        clamp(height);
        try { windows.updateViewLayout(card, position); }
        catch (IllegalArgumentException | SecurityException error) { closeOverlay(); }
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (card != null) card.post(() -> {
            if (card == null) return;
            position.width = Math.min(dp(collapsed ? 148 : 194), screen().x);
            scroll.requestLayout();
            reposition(estimatedHeight());
        });
    }

    private void removeCard() {
        if (card == null) return;
        LinearLayout old = card;
        card = null;
        if (old.getParent() != null) windows.removeViewImmediate(old);
    }

    private void closeOverlay() {
        if (activeOverlay == this) activeOverlay = null;
        stopSelf();
    }

    @Override public void onDestroy() {
        if (activeOverlay == this) activeOverlay = null;
        removeCard();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
// Modified by AI on 2026-12-09 22:27:56
