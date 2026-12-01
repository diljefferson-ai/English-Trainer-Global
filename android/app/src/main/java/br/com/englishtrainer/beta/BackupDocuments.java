package br.com.englishtrainer.beta;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

final class BackupDocuments {
    private static final int OPEN_BACKUP = 74;
    private static final int SAVE_BACKUP = 75;
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final List<String> EXPORT_NAMES = Arrays.asList(
        "fluentpath-backup.json", "fluentpath-copia-anterior.json", "fluentpath-dados-originais.json"
    );

    private final Activity activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private JavaScriptReplyProxy pending;
    private int request;
    private byte[] export;

    BackupDocuments(Activity activity, WebView web, String origin) {
        this.activity = activity;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;

        WebViewCompat.addWebMessageListener(web, "FluentPathBackup",
            java.util.Collections.singleton(origin), (view, message, sender, mainFrame, reply) -> {
                if (!mainFrame || !origin.equals(sender.toString())) return;
                String data = message.getData();
                activity.runOnUiThread(() -> selectDocument(data, reply));
            });
    }

    private void selectDocument(String data, JavaScriptReplyProxy reply) {
        if (pending != null) {
            send(reply, "busy", null);
            return;
        }

        try {
            JSONObject command = new JSONObject(data);
            String action = command.getString("action");
            Intent intent;
            if ("import".equals(action)) {
                request = OPEN_BACKUP;
                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES,
                    new String[]{"application/json", "text/plain", "application/octet-stream"});
            } else if ("export".equals(action)) {
                String filename = command.getString("filename");
                byte[] raw = command.getString("raw").getBytes(StandardCharsets.UTF_8);
                if (!EXPORT_NAMES.contains(filename) || raw.length > MAX_BYTES) {
                    send(reply, raw.length > MAX_BYTES ? "tooLarge" : "error", null);
                    return;
                }
                request = SAVE_BACKUP;
                export = raw;
                intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, filename);
            } else {
                send(reply, "error", null);
                return;
            }
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            pending = reply;
            activity.startActivityForResult(intent, request);
        } catch (JSONException | RuntimeException e) {
            pending = null;
            export = null;
            send(reply, "error", null);
        }
    }

    boolean onResult(int code, int result, Intent intent) {
        if (code != OPEN_BACKUP && code != SAVE_BACKUP) return false;
        if (pending == null || request != code) return true;
        if (result != Activity.RESULT_OK) {
            finish("cancelled", null);
            return true;
        }
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !"content".equals(uri.getScheme())) {
            finish("error", null);
            return true;
        }

        byte[] bytes = export;
        export = null;
        worker.execute(() -> {
            try {
                if (code == SAVE_BACKUP) {
                    try (OutputStream out = activity.getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException("No document stream");
                        out.write(bytes);
                    }
                    complete("exported", null);
                } else {
                    complete("ready", read(uri));
                }
            } catch (LimitExceeded e) {
                complete("tooLarge", null);
            } catch (IOException | RuntimeException e) {
                complete("error", null);
            }
        });
        return true;
    }

    private String read(Uri uri) throws IOException {
        try (InputStream in = activity.getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("No document stream");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            for (int size; (size = in.read(block)) != -1; ) {
                if (size > MAX_BYTES - out.size()) throw new LimitExceeded();
                out.write(block, 0, size);
            }
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(out.toByteArray())).toString();
        }
    }

    private void complete(String status, String raw) {
        activity.runOnUiThread(() -> finish(status, raw));
    }

    private void finish(String status, String raw) {
        JavaScriptReplyProxy reply = pending;
        pending = null;
        export = null;
        if (reply != null) send(reply, status, raw);
    }

    private static void send(JavaScriptReplyProxy reply, String status, String raw) {
        try {
            JSONObject result = new JSONObject().put("status", status);
            if (raw != null) result.put("raw", raw);
            reply.postMessage(result.toString());
        } catch (JSONException | RuntimeException ignored) {
            // The WebView document may already have closed.
        }
    }

    void close() {
        pending = null;
        export = null;
        worker.shutdownNow();
    }

    private static final class LimitExceeded extends IOException {}
}
