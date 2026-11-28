package ca.stanchen.aimuyu;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String GAME_PATH = "/game/";
    private static final String GAME_ORIGIN = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String FEEDBACK_URL = "https://github.com/stancsz/ai-muyu/issues";
    private static final int PAPER = 0xFFF5ECDB;

    private WebView game;
    private boolean resumed;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        WebView.setWebContentsDebuggingEnabled(
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(PAPER);
        game = new WebView(this);
        game.setBackgroundColor(PAPER);
        root.addView(game, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        applySystemInsets(root);
        setContentView(root);

        configureGame();
        game.loadUrl(GAME_ORIGIN + GAME_PATH + "index.html");
    }

    private void applySystemInsets(FrameLayout root) {
        if (Build.VERSION.SDK_INT < 30) return;
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        WindowInsetsController controller = getWindow().getInsetsController();
        if (controller != null) {
            int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            controller.setSystemBarsAppearance(lightBars, lightBars);
        }
    }

    private void configureGame() {
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        WebViewAssetLoader.AssetsPathHandler installed = new WebViewAssetLoader.AssetsPathHandler(this);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler(GAME_PATH, path -> installed.handle(path.isEmpty() ? "index.html" : path))
                .build();
        game.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse bundled = assets.shouldInterceptRequest(request.getUrl());
                if (bundled != null) return bundled;
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                boolean isGame = "https".equals(url.getScheme())
                        && WebViewAssetLoader.DEFAULT_DOMAIN.equals(url.getAuthority())
                        && (GAME_PATH.equals(url.getPath()) || (GAME_PATH + "index.html").equals(url.getPath()));
                if (isGame) return false;
                if (request.isForMainFrame() && request.hasGesture() && FEEDBACK_URL.equals(url.toString())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException ignored) {
                        Toast.makeText(MainActivity.this, "找不到可以打开反馈链接的浏览器",
                                Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        });

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(game, "MuyuAndroid", Collections.singleton(GAME_ORIGIN),
                    (view, message, sourceOrigin, mainFrame, reply) -> {
                        if (!mainFrame) return;
                        int keepScreenOn = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
                        if (resumed && "awake".equals(message.getData())) {
                            getWindow().addFlags(keepScreenOn);
                        } else {
                            getWindow().clearFlags(keepScreenOn);
                        }
                    });
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        game.onResume();
    }

    @Override
    protected void onPause() {
        resumed = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        game.evaluateJavascript("window.dispatchEvent(new Event('muyu:native-pause'));", null);
        game.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        ((ViewGroup) game.getParent()).removeView(game);
        game.destroy();
        super.onDestroy();
    }
}
