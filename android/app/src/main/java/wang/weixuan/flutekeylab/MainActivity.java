package wang.weixuan.flutekeylab;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.os.Build;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.BridgeWebChromeClient;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import android.webkit.PermissionRequest;
import android.content.pm.PackageManager;
import android.Manifest;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import android.util.Base64;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.LinkedHashSet;
import org.json.JSONObject;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** A local-content WebView with narrow, user-driven Android integrations. */
public final class MainActivity extends BridgeActivity {
    public static final class ConcertProvider extends androidx.core.content.FileProvider {}

    Intent concertShareIntent(String id, String filename) throws IOException {
        File upload = transferFile(id, ".up");
        if (upload == null || !upload.isFile() || !id.startsWith("concert") || !filename.endsWith(".zip"))
            throw new IOException("演出计划文件无效");
        File dir = new File(getCacheDir(), "concert-share");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("无法创建分享缓存");
        purgeConcertShares(dir);
        File file = new File(dir, id + ".zip");
        if (!upload.renameTo(file)) throw new IOException("无法准备分享文件");
        String name = filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + ".concert", file, name);
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/zip")
                .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(name, uri));
        return Intent.createChooser(send, "分享演出计划");
    }

    private static void purgeConcertShares(File dir) {
        File[] files = dir.listFiles();
        long cutoff = System.currentTimeMillis() - 86400000L;
        if (files != null) for (File file : files) if (file.lastModified() < cutoff) file.delete();
    }

    private static final String ORIGIN = "appassets.androidplatform.net";
    private static final String START = "https://" + ORIGIN + "/index.html";
    private static final int PICK_IMAGE = 1001;
    private static final int SAVE_TEXT = 1002;
    private static final int SAVE_TRANSFER = 1003;
    private static final int MIC_PERMISSION = 1004;
    private PermissionRequest pendingMic;
    private File transferDir;
    private File vaultDir;
    private File pendingTransfer;
    private WebView webView;
    private boolean darkAppearance;
    private volatile boolean trustedDocument = false;
    CredentialVault vault;
    final NativeTools tools = new NativeTools();
    private final java.util.concurrent.Semaphore networkSlots = new java.util.concurrent.Semaphore(4);
    private ValueCallback<Uri[]> pendingImage;
    private String pendingText;
    private String pendingFileKind = "image";
    private boolean pendingMultipleFiles;
    private final Object incomingLock = new Object();
    private volatile String pendingIncoming;
    private volatile String pendingShareCode;

    String systemTheme() {
        return (getApplicationContext().getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (webView != null) webView.post(() -> {
            if (trustedPage()) webView.evaluateJavascript("window.AppTheme?.systemChanged(" + JSONObject.quote(systemTheme()) + ")", null);
        });
    }

    private void applyAppearance() {
        int color = darkAppearance ? Color.rgb(19, 21, 26) : Color.rgb(246, 247, 249);
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(darkAppearance ? decor.getSystemUiVisibility() & ~flags : decor.getSystemUiVisibility() | flags);
        if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(darkAppearance ? 0 : mask, mask);
        }
        if (webView != null) {
            webView.setBackgroundColor(color);
            ((View) webView.getParent()).setBackgroundColor(color);
        }
    }

    @Override public void onCreate(Bundle state) {
        // Capacitor may receive JS calls during its initial load; initialise the unchanged vault first.
        config = CapConfig.loadDefault(this);
        if (!ORIGIN.equals(config.getHostname()) || !"https".equals(config.getAndroidScheme()) || config.getServerUrl() != null)
            throw new IllegalStateException("存储来源配置不一致，已停止启动以保护旧存档");
        vault = new CredentialVault(this);
        trustedDocument = true;
        registerPlugin(FluteNativePlugin.class);
        super.onCreate(state);
        if (bridge == null) return;
        webView = bridge.getWebView();
        View root = (View) webView.getParent();
        root.setBackgroundColor(Color.rgb(241, 245, 250));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sys = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(sys.left, sys.top, sys.right, sys.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        purgeConcertShares(new File(getCacheDir(), "concert-share"));
        transferDir = new File(getCacheDir(), "transfer");
        if (!transferDir.isDirectory()) transferDir.mkdirs();
        File[] stale = transferDir.listFiles();
        if (stale != null) for (File f : stale) f.delete();
        vaultDir = new File(getFilesDir(), "vault");
        if (!vaultDir.isDirectory()) vaultDir.mkdirs();
        root.requestApplyInsets();
        WebSettings settings = webView.getSettings();
        WebView.setWebContentsDebuggingEnabled(false);
        settings.setSafeBrowsingEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // Read only documents explicitly selected in the system picker.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        darkAppearance = getPreferences(MODE_PRIVATE).getBoolean("darkAppearance",
                (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES);
        applyAppearance();
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                trustedDocument = isAppPage(Uri.parse(url));
                if (!trustedDocument) view.stopLoading();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme()) || !ORIGIN.equals(uri.getHost()) || (uri.getPort() != -1 && uri.getPort() != 443)) return localError("External resource blocked");
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && path != null && path.matches("/transfer/[A-Za-z0-9_-]{1,80}\\.down")) {
                    try {
                        return new WebResourceResponse("application/octet-stream", null, new FileInputStream(new File(transferDir, path.substring(10))));
                    } catch (IOException error) { return localError("Not found"); }
                }
                if ("https".equals(uri.getScheme()) && path != null && path.startsWith("/vault/")) {
                    File target = vaultFile(path.substring(7));
                    if (target == null || !target.isFile()) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
                    try {
                        return new WebResourceResponse("application/octet-stream", null, new FileInputStream(target));
                    } catch (IOException error) { return localError("Not found"); }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return routeNavigation(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return routeNavigation(Uri.parse(url));
            }
        });
        webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
            // Microphone (tuner) or camera (share-code scanner): only for our own page, one device at a time,
            // and only after the user allows the matching Android permission.
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    String[] res = request.getResources();
                    String perm = null;
                    if (res.length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res[0])) perm = Manifest.permission.RECORD_AUDIO;
                    if (res.length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res[0])) perm = Manifest.permission.CAMERA;
                    if (!trustedDocument || perm == null || !"https".equals(request.getOrigin().getScheme()) || !ORIGIN.equals(request.getOrigin().getHost()) || (request.getOrigin().getPort() != -1 && request.getOrigin().getPort() != 443)) { request.deny(); return; }
                    if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(res);
                    } else {
                        if (pendingMic != null) pendingMic.deny();
                        pendingMic = request;
                        requestPermissions(new String[]{perm}, MIC_PERMISSION);
                    }
                });
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams parameters) {
                if (pendingImage != null) pendingImage.onReceiveValue(null);
                pendingImage = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String accept = String.join(",", parameters.getAcceptTypes()).toLowerCase(Locale.ROOT);
                // The scanner's image/* input opens Photos. Its separate format-filtered input uses Files.
                boolean multiple = parameters.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                pendingFileKind = multiple && accept.contains("pdf") && accept.contains("image") ? "attachments"
                        : accept.equals("image/*") ? "photo"
                        : accept.contains("pdf") && accept.contains("image/heic") ? "transfer"
                        : accept.contains("pdf") && accept.contains("image") ? "score" : accept.contains("pdf") ? "pdf"
                        : accept.contains("json") || accept.contains("zip") ? "json" : "image";
                pendingMultipleFiles = multiple && (pendingFileKind.equals("image") || pendingFileKind.equals("attachments"));
                if (pendingMultipleFiles) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                if (pendingFileKind.equals("photo")) {
                    intent = new ActivityResultContracts.PickVisualMedia().createIntent(MainActivity.this,
                            new PickVisualMediaRequest.Builder()
                                    .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build());
                } else if (pendingFileKind.equals("pdf")) {
                    intent.setType("application/pdf");
                } else if (pendingFileKind.equals("transfer")) {
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*"});
                } else if (pendingFileKind.equals("attachments")) {
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/png", "image/jpeg", "image/webp"});
                } else if (pendingFileKind.equals("score")) {
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/png", "image/jpeg", "image/webp",
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"});
                } else if (pendingFileKind.equals("json")) {
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/x-zip-compressed", "application/json", "text/plain", "application/octet-stream"});
                } else {
                    intent.setType("image/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/png", "image/jpeg", "image/webp"});
                }
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(intent, PICK_IMAGE); }
                catch (ActivityNotFoundException error) {
                    pendingImage.onReceiveValue(null);
                    pendingImage = null;
                    toast("找不到系统文件选择器。");
                }
                return true;
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { handleBack(); }
        });
        trustedDocument = isAppPage(Uri.parse(webView.getUrl() == null ? START : webView.getUrl()));
        webView.loadUrl(START);
        handleIncomingIntent(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null || transferDir == null) return;
        String action = intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_SEND.equals(action)) {
            uri = Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                    : intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0)
                uri = intent.getClipData().getItemAt(0).getUri();
        } else if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else {
            return;
        }
        intent.setAction(null);
        if (Intent.ACTION_VIEW.equals(action) && uri != null && "flutekeylab".equals(uri.getScheme()) && "import".equals(uri.getHost())) {
            String code = uri.getQueryParameter("code");
            if (code == null || code.isEmpty()) code = uri.getFragment();
            if (code != null && code.length() <= 100000 && (code.contains("DTZJ1:") || code.contains("DTZJ1B:"))) {
                synchronized (incomingLock) { pendingShareCode = code; }
                runOnUiThread(() -> {
                    if (webView != null && trustedDocument)
                        webView.evaluateJavascript("window.__nativeIncomingShare && window.__nativeIncomingShare()", null);
                });
            }
            return;
        }
        if (uri == null || !"content".equals(uri.getScheme())) return;
        final Uri target = uri;
        final String fallbackMime = intent.getType();
        new Thread(() -> {
            File out = null;
            try {
                String mime = getContentResolver().getType(target);
                if (mime == null || mime.isEmpty() || "application/octet-stream".equals(mime)) mime = fallbackMime;
                String name = "";
                try (Cursor cursor = getContentResolver().query(target, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) name = cursor.getString(0);
                } catch (RuntimeException ignored) { }
                String lower = name.toLowerCase(Locale.ROOT);
                boolean pdf = "application/pdf".equals(mime) || lower.endsWith(".pdf");
                boolean image = (mime != null && mime.startsWith("image/"))
                        || lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp");
                if (!pdf && !image) {
                    runOnUiThread(() -> toast("暂仅支持接收 PDF 或图片乐谱"));
                    return;
                }
                if (mime == null || mime.isEmpty() || "application/octet-stream".equals(mime) || mime.endsWith("/*")) {
                    mime = pdf ? "application/pdf" : lower.endsWith(".png") ? "image/png" : lower.endsWith(".webp") ? "image/webp" : "image/jpeg";
                }
                if (name.trim().isEmpty()) name = pdf ? "分享的乐谱.pdf" : "分享的乐谱.jpg";
                name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
                if (name.length() > 150) name = name.substring(0, 150);
                String key = "in_" + System.currentTimeMillis() + "_" + Integer.toHexString(System.identityHashCode(target));
                out = transferFile(key, ".down");
                if (out == null) return;
                long received = 0;
                try (InputStream in = getContentResolver().openInputStream(target); FileOutputStream fos = new FileOutputStream(out)) {
                    if (in == null) throw new IOException("无法读取分享的文件");
                    byte[] buf = new byte[65536];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        received += n;
                        if (received > 80L * 1024 * 1024) throw new IOException("文件超过 80 MB 限制");
                        fos.write(buf, 0, n);
                    }
                }
                JSONObject meta = new JSONObject()
                        .put("key", key)
                        .put("name", name)
                        .put("mime", mime)
                        .put("size", received);
                String previous;
                synchronized (incomingLock) {
                    previous = pendingIncoming;
                    pendingIncoming = meta.toString();
                }
                if (previous != null) {
                    try {
                        File old = transferFile(new JSONObject(previous).optString("key"), ".down");
                        if (old != null) old.delete();
                    } catch (Exception ignored) { }
                }
                runOnUiThread(() -> {
                    if (webView != null && trustedDocument)
                        webView.evaluateJavascript("window.__nativeIncomingFile && window.__nativeIncomingFile()", null);
                });
            } catch (Exception error) {
                if (out != null) out.delete();
                runOnUiThread(() -> toast("接收文件失败：" + (error.getMessage() == null ? "无法读取" : error.getMessage())));
            }
        }, "incoming-file").start();
    }

    boolean trustedPage() { return trustedDocument; }

    private File transferFile(String id, String suffix) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,80}")) return null;
        return new File(transferDir, id + suffix);
    }

    private static boolean validVaultPrefix(String prefix) {
        return "scores".equals(prefix) || "files".equals(prefix) || "recovery".equals(prefix)
                || "concerts/plans".equals(prefix) || "concerts/files".equals(prefix)
                || "concerts/dav".equals(prefix) || "meta".equals(prefix);
    }

    private static boolean validVaultName(String name) {
        return name != null && !name.isEmpty() && name.length() <= 120
                && !name.equals(".") && !name.equals("..") && !name.contains("..")
                && name.matches("[A-Za-z0-9._-]+");
    }

    private File vaultPrefixDir(String prefix) {
        if (vaultDir == null || !validVaultPrefix(prefix)) return null;
        return new File(vaultDir, prefix);
    }

    private File vaultFile(String relPath) {
        if (vaultDir == null || relPath == null) return null;
        int slash = relPath.lastIndexOf('/');
        if (slash <= 0 || slash >= relPath.length() - 1) return null;
        String prefix = relPath.substring(0, slash), name = relPath.substring(slash + 1);
        if (!validVaultPrefix(prefix) || !validVaultName(name)) return null;
        return new File(new File(vaultDir, prefix), name);
    }

    /** Minimal HTTP/1.1 client over TLS: any method, fixed-length body, chunked or length-delimited response. */
    private static int rawHttps(String method, URL url, JSONObject headers, byte[] bytes, File bodyFile, File out,
                                JSONObject responseHeaders) throws Exception {
        if (!"https".equals(url.getProtocol())) throw new IOException("只支持 https 地址");
        String host = url.getHost();
        int port = url.getPort() < 0 ? 443 : url.getPort();
        try (SSLSocket socket = (SSLSocket) SSLSocketFactory.getDefault().createSocket(host, port)) {
            socket.setSoTimeout(120000);
            javax.net.ssl.SSLParameters params = socket.getSSLParameters();
            params.setEndpointIdentificationAlgorithm("HTTPS");
            socket.setSSLParameters(params);
            socket.startHandshake();
            if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, socket.getSession()))
                throw new IOException("服务器证书与域名不匹配");
            String path = url.getPath() == null || url.getPath().isEmpty() ? "/" : url.getPath();
            if (url.getQuery() != null) path += "?" + url.getQuery();
            long length = bodyFile != null ? bodyFile.length() : bytes != null ? bytes.length : 0;
            StringBuilder head = new StringBuilder();
            head.append(method).append(' ').append(path).append(" HTTP/1.1\r\nHost: ").append(host);
            if (port != 443) head.append(':').append(port);
            head.append("\r\nConnection: close\r\nUser-Agent: FluteKeyLab\r\nAccept-Encoding: identity\r\n");
            for (Iterator<String> keys = headers.keys(); keys.hasNext(); ) {
                String key = keys.next(), value = headers.optString(key);
                if (key.matches("[A-Za-z0-9-]+") && !value.contains("\r") && !value.contains("\n"))
                    head.append(key).append(": ").append(value).append("\r\n");
            }
            if (bodyFile != null || bytes != null || "PUT".equals(method) || "POST".equals(method))
                head.append("Content-Length: ").append(length).append("\r\n");
            head.append("\r\n");
            OutputStream output = socket.getOutputStream();
            output.write(head.toString().getBytes(StandardCharsets.UTF_8));
            if (bytes != null) output.write(bytes);
            if (bodyFile != null) try (InputStream in = new FileInputStream(bodyFile)) {
                byte[] chunk = new byte[65536];
                for (int n; (n = in.read(chunk)) > 0; ) output.write(chunk, 0, n);
            }
            output.flush();
            BufferedInputStream input = new BufferedInputStream(socket.getInputStream(), 65536);
            String statusLine = readLine(input);
            if (statusLine == null || !statusLine.startsWith("HTTP/")) throw new IOException("服务器响应无效");
            int status = Integer.parseInt(statusLine.split(" ")[1]);
            long contentLength = -1;
            boolean chunked = false; int headerBytes = 0;
            for (String line; (line = readLine(input)) != null && !line.isEmpty(); ) {
                headerBytes += line.length(); if (headerBytes > 65536) throw new IOException("响应头过长");
                int colon = line.indexOf(':');
                if (colon <= 0) continue;
                String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT), value = line.substring(colon + 1).trim();
                responseHeaders.put(key, value);
                if (key.equals("content-length")) contentLength = Long.parseLong(value);
                if (key.equals("transfer-encoding") && value.toLowerCase(Locale.ROOT).contains("chunked")) chunked = true;
            }
            if (contentLength > 300L * 1024 * 1024) throw new IOException("下载超过 300 MB 限制");
            long received = 0, deadline = System.nanoTime() + 180000000000L;
            try (OutputStream file = new FileOutputStream(out)) {
                if ("HEAD".equals(method) || status == 204 || status == 304) return status;
                byte[] buffer = new byte[65536];
                if (chunked) {
                    for (String size; (size = readLine(input)) != null; ) {
                        int semi = size.indexOf(';');
                        long remaining = Long.parseLong((semi >= 0 ? size.substring(0, semi) : size).trim(), 16);
                        if (remaining == 0) break;
                        if (remaining < 0 || remaining > 300L * 1024 * 1024) throw new IOException("响应分块无效或过大");
                        while (remaining > 0) {
                            int n = input.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                            if (n < 0) throw new IOException("连接意外中断");
                            received += n; if (received > 300L * 1024 * 1024 || System.nanoTime() > deadline) throw new IOException("下载过大或超时");
                            file.write(buffer, 0, n);
                            remaining -= n;
                        }
                        readLine(input);
                    }
                } else {
                    long remaining = contentLength < 0 ? Long.MAX_VALUE : contentLength;
                    while (remaining > 0) {
                        int n = input.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                        if (n < 0) { if (contentLength >= 0 && remaining > 0) throw new IOException("连接意外中断"); break; }
                        received += n; if (received > 300L * 1024 * 1024 || System.nanoTime() > deadline) throw new IOException("下载过大或超时");
                            file.write(buffer, 0, n);
                        remaining -= n;
                    }
                }
            }
            return status;
        }
    }

    private static String readLine(InputStream input) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        for (int b; (b = input.read()) >= 0; ) {
            if (b == '\n') return line.toString("UTF-8").replaceAll("\r$", "");
            line.write(b);
            if (line.size() > 65536) throw new IOException("响应头过长");
        }
        return line.size() > 0 ? line.toString("UTF-8") : null;
    }

    private WebResourceResponse localError(String message) {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8)));
    }

    private boolean isAppPage(Uri uri) {
        return "https".equals(uri.getScheme()) && ORIGIN.equals(uri.getHost()) && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getUserInfo() == null && "/index.html".equals(uri.getPath());
    }
    private JSONObject authorizedHeaders(String raw, String target) throws Exception {
        CredentialVault.endpoint(target);
        if (raw != null && raw.length() > 20000) throw new IOException("请求头过长");
        JSONObject headers = new JSONObject(raw == null ? "{}" : raw);
        String id = headers.optString("X-Flute-Credential", ""); headers.remove("X-Flute-Credential");
        if (!id.isEmpty()) headers.put("Authorization", vault.authorization(id, target));
        for (Iterator<String> it = headers.keys(); it.hasNext();) {
            String key = it.next(), value = headers.optString(key);
            if (key.matches("(?i)Host|Connection|Content-Length|Transfer-Encoding|Cookie") || !key.matches("[A-Za-z0-9-]{1,80}") || value.length() > 12000 || value.contains("\r") || value.contains("\n")) throw new IOException("请求头无效");
        }
        return headers;
    }
    private boolean routeNavigation(Uri uri) {
        if (isAppPage(uri)) return false;
        if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
            catch (ActivityNotFoundException error) { toast("找不到浏览器。"); }
        }
        return true;
    }

    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    public final class NativeTools {
        public void openExternal(String url) {
            runOnUiThread(() -> { try { routeNavigation(Uri.parse(CredentialVault.endpoint(url).toString())); }
                catch (Exception error) { toast("链接无效。"); } });
        }

        public boolean storeCredential(String id, String kind, String url, String user, String secret) {
            if (!trustedDocument) return false;
            try { return vault.save(id, kind, url, user, secret); } catch (Exception error) { return false; }
        }
        public boolean hasCredential(String id) { return trustedDocument && vault.exists(id); }
        public boolean deleteCredential(String id) {
            if (!trustedDocument) return false;
            try { return vault.remove(id); } catch (Exception error) { return false; }
        }
        public void copyText(String text) {
            if (!trustedDocument) return;
            if (text == null || text.length() > 1000000) return;
            runOnUiThread(() -> {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                clipboard.setPrimaryClip(ClipData.newPlainText("笛调之间", text));
                toast("已复制");
            });
        }
        // Clipboard text for 「粘贴 AI 结果」: the WebView does not grant navigator.clipboard.readText. Read on the
        // UI thread (Android 10+ only allows it while the app has focus, which it has when the button is tapped).
        public String readClipboard() {
            if (!trustedDocument) return "";
            java.util.concurrent.FutureTask<String> task = new java.util.concurrent.FutureTask<>(() -> {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (clipboard == null || !clipboard.hasPrimaryClip()) return "";
                ClipData clip = clipboard.getPrimaryClip();
                if (clip == null || clip.getItemCount() == 0) return "";
                CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
                return text == null ? "" : text.toString();
            });
            runOnUiThread(task);
            try { return task.get(2, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { return ""; }
        }
        public void saveText(String text) {
            if (!trustedDocument) return;
            saveFile("长笛数字谱.txt", "text/plain", text);
        }
        public void saveFile(String filename, String mime, String text) {
            if (!trustedDocument) return;
            if (text == null || text.length() > 20000000 || filename == null) return;
            if (!"text/plain".equals(mime) && !"application/json".equals(mime)) return;
            String safeName = filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (safeName.length() > 150) safeName = safeName.substring(0, 150);
            final String name = safeName;
            runOnUiThread(() -> {
                if (pendingText != null) { toast("请先完成当前保存操作。"); return; }
                pendingText = text;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime);
                intent.putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(intent, SAVE_TEXT); }
                catch (ActivityNotFoundException error) { pendingText = null; toast("找不到文件保存器。"); }
            });
        }
        /**
         * HTTPS request for the user-configured vision model API. Runs off the UI thread and reports back via
         * window.__nativeHttpDone(id, status, body); status 0 means the request itself failed.
         */
        public void httpRequest(String id, String method, String url, String headersJson, String body) {
            if (!trustedDocument) return;
            if (id == null || !id.matches("[A-Za-z0-9_-]{1,100}") || url == null || (body != null && body.length() > 40000000)) return;
            if (!networkSlots.tryAcquire()) { runOnUiThread(() -> webView.evaluateJavascript("window.__nativeHttpDone(" + JSONObject.quote(id) + ",0,\"同时请求过多，请稍后重试\")", null)); return; }
            new Thread(() -> {
                int status = 0;
                String text;
                HttpURLConnection connection = null;
                try {
                    URL target = new URL(url);
                    if (!"https".equals(target.getProtocol())) throw new IOException("只支持 https 接口地址");
                    connection = (HttpURLConnection) target.openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setRequestMethod("GET".equals(method) ? "GET" : "POST");
                    connection.setConnectTimeout(20000);
                    connection.setReadTimeout(240000);
                    JSONObject headers = authorizedHeaders(headersJson, url);
                    for (Iterator<String> keys = headers.keys(); keys.hasNext(); ) {
                        String key = keys.next();
                        connection.setRequestProperty(key, headers.optString(key));
                    }
                    if (body != null && !"GET".equals(method)) {
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        connection.setDoOutput(true);
                        connection.setFixedLengthStreamingMode(bytes.length);
                        try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
                    }
                    status = connection.getResponseCode();
                    InputStream input = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    if (input != null) {
                        try (InputStream stream = input) {
                            byte[] chunk = new byte[16384];
                            for (int n; (n = stream.read(chunk)) > 0; ) {
                                buffer.write(chunk, 0, n);
                                if (buffer.size() > 8000000) throw new IOException("响应超过 8 MB 限制");
                            }
                        }
                    }
                    text = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
                } catch (Exception error) {
                    status = 0;
                    text = error.getClass().getSimpleName() + ": " + error.getMessage();
                } finally {
                    if (connection != null) connection.disconnect();
                    networkSlots.release();
                }
                final String script = ("window.__nativeHttpDone(" + JSONObject.quote(id) + "," + status + ","
                        + JSONObject.quote(text) + ")").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                runOnUiThread(() -> { if (webView != null && trustedDocument) webView.evaluateJavascript(script, null); });
            }, "model-request").start();
        }
        /** Appends a base64 chunk to the upload buffer for transfer {@code id}. */
        public boolean uploadChunk(String id, String base64) {
            if (!trustedDocument) return false;
            File file = transferFile(id, ".up");
            if (file == null || base64 == null || base64.length() > 1500000) return false;
            long total = 0; File[] buffers = transferDir.listFiles(); if (buffers != null) for (File entry : buffers) total += entry.length();
            if (total + base64.length() > 600L * 1024 * 1024 || file.length() + base64.length() > 300L * 1024 * 1024) return false;
            try (FileOutputStream out = new FileOutputStream(file, true)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return file.length() <= 300L * 1024 * 1024;
            } catch (IOException | IllegalArgumentException error) { return false; }
        }
        public void releaseTransfer(String id) {
            if (!trustedDocument) return;
            File up = transferFile(id, ".up"), down = transferFile(id, ".down");
            if (up != null) up.delete();
            if (down != null) down.delete();
        }
        public String takeIncomingFile() {
            if (!trustedDocument) return "";
            synchronized (incomingLock) {
                String value = pendingIncoming;
                pendingIncoming = null;
                return value == null ? "" : value;
            }
        }
        public String takeIncomingShare() {
            if (!trustedDocument) return "";
            synchronized (incomingLock) {
                String value = pendingShareCode;
                pendingShareCode = null;
                return value == null ? "" : value;
            }
        }
        public String vaultList(String prefix) throws Exception {
            if (!trustedDocument) return "[]";
            File dir = vaultPrefixDir(prefix);
            if (dir == null) throw new IOException("无效的存储目录");
            org.json.JSONArray list = new org.json.JSONArray();
            File[] items = dir.listFiles();
            if (items != null) {
                for (File f : items) {
                    String name = f.getName();
                    if (!f.isFile() || name.startsWith(".") || !validVaultName(name)) continue;
                    list.put(new JSONObject().put("path", prefix + "/" + name).put("size", f.length()).put("mtime", f.lastModified()));
                }
            }
            return list.toString();
        }
        public String vaultReadText(String relPath) throws IOException {
            if (!trustedDocument) return null;
            File target = vaultFile(relPath);
            if (target == null) throw new IOException("无效的存储路径");
            if (!target.isFile()) return null;
            if (target.length() > 25L * 1024 * 1024) throw new IOException("文本文件超过 25 MB 限制");
            ByteArrayOutputStream out = new ByteArrayOutputStream((int) target.length());
            try (InputStream in = new FileInputStream(target)) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
        public boolean vaultWriteText(String relPath, String text) throws IOException {
            if (!trustedDocument) return false;
            File target = vaultFile(relPath);
            if (target == null || text == null) throw new IOException("无效的存储路径");
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (bytes.length > 25 * 1024 * 1024) throw new IOException("文本文件超过 25 MB 限制");
            File parent = target.getParentFile();
            if (parent != null && !parent.isDirectory()) parent.mkdirs();
            File tmp = new File(parent, "." + target.getName() + ".tmp." + System.nanoTime());
            try (FileOutputStream fos = new FileOutputStream(tmp)) { fos.write(bytes); fos.getFD().sync(); }
            if (!tmp.renameTo(target)) {
                tmp.delete();
                throw new IOException("写入本机文件失败");
            }
            return true;
        }
        public boolean vaultCommitUpload(String relPath, String transferId) throws IOException {
            if (!trustedDocument) return false;
            File target = vaultFile(relPath);
            File up = transferFile(transferId, ".up");
            if (target == null || up == null || !up.isFile()) throw new IOException("上传缓存不可用");
            if (up.length() > 80L * 1024 * 1024) { up.delete(); throw new IOException("原文件超过 80 MB 限制"); }
            File parent = target.getParentFile();
            if (parent != null && !parent.isDirectory()) parent.mkdirs();
            File tmp = new File(parent, "." + target.getName() + ".tmp." + System.nanoTime());
            try (InputStream in = new FileInputStream(up); FileOutputStream out = new FileOutputStream(tmp)) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                out.getFD().sync();
            } finally { up.delete(); }
            if (!tmp.renameTo(target)) {
                tmp.delete();
                throw new IOException("保存原文件失败");
            }
            return true;
        }
        public boolean vaultRemove(String relPath) throws IOException {
            if (!trustedDocument) return false;
            File target = vaultFile(relPath);
            if (target == null) throw new IOException("无效的存储路径");
            return !target.exists() || target.delete();
        }
        /**
         * HTTPS request with any method (WebDAV needs MKCOL / PROPFIND). Body: none, the given UTF-8 text, or the
         * uploaded transfer buffer. The response body is written to /transfer/{id}.down for the page to fetch;
         * completion calls window.__nativeFetchDone(id, status, headersJson, error).
         */
        public void httpFetch(String id, String method, String url, String headersJson, String bodyMode, String text) {
            if (!trustedDocument) return;
            final File up = transferFile(id, ".up"), down = transferFile(id, ".down");
            if (up == null || method == null || !method.matches("GET|HEAD|PUT|POST|DELETE|MKCOL|PROPFIND") || url == null || (text != null && text.length() > 20000000)) return;
            if (!networkSlots.tryAcquire()) { runOnUiThread(() -> webView.evaluateJavascript("window.__nativeFetchDone(" + JSONObject.quote(id) + ",0,\"{}\",\"同时请求过多，请稍后重试\")", null)); return; }
            new Thread(() -> {
                int status = 0;
                JSONObject responseHeaders = new JSONObject();
                String error = "";
                try {
                    byte[] bytes = "text".equals(bodyMode) && text != null ? text.getBytes(StandardCharsets.UTF_8) : null;
                    File bodyFile = "upload".equals(bodyMode) ? up : null;
                    status = rawHttps(method, new URL(url), authorizedHeaders(headersJson, url), bytes, bodyFile, down, responseHeaders);
                } catch (Exception failure) {
                    error = failure.getClass().getSimpleName() + ": " + failure.getMessage();
                } finally { up.delete(); networkSlots.release(); if (status == 0) down.delete(); }
                final String script = "window.__nativeFetchDone(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(responseHeaders.toString()) + "," + JSONObject.quote(error) + ")";
                runOnUiThread(() -> { if (webView != null && trustedDocument) webView.evaluateJavascript(script, null); });
            }, "transfer").start();
        }
        /** Lets the user save the uploaded transfer buffer (a backup zip, an original score file) with the system picker. */
        public void saveTransfer(String id, String filename, String mime) {
            if (!trustedDocument) return;
            final File up = transferFile(id, ".up");
            if (up == null || !up.isFile() || filename == null) return;
            String safeName = filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (safeName.length() > 150) safeName = safeName.substring(0, 150);
            final String name = safeName, type = mime == null || !mime.matches("[a-z]+/[a-z0-9.+-]+") ? "application/octet-stream" : mime;
            runOnUiThread(() -> {
                if (pendingTransfer != null) { toast("请先完成当前保存操作。"); return; }
                File keep = new File(transferDir, "save-" + System.currentTimeMillis() + ".bin");
                if (!up.renameTo(keep)) { toast("文件准备失败，请重试。"); return; }
                pendingTransfer = keep;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(type);
                intent.putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(intent, SAVE_TRANSFER); }
                catch (ActivityNotFoundException error) { keep.delete(); pendingTransfer = null; toast("找不到文件保存器。"); }
            });
        }
        /** Keep native system bars in step with the selected web appearance. */
        public void setTheme(boolean dark) {
            if (!trustedDocument) return;
            runOnUiThread(() -> {
                darkAppearance = dark;
                getPreferences(MODE_PRIVATE).edit().putBoolean("darkAppearance", dark).apply();
                applyAppearance();
            });
        }
        /** Performance mode: hide the system bars and keep the screen on. */
        public void setImmersive(boolean on) {
            if (!trustedDocument) return;
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsetsController controller = getWindow().getInsetsController();
                    if (controller == null) return;
                    int bars = WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars();
                    if (on) {
                        controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        controller.hide(bars);
                    } else controller.show(bars);
                } else {
                    getWindow().getDecorView().setSystemUiVisibility(on
                            ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            : (darkAppearance ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
                }
            });
        }
        public void printScore() { printScoreTitled("笛调之间"); }
        // The job name becomes the default PDF file name; keep it short and free of path characters.
        public void printScoreTitled(String title) {
            if (!trustedDocument) return;
            String clean = title == null ? "" : title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
            if (clean.isEmpty()) clean = "笛调之间";
            if (clean.length() > 80) clean = clean.substring(0, 80);
            final String job = clean;
            runOnUiThread(() -> {
                PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                if (manager == null) { toast("当前设备不支持打印。"); return; }
                manager.print(job, webView.createPrintDocumentAdapter(job),
                        new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }
    }

    private boolean validPickedFile(Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme())) return false;
        try {
            String mime = getContentResolver().getType(uri);
            if (pendingFileKind.equals("photo")) return mime == null || mime.startsWith("image/");
            boolean image = "image/png".equals(mime) || "image/jpeg".equals(mime) || "image/webp".equals(mime);
            if (pendingFileKind.equals("image")) return image;
            String name = "";
            try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) {
                    name = cursor.getString(0).toLowerCase(Locale.ROOT);
                }
            }
            boolean pdf = "application/pdf".equals(mime) || name.endsWith(".pdf");
            if (pendingFileKind.equals("attachments")) return pdf || image;
            if (pendingFileKind.equals("pdf")) return pdf;
            if (pendingFileKind.equals("transfer")) return pdf || (mime != null && mime.startsWith("image/"));
            if (pendingFileKind.equals("score")) {
                boolean word = name.endsWith(".docx") || name.endsWith(".doc") || (mime != null && (mime.contains("wordprocessingml") || mime.equals("application/msword")));
                return pdf || image || word;
            }
            return "application/json".equals(mime) || name.endsWith(".json") || name.endsWith(".zip")
                    || (mime != null && mime.contains("zip"));
        } catch (RuntimeException ignored) { return false; }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_IMAGE && pendingImage != null) {
            LinkedHashSet<Uri> picked = new LinkedHashSet<>();
            if (result == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (pendingMultipleFiles && clip != null) {
                    for (int i = 0; i < Math.min(clip.getItemCount(), 160); i++) picked.add(clip.getItemAt(i).getUri());
                    if (clip.getItemCount() > 160) toast("最多选取前 160 个文件。");
                } else if (data.getData() != null) {
                    picked.add(data.getData());
                }
            }
            boolean skipped = picked.removeIf(uri -> !validPickedFile(uri));
            pendingImage.onReceiveValue(picked.isEmpty() ? null : picked.toArray(new Uri[0]));
            pendingImage = null;
            if (skipped) toast("已跳过不支持的文件，请按当前功能选择图片、PDF 或备份文件。");
        }
        if (request == SAVE_TRANSFER) {
            final File source = pendingTransfer;
            pendingTransfer = null;
            if (source == null) return;
            if (result != RESULT_OK || data == null || data.getData() == null) { source.delete(); return; }
            final Uri target = data.getData();
            new Thread(() -> {
                try (InputStream in = new FileInputStream(source); OutputStream stream = getContentResolver().openOutputStream(target, "wt")) {
                    if (stream == null) throw new IOException("No output stream");
                    byte[] chunk = new byte[65536];
                    for (int n; (n = in.read(chunk)) > 0; ) stream.write(chunk, 0, n);
                    runOnUiThread(() -> toast("文件已保存"));
                } catch (IOException | SecurityException error) {
                    runOnUiThread(() -> toast("保存失败，请换一个文件夹重试。"));
                } finally { source.delete(); }
            }, "save-transfer").start();
        }
        if (request == SAVE_TEXT) {
            final String text = pendingText;
            pendingText = null;
            if (result != RESULT_OK || data == null || data.getData() == null || text == null) return;
            final Uri target = data.getData();
            new Thread(() -> {
                try (OutputStream stream = getContentResolver().openOutputStream(target, "wt")) {
                    if (stream == null) throw new IOException("No output stream");
                    stream.write(text.getBytes(StandardCharsets.UTF_8));
                    runOnUiThread(() -> toast("文件已保存"));
                } catch (IOException | SecurityException error) {
                    runOnUiThread(() -> toast("保存失败，请换一个文件夹重试。"));
                }
            }, "save-score").start();
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != MIC_PERMISSION || pendingMic == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingMic.grant(pendingMic.getResources());
        else {
            boolean camera = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(pendingMic.getResources()[0]);
            pendingMic.deny();
            toast(camera ? "没有相机权限，无法扫码。可改用「从图片识别」，或在系统设置中开启。" : "没有麦克风权限，调音器无法工作。可在系统设置中开启。");
        }
        pendingMic = null;
    }

    private void handleBack() {
        webView.evaluateJavascript("(function(){if(window.handleAppBack&&window.handleAppBack())return true;if(typeof showTab==='function' && document.getElementById('instrumentPanel').hidden){showTab('instrument');return true;}if(window.pdfWorkbenchCanLeave && !window.pdfWorkbenchCanLeave())return true;return false;})()",
                handled -> { if (!"true".equals(handled)) finish(); });
    }
    @Override public void onSaveInstanceState(Bundle state) {
        if (webView != null) webView.saveState(state);
        super.onSaveInstanceState(state);
    }
    @Override public void onDestroy() {
        if (pendingImage != null) pendingImage.onReceiveValue(null);
        trustedDocument = false;
        super.onDestroy();
        webView = null;
    }
}
// Modified by AI on 2027-01-01 00:42:01
