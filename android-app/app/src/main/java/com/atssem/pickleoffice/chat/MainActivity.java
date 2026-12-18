package com.atssem.pickleoffice.chat;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 모두의 오피스 — 전용 모바일 챗방(chat.html)을 띄우는 가벼운 WebView 앱.
 *
 * · 다른 앱에서 링크를 [공유]하면(ACTION_SEND text/plain) 받은 글에서 http(s) URL 을 뽑아
 *   - 앱이 처음 열릴 때: chat.html?shareUrl=<인코딩한 링크> 로드
 *   - 이미 열려 있을 때(launchMode singleTask → onNewIntent): window.onOfficeShare(url, text) 호출
 * · 로그인 유지: 쿠키·DOM Storage·서드파티 쿠키 허용, UA 에서 '; wv' 제거(Google OAuth 차단 방지)
 * · 사진·파일 첨부(onShowFileChooser), 외부 링크는 기본 브라우저로 열기
 */
public class MainActivity extends Activity {

    private static final String CHAT_URL = "https://atssem.github.io/pickle-office/chat.html";
    private static final String HOME_HOST = "atssem.github.io";
    private static final String CHAT_PATH_PREFIX = "/pickle-office/chat.html";
    private static final int REQUEST_FILE_CHOOSER = 1001;
    private static final int BG_COLOR = 0xFF0B1220;
    private static final Pattern URL_PATTERN = Pattern.compile("https?://\\S+", Pattern.CASE_INSENSITIVE);

    private FrameLayout rootView;
    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private boolean pageLoaded = false;
    private String pendingShareUrl = null;
    private String pendingShareText = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setupStatusBar();
        setupWebView();

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            pageLoaded = false;
            return;
        }

        String sharedText = shareExtraText(getIntent());
        String sharedUrl = extractUrl(sharedText);
        if (sharedUrl != null) {
            // 앱이 처음 열릴 때는 쿼리 파라미터로 링크를 넘긴다(chat.html 이 읽어서 처리).
            webView.loadUrl(buildShareUrl(sharedUrl));
        } else {
            webView.loadUrl(CHAT_URL);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);

        String sharedText = shareExtraText(intent);
        String sharedUrl = extractUrl(sharedText);
        if (sharedUrl == null || webView == null) return;

        String current = webView.getUrl();
        if (pageLoaded && current != null && current.contains(CHAT_PATH_PREFIX)) {
            // 이미 챗방이 열려 있으면 페이지 안의 전역 핸들러를 바로 부른다.
            dispatchShareToPage(sharedUrl, sharedText);
        } else {
            pendingShareUrl = sharedUrl;
            pendingShareText = sharedText;
            if (pageLoaded) {
                // 챗방이 아닌 화면이면 챗방을 다시 열고 onPageFinished 에서 전달한다.
                webView.loadUrl(CHAT_URL);
            }
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null && isFinishing()) {
            if (rootView != null) rootView.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQUEST_FILE_CHOOSER) {
            if (fileChooserCallback == null) {
                super.onActivityResult(requestCode, resultCode, data);
                return;
            }
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clipData = data.getClipData();
                if (clipData != null && clipData.getItemCount() > 0) {
                    results = new Uri[clipData.getItemCount()];
                    for (int i = 0; i < clipData.getItemCount(); i++) {
                        results[i] = clipData.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{ data.getData() };
                }
            }
            fileChooserCallback.onReceiveValue(results);
            fileChooserCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* ------------------------------------------------------------------ */

    private void setupStatusBar() {
        Window window = getWindow();
        window.setStatusBarColor(BG_COLOR);
        window.setNavigationBarColor(BG_COLOR);
        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) {
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        rootView = new FrameLayout(this);
        rootView.setBackgroundColor(BG_COLOR);
        rootView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rootView.addView(webView);
        setContentView(rootView);

        // targetSdk 35(Android 15)의 edge-to-edge 에서도 상태바·내비게이션바·키보드에 내용이 가리지 않게 여백 확보
        rootView.setOnApplyWindowInsetsListener((v, insets) -> {
            int left, top, right, bottom;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                left = bars.left;
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
            } else {
                left = insets.getSystemWindowInsetLeft();
                top = insets.getSystemWindowInsetTop();
                right = insets.getSystemWindowInsetRight();
                bottom = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(left, top, right, bottom);
            return insets;
        });
        rootView.requestApplyInsets();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        // WebView 기본 UA 에 있는 '; wv' 는 Google OAuth 에서 disallowed_useragent 로 막힌다 → 제거
        String ua = settings.getUserAgentString();
        if (ua != null && ua.contains("; wv")) {
            settings.setUserAgentString(ua.replace("; wv", ""));
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                if (pendingShareUrl != null) {
                    String urlToShare = pendingShareUrl;
                    String textToShare = pendingShareText;
                    pendingShareUrl = null;
                    pendingShareText = null;
                    dispatchShareToPage(urlToShare, textToShare == null ? "" : textToShare);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = callback;
                Intent intent;
                try {
                    intent = params.createIntent();
                } catch (Exception e) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                try {
                    startActivityForResult(intent, REQUEST_FILE_CHOOSER);
                } catch (ActivityNotFoundException e) {
                    fileChooserCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    /** WebView 안에서 열지, 기본 브라우저로 보낼지 결정한다. true = 외부 처리함. */
    private boolean handleNavigation(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (isInternalNavigation(uri, host)) return false;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "링크를 열 수 없어요", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    /** 챗방 자체와 Google/Firebase 인증 경로만 WebView 안에서 연다. */
    private static boolean isInternalNavigation(Uri uri, String host) {
        if (HOME_HOST.equals(host)) {
            String path = uri.getPath() == null ? "" : uri.getPath();
            return path.startsWith(CHAT_PATH_PREFIX);
        }
        if ("accounts.google.com".equals(host) || "accounts.google.co.kr".equals(host)) return true;
        if ("firebaseapp.com".equals(host) || host.endsWith(".firebaseapp.com")) return true;
        return "apis.google.com".equals(host);
    }

    private void dispatchShareToPage(String url, String text) {
        if (webView == null) return;
        String js = "window.onOfficeShare && window.onOfficeShare("
                + JSONObject.quote(url) + "," + JSONObject.quote(text == null ? "" : text) + ")";
        webView.evaluateJavascript(js, null);
    }

    private static String buildShareUrl(String url) {
        try {
            return CHAT_URL + "?shareUrl=" + URLEncoder.encode(url, "UTF-8");
        } catch (Exception e) {
            return CHAT_URL;
        }
    }

    /** ACTION_SEND(text/plain) 인텐트에서 공유된 글을 꺼낸다. 공유 인텐트가 아니면 null. */
    private static String shareExtraText(Intent intent) {
        if (intent == null) return null;
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return null;
        String type = intent.getType();
        if (type != null && !type.startsWith("text/")) return null;
        CharSequence extra = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (extra == null) return null;
        String text = extra.toString().trim();
        return text.isEmpty() ? null : text;
    }

    /** 공유 글 안의 첫 http(s) URL 을 뽑고 끝에 붙은 문장부호를 떼어 낸다. */
    private static String extractUrl(String text) {
        if (text == null) return null;
        Matcher matcher = URL_PATTERN.matcher(text);
        if (!matcher.find()) return null;
        String url = matcher.group();
        while (!url.isEmpty() && ").,;!?'\"".indexOf(url.charAt(url.length() - 1)) >= 0) {
            url = url.substring(0, url.length() - 1);
        }
        return url.isEmpty() ? null : url;
    }
}
