package br.com.jhonatan.traco;

import com.sun.net.httpserver.HttpServer;

import java.io.File;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.Executors;

/** Só para testes no computador: serve a interface e usa o mesmo Motor do APK. */
public final class Servidor {
    public static void main(String[] a) throws Exception {
        final File web = new File(a[0]);
        final Motor m = new Motor(a[2], a.length > 3 ? Motor.ambiente("GIT_EXEC_PATH", a[3], "HOME", "/tmp") : Motor.ambiente("HOME", "/tmp"));
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", Integer.parseInt(a[1])), 0);
        s.setExecutor(Executors.newFixedThreadPool(8));
        s.createContext("/", x -> {
            byte[] r;
            int codigo = 200;
            String p = x.getRequestURI().getPath();
            try {
                if (p.equals("/ponte")) {
                    String[] c = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).split("\0", -1);
                    try { r = m.pedir(c[0], Arrays.copyOfRange(c, 1, c.length)).getBytes(StandardCharsets.UTF_8); }
                    catch (Motor.Falha e) { codigo = 400; r = e.getMessage().getBytes(StandardCharsets.UTF_8); }
                } else {
                    File f = p.equals("/disco") ? new File(URLDecoder.decode(x.getRequestURI().getRawQuery().substring(2), "UTF-8")) : new File(web, p.equals("/") ? "index.html" : p);
                    r = Files.readAllBytes(f.toPath());
                    String n = f.getName();
                    x.getResponseHeaders().add("Content-Type", n.endsWith(".html") ? "text/html; charset=utf-8" : n.endsWith(".js") ? "text/javascript; charset=utf-8" : n.endsWith(".css") ? "text/css; charset=utf-8" : n.endsWith(".svg") ? "image/svg+xml" : n.endsWith(".png") ? "image/png" : "application/octet-stream");
                }
            } catch (Exception e) { codigo = 404; r = String.valueOf(e).getBytes(); }
            x.sendResponseHeaders(codigo, r.length == 0 ? -1 : r.length);
            x.getResponseBody().write(r);
            x.close();
        });
        s.start();
    }
}
