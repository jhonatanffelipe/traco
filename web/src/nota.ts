import { marked, Parser, Renderer } from 'marked';
import DOMPurify from 'dompurify';
import { h } from './interface';

/**
 * Markdown formatado que se edita no lugar. Cada texto da tela sabe de que letras do arquivo veio; ao terminar,
 * só as letras alteradas são trocadas, e o resultado é conferido antes de valer.
 */
interface Folha { a: number; b: number }
interface Bloco { t: string; pos: number[]; folhas: Folha[]; caixas: { a: number; b: number; folhas: number[] }[] }
interface Leitura { fonte: string; html: string; blocos: Bloco[]; topos: [number, number][]; marcas: number[]; codigos: [number, number][] }
interface Troca { a: number; b: number; texto: string }

function ler(fonte: string): Leitura {
  const blocos: Bloco[] = [], topos: [number, number][] = [], marcas: number[] = [], codigos: [number, number][] = [], tokens: any = marked.lexer(fonte);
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
    if (!t) {
      if (tabela) tk._b = blocos.push({ t: '', pos: [Math.min(onde + 1, fim)], folhas: [], caixas: [] }) - 1; // célula vazia
      return;
    }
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

  let ini = 0;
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
    else if (tk.type === 'code' && tk._t != null) {
      const a = tk.raw.indexOf('\n') + 1, z = tk.raw.trimEnd().lastIndexOf('\n');
      if (/^ {0,3}(`{3,}|~{3,})/.test(tk.raw) && a > 0 && /^\s*(`{3,}|~{3,})\s*$/.test(tk.raw.slice(z + 1))) tk._c = codigos.push([ini + a, ini + Math.max(a, z)]) - 1;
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
  for (const t of tokens) { onde = ini; fim = ini + t.raw.length; t._t = topos.push([ini, fim]) - 1; bloco(t); ini = fim; }

  const r: any = new Renderer(), base: any = Renderer.prototype;
  const at = (t: any) => (t._b != null ? ` data-b="${t._b}"` : '') + (t._t != null ? ` data-t="${t._t}"` : '');
  const por = (nome: string, muda: (html: string, t: any) => string) => { r[nome] = function (t: any) { return muda(base[nome].call(this, t), t); }; };
  const abre = (s: string, t: any) => s.replace(/^<\w+/, x => x + at(t));
  for (const n of ['paragraph', 'heading', 'table', 'list', 'blockquote', 'hr']) por(n, abre);
  por('code', (s, t) => abre(s, t).replace('<code', t._c != null ? `<code data-c="${t._c}"` : '<code'));
  por('tablecell', (s, t) => abre(s, t));
  por('text', (s, t) => t._f != null ? `<span data-f="${t._f}">${s}</span>` : t._b != null ? `<span class="tb"${at(t)}>${s}</span>` : s);
  // O marked escreve o endereço solto sem passar pelo texto de dentro; aqui ele ganha a marca de editável.
  por('link', (s, t) => { const f = t.tokens?.[0]?._f; return f != null && !s.includes('data-f=') ? s.replace(/>([\s\S]*)<\/a>$/, `><span data-f="${f}">$1</span></a>`) : s; });
  por('codespan', (s, t) => t._f != null ? s.replace('<code>', `<code data-f="${t._f}">`) : s);
  r.checkbox = (t: any) => `<span class="cx codicon codicon-${t.checked ? 'pass-filled' : 'circle-large-outline'}" data-n="" data-m="${t._m ?? ''}"></span> `;
  const html = DOMPurify.sanitize(new Parser({ ...marked.defaults, renderer: r }).parse(tokens), { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'textarea'], FORBID_ATTR: ['style', 'contenteditable'] });
  return { fonte, html, blocos, topos, marcas, codigos };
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

const letras = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** Cada letra da tela com o pedaço do arquivo que a escreve: &amp; e \* valem uma letra só. */
function unidades(cru: string, visto: string): string[] | null {
  const u = cru === visto ? cru.split('') : cru.match(/&(?:#\d+|#x[\da-f]+|\w+);|^\\[\s\S]$|[\s\S]/gi) || [];
  const v = u.map(x => x.length < 2 ? x : x[0] === '\\' ? x[1] : decodificar(x));
  return v.join('') === visto && v.every(x => x.length === 1) ? u : null;
}

export interface Dono {
  fonte(): string;
  trocar(t: Troca[]): void;
  enfeitar(e: HTMLElement): void;
  recusar(digitado: string): void;
  foco(sim: boolean): void;
}

interface Novo { pos: number; antes: string; depois: string; lista: boolean }
interface Vivo { e: HTMLElement; tipo: 'bloco' | 'codigo' | 'novo'; antes: string; textos: string[]; novo?: Novo }

export class Nota {
  readonly el = h('article.md');
  private l!: Leitura;
  private vivo: Vivo | null = null;
  private novos = new WeakMap<Element, Novo>();
  private editavel = true;
  private vez = 0;

  constructor(private dono: Dono) {
    const alvo = (e: Event) => e.target as HTMLElement;
    this.el.addEventListener('focusin', e => { const b = alvo(e).closest<HTMLElement>('[contenteditable]:not([contenteditable=false])'); if (b) this.comecar(b); });
    this.el.addEventListener('focusout', e => { if (!this.vivo || this.vivo.e.contains(e.relatedTarget as Node)) return; this.terminar(); if (!this.vivo) this.dono.foco(false); });
    // Sair de um trecho pode redesenhar a página; o toque então é refeito no mesmo ponto.
    this.el.addEventListener('mousedown', e => {
      const a = alvo(e).closest('a');
      if (a && !(this.vivo?.tipo === 'bloco' && this.vivo.e.contains(a))) { e.preventDefault(); return; }
      if (!this.vivo || this.vivo.e.contains(alvo(e)) || alvo(e).closest('[data-m]')) return;
      const v = this.vez;
      this.terminar();
      if (v !== this.vez) { e.preventDefault(); this.focarPonto(e.clientX, e.clientY); }
    }, true);
    this.el.addEventListener('beforeinput', e => {
      const v = this.vivo;
      if (!v) return;
      if (e.inputType.startsWith('format')) return e.preventDefault();
      if (v.tipo === 'codigo') return;
      if (/^insert(Paragraph|LineBreak)$/.test(e.inputType)) { e.preventDefault(); this.enter(); }
      else if (e.inputType === 'deleteContentBackward' && this.noComeco()) { e.preventDefault(); this.juntar(); }
    });
    this.el.addEventListener('keydown', e => {
      const v = this.vivo;
      if (!v || e.isComposing) return;
      if (e.key === 'Escape') { this.vivo = null; if (v.tipo === 'novo') v.e.remove(); else this.devolver(v); v.e.blur(); this.dono.foco(false); return; }
      if (v.tipo === 'codigo') { if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); } return; }
      if (e.key === 'Enter') { e.preventDefault(); this.enter(); }
      else if (e.key === 'Backspace' && this.noComeco()) { e.preventDefault(); this.juntar(); }
      else if ((e.ctrlKey || e.metaKey) && 'bi'.includes(e.key.toLowerCase())) { e.preventDefault(); this.formatar(e.key.toLowerCase() === 'b' ? 'negrito' : 'italico'); }
    });
    this.el.addEventListener('click', e => {
      if (!this.editavel) return;
      const m = alvo(e).closest<HTMLElement>('[data-m]');
      if (m?.dataset.m) this.marcar(+m.dataset.m);
    });
    this.desenhar();
  }

  desenhar() {
    this.vivo = null; this.vez++;
    this.l = ler(this.dono.fonte());
    this.el.innerHTML = this.l.html;
    this.dono.enfeitar(this.el);
    this.modo(this.editavel);
  }

  modo(editavel: boolean) {
    this.editavel = editavel;
    this.el.classList.toggle('editavel', editavel);
    for (const e of this.el.querySelectorAll<HTMLElement>('[data-b],[data-c]')) this.ligar(e, editavel);
    if (editavel && !this.l.fonte.trim() && !this.el.querySelector('[data-novo]')) {
      const e = this.criar('p', { pos: 0, antes: '', depois: '', lista: false });
      e.dataset.dica = 'Escreva aqui';
      this.el.append(e);
    }
  }
  private ligar(e: HTMLElement, sim: boolean) {
    if (!sim) return e.removeAttribute('contenteditable');
    e.setAttribute('contenteditable', 'plaintext-only');
    if (e.contentEditable !== 'plaintext-only') e.setAttribute('contenteditable', 'true');
    e.spellcheck = false;
    e.setAttribute('autocapitalize', e.dataset.c != null ? 'off' : 'sentences');
  }

  get editando() { return !!this.vivo; }

  // ── cursor ───────────────────────────────────────────────────────────

  private bloco(i: number) { return this.el.querySelector<HTMLElement>(`[data-b="${i}"]`); }

  /** Onde está o cursor (ou a seleção), em letras do trecho aberto. */
  private onde(): [number, number] {
    const v = this.vivo!, s = getSelection()!, n = textoDe(v.e).length;
    if (!s.rangeCount || !v.e.contains(s.anchorNode)) return [n, n];
    const g = s.getRangeAt(0), conta = (no: Node, o: number) => {
      const r = document.createRange();
      r.setStart(v.e, 0); r.setEnd(no, o);
      return textoDe(r.cloneContents()).length;
    };
    return [conta(g.startContainer, g.startOffset), conta(g.endContainer, g.endOffset)];
  }
  private noComeco() { const s = getSelection()!; return s.isCollapsed && this.onde()[0] === 0; }

  private porCursor(e: HTMLElement, off: number) {
    e.focus({ preventScroll: true });
    const w = document.createTreeWalker(e, 4, n => (n.parentElement!.closest('[data-n]') ? 2 : 1));
    let n: Node | null, ult: Node | null = null;
    while ((n = w.nextNode())) { ult = n; const q = n.nodeValue!.length; if (off <= q) break; off -= q; }
    const s = getSelection()!;
    if (ult) s.collapse(ult, Math.min(off, ult.nodeValue!.length)); else s.collapse(e, 0);
    const r = e.getBoundingClientRect();
    if (r.top < 40 || r.bottom > innerHeight - 80) e.scrollIntoView({ block: 'nearest' });
  }
  private focarPonto(x: number, y: number) {
    const e = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[contenteditable]:not([contenteditable=false])');
    if (!e || !this.el.contains(e)) return;
    e.focus({ preventScroll: true });
    const r = document.caretRangeFromPoint?.(x, y);
    if (r && e.contains(r.startContainer)) getSelection()!.collapse(r.startContainer, r.startOffset);
  }

  /** Letra da tela -> lugar no arquivo. */
  private noArquivo(i: number, off: number, antes = false): number {
    const b = this.l.blocos[i], e = this.bloco(i)!;
    if (!b.folhas.length) return b.pos[0];
    for (let k = 0; k < b.folhas.length; k++) {
      const f = b.folhas[k], t = e.querySelector(`[data-f="${k}"]`)?.textContent ?? '', ult = k === b.folhas.length - 1;
      if (off < t.length || off === t.length && (!antes || ult) || ult) {
        const u = unidades(b.t.slice(f.a, f.b), t), n = u ? f.a + u.slice(0, off).join('').length : off ? f.b : f.a;
        return n > 0 && n === b.t.length ? b.pos[b.pos.length - 1] : b.pos[n];
      }
      off -= t.length;
    }
    return b.pos[b.pos.length - 1];
  }
  /** Lugar no arquivo -> letra da tela. */
  private naTela(i: number, pos: number): number {
    const b = this.l.blocos[i], e = this.bloco(i)!;
    let n = b.pos.findIndex(p => p >= pos), r = 0;
    if (n < 0) n = b.t.length;
    for (let k = 0; k < b.folhas.length; k++) {
      const f = b.folhas[k], t = e.querySelector(`[data-f="${k}"]`)?.textContent ?? '';
      if (n <= f.a) return r;
      if (n <= f.b) { const u = unidades(b.t.slice(f.a, f.b), t); let c = 0, q = 0; while (u && q < u.length && c < n - f.a) c += u[q++].length; return r + (u ? q : t.length); }
      r += t.length;
    }
    return r;
  }
  private blocoEm(pos: number): number {
    let r = -1;
    this.l.blocos.forEach((b, i) => { if (b.pos[0] <= pos && this.bloco(i)) r = i; });
    return r;
  }
  private focar(pos: number) { const i = this.blocoEm(pos); if (i >= 0) this.porCursor(this.bloco(i)!, this.naTela(i, pos)); }

  // ── digitação ────────────────────────────────────────────────────────

  private comecar(e: HTMLElement) {
    if (this.vivo?.e === e) return;
    this.terminar();
    const novo = this.novos.get(e), tipo = novo ? 'novo' : e.dataset.c != null ? 'codigo' : 'bloco';
    const n = tipo === 'bloco' ? this.l.blocos[+e.dataset.b!].folhas.length : 0;
    this.vivo = { e, tipo, novo, antes: e.innerHTML, textos: tipo === 'codigo' ? [e.textContent!] : Array.from({ length: n }, (_, i) => e.querySelector(`[data-f="${i}"]`)?.textContent ?? '') };
    this.dono.foco(true);
  }

  private devolver(v: Vivo) { v.e.innerHTML = v.antes; if (v.tipo === 'bloco') this.dono.enfeitar(v.e); }

  /** Passa para o arquivo o que foi digitado no trecho aberto. */
  terminar() {
    const v = this.vivo;
    if (!v) return;
    this.vivo = null;
    const mudouFora = this.dono.fonte() !== this.l.fonte;
    if (v.tipo === 'novo') {
      const t = v.e.textContent!.replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ').trim(), n = v.novo!;
      if (!t) { if (!v.e.dataset.dica) v.e.remove(); return; }
      if (mudouFora) this.dono.recusar(t); else this.dono.trocar([{ a: n.pos, b: n.pos, texto: n.antes + t + n.depois }]);
      return this.desenhar();
    }
    if (v.tipo === 'codigo') return this.terminarCodigo(v, mudouFora);

    const b = this.l.blocos[+v.e.dataset.b!], agora = v.textos.map(() => '');
    // Texto que o navegador pôs fora de um pedaço conhecido pertence ao pedaço anterior.
    let ult = -1, solto = '';
    const andar = (n: Node) => {
      if (n.nodeType === 3) {
        const f = n.parentElement!.closest<HTMLElement>('[data-f]'), i = f && v.e.contains(f) ? +f.dataset.f! : ult;
        if (i < 0) { solto += n.nodeValue; return; }
        agora[i] += solto + n.nodeValue; solto = ''; ult = i;
      } else if (!(n as Element).hasAttribute('data-n')) n.childNodes.forEach(andar);
    };
    andar(v.e);
    if (solto && agora.length) agora[0] += solto;
    for (let i = 0; i < agora.length; i++) if (!v.textos[i].includes('\u00a0')) agora[i] = agora[i].replace(/\u00a0/g, ' ');
    const digitado = textoDe(v.e).replace(/\u00a0/g, ' '), vazia = !b.folhas.length;
    if (vazia ? !plano(digitado) : agora.every((x, i) => x === v.textos[i])) return;

    const fim = () => { this.devolver(v); this.dono.recusar(digitado); };
    if (mudouFora) { this.dono.recusar(digitado); return this.desenhar(); }
    if (!plano(digitado)) return this.apagarBloco(v, b, fim);
    const antes = assinatura(this.el), eu = [...this.el.querySelectorAll('[data-b]')].indexOf(v.e);
    for (const escapa of [false, true]) {
      const t = vazia ? [{ a: b.pos[0], b: b.pos[0], texto: plano(digitado).replace(/\|/g, '\\|') }] : this.trocas(b, v.textos, agora, escapa);
      const l = ler(aplicar(this.l.fonte, t)), e = h('div');
      e.innerHTML = l.html;
      const s = assinatura(e), nova = e.querySelectorAll('[data-b]')[eu];
      if (s.length !== antes.length || s.some((x, i) => i !== eu && x !== antes[i])) continue;
      // O que se digita é Markdown: **isto** vira negrito. Só não pode sumir letra.
      const igual = plano(textoDe(nova)) === plano(digitado);
      if (!igual && letras(textoDe(nova)) !== letras(digitado) && (escapa || !/\]\([^)]*\)|<https?:/.test(digitado))) continue;
      this.dono.trocar(t);
      if (nova.tagName !== v.e.tagName) return this.desenhar();
      this.l = l;
      v.e.innerHTML = nova.innerHTML;
      this.dono.enfeitar(v.e);
      return;
    }
    fim();
  }

  private terminarCodigo(v: Vivo, mudouFora: boolean) {
    const t = v.e.textContent!.replace(/\u00a0/g, ' ').replace(/\n$/, ''), [a, z] = this.l.codigos[+v.e.dataset.c!];
    if (t === v.textos[0].replace(/\n$/, '')) return;
    if (mudouFora) { this.dono.recusar(t); return this.desenhar(); }
    const troca = [{ a, b: z, texto: a === z && this.l.fonte[a] !== '\n' ? t + '\n' : t }];
    if (ler(aplicar(this.l.fonte, troca)).topos.length !== this.l.topos.length) { this.devolver(v); return this.dono.recusar(t); }
    this.dono.trocar(troca);
    this.desenhar();
  }

  private apagarBloco(v: Vivo, b: Bloco, fim: () => void) {
    const f = this.l.fonte, li = v.e.closest('li');
    if (/^T[DH]$/.test(v.e.tagName)) this.dono.trocar([{ a: b.pos[0], b: b.pos[b.pos.length - 1], texto: '' }]);
    else if (li) {
      if (li.querySelectorAll('[data-b]').length > 1) return fim();
      const a = f.lastIndexOf('\n', b.pos[0] - 1) + 1, z = f.indexOf('\n', b.pos[b.pos.length - 1]);
      this.dono.trocar([{ a, b: z < 0 ? f.length : z + 1, texto: '' }]);
    } else if (v.e.dataset.t) {
      const [a, z] = this.l.topos[+v.e.dataset.t], resto = /^\n*/.exec(f.slice(z))![0].length;
      this.dono.trocar([{ a, b: z + resto, texto: '' }]);
    } else return fim();
    this.desenhar();
  }

  /** As trocas no arquivo, de trás para a frente. */
  private trocas(b: Bloco, antes: string[], agora: string[], escapa: boolean): Troca[] {
    const r: Troca[] = [], feitas = new Set<number>(), src = (a: number, z: number, texto: string) => r.push({ a: b.pos[a], b: z > a ? b.pos[z - 1] + 1 : b.pos[a], texto });
    // Um negrito, link ou código que ficou vazio sai inteiro, com os sinais dele.
    for (const c of [...b.caixas].sort((x, y) => y.b - y.a - (x.b - x.a))) if (c.folhas.length && c.folhas.every(i => !agora[i] && !feitas.has(i)) && c.folhas.some(i => antes[i])) { c.folhas.forEach(i => feitas.add(i)); src(c.a, c.b, ''); }
    b.folhas.forEach((f, i) => {
      if (agora[i] === antes[i] || feitas.has(i)) return;
      const n = agora[i], limpa = (s: string) => { s = s.replace(/\s*\n\s*/g, ' '); return escapa ? s.replace(/[\\`*_[\]<>&|#~]/g, '\\$&') : s; };
      const un = unidades(b.t.slice(f.a, f.b), antes[i]), vis = antes[i];
      if (!un) return src(f.a, f.b, limpa(n));
      let p = 0, s = 0;
      while (p < vis.length && p < n.length && vis[p] === n[p]) p++;
      while (s < vis.length - p && s < n.length - p && vis[vis.length - 1 - s] === n[n.length - 1 - s]) s++;
      src(f.a + un.slice(0, p).join('').length, f.b - un.slice(un.length - s).join('').length, limpa(n.slice(p, n.length - s)));
    });
    return r.sort((x, y) => y.a - x.a);
  }

  // ── Enter, apagar no começo e trechos novos ──────────────────────────

  private prefixo(i: number) { const p = this.l.blocos[i].pos[0], a = this.l.fonte.lastIndexOf('\n', p - 1) + 1; return { a, texto: this.l.fonte.slice(a, p) }; }

  /** O que separa este bloco de outro igual a ele: item novo na lista, ou linha em branco. */
  private separador(i: number): { texto: string; lista: boolean } {
    const p = this.prefixo(i).texto, m = /^([\s>]*)(?:([*+-])|(\d+)([.)]))([ \t]+)(\[[ xX]\][ \t]+)?$/.exec(p);
    if (m) return { lista: true, texto: '\n' + m[1] + (m[2] || +m[3] + 1 + m[4]) + m[5] + (m[6] ? '[ ] ' : '') };
    const q = /^[\s>]*/.exec(p)![0];
    return { lista: false, texto: '\n' + q.trimEnd() + '\n' + q };
  }

  private criar(tag: string, n: Novo): HTMLElement {
    const e = h(tag, { 'data-novo': '' });
    this.ligar(e, true);
    this.novos.set(e, n);
    return e;
  }
  private abrirNovo(e: HTMLElement, junto: Element, onde: 'after' | 'before') { junto[onde](e); this.porCursor(e, 0); }

  private folga(z: number) { return /^\n[^\n]/.test(this.l.fonte.slice(z, z + 2)) ? '\n' : ''; }

  private depoisDoTopo(t: HTMLElement) {
    const [a, z] = this.l.topos[+t.dataset.t!], pos = a + this.l.fonte.slice(a, z).trimEnd().length;
    this.abrirNovo(this.criar('p', { pos, antes: '\n\n', depois: this.folga(pos), lista: false }), t, 'after');
  }
  private depoisDe(i: number) {
    const e = this.bloco(i)!, s = this.separador(i), li = e.closest('li');
    if (!s.lista && e.dataset.t) return this.depoisDoTopo(e);
    let k = i;
    if (s.lista && li) { const d = li.querySelectorAll<HTMLElement>('[data-b]'); k = +d[d.length - 1].dataset.b!; }
    const p = this.l.blocos[k].pos, q = this.l.fonte.indexOf('\n', p[p.length - 1]), pos = q < 0 ? this.l.fonte.length : q;
    this.abrirNovo(this.criar(s.lista ? 'li' : 'p', { pos, antes: s.texto, depois: s.lista ? '' : this.folga(pos), lista: s.lista }), s.lista && li ? li : e, 'after');
  }

  private enter() {
    const v = this.vivo!;
    if (v.tipo === 'novo') {
      const n = v.novo!, t = plano(v.e.textContent!);
      if (!t) {
        const topo = v.e.closest<HTMLElement>('[data-t]');
        if (n.lista && topo) { this.vivo = null; v.e.remove(); this.depoisDoTopo(topo); }
        return;
      }
      if (/^(```|~~~)\S*$/.test(t)) {
        this.vivo = null;
        this.dono.trocar([{ a: n.pos, b: n.pos, texto: n.antes + t + '\n\n' + t.slice(0, 3) + n.depois }]);
        this.desenhar();
        const i = this.l.codigos.findIndex(c => c[0] > n.pos), c = this.el.querySelector<HTMLElement>(`[data-c="${i}"]`);
        if (c) this.porCursor(c, 0);
        return;
      }
      const fim = n.pos + n.antes.length + t.length;
      this.terminar();
      const i = this.blocoEm(fim), b = this.l.blocos[i];
      if (b && b.pos[b.pos.length - 1] >= fim - 3) return this.depoisDe(i);
      const k = this.l.topos.findIndex(([a, z]) => fim > a && fim <= z), topo = this.el.querySelector<HTMLElement>(`[data-t="${k}"]`);
      if (topo) this.depoisDoTopo(topo);
      return;
    }
    const i = +v.e.dataset.b!, off = this.onde()[0], total = textoDe(v.e).length;
    if (/^T[DH]$/.test(v.e.tagName)) { const prox = this.bloco(i + 1); if (prox && /^T[DH]$/.test(prox.tagName)) this.porCursor(prox, textoDe(prox).length); else v.e.blur(); return; }
    this.terminar();
    const e = this.bloco(i);
    if (!e) return;
    if (off >= total) return this.depoisDe(i);
    const s = this.separador(i);
    if (!off) {
      const p = this.prefixo(i), li = s.lista ? e.closest('li') : null, lead = s.texto.slice(1);
      const novo = s.lista ? { pos: p.a, antes: p.texto.replace(/\[[xX]\]/, '[ ]'), depois: '\n', lista: true } : { pos: p.a, antes: /^[\s>]*/.exec(p.texto)![0], depois: '\n' + lead.slice(0, lead.indexOf('\n') + 1), lista: false };
      return this.abrirNovo(this.criar(li ? 'li' : 'p', novo), li || e, 'before');
    }
    let a = this.noArquivo(i, off), z = a;
    const b = this.l.blocos[i];
    for (const c of b.caixas) if (a > b.pos[c.a] && a < b.pos[c.b]) a = z = b.pos[c.b]; // não corta um negrito ao meio
    while (/[ \t]/.test(this.l.fonte[a - 1])) a--;
    while (/[ \t\n]/.test(this.l.fonte[z] || '')) z++;
    this.dono.trocar([{ a, b: z, texto: s.texto }]);
    this.desenhar();
    this.focar(a + s.texto.length);
  }

  /** Apagar no começo de um trecho junta com o de cima. */
  private juntar() {
    const v = this.vivo!;
    if (v.tipo === 'novo') {
      if (v.e.textContent) return;
      const pos = v.novo!.pos;
      if (v.e.dataset.dica) return;
      this.vivo = null; v.e.remove();
      return this.focar(pos);
    }
    const i = +v.e.dataset.b!;
    this.terminar();
    const ant = this.bloco(i - 1), eu = this.bloco(i);
    if (!ant || !eu || /^T[DH]$/.test(ant.tagName) || /^T[DH]$/.test(eu.tagName)) return;
    const p = this.l.blocos[i - 1].pos, a = p[p.length - 1], z = this.l.blocos[i].pos[0], meio = this.l.fonte.slice(a, z);
    if (!/^[\s>*+\-\d.)[\]xX#]*$/.test(meio) || /\n\s*([-*_][ \t]*){3,}\n/.test(meio)) return;
    this.dono.trocar([{ a, b: z, texto: '' }]);
    this.desenhar();
    this.focar(a);
  }

  /** Toque no espaço vazio depois do texto: continua a escrever no fim. */
  noFim() {
    if (!this.editavel || this.vivo) return;
    const t = this.el.querySelectorAll<HTMLElement>('[data-t]'), u = t[t.length - 1];
    if (u) this.depoisDoTopo(u); else this.el.querySelector<HTMLElement>('[data-novo]')?.focus();
  }

  // ── botões ───────────────────────────────────────────────────────────

  formatar(oque: 'negrito' | 'italico' | 'codigo' | 'titulo' | 'lista' | 'tarefa') {
    const v = this.vivo;
    if (!v || v.tipo === 'codigo') return;
    const marca = ({ negrito: '**', italico: '*', codigo: '`' } as any)[oque] as string | undefined;
    let [a, z] = this.onde();
    if (v.tipo === 'novo') {
      const t = v.e.textContent!, n = v.novo!;
      if (marca) { v.e.textContent = t.slice(0, a) + marca + t.slice(a, z) + marca + t.slice(z); return this.porCursor(v.e, a + marca.length + (z - a)); }
      if (n.lista) return;
      const [sinal, mostra] = ({ titulo: ['## ', 'Título'], lista: ['- ', '•'], tarefa: ['- [ ] ', '○'] } as any)[oque];
      const era = v.e.dataset.sinal || '';
      n.antes = n.antes.slice(0, n.antes.length - era.length) + (era === sinal ? '' : sinal);
      if (era === sinal) { delete v.e.dataset.sinal; delete v.e.dataset.mostra; } else { v.e.dataset.sinal = sinal; v.e.dataset.mostra = mostra; }
      return;
    }
    const i = +v.e.dataset.b!;
    if (marca) {
      const t = textoDe(v.e);
      if (a === z) { while (a > 0 && /[\p{L}\p{N}_-]/u.test(t[a - 1])) a--; while (z < t.length && /[\p{L}\p{N}_-]/u.test(t[z])) z++; }
      while (a < z && /\s/.test(t[a])) a++;
      while (z > a && /\s/.test(t[z - 1])) z--;
      if (a === z) return;
      this.terminar();
      const b = this.l.blocos[i], s = this.noArquivo(i, a, true), f = this.noArquivo(i, z), n = marca.length;
      const c = b.caixas.find(c => { const cru = b.t.slice(c.a, c.b), m = /^(\*\*|__|[*_]|`)/.exec(cru)?.[1]; return !!m && m.length === n && (m === '`') === (marca === '`') && b.pos[c.a] <= s && b.pos[c.b] >= f; });
      const l: Troca[] = c ? [{ a: b.pos[c.b] - n, b: b.pos[c.b], texto: '' }, { a: b.pos[c.a], b: b.pos[c.a] + n, texto: '' }] : [{ a: f, b: f, texto: marca }, { a: s, b: s, texto: marca }];
      const e = h('div'); e.innerHTML = ler(aplicar(this.l.fonte, l)).html;
      if (assinatura(e).join('\n') === assinatura(this.el).join('\n')) { this.dono.trocar(l); this.desenhar(); }
      return this.porCursor(this.bloco(i)!, z);
    }
    if (/^T[DH]$/.test(v.e.tagName)) return;
    this.terminar();
    const p = this.prefixo(i), item = /^([\s>]*)((?:[*+-]|\d+[.)])[ \t]+)(\[[ xX]\][ \t]+)?$/.exec(p.texto), sol = /^([\s>]*)(#{0,6})[ \t]*$/.exec(p.texto);
    let novo: string;
    if (oque === 'titulo') { if (!sol) return this.porCursor(this.bloco(i)!, a); const n = (sol[2].length + 1) % 4; novo = sol[1] + (n ? '#'.repeat(n) + ' ' : ''); }
    else if (item) novo = oque === 'tarefa' ? item[1] + item[2] + (item[3] ? '' : '[ ] ') : p.a ? '\n' + item[1] : item[1];
    else if (sol) novo = sol[1] + (oque === 'tarefa' ? '- [ ] ' : '- ');
    else return;
    this.dono.trocar([{ a: p.a, b: p.a + p.texto.length, texto: novo }]);
    this.desenhar();
    const pos = p.a + novo.length, k = this.blocoEm(pos);
    if (k >= 0) this.porCursor(this.bloco(k)!, a);
  }

  private marcar(i: number) {
    this.terminar();
    const a = this.l.marcas[i];
    if (this.dono.fonte() !== this.l.fonte) return this.desenhar();
    this.dono.trocar([{ a, b: a + 1, texto: this.l.fonte[a] === ' ' ? 'x' : ' ' }]);
    this.desenhar();
  }
}

/** Trocas de trás para a frente, sobre o texto inteiro. */
function aplicar(f: string, t: Troca[]) { for (const x of t) f = f.slice(0, x.a) + x.texto + f.slice(x.b); return f; }
