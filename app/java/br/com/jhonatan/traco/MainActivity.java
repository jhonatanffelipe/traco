package br.com.jhonatan.traco;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.system.Os;
import android.text.InputType;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A casca: uma tela com a interface (assets/web), a ponte com o Motor e o que só o Android faz. */
public final class MainActivity extends Activity {
    private static final String CASA = "https://localhost/";
    private static final int PEDE_PASTA = 1, PEDE_ARQUIVOS = 2;

    private final ExecutorService fila = Executors.newFixedThreadPool(4);
    private SharedPreferences prefs;
    private Motor motor;
    private Tela web;
    private volatile boolean codigo, pronto;
    private String pastaPendente;

    /** No editor de código, pede ao teclado que não corrija nem sugira. */
    private final class Tela extends WebView {
        Tela(Context c) { super(c); }
        @Override public InputConnection onCreateInputConnection(EditorInfo e) {
            InputConnection i = super.onCreateInputConnection(e);
            if (codigo) e.inputType = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD | InputType.TYPE_TEXT_FLAG_MULTI_LINE;
            e.imeOptions |= EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN;
            return i;
        }
    }

    // ── ciclo de vida ──────────────────────────────────────────────────

    @Override
    protected void onCreate(Bundle b) {
        prefs = getSharedPreferences("traco", MODE_PRIVATE);
        super.onCreate(b);
        try {
            File f = getFilesDir(), bin = new File(f, "bin");
            bin.mkdirs();
            ligar(getApplicationInfo().nativeLibraryDir + "/libgit.so", new File(bin, "git"));
            motor = new Motor(new File(bin, "git").getPath(), Motor.ambiente("GIT_EXEC_PATH", bin.getPath(), "PATH", bin + ":/system/bin", "HOME", f.getPath(),
                "XDG_CONFIG_HOME", f.getPath(), "TMPDIR", getCacheDir().getPath()));
        } catch (Exception e) {
            avisar("O Traço não conseguiu preparar o Git", String.valueOf(e.getMessage()));
            return;
        }
        guardarPasta(getIntent());
        barras(prefs.getString("barra", "#21222c"), prefs.getBoolean("claro", false));
        android.content.pm.PackageInfo w = Build.VERSION.SDK_INT >= 26 ? WebView.getCurrentWebViewPackage() : null;
        int v = 0;
        try { if (w != null) v = Integer.parseInt(w.versionName.split("\\.")[0]); } catch (RuntimeException ignored) { }
        if (v > 0 && v < 90) avisar("Atualize o Android System WebView", "A versão deste tablet (" + v + ") é antiga demais para o editor. Atualize o Android System WebView na Play Store e abra o Traço de novo.");
        montar();
    }

    private void montar() {
        pronto = false;
        web = new Tela(this);
        web.setBackgroundColor(Color.parseColor(prefs.getString("barra", "#21222c")));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        web.addJavascriptInterface(new Ponte(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return servir(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().equals(CASA); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // O Android tirou a memória da tela; os arquivos já foram salvos ao sair dela.
                v.destroy();
                montar();
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(CASA);
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); guardarPasta(i); entregarPasta(); }

    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); if (pronto) js("window.__acordar&&window.__acordar()"); }

    @Override protected void onDestroy() { fila.shutdown(); if (web != null) web.destroy(); super.onDestroy(); }

    @Override
    public void onBackPressed() {
        if (web == null || !pronto) { super.onBackPressed(); return; }
        web.evaluateJavascript("!!(window.__voltar&&window.__voltar())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String r) { if (!"true".equals(r)) moveTaskToBack(true); }
        });
    }

    private void js(final String s) {
        runOnUiThread(new Runnable() { @Override public void run() { if (web != null && !isDestroyed()) web.evaluateJavascript(s, null); } });
    }

    private void avisar(String t, String s) { new AlertDialog.Builder(this).setTitle(t).setMessage(s).setPositiveButton("Entendi", null).show(); }

    private static void ligar(String alvo, File link) throws Exception {
        try {
            if (alvo.equals(Os.readlink(link.getPath()))) return;
        } catch (android.system.ErrnoException ignored) { }
        link.delete();
        Os.symlink(alvo, link.getPath());
    }

    /** Outro app (o Laço, por exemplo) pode mandar abrir uma pasta com o texto extra "pasta". */
    private void guardarPasta(Intent i) {
        String p = i == null ? null : i.getStringExtra("pasta");
        if (p != null && new File(p).isDirectory()) pastaPendente = p;
    }

    private void entregarPasta() {
        if (!pronto || pastaPendente == null) return;
        js("window.__pasta(" + JSONObject.quote(pastaPendente) + ")");
        pastaPendente = null;
    }

    // ── arquivos da interface ──────────────────────────────────────────

    private static String tipo(String n) {
        String e = n.substring(n.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        switch (e) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "ttf": return "font/ttf";
            case "svg": return "image/svg+xml";
            case "jpg": case "jpeg": return "image/jpeg";
            case "ico": return "image/x-icon";
            case "png": case "gif": case "webp": case "bmp": case "avif": return "image/" + e;
            default: return null;
        }
    }

    /** Nada vem da rede: ou é um arquivo do app, ou uma imagem do projeto, ou não existe. */
    private WebResourceResponse servir(Uri u) {
        try {
            if ("https".equals(u.getScheme()) && "localhost".equals(u.getHost())) {
                String p = u.getPath();
                InputStream in = null;
                String t = null;
                if ("/disco".equals(p)) {
                    String c = u.getQueryParameter("p");
                    t = tipo(c);
                    if (t != null && t.startsWith("image/")) in = new FileInputStream(c);
                } else {
                    String c = p == null || p.equals("/") ? "index.html" : p.substring(1);
                    t = tipo(c);
                    if (t != null && !c.contains("..")) in = getAssets().open("web/" + c);
                }
                if (in != null) return new WebResourceResponse(t, t.startsWith("text/") ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), in);
            }
        } catch (IOException ignored) { }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Nao encontrado", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    // ── ponte ──────────────────────────────────────────────────────────

    private final class Ponte {
        @JavascriptInterface
        public void pedir(final int id, final String oque, final String[] a) {
            fila.execute(new Runnable() { @Override public void run() {
                boolean ok = true;
                String r;
                try {
                    r = motor.pedir(oque, a);
                } catch (Motor.Falha e) {
                    ok = false;
                    r = e.getMessage();
                } catch (Throwable e) {
                    ok = false;
                    r = e instanceof OutOfMemoryError ? "Faltou memória para abrir isto." : String.valueOf(e);
                }
                js("window.__resposta(" + id + "," + ok + "," + JSONObject.quote(r) + ")");
            } });
        }

        @JavascriptInterface
        public String fazer(String oque, final String[] a) {
            switch (oque) {
                case "lembrar": return prefs.getString("web:" + a[0], "");
                case "guardar": prefs.edit().putString("web:" + a[0], a[1]).apply(); return "";
                case "armazenamento": return Environment.getExternalStorageDirectory().getPath();
                case "permissao": return temArquivos() ? "ok" : "";
                case "pedirPermissao": pedirArquivos(); return "";
                case "laco": {
                    Intent i = getPackageManager().getLaunchIntentForPackage("br.com.jhonatan.laco");
                    if (i == null) return "";
                    startActivity(i);
                    return "ok";
                }
                case "copiar": naTela(new Runnable() { @Override public void run() {
                    ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("código", a[0]));
                } }); return "";
                case "abrir": if (a[0].startsWith("https://") || a[0].startsWith("http://")) try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(a[0])));
                } catch (ActivityNotFoundException ignored) { } return "";
                case "pasta": naTela(new Runnable() { @Override public void run() { pedirPasta(); } }); return "";
                case "barras":
                    prefs.edit().putString("barra", a[0]).putBoolean("claro", a[1].equals("1")).apply();
                    naTela(new Runnable() { @Override public void run() { barras(a[0], a[1].equals("1")); } });
                    return "";
                case "teclado": {
                    boolean c = a[0].equals("1");
                    if (c == codigo) return "";
                    codigo = c;
                    naTela(new Runnable() { @Override public void run() { ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).restartInput(web); } });
                    return "";
                }
                case "pronto": naTela(new Runnable() { @Override public void run() { pronto = true; entregarPasta(); } }); return "";
                default: return "";
            }
        }
    }

    private void naTela(Runnable r) { runOnUiThread(r); }

    private void barras(String cor, boolean claro) {
        int c = Color.parseColor(cor);
        getWindow().setStatusBarColor(c);
        getWindow().setNavigationBarColor(c);
        getWindow().getDecorView().setSystemUiVisibility(claro ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
        if (web != null) web.setBackgroundColor(c);
    }

    // ── permissão e pasta ──────────────────────────────────────────────

    private boolean temArquivos() { return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED; }

    private void pedirArquivos() { requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, PEDE_ARQUIVOS); }

    @Override
    public void onRequestPermissionsResult(int q, String[] p, int[] r) {
        if (temArquivos()) js("window.__acordar&&window.__acordar()");
        else avisar("Falta a permissão", "Sem acesso aos arquivos, o Traço não consegue abrir seus projetos. Libere em Configurações > Apps > Traço > Permissões.");
    }

    private void pedirPasta() {
        if (!temArquivos()) { pedirArquivos(); return; }
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:"));
        i.putExtra("android.content.extra.SHOW_ADVANCED", true);
        try {
            startActivityForResult(i, PEDE_PASTA);
        } catch (ActivityNotFoundException e) {
            avisar("Seletor não encontrado", "Este aparelho não tem o seletor de pastas do Android.");
        }
    }

    @Override
    protected void onActivityResult(int q, int r, Intent d) {
        if (q != PEDE_PASTA || r != RESULT_OK || d == null || d.getData() == null) return;
        String p = caminho(DocumentsContract.getTreeDocumentId(d.getData()), d.getData().getAuthority());
        if (p == null || !new File(p).isDirectory()) { avisar("Escolha outra pasta", "O Traço abre pastas do armazenamento interno do tablet. Cartão de memória e nuvem não servem."); return; }
        pastaPendente = p;
        entregarPasta();
    }

    /** "primary:www/apps" vira /storage/emulated/0/www/apps. */
    static String caminho(String id, String autoridade) {
        String base = "/storage/emulated/0";
        if (id != null && "com.android.providers.downloads.documents".equals(autoridade))
            return id.startsWith("raw:" + base) ? id.substring(4) : id.equals("downloads") ? base + "/Download" : null;
        if (!"com.android.externalstorage.documents".equals(autoridade) || id == null) return null;
        if (id.startsWith("home:")) return (base + "/Documents/" + id.substring(5)).replaceAll("/+$", "");
        if (!id.startsWith("primary:")) return null;
        String r = id.substring(8);
        return r.isEmpty() ? base : base + "/" + r;
    }
}
