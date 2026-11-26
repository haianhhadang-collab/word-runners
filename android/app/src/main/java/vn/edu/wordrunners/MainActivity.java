package vn.edu.wordrunners;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

/**
 * Vỏ Android cho Word Runners: WebView chạy game (assets/www),
 * cộng cầu nối nhận giọng nói (SpeechRecognizer) và đọc mẫu (TextToSpeech).
 */
public class MainActivity extends Activity {
    private static final int REQ_MIC = 7;

    private WebView web;
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean wantListening = false;
    private String lang = "en-US";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#EFE6D1"));
        w.setNavigationBarColor(Color.WHITE);
        w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#EFE6D1"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new SpeechBridge(), "AndroidSpeech");
        web.addJavascriptInterface(new TtsBridge(), "AndroidTTS");
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                tts.setLanguage(Locale.US);
                ttsReady = true;
            }
        });

        if (!hasMic()) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
    }

    private boolean hasMic() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private void js(String type, String payload) {
        final String code = "window.__speech && window.__speech(" + JSONObject.quote(type) + "," + JSONObject.quote(payload == null ? "" : payload) + ")";
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    // ---------- Nhận giọng nói ----------
    private void startListening() {
        if (!hasMic()) {
            js("error", "denied");
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("error", "unavailable");
            return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(listener);
        } else {
            recognizer.cancel();
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        recognizer.startListening(i);
    }

    private void stopListening() {
        if (recognizer != null) recognizer.cancel();
    }

    private String toJson(Bundle b) {
        JSONArray arr = new JSONArray();
        if (b != null) {
            ArrayList<String> list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (list != null) for (String t : list) if (t != null && !t.isEmpty()) arr.put(t);
        }
        return arr.toString();
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { js("ready", ""); }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onError(int error) {
            if (!wantListening || error == SpeechRecognizer.ERROR_CLIENT) return;
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) js("error", "denied");
            else js("error", String.valueOf(error));
        }
        @Override public void onResults(Bundle results) {
            if (wantListening) js("results", toJson(results));
        }
        @Override public void onPartialResults(Bundle partial) {
            if (wantListening) js("partial", toJson(partial));
        }
        @Override public void onEvent(int eventType, Bundle params) { }
    };

    public class SpeechBridge {
        @JavascriptInterface
        public void start(String language) {
            if (language != null && !language.isEmpty()) lang = language;
            wantListening = true;
            runOnUiThread(MainActivity.this::startListening);
        }

        @JavascriptInterface
        public void stop() {
            wantListening = false;
            runOnUiThread(MainActivity.this::stopListening);
        }

        @JavascriptInterface
        public boolean available() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
        }
    }

    // ---------- Đọc mẫu ----------
    public class TtsBridge {
        @JavascriptInterface
        public void speak(String text, String language, float rate) {
            if (!ttsReady || text == null) return;
            runOnUiThread(() -> {
                tts.setSpeechRate(rate > 0 ? rate : 0.85f);
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "wr");
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && wantListening) {
            startListening();
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__back ? window.__back() : false", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.__back && document.getElementById('scr-game').classList.contains('active') && window.__back(); window.__appPause && window.__appPause(true)", null);
        wantListening = false;
        stopListening();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.__appPause && window.__appPause(false)", null);
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) recognizer.destroy();
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }
}
