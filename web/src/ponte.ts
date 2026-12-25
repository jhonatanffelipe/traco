/** Conversa com o aparelho. No APK é o objeto Android; nos testes, um servidor local. */
declare global { interface Window { Android?: any; __resposta?: any; __voltar?: any; __acordar?: any; __pasta?: any } }

const espera = new Map<number, [(s: string) => void, (e: Error) => void]>();
let ultimo = 0;

window.__resposta = (id: number, ok: boolean, texto: string) => {
  const p = espera.get(id);
  espera.delete(id);
  if (p) ok ? p[0](texto) : p[1](new Error(texto));
};

export function pedir(oque: string, ...a: string[]): Promise<string> {
  if (window.Android) return new Promise((sim, nao) => {
    espera.set(++ultimo, [sim, nao]);
    window.Android.pedir(ultimo, oque, a);
  });
  return fetch('/ponte', { method: 'POST', body: [oque, ...a].join('\0') }).then(async r => {
    const t = await r.text();
    if (!r.ok) throw new Error(t);
    return t;
  });
}

/** Ações que só existem no aparelho (seletor de pasta, abrir o Laço, cores das barras). */
export const aparelho = (oque: string, ...a: string[]) => window.Android?.fazer(oque, a) ?? '';

export const partes = (s: string) => { const p = s.split('\0'); p.pop(); return p; };

export function lembrar(chave: string, valor?: any): any {
  const ler = window.Android ? window.Android.fazer('lembrar', [chave]) : localStorage.getItem(chave);
  if (valor === undefined) { try { return ler ? JSON.parse(ler) : null; } catch { return null; } }
  const s = JSON.stringify(valor);
  window.Android ? window.Android.fazer('guardar', [chave, s]) : localStorage.setItem(chave, s);
}

export const disco = (caminho: string) => '/disco?p=' + encodeURIComponent(caminho);
