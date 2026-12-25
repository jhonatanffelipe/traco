package br.com.jhonatan.traco;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * O que a tela pede ao aparelho: arquivos e Git. Cada pedido tem um nome e textos; a resposta é um texto,
 * com os campos separados por \0. Não depende do Android, para poder ser testado no computador.
 */
final class Motor {

    /** Falha já escrita para a pessoa ler. */
    static final class Falha extends Exception {
        Falha(String m) { super(m); }
    }

    private static final long MAIOR = 5L * 1024 * 1024;
    private static final int LIMITE_LISTA = 20000;

    private final String git;
    private final Map<String, String> ambiente;

    Motor(String git, Map<String, String> ambiente) {
        this.git = git;
        this.ambiente = ambiente;
    }

    String pedir(String oque, String... a) throws Falha {
        try {
            switch (oque) {
                case "git": return git(a);
                case "blob": return blob(a);
                case "listar": return listar(new File(a[0]));
                case "ler": return ler(new File(a[0]));
                case "lerVarios": return lerVarios(a);
                case "gravar": return gravar(new File(a[0]), a[1], Long.parseLong(a[2]), a[3]);
                case "datas": return datas(a);
                case "projetos": return projetos(new File(a[0]));
                case "andar": return andar(new File(a[0]));
                case "criar": return criar(new File(a[0]), a[1].equals("pasta"));
                case "renomear": return renomear(new File(a[0]), new File(a[1]));
                case "apagar": return apagar(new File(a[0]));
                default: throw new Falha("Pedido desconhecido: " + oque);
            }
        } catch (IOException e) {
            throw new Falha(e.getMessage() == null ? "Falha ao acessar o arquivo." : e.getMessage());
        }
    }

    // ── Git ────────────────────────────────────────────────────────────

    private static final class Saida { int codigo; byte[] out, err; }

    private Saida rodar(String[] a) throws IOException, Falha {
        List<String> cmd = new ArrayList<String>();
        cmd.add(git);
        cmd.addAll(Arrays.asList(a).subList(1, a.length));
        ProcessBuilder b = new ProcessBuilder(cmd).directory(new File(a[0]));
        Map<String, String> e = b.environment();
        for (String k : new ArrayList<String>(e.keySet())) if (k.startsWith("GIT_")) e.remove(k);
        e.putAll(ambiente);
        e.put("LC_ALL", "C");
        e.put("GIT_TERMINAL_PROMPT", "0");
        e.put("GIT_EDITOR", "true");
        e.put("GIT_PAGER", "cat");
        e.put("GIT_CONFIG_NOSYSTEM", "1");
        e.put("GIT_OPTIONAL_LOCKS", "0"); // consultar não atrapalha uma sincronização do Laço
        // Vale só para este processo: nada fica gravado no repositório. Um repositório também não
        // consegue mandar o app rodar programas (hooks, fsmonitor, diff externo).
        String[] k = {"safe.directory", "*", "core.hooksPath", "/dev/null", "core.fsmonitor", "false", "core.quotePath", "false",
            "core.fileMode", "false", "commit.gpgSign", "false", "log.showSignature", "false", "gc.auto", "0", "maintenance.auto", "false", "color.ui", "false"};
        for (int i = 0; i < k.length; i += 2) {
            e.put("GIT_CONFIG_KEY_" + i / 2, k[i]);
            e.put("GIT_CONFIG_VALUE_" + i / 2, k[i + 1]);
        }
        e.put("GIT_CONFIG_COUNT", String.valueOf(k.length / 2));
        final Process p = b.start();
        p.getOutputStream().close();
        final byte[][] err = new byte[1][];
        Thread t = new Thread("git-err") {
            @Override public void run() { try { err[0] = tudo(p.getErrorStream()); } catch (IOException ignored) { } }
        };
        t.start();
        try {
            Saida s = new Saida();
            s.out = tudo(p.getInputStream());
            if (!p.waitFor(120, TimeUnit.SECONDS)) { p.destroy(); throw new Falha("O Git demorou demais para responder."); }
            t.join(5000);
            s.codigo = p.exitValue();
            s.err = err[0] == null ? new byte[0] : err[0];
            return s;
        } catch (InterruptedException x) {
            p.destroy();
            Thread.currentThread().interrupt();
            throw new Falha("Cancelado");
        }
    }

    /** código \0 tamanho da saída \0 saída + erros */
    private String git(String[] a) throws IOException, Falha {
        Saida s = rodar(a);
        String o = linhas(s.out);
        return s.codigo + "\0" + o.length() + "\0" + o + linhas(s.err);
    }

    /** Conteúdo de um arquivo em uma versão; vazio quando ele não existia nela. */
    private String blob(String[] a) throws IOException, Falha {
        Saida s = rodar(new String[]{a[0], "show", a[1]});
        return s.codigo != 0 ? "nada\0" : s.out.length > MAIOR ? "grande\0" : texto(s.out);
    }

    // ── textos ─────────────────────────────────────────────────────────

    private static final Charset ANTIGO = Charset.forName("windows-1252");

    private static String estrito(byte[] b, Charset c) {
        try {
            return c.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
        } catch (CharacterCodingException e) {
            return null;
        }
    }

    /** codificação \0 conteúdo. O nome da codificação volta em gravar, para o arquivo continuar como era. */
    static String texto(byte[] b) {
        int n = b.length;
        if (n >= 2 && (b[0] == (byte) 0xff && b[1] == (byte) 0xfe || b[0] == (byte) 0xfe && b[1] == (byte) 0xff)) {
            String c = b[0] == (byte) 0xff ? "UTF-16LE" : "UTF-16BE", s = estrito(Arrays.copyOfRange(b, 2, n), Charset.forName(c));
            return s == null ? "binario\0" : c + "\0" + s;
        }
        for (int i = 0; i < Math.min(n, 8000); i++) if (b[i] == 0) return "binario\0";
        boolean bom = n >= 3 && b[0] == (byte) 0xef && b[1] == (byte) 0xbb && b[2] == (byte) 0xbf;
        String s = estrito(bom ? Arrays.copyOfRange(b, 3, n) : b, StandardCharsets.UTF_8);
        if (s != null) return (bom ? "UTF-8-BOM" : "UTF-8") + "\0" + s;
        s = estrito(b, ANTIGO);
        if (s != null && Arrays.equals(s.getBytes(ANTIGO), b)) return "windows-1252\0" + s;
        return "ISO-8859-1\0" + new String(b, StandardCharsets.ISO_8859_1);
    }

    /** Saída do Git: UTF-8, com as linhas de arquivos antigos lidas à parte. */
    static String linhas(byte[] b) {
        String s = estrito(b, StandardCharsets.UTF_8);
        if (s != null) return s;
        StringBuilder r = new StringBuilder(b.length);
        for (int i = 0; i < b.length; ) {
            int f = i;
            while (f < b.length && b[f] != '\n') f++;
            if (f < b.length) f++;
            byte[] l = Arrays.copyOfRange(b, i, f);
            s = estrito(l, StandardCharsets.UTF_8);
            r.append(s != null ? s : new String(l, ANTIGO));
            i = f;
        }
        return r.toString();
    }

    private static byte[] codificar(String s, String c) throws Falha {
        try {
            byte[] bom = c.equals("UTF-8-BOM") ? new byte[]{(byte) 0xef, (byte) 0xbb, (byte) 0xbf}
                : c.equals("UTF-16LE") ? new byte[]{(byte) 0xff, (byte) 0xfe} : c.equals("UTF-16BE") ? new byte[]{(byte) 0xfe, (byte) 0xff} : new byte[0];
            ByteBuffer d = Charset.forName(c.equals("UTF-8-BOM") ? "UTF-8" : c).newEncoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(s));
            byte[] r = new byte[bom.length + d.remaining()];
            System.arraycopy(bom, 0, r, 0, bom.length);
            d.get(r, bom.length, d.remaining());
            return r;
        } catch (CharacterCodingException e) {
            throw new Falha("Este arquivo usa a codificação " + c + ", que não tem um dos caracteres digitados. Nada foi gravado.");
        }
    }

    // ── arquivos ───────────────────────────────────────────────────────

    static byte[] tudo(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return o.toByteArray();
        } finally {
            in.close();
        }
    }

    private static String listar(File d) throws Falha {
        File[] l = d.listFiles();
        if (l == null) throw new Falha("Não consegui abrir a pasta " + d.getName() + ".");
        StringBuilder r = new StringBuilder();
        for (File f : l) r.append(f.isDirectory() ? 'd' : 'f').append(f.getName()).append('\0');
        return r.toString();
    }

    /** data \0 tamanho \0 codificação \0 conteúdo */
    private static String ler(File f) throws IOException, Falha {
        if (!f.isFile()) throw new Falha("O arquivo " + f.getName() + " não existe mais.");
        String cab = f.lastModified() + "\0" + f.length() + "\0";
        if (f.length() > MAIOR) return cab + "grande\0";
        return cab + texto(tudo(new FileInputStream(f)));
    }

    /** Vários de uma vez, para o editor conhecer o projeto: caminho \0 tamanho \0 conteúdo, em sequência. */
    private static String lerVarios(String[] a) throws IOException {
        StringBuilder r = new StringBuilder();
        for (int i = 1; i < a.length; i++) {
            File f = new File(a[0], a[i]);
            if (!f.isFile() || f.length() > 300000) continue;
            String t = texto(tudo(new FileInputStream(f)));
            if (t.startsWith("binario")) continue;
            t = t.substring(t.indexOf('\0') + 1);
            r.append(a[i]).append('\0').append(t.length()).append('\0').append(t);
        }
        return r.toString();
    }

    /** Só grava se o arquivo ainda é o que foi lido (esperada = 0 grava de qualquer jeito). */
    private static synchronized String gravar(File f, String codificacao, long esperada, String s) throws IOException, Falha {
        if (esperada != 0 && f.exists() && f.lastModified() != esperada) throw new Falha("MUDOU");
        byte[] b = codificar(s, codificacao);
        FileOutputStream o = new FileOutputStream(f);
        try {
            o.write(b);
            o.getFD().sync();
        } finally {
            o.close();
        }
        return String.valueOf(f.lastModified());
    }

    private static String datas(String[] a) {
        StringBuilder r = new StringBuilder();
        for (String p : a) r.append(new File(p).lastModified()).append('\0');
        return r.toString();
    }

    private static final Comparator<File> NOME = new Comparator<File>() {
        @Override public int compare(File a, File b) { return a.getName().compareToIgnoreCase(b.getName()); }
    };

    /** Repositórios Git até quatro pastas abaixo da raiz. */
    private static String projetos(File raiz) {
        StringBuilder r = new StringBuilder();
        List<File> agora = Collections.singletonList(raiz);
        for (int nivel = 0; nivel < 5 && !agora.isEmpty(); nivel++) {
            List<File> depois = new ArrayList<File>();
            for (File d : agora) {
                if (new File(d, ".git").exists()) { r.append(d.getPath()).append('\0'); continue; }
                File[] l = d.listFiles();
                if (l == null) continue;
                Arrays.sort(l, NOME);
                for (File f : l) {
                    String n = f.getName();
                    if (f.isDirectory() && !n.startsWith(".") && !n.equals("node_modules") && !(nivel == 0 && n.equals("Android"))) depois.add(f);
                }
            }
            agora = depois;
        }
        return r.toString();
    }

    /** Todos os arquivos de uma pasta sem Git. */
    private static String andar(File raiz) {
        StringBuilder r = new StringBuilder();
        int base = raiz.getPath().length() + 1, n = 0;
        List<File> fila = new ArrayList<File>();
        fila.add(raiz);
        for (int i = 0; i < fila.size() && n < LIMITE_LISTA; i++) {
            File[] l = fila.get(i).listFiles();
            if (l == null) continue;
            for (File f : l) {
                if (f.isDirectory()) {
                    if (!f.getName().equals(".git") && !f.getName().equals("node_modules")) fila.add(f);
                } else if (n++ < LIMITE_LISTA) r.append(f.getPath().substring(base)).append('\0');
            }
        }
        return r.toString();
    }

    private static String criar(File f, boolean pasta) throws IOException, Falha {
        if (f.exists()) throw new Falha("Já existe " + f.getName() + " nesta pasta.");
        if (pasta ? !f.mkdirs() : !((f.getParentFile().isDirectory() || f.getParentFile().mkdirs()) && f.createNewFile())) throw new Falha("Não consegui criar " + f.getName() + ".");
        return "";
    }

    private static String renomear(File de, File para) throws Falha {
        if (para.exists() && !de.getPath().equalsIgnoreCase(para.getPath())) throw new Falha("Já existe " + para.getName() + " nesta pasta.");
        if (!de.renameTo(para)) throw new Falha("Não consegui renomear " + de.getName() + ".");
        return "";
    }

    private static String apagar(File f) throws Falha {
        // Um link é apagado sem entrar no destino dele.
        if (f.isDirectory() && !java.nio.file.Files.isSymbolicLink(f.toPath())) {
            File[] l = f.listFiles();
            if (l != null) for (File x : l) apagar(x);
        }
        if (!f.delete()) throw new Falha("Não consegui apagar " + f.getName() + ".");
        return "";
    }

    static Map<String, String> ambiente(String... kv) {
        Map<String, String> m = new LinkedHashMap<String, String>();
        for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
        return m;
    }
}
