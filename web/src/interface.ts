type Filho = Node | string | null | undefined | false;
export function h(tag: string, p: Record<string, any> = {}, ...filhos: (Filho | Filho[])[]): HTMLElement {
  const [nome, ...classes] = tag.split('.');
  const e = document.createElement(nome || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'texto') e.textContent = v;
    else if (k === 'classe') e.className += ' ' + v;
    else if (k === 'estilo') e.style.cssText = v;
    else if (k === 'valor') (e as any).value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f) e.append(f);
  return e;
}
export const icone = (n: string, classe = '') => h('span.codicon.codicon-' + n, { classe, 'aria-hidden': 'true' });
export const botao = (n: string, nome: string, acao: (e: MouseEvent) => void, classe = '') =>
  h('button.ib', { classe, title: nome, 'aria-label': nome, onclick: (e: MouseEvent) => { e.stopPropagation(); acao(e); } }, icone(n));

const quando = (s: number) => new Date(s * 1000);
export const dataCheia = (s: number) => quando(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export function haQuanto(s: number): string {
  const m = Math.floor((Date.now() / 1000 - s) / 60);
  const n = (q: number, um: string, varios: string) => 'há ' + q + ' ' + (q === 1 ? um : varios);
  if (m < 1) return 'agora';
  if (m < 60) return n(m, 'minuto', 'minutos');
  if (m < 1440) return n(Math.floor(m / 60), 'hora', 'horas');
  if (m < 2880) return 'ontem';
  if (m < 43200) return n(Math.floor(m / 1440), 'dia', 'dias');
  if (m < 525600) return n(Math.floor(m / 43200), 'mês', 'meses');
  return n(Math.floor(m / 525600), 'ano', 'anos');
}

let sumir = 0;
export function aviso(t: string, erro = false) {
  document.querySelector('.aviso')?.remove();
  const e = h('div.aviso', { classe: erro ? 'erro' : '', role: 'status', texto: t, onclick: () => e.remove() });
  document.body.append(e);
  clearTimeout(sumir);
  sumir = window.setTimeout(() => e.remove(), erro ? 7000 : 2600);
}

const abertas: (() => void)[] = [];
export const fecharJanela = () => { const f = abertas[abertas.length - 1]; if (f) f(); return !!f; };

/** Janela por cima da tela. Devolve a função que fecha. */
export function janela(conteudo: Filho[], classe = '', presa = false, aoFechar?: () => void) {
  const fundo = h('div.fundo', { onpointerdown: (e: Event) => { if (e.target === fundo && !presa) fechar(); } }, h('div.janela', { classe, role: 'dialog' }, conteudo));
  const fechar = () => { const i = abertas.indexOf(f); if (i >= 0) abertas.splice(i, 1); fundo.remove(); };
  const f = () => { if (!presa) { fechar(); aoFechar?.(); } };
  abertas.push(f);
  document.body.append(fundo);
  return fechar;
}

export function confirmar(titulo: string, texto: string, sim: string, perigo = false): Promise<boolean> {
  return new Promise(r => {
    const fim = (v: boolean) => { fechar(); r(v); };
    const fechar = janela([h('h2', { texto: titulo }), h('p', { texto }), h('div.acoes', {}, h('button.b', { onclick: () => fim(false) }, 'Cancelar'), h('button.b.cheio', { classe: perigo ? 'perigo' : '', onclick: () => fim(true) }, sim))], '', false, () => r(false));
  });
}

export function perguntar(titulo: string, campos: { dica: string; valor?: string }[], sim: string, texto = ''): Promise<string[] | null> {
  return new Promise(r => {
    const e = campos.map(c => h('input.campo', { placeholder: c.dica, valor: c.valor || '', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', onkeydown: (k: KeyboardEvent) => { if (k.key === 'Enter') ok(); } }) as HTMLInputElement);
    const ok = () => { const v = e.map(x => x.value.trim()); if (v.some(x => !x)) return; fechar(); r(v); };
    const fechar = janela([h('h2', { texto: titulo }), texto && h('p', { texto }), ...e, h('div.acoes', {}, h('button.b', { onclick: () => { fechar(); r(null); } }, 'Cancelar'), h('button.b.cheio', { onclick: ok }, sim))], '', false, () => r(null));
    e[0].focus(); e[0].select();
  });
}

export function menu(e: MouseEvent, itens: ([string, string, () => void] | null)[]) {
  const m = h('div.menu', {}, itens.map(i => i ? h('button', { onclick: () => { fechar(); i[2](); } }, icone(i[0]), i[1]) : h('hr')));
  const fundo = h('div.fundo.claro', { onpointerdown: (x: Event) => { if (x.target === fundo) fechar(); }, oncontextmenu: (x: Event) => { x.preventDefault(); } }, m);
  const fechar = () => { const i = abertas.indexOf(fechar); if (i >= 0) abertas.splice(i, 1); fundo.remove(); };
  abertas.push(fechar);
  document.body.append(fundo);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
}

const FIGURAS: Record<string, [string, number]> = {
  tsx: ['\ue7ba', 6], jsx: ['\ue7ba', 3], ts: ['\ue628', 4], mts: ['\ue628', 4], js: ['\ue781', 3], mjs: ['\ue781', 3], cjs: ['\ue781', 3], json: ['\ue60b', 3], css: ['\ue749', 4], scss: ['\ue749', 5], less: ['\ue749', 4], html: ['\ue736', 1],
  md: ['\ue73e', 6], sql: ['\uf1c0', 5], py: ['\ue73c', 3], java: ['\ue738', 1], sh: ['\ue795', 2], yml: ['\ue615', 5], yaml: ['\ue615', 5], toml: ['\ue615', 5], ini: ['\ue615', 5], env: ['\ue615', 3], lock: ['\uf023', 8], svg: ['\uf1c5', 5], png: ['\uf1c5', 5], jpg: ['\uf1c5', 5], jpeg: ['\uf1c5', 5], gif: ['\uf1c5', 5], webp: ['\uf1c5', 5], ico: ['\uf1c5', 3],
  pas: ['\uf121', 1], dpr: ['\uf121', 1], dfm: ['\uf121', 6], xml: ['\uf121', 3], gitignore: ['\ue702', 1], gitattributes: ['\ue702', 1], dockerfile: ['\ue7b0', 4], pdf: ['\uf1c1', 1], zip: ['\uf1c6', 3],
};
export function figura(nome: string) {
  const f = FIGURAS[nome.slice(nome.lastIndexOf('.') + 1).toLowerCase()] || ['\uf15b', 8];
  return h('span.fig', { estilo: `color:var(--c${f[1]})`, 'aria-hidden': 'true', texto: f[0] });
}
export const ultimoNome = (c: string) => c.slice(c.lastIndexOf('/') + 1);
export const pastaDe = (c: string) => c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';
