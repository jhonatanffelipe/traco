import { marked, Parser, Renderer } from 'marked';
import DOMPurify from 'dompurify';
import { h } from './interface';

/**
 * Markdown formatado que se edita no lugar. Cada texto da tela sabe de que letras do arquivo veio; ao terminar,
 * só as letras alteradas são trocadas, e o resultado é conferido antes de valer.
 */
interface Folha { a: number; b: number }
interface Bloco { t: string; pos: number[]; folhas: Folha[]; caixas: { a: number; b: number; folhas: number[] }[] }
interface Leitura { fonte: string; html: string; blocos: Bloco[]; topos: [number, number][]; marcas: number[] }
interface Troca { a: number; b: number; texto: string }

function ler(fonte: string): Leitura {
  const blocos: Bloco[] = [], topos: [number, number][] = [], marcas: number[] = [], tokens: any = marked.lexer(fonte);
  let onde = 0, fim = 0;

  const texto = (tk: any, filhos: any[], tabela = false) => {
    const t = filhos.map(x => x.raw).join(''), pos: number[] = [];
    let c = onde;
    for (const l of t.split('\n')) {
      const alvo = tabela ? l.replace(/\|/g, '\\|') : l, p = fonte.indexOf(alvo, c);
      if (p < 0 || p + alvo.length > fim) return; // fica sem edição no lugar
      if (pos.length) pos.push(p > 0 ? fonte.lastIndexOf('\n', p) : 0);
      for (let i = 0; i < alvo.length; i++) if (!(tabela && alvo[i] === '\\' && alvo[i + 1] === '|')) pos.push(p + i);
      c = p + alvo.length;
    }
    if (!t) return;
    pos.push(c);
    const b: Bloco = { t, pos, folhas: [], caixas: [] };
    const andar = (l: any[], i: number) => {
      for (const x of l) {
        if (x.type === 'codespan') { const m = /^(`+)([\s\S]*?)(`+)$/.exec(x.raw)!; x._f = b.folhas.push({ a: i + m[1].length, b: i + x.raw.length - m[3].length }) - 1; caixa(x, i, [x._f]); }
        else if (x.type === 'text' || x.type === 'escape') x._f = b.folhas.push({ a: i, b: i + x.raw.length }) - 1;
        else if (x.tokens?.length && x.type !== 'image') {
          const de = b.folhas.length, dentro = x.tokens.map((y: any) => y.raw).join(''), p = x.raw.indexOf(dentro, x.raw === dentro ? 0 : 1);
          if (p >= 0) { andar(x.tokens, i + p); caixa(x, i, b.folhas.map((_, k) => k).slice(de)); }
        }
        i += x.raw.length;
      }
    };
    const caixa = (x: any, i: number, folhas: number[]) => b.caixas.push({ a: i, b: i + x.raw.length, folhas });
    andar(filhos, 0);
    tk._b = blocos.push(b) - 1;
    onde = c;
  };

  const bloco = (tk: any) => {
    if (tk.type === 'paragraph' || tk.type === 'heading' || tk.type === 'text' && tk.tokens) texto(tk, tk.tokens);
    else if (tk.type === 'blockquote') tk.tokens.forEach(bloco);
    else if (tk.type === 'list') for (const i of tk.items) {
      const re = /[\s>]*(?:[*+-]|\d{1,9}[.)])[ \t]+/y;
      re.lastIndex = onde;
      if (re.exec(fonte)) onde = re.lastIndex;
      if (i.task) for (const c of [i.tokens[0], i.tokens[0]?.tokens?.[0]]) if (c?.type === 'checkbox' && fonte[onde] === '[') { c._m = marcas.push(onde + 1) - 1; onde += c.raw.length; }
      i.tokens.forEach(bloco);
    }
    else if (tk.type === 'table') {
      const linhas = tk.raw.split('\n');
      [tk.header, null, ...tk.rows].forEach((cel: any[] | null, n) => {
        const p = fonte.indexOf(linhas[n], onde);
        if (p < 0) return;
        const f = p + linhas[n].length;
        let c = p + (/^\s*\|/.exec(linhas[n])?.[0].length || 0);
        for (const x of cel || []) {
          let q = c;
          while (q < f && !(fonte[q] === '|' && fonte[q - 1] !== '\\')) q++;
          onde = c; const antes = fim; fim = q; texto(x, x.tokens, true); fim = antes;
          c = q + 1;
        }
        onde = f;
      });
    }
  };
  let ini = 0;
  for (const t of tokens) { onde = ini; fim = ini + t.raw.length; t._t = topos.push([ini, fim]) - 1; bloco(t); ini = fim; }

  const r: any = new Renderer(), base: any = Renderer.prototype;
  const at = (t: any) => (t._b != null ? ` data-b="${t._b}"` : '') + (t._t != null ? ` data-t="${t._t}"` : '');
  const por = (nome: string, muda: (html: string, t: any) => string) => { r[nome] = function (t: any) { return muda(base[nome].call(this, t), t); }; };
  const abre = (s: string, t: any) => s.replace(/^<\w+/, x => x + at(t));
  for (const n of ['paragraph', 'heading', 'code', 'table', 'list', 'blockquote']) por(n, abre);
  por('tablecell', (s, t) => abre(s, t));
  por('text', (s, t) => t._f != null ? `<span data-f="${t._f}">${s}</span>` : t._b != null ? `<span class="tb"${at(t)}>${s}</span>` : s);
  por('codespan', (s, t) => t._f != null ? s.replace('<code>', `<code data-f="${t._f}">`) : s);
  r.checkbox = (t: any) => `<span class="cx codicon codicon-${t.checked ? 'pass-filled' : 'circle-large-outline'}" data-n="" data-m="${t._m ?? ''}"></span> `;
  const html = DOMPurify.sanitize(new Parser({ ...marked.defaults, renderer: r }).parse(tokens), { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'textarea'], FORBID_ATTR: ['style', 'contenteditable'] });
  return { fonte, html, blocos, topos, marcas };
}

/** O texto de um bloco, sem o que não é editável. */
function textoDe(e: Node): string {
  if (e.nodeType === 3) return e.nodeValue!;
  if ((e as Element).hasAttribute?.('data-n')) return '';
  return [...e.childNodes].map(textoDe).join('');
}
const decodificar = (e: string) => new DOMParser().parseFromString(e, 'text/html').documentElement.textContent!;
const plano = (s: string) => s.replace(/[\s\u00a0]+/g, ' ').trim();
const assinatura = (e: Element) => [...e.querySelectorAll('[data-b]')].map(x => x.tagName + ':' + plano(textoDe(x)));

export interface Dono {
  fonte(): string;
  trocar(t: Troca[]): void;
  enfeitar(e: HTMLElement): void;
  recusar(digitado: string): void;
}

export class Nota {
  readonly el = h('article.md');
  private l!: Leitura;
  private vivo: { e: HTMLElement; antes: string; textos: string[]; so: boolean } | null = null;
  private editavel = false;

  constructor(private dono: Dono) {
    this.el.addEventListener('focusin', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]'); if (b?.isContentEditable) this.comecar(b, false); });
    this.el.addEventListener('focusout', () => this.terminar());
    this.el.addEventListener('beforeinput', e => {
      if (!this.vivo) return;
      if (/^insert(Paragraph|LineBreak)$/.test(e.inputType)) { e.preventDefault(); this.vivo.e.blur(); }
      else if (e.inputType.startsWith('format')) e.preventDefault();
    });
    this.el.addEventListener('keydown', e => { if (e.key === 'Escape' && this.vivo) { const v = this.vivo; this.vivo = null; this.devolver(v); v.e.blur(); } });
    this.el.addEventListener('dblclick', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]'); if (b && !this.editavel) this.abrir(b, e.clientX, e.clientY); });
    this.el.addEventListener('click', e => {
      if (!this.editavel) return;
      const t = e.target as HTMLElement, m = t.closest<HTMLElement>('[data-m]');
      if (m?.dataset.m) return this.marcar(+m.dataset.m);
      if (!t.closest('[data-b],textarea')) { const x = t.closest<HTMLElement>('[data-t]'); if (x) this.fonteDo(x); }
    });
    this.desenhar();
  }

  desenhar() {
    this.vivo = null;
    this.l = ler(this.dono.fonte());
    this.el.innerHTML = this.l.html;
    this.dono.enfeitar(this.el);
    this.modo(this.editavel);
  }

  modo(editavel: boolean) {
    this.editavel = editavel;
    this.el.classList.toggle('editavel', editavel);
    for (const e of this.el.querySelectorAll<HTMLElement>('[data-b]')) this.ligar(e, editavel);
  }
  private ligar(e: HTMLElement, sim: boolean) {
    if (!sim) return e.removeAttribute('contenteditable');
    e.setAttribute('contenteditable', 'plaintext-only');
    if (e.contentEditable !== 'plaintext-only') e.setAttribute('contenteditable', 'true');
    e.spellcheck = false;
  }

  get editando() { return !!this.vivo || !!this.el.querySelector('textarea'); }

  /** Dois toques no modo leitura: só este bloco fica editável, até sair dele. */
  private abrir(b: HTMLElement, x: number, y: number) {
    this.ligar(b, true);
    this.comecar(b, true);
    b.focus();
    const r = document.caretRangeFromPoint?.(x, y);
    if (r && b.contains(r.startContainer)) getSelection()!.setBaseAndExtent(r.startContainer, r.startOffset, r.startContainer, r.startOffset);
  }

  private comecar(e: HTMLElement, so: boolean) {
    if (this.vivo?.e === e) return;
    this.terminar();
    const n = this.l.blocos[+e.dataset.b!].folhas.length;
    this.vivo = { e, antes: e.innerHTML, so, textos: Array.from({ length: n }, (_, i) => e.querySelector(`[data-f="${i}"]`)?.textContent ?? '') };
  }

  private devolver(v: { e: HTMLElement; antes: string; so: boolean }) {
    v.e.innerHTML = v.antes;
    this.dono.enfeitar(v.e);
    if (v.so) this.ligar(v.e, false);
  }

  /** Passa para o arquivo o que foi digitado no bloco aberto. */
  terminar() {
    const area = this.el.querySelector('textarea');
    if (area) this.fecharFonte(area);
    const v = this.vivo;
    if (!v) return;
    this.vivo = null;
    const b = this.l.blocos[+v.e.dataset.b!], agora = v.textos.map(() => '');
    // Texto que o navegador pôs fora de um trecho conhecido pertence ao trecho anterior.
    let ult = -1, solto = '';
    const andar = (n: Node) => {
      if (n.nodeType === 3) {
        const f = (n.parentElement!.closest('[data-f]') as HTMLElement | null);
        const i = f && v.e.contains(f) ? +f.dataset.f! : ult;
        if (i < 0) { solto += n.nodeValue; return; }
        agora[i] += solto + n.nodeValue; solto = ''; ult = i;
      } else if (!(n as Element).hasAttribute('data-n')) n.childNodes.forEach(andar);
    };
    andar(v.e);
    if (solto && agora.length) agora[0] += solto;
    for (let i = 0; i < agora.length; i++) if (!v.textos[i].includes('\u00a0')) agora[i] = agora[i].replace(/\u00a0/g, ' ');
    if (agora.every((x, i) => x === v.textos[i])) { if (v.so) this.ligar(v.e, false); return; }

    const digitado = textoDe(v.e), fim = () => { this.devolver(v); this.dono.recusar(digitado); };
    if (this.dono.fonte() !== this.l.fonte) { this.dono.recusar(digitado); return this.desenhar(); }
    if (!plano(digitado)) {
      if (!/^(P|H\d)$/.test(v.e.tagName) || !v.e.dataset.t) return fim();
      const [a, z] = this.l.topos[+v.e.dataset.t];
      this.dono.trocar([{ a, b: z, texto: '' }]);
      return this.desenhar();
    }
    const antes = assinatura(this.el), eu = [...this.el.querySelectorAll('[data-b]')].indexOf(v.e);
    for (const escapa of [false, true]) {
      const t = this.trocas(b, v.textos, agora, escapa);
      let nova = this.l.fonte;
      for (const x of t) nova = nova.slice(0, x.a) + x.texto + nova.slice(x.b);
      const l = ler(nova), e = h('div');
      e.innerHTML = l.html;
      const s = assinatura(e);
      if (s.length !== antes.length || s.some((x, i) => x !== (i === eu ? v.e.tagName + ':' + plano(digitado) : antes[i]))) continue;
      this.dono.trocar(t);
      this.l = l;
      v.e.innerHTML = e.querySelectorAll('[data-b]')[eu].innerHTML;
      this.dono.enfeitar(v.e);
      if (v.so) this.ligar(v.e, false);
      return;
    }
    fim();
  }

  /** As trocas no arquivo, de trás para a frente. */
  private trocas(b: Bloco, antes: string[], agora: string[], escapa: boolean): Troca[] {
    const r: Troca[] = [], feitas = new Set<number>(), src = (a: number, z: number, texto: string) => r.push({ a: b.pos[a], b: z > a ? b.pos[z - 1] + 1 : b.pos[a], texto });
    // Um negrito, link ou código que ficou vazio sai inteiro, com os sinais dele.
    for (const c of [...b.caixas].sort((x, y) => y.b - y.a - (x.b - x.a))) if (c.folhas.length && c.folhas.every(i => !agora[i] && !feitas.has(i)) && c.folhas.some(i => antes[i])) { c.folhas.forEach(i => feitas.add(i)); src(c.a, c.b, ''); }
    b.folhas.forEach((f, i) => {
      if (agora[i] === antes[i] || feitas.has(i)) return;
      const cru = b.t.slice(f.a, f.b), n = agora[i], limpa = (s: string) => { s = s.replace(/\s*\n\s*/g, ' '); return escapa ? s.replace(/[\\`*_[\]<>&|#~]/g, '\\$&') : s; };
      // Letra na tela -> letras no arquivo: &amp; e \\* valem uma letra só.
      const un = cru === antes[i] ? [...Array(cru.length).keys()].map(k => cru[k]) : cru.match(/&(?:#\d+|#x[\da-f]+|\w+);|^\\[\s\S]$|[\s\S]/gi) || [];
      const vis = un.map(u => u.length < 2 ? u : u[0] === '\\' ? u[1] : decodificar(u));
      if (vis.join('') !== antes[i] || vis.some(u => u.length !== 1)) return src(f.a, f.b, limpa(n));
      let p = 0, s = 0;
      while (p < vis.length && p < n.length && vis[p] === n[p]) p++;
      while (s < vis.length - p && s < n.length - p && vis[vis.length - 1 - s] === n[n.length - 1 - s]) s++;
      const cab = un.slice(0, p).join('').length, rabo = un.slice(un.length - s).join('').length;
      src(f.a + cab, f.b - rabo, limpa(n.slice(p, n.length - s)));
    });
    return r.sort((x, y) => y.a - x.a);
  }

  private marcar(i: number) {
    this.terminar();
    const a = this.l.marcas[i];
    if (this.dono.fonte() !== this.l.fonte) return this.desenhar();
    this.dono.trocar([{ a, b: a + 1, texto: this.l.fonte[a] === ' ' ? 'x' : ' ' }]);
    this.desenhar();
  }

  /** Bloco de código e afins: só aquele pedaço vira texto puro. */
  private fonteDo(x: HTMLElement) {
    this.terminar();
    const [a, z] = this.l.topos[+x.dataset.t!], cru = this.l.fonte.slice(a, z), corpo = cru.replace(/\n+$/, '');
    const t = h('textarea.campo.trecho', { rows: corpo.split('\n').length, spellcheck: 'false', autocapitalize: 'off', valor: corpo, 'data-t': x.dataset.t, oninput: () => { t.rows = t.value.split('\n').length; } }) as HTMLTextAreaElement;
    x.replaceWith(t);
    t.focus({ preventScroll: true });
  }
  private fecharFonte(t: HTMLTextAreaElement) {
    const [a, z] = this.l.topos[+t.dataset.t!], cru = this.l.fonte.slice(a, z), corpo = cru.replace(/\n+$/, '');
    t.removeAttribute('data-t'); t.remove();
    if (t.value !== corpo) {
      if (this.dono.fonte() !== this.l.fonte) this.dono.recusar(t.value);
      else this.dono.trocar([{ a, b: a + corpo.length, texto: t.value }]);
    }
    this.desenhar();
  }
}
