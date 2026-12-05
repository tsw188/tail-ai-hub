package io.tailai.hub;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.EditText;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.net.URI;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String EXAMPLE_URL = "https://hub.example.com/";
    private static final String SERVER_PREFS = "connection";
    private static final String SERVER_URL_KEY = "server_url";
    private static final String TAILSCALE_PKG = "com.tailscale.ipn";
    private static final int FILE_CHOOSER_REQ = 1001;

    private FrameLayout rootFrame;
    private WebView webView;
    private LinearLayout guardOverlay;
    private TextView guardSubtitle;
    private Button openTsBtn;
    private ValueCallback<Uri[]> filePathCallback;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioPool = Executors.newSingleThreadExecutor();
    private String serverUrl;
    private boolean pageFailed;
    private volatile boolean workspaceLoaded = false;
    private volatile boolean probing = false;
    private volatile boolean activityResumed = false;

    private final Runnable autoProbeTick = new Runnable() {
        @Override
        public void run() {
            if (!serverUrl.isEmpty() && !workspaceLoaded && activityResumed) {
                probeAndConnect(false);
                mainHandler.postDelayed(this, 2200);
            }
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        serverUrl = getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).getString(SERVER_URL_KEY, "");
        String theme = getSharedPreferences("appearance", MODE_PRIVATE).getString("theme", "light");
        int background = themeBackground(theme);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(background));
        applySystemBarColors(theme);

        rootFrame = new FrameLayout(this);
        rootFrame.setBackgroundColor(background);

        webView = new WebView(this);
        webView.setBackgroundColor(background);
        webView.setVisibility(View.INVISIBLE);
        configureWebView();

        guardOverlay = buildSpaciousGuardView();

        rootFrame.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        rootFrame.addView(guardOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootFrame);

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            handleSmartBack();
                        }
                    }
            );
        }

        probeAndConnect(true);
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private LinearLayout buildSpaciousGuardView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        boolean light = "light".equals(getSharedPreferences("appearance", MODE_PRIVATE).getString("theme", "light"));
        box.setBackgroundColor(themeBackground(light ? "light" : "dark"));
        box.setPadding(dp(36), dp(48), dp(36), dp(64));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_launcher_fg);
        GradientDrawable iconBg = new GradientDrawable();
        iconBg.setColor(Color.parseColor("#131622"));
        iconBg.setCornerRadius(dp(20));
        iconBg.setStroke(dp(1), Color.parseColor("#22FFFFFF"));
        icon.setBackground(iconBg);
        icon.setPadding(dp(8), dp(8), dp(8), dp(8));
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(68), dp(68));
        iconLp.bottomMargin = dp(24);
        box.addView(icon, iconLp);

        TextView title = new TextView(this);
        title.setText("TailAI 远程中枢");
        title.setTextColor(Color.parseColor(light ? "#161926" : "#F2F4F8"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        guardSubtitle = new TextView(this);
        guardSubtitle.setText("通过 Tailscale 连接你的 TailAI Hub");
        guardSubtitle.setTextColor(Color.parseColor("#8A93A6"));
        guardSubtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        guardSubtitle.setGravity(Gravity.CENTER);
        guardSubtitle.setLineSpacing(dp(3), 1.0f);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(10);
        subLp.bottomMargin = dp(34);
        box.addView(guardSubtitle, subLp);

        openTsBtn = new Button(this);
        openTsBtn.setText("打开 Tailscale 开启内网");
        openTsBtn.setAllCaps(false);
        openTsBtn.setTextColor(Color.parseColor(light ? "#FFFFFF" : "#090A0F"));
        openTsBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        openTsBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        GradientDrawable primaryBg = new GradientDrawable();
        primaryBg.setColor(Color.parseColor(light ? "#161926" : "#F2F4F8"));
        primaryBg.setCornerRadius(dp(999));
        openTsBtn.setBackground(primaryBg);
        openTsBtn.setPadding(dp(26), 0, dp(26), 0);
        openTsBtn.setVisibility(View.GONE);
        openTsBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                launchTailscaleApp();
            }
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(44));
        btnLp.bottomMargin = dp(12);
        box.addView(openTsBtn, btnLp);

        Button retryBtn = new Button(this);
        retryBtn.setText("立即重连");
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.parseColor(light ? "#4B5563" : "#9BA3B4"));
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        GradientDrawable secBg = new GradientDrawable();
        secBg.setColor(Color.TRANSPARENT);
        secBg.setCornerRadius(dp(999));
        secBg.setStroke(dp(1), Color.parseColor(light ? "#26161926" : "#24FFFFFF"));
        retryBtn.setBackground(secBg);
        retryBtn.setPadding(dp(22), 0, dp(22), 0);
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                probeAndConnect(true);
            }
        });
        box.addView(retryBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(38)));

        Button configureBtn = new Button(this);
        configureBtn.setText("设置服务器地址");
        configureBtn.setAllCaps(false);
        configureBtn.setOnClickListener(v -> showServerSettings());
        box.addView(configureBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(48)));

        return box;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " TailAIAndroid/2.0.0");

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new NativeBridge(), "TailAINative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (isServerOrigin(uri.toString())) return false;
                if (req.isForMainFrame() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    openExternalBrowser(uri.toString());
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                pageFailed = false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                pageFailed = true;
                workspaceLoaded = false;
                webView.setVisibility(View.INVISIBLE);
                guardOverlay.setAlpha(1f);
                guardOverlay.setVisibility(View.VISIBLE);
                guardSubtitle.setText("页面加载失败，请检查地址后重连");
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!pageFailed && isServerOrigin(url)) {
                    workspaceLoaded = true;
                    webView.setVisibility(View.VISIBLE);
                    guardOverlay.animate().alpha(0f).setDuration(220).withEndAction(new Runnable() {
                        @Override
                        public void run() {
                            guardOverlay.setVisibility(View.GONE);
                        }
                    }).start();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView wv,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
    }

    private static String normalizeServerUrl(String value) throws Exception {
        URI url = new URI(value.trim());
        String scheme = url.getScheme();
        String path = url.getRawPath();
        if (!("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                || url.getHost() == null || url.getRawUserInfo() != null || url.getRawQuery() != null
                || url.getRawFragment() != null || url.getPort() == 0 || url.getPort() > 65535
                || !(path.isEmpty() || "/".equals(path))) {
            throw new IllegalArgumentException("请输入以 http:// 或 https:// 开头的服务器根地址");
        }
        return url.resolve("/").toString();
    }

    private static int originPort(URI url) {
        return url.getPort() >= 0 ? url.getPort() : "https".equalsIgnoreCase(url.getScheme()) ? 443 : 80;
    }

    private boolean isServerOrigin(String value) {
        try {
            URI url = new URI(value);
            URI server = new URI(serverUrl);
            return server.getHost() != null && server.getHost().equalsIgnoreCase(url.getHost())
                    && server.getScheme().equalsIgnoreCase(url.getScheme())
                    && originPort(server) == originPort(url) && url.getRawUserInfo() == null;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void showServerSettings() {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint(EXAMPLE_URL);
        input.setText(serverUrl);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("服务器地址").setView(input)
                .setNegativeButton("取消", null).setPositiveButton("保存并连接", null).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            final String next;
            try {
                next = normalizeServerUrl(input.getText().toString());
            } catch (Exception invalid) {
                input.setError("请输入有效的服务器根地址");
                return;
            }
            getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).edit().putString(SERVER_URL_KEY, next).apply();
            serverUrl = next;
            workspaceLoaded = false;
            webView.stopLoading();
            webView.setVisibility(View.INVISIBLE);
            guardOverlay.animate().cancel();
            guardOverlay.setAlpha(1f);
            guardOverlay.setVisibility(View.VISIBLE);
            dialog.dismiss();
            mainHandler.removeCallbacks(autoProbeTick);
            mainHandler.postDelayed(autoProbeTick, 2200);
            probeAndConnect(true);
        }));
        dialog.show();
    }

    private boolean checkEndpoint(String baseUrl, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "api/health");
            // 绕过系统代理，直接使用 Tailscale 网络。
            conn = (HttpURLConnection) url.openConnection(Proxy.NO_PROXY);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            return code == 200;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void probeAndConnect(final boolean manual) {
        if (serverUrl.isEmpty()) {
            guardSubtitle.setText("请先设置 TailAI Hub 服务器地址");
            openTsBtn.setVisibility(View.VISIBLE);
            return;
        }
        if (probing || workspaceLoaded) return;
        probing = true;
        final String target = serverUrl;
        if (manual) guardSubtitle.setText("正在检查服务器连接…");
        ioPool.execute(() -> {
            boolean healthy = checkEndpoint(target, 2200);
            mainHandler.post(() -> {
                probing = false;
                if (!target.equals(serverUrl)) {
                    probeAndConnect(true);
                    return;
                }
                if (workspaceLoaded || isDestroyed()) return;
                if (healthy) {
                    webView.loadUrl(target);
                } else {
                    openTsBtn.setVisibility(View.VISIBLE);
                    guardSubtitle.setText("无法连接服务器，请检查 Tailscale 和服务器地址");
                }
            });
        });
    }

    private void launchTailscaleApp() {
        try {
            PackageManager pm = getPackageManager();
            Intent launch = pm.getLaunchIntentForPackage(TAILSCALE_PKG);
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(launch);
                return;
            }
        } catch (Exception ignored) {}
        openExternalBrowser("https://tailscale.com/download/android");
    }

    private void openExternalBrowser(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) {}
    }

    private int themeBackground(String theme) {
        return Color.parseColor("light".equals(theme) ? "#F9F9FB" : "#090A0F");
    }

    private void applySystemBarColors(final String theme) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                boolean isLight = "light".equalsIgnoreCase(theme);
                int bg = themeBackground(theme);
                if (webView != null) webView.setBackgroundColor(bg);
                if (rootFrame != null) rootFrame.setBackgroundColor(bg);
                Window w = getWindow();
                w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                w.setStatusBarColor(bg);
                w.setNavigationBarColor(bg);
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsetsController ic = w.getInsetsController();
                    if (ic != null) {
                        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        ic.setSystemBarsAppearance(isLight ? mask : 0, mask);
                    }
                } else {
                    int flags = w.getDecorView().getSystemUiVisibility();
                    if (isLight) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    } else {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    }
                    w.getDecorView().setSystemUiVisibility(flags);
                }
            }
        });
    }

    private void handleSmartBack() {
        if (!workspaceLoaded) {
            moveTaskToBack(true);
            return;
        }
        webView.evaluateJavascript(
                "(function(){ return Boolean(window.__tailaiHandleBack && window.__tailaiHandleBack()); })()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            moveTaskToBack(true);
                        }
                    }
                }
        );
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleSmartBack();
    }

    @Override
    protected void onResume() {
        super.onResume();
        activityResumed = true;
        if (!workspaceLoaded) {
            mainHandler.removeCallbacks(autoProbeTick);
            mainHandler.post(autoProbeTick);
        }
    }

    @Override
    protected void onPause() {
        activityResumed = false;
        mainHandler.removeCallbacks(autoProbeTick);
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ) {
            if (filePathCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    public class NativeBridge {
        @JavascriptInterface
        public void configureServer() {
            mainHandler.post(() -> {
                if (isServerOrigin(webView.getUrl())) showServerSettings();
            });
        }

        @JavascriptInterface
        public void setTheme(String theme) {
            getSharedPreferences("appearance", MODE_PRIVATE).edit().putString("theme", "dark".equals(theme) ? "dark" : "light").apply();
            applySystemBarColors(theme);
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean keep) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (keep) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                }
            });
        }

        @JavascriptInterface
        public void hapticTick() {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    rootFrame.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                }
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            openExternalBrowser(url);
        }

        @JavascriptInterface
        public void openTailscale() {
            launchTailscaleApp();
        }
    }
}
