import './textos';
import 'monaco-editor/esm/vs/editor/editor.all.js';
import 'monaco-editor/esm/vs/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess.js';
import 'monaco-editor/esm/vs/editor/standalone/browser/quickAccess/standaloneGotoSymbolQuickAccess.js';
import 'monaco-editor/esm/vs/editor/standalone/browser/referenceSearch/standaloneReferenceSearch.js';
import { Nota } from './nota';
import { diagrama } from './diagrama';
import { diffArrays } from 'diff';
import { monaco, prepararLinguagens, opcoesTs, bibliotecas, aplicarCores, linguaDe, nomeLingua } from './linguagens';
import { temas, pintar, Tema } from './temas';
import { pedir, partes, aparelho, lembrar, disco } from './ponte';
import { Git, Autoria, Commit, Mudanca } from './git';
import { h, icone, botao, aviso, janela, fecharJanela, confirmar, perguntar, menu, figura, haQuanto, dataCheia, ultimoNome, pastaDe } from './interface';
import './app.css';

(window as any).MonacoEnvironment = { getWorker: (_: any, l: string) => new Worker(l === 'typescript' || l === 'javascript' ? 'ts.worker.js' : 'editor.worker.js') };

// ── estado ───────────────────────────────────────────────────────────────

interface Aberto { modelo: monaco.editor.ITextModel; data: number; codificacao: string; salvo: number; base: string | null; autoria: (Autoria | null)[] | null }
interface Aba {
  id: string; tipo: 'texto' | 'diff' | 'imagem' | 'nota' | 'outro'; caminho: string; titulo: string; previa: boolean;
  rolagem?: any; antes?: monaco.editor.ITextModel; depois?: monaco.editor.ITextModel; commit?: Commit; motivo?: string;
}
type Painel = 'arquivos' | 'buscar' | 'mudancas' | 'historico';

declare const VERSAO: string;
let tema: Tema, raiz = '', git: Git | null = null;
let painel: Painel | '' = 'arquivos';
let abas: Aba[] = [], atual: Aba | null = null;
const abertos = new Map<string, Aberto>();
let editando = false, lista: string[] = [], ignorados = new Set<string>();
let estado = { ramo: '', frente: 0, atras: 0, vazio: false, mudancas: [] as Mudanca[] };
const expandidas = new Set<string>(), filhos = new Map<string, string[]>();
const fontes = new Map<string, string>();
const voltas: { caminho: string; linha: number }[] = [];
const op = { letra: 15, quebra: false, notaTravada: false, minimapa: false, autoria: true, ladoALado: true, ocultarIguais: true };

const estreito = () => innerWidth <= 760;
const cheio = (c: string) => raiz + '/' + c;
const uri = (c: string) => monaco.Uri.file(cheio(c));
const falhou = (e: any) => aviso(e?.message || String(e), true);
const guardarOpcoes = () => lembrar('opcoes', op);

// ── esqueleto ────────────────────────────────────────────────────────────

const $raiz = document.getElementById('raiz')!;
const $lateral = h('nav.lateral'), $painel = h('aside.painel'), $abas = h('div.abas'), $botoes = h('div.botoes'), $caminho = h('div.caminho');
const $ed = h('div'), $dif = h('div', { hidden: true }), $doc = h('div.doc', { hidden: true });
const $contexto = h('div.contexto', { hidden: true }), $teclas = h('div.teclas', { hidden: true }), $barraNota = h('div.teclas', { hidden: true }), $rodape = h('footer.rodape');
const $centro = h('main.centro', {}, h('div.topo', {}, $abas, $botoes), $caminho, h('div.palco', {}, $ed, $dif, $doc), $contexto, $teclas, $barraNota);
let ed: monaco.editor.IStandaloneCodeEditor, dif: monaco.editor.IStandaloneDiffEditor;
let marcas: monaco.editor.IEditorDecorationsCollection, fantasma: monaco.editor.IEditorDecorationsCollection, achados: monaco.editor.IEditorDecorationsCollection;

const opcoesEditor = (): monaco.editor.IEditorOptions => ({
  fontFamily: 'Traco, monospace', fontSize: op.letra, lineHeight: 1.55, fontLigatures: false, wordWrap: op.quebra ? 'on' : 'off', minimap: { enabled: op.minimapa, renderCharacters: false },
  readOnly: !editando, domReadOnly: !editando,
});
const FIXAS: monaco.editor.IStandaloneEditorConstructionOptions = {
  automaticLayout: true, scrollBeyondLastLine: false, smoothScrolling: false, padding: { top: 8, bottom: 60 }, renderWhitespace: 'none', guides: { indentation: true, bracketPairs: false },
  bracketPairColorization: { enabled: true }, stickyScroll: { enabled: true, maxLineCount: 4 }, scrollbar: { verticalScrollbarSize: 12, horizontalScrollbarSize: 12, useShadows: false }, overviewRulerBorder: false,
  lineDecorationsWidth: 22, folding: true, showFoldingControls: 'always', glyphMargin: false, fixedOverflowWidgets: true, hover: { delay: 350 }, occurrencesHighlight: 'singleFile', cursorBlinking: 'smooth',
  unicodeHighlight: { ambiguousCharacters: false }, wordBasedSuggestions: 'currentDocument', lightbulb: { enabled: 'off' as any }, dragAndDrop: false, tabSize: 2, 'semanticHighlighting.enabled': false, accessibilitySupport: 'off',
};

function montar() {
  $raiz.replaceChildren(h('div.corpo', {}, $lateral, $painel, $centro), $rodape);
  if (ed) return;
  ed = monaco.editor.create($ed, { ...FIXAS, ...opcoesEditor(), model: null });
  dif = monaco.editor.createDiffEditor($dif, { ...FIXAS, ...opcoesEditor(), readOnly: true, originalEditable: false, renderMarginRevertIcon: false, renderGutterMenu: false, useInlineViewWhenSpaceIsLimited: true, renderSideBySideInlineBreakpoint: 700, ignoreTrimWhitespace: false, renderOverviewRuler: true } as any);
  opcoesDiff();
  marcas = ed.createDecorationsCollection(); fantasma = ed.createDecorationsCollection(); achados = ed.createDecorationsCollection();
  ed.onDidChangeCursorPosition(() => { linhaAtual(); rodape(); });
  ed.onDidChangeModel(() => { marcas.clear(); fantasma.clear(); achados.clear(); });
  ed.onMouseDown(e => {
    if (e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_DECORATIONS && /m-(mais|muda|menos)/.test(e.target.element?.className || '')) verAlteracoes(e.target.position!.lineNumber);
    if (estreito()) mostrarPainel('');
  });
  monaco.editor.registerEditorOpener({
    openCodeEditor(_o, r, onde: any) {
      if (r.scheme !== 'file' || !r.path.startsWith(raiz + '/')) return false;
      const c = r.path.slice(raiz.length + 1);
      if (c.startsWith('node_modules/') && !abertos.has(c) && !lista.includes(c)) { espiarBiblioteca(r, onde); return true; }
      const l = onde?.startLineNumber || onde?.lineNumber || 1;
      irPara(c, l, onde?.startColumn || onde?.column || 1);
      return true;
    },
  });
  const t = monaco.KeyMod, k = monaco.KeyCode;
  for (const e of [ed, dif.getModifiedEditor()]) {
    e.addCommand(t.CtrlCmd | k.KeyS, () => salvarTudo());
    e.addCommand(t.CtrlCmd | k.KeyP, () => irParaArquivo());
  }
  ed.onDidChangeCursorSelection(e => { if (!e.selection.isEmpty() || !e.oldSelections?.[0] || e.oldSelections[0].positionLineNumber !== e.oldSelections[0].selectionStartLineNumber) linhaAtual(); });
  // No código, o teclado do Android entra sem corretor; nos campos comuns, com ele.
  for (const e of [ed, dif.getModifiedEditor()]) { e.onDidFocusEditorText(() => aparelho('teclado', editando ? '1' : '0')); e.onDidBlurEditorText(() => aparelho('teclado', '0')); }
  toques(); pinca();
}

// ── arquivos abertos ─────────────────────────────────────────────────────

async function carregar(c: string): Promise<Aberto | string> {
  const ja = abertos.get(c);
  if (ja) return ja;
  const s = await pedir('ler', cheio(c)), p = s.split('\0', 3), texto = s.slice(p[0].length + p[1].length + p[2].length + 3);
  if (p[2] === 'binario') return 'Este arquivo não é de texto.';
  if (p[2] === 'grande') return 'Este arquivo passa de 5 MB e travaria a leitura.';
  let m = monaco.editor.getModel(uri(c));
  if (m) { m.setValue(texto); monaco.editor.setModelLanguage(m, linguaDe(c)); } else m = monaco.editor.createModel(texto, linguaDe(c), uri(c));
  m.detectIndentation(true, 2);
  const a: Aberto = { modelo: m, data: +p[0], codificacao: p[2], salvo: m.getAlternativeVersionId(), base: null, autoria: null };
  abertos.set(c, a);
  m.onDidChangeContent(() => mudou(c, a));
  lerGit(c, a);
  return a;
}

const sujo = (a: Aberto) => a.modelo.getAlternativeVersionId() !== a.salvo;
const relogios = new Map<string, number>();

function mudou(c: string, a: Aberto) {
  if (abertos.get(c) !== a) return;
  if (atual?.caminho === c && atual.previa) { atual.previa = false; desenharAbas(); }
  fantasma.clear();
  clearTimeout(relogios.get(c));
  relogios.set(c, window.setTimeout(() => salvar(c), 900));
  marcar();
}

const gravando = new Map<string, Promise<void>>();
function salvar(c: string): Promise<void> {
  const p = (gravando.get(c) || Promise.resolve()).then(() => gravarUm(c));
  gravando.set(c, p);
  return p;
}
async function gravarUm(c: string, forcar = false) {
  const a = abertos.get(c);
  if (!a || !sujo(a)) return;
  clearTimeout(relogios.get(c));
  const v = a.modelo.getAlternativeVersionId();
  try {
    a.data = +await pedir('gravar', cheio(c), a.codificacao, String(forcar ? 0 : a.data), a.modelo.getValue());
    a.salvo = v;
    if (fontes.has(c)) fontes.set(c, a.modelo.getValue());
    lerAutoria(c, a);
    atualizarEstado();
  } catch (e: any) {
    if (e.message !== 'MUDOU') return falhou(e);
    const meu = await confirmar('O arquivo mudou fora do Traço', ultimoNome(c) + ' foi alterado por outro app, talvez por uma sincronização. Qual versão vale?', 'A que estou editando');
    if (meu) return gravarUm(c, true);
    await recarregar(c, a);
  }
}
async function salvarTudo() { folha?.nota.terminar(); await Promise.all([...abertos.keys()].map(salvar)); }

async function recarregar(c: string, a: Aberto) {
  const s = await pedir('ler', cheio(c)), p = s.split('\0', 3);
  if (p[2] === 'binario' || p[2] === 'grande') return;
  a.data = +p[0]; a.codificacao = p[2];
  const texto = s.slice(p[0].length + p[1].length + p[2].length + 3);
  if (texto !== a.modelo.getValue()) {
    const vista = atual?.caminho === c && atual.tipo === 'texto' ? ed.saveViewState() : null;
    abertos.delete(c); // a troca não é uma edição da pessoa
    a.modelo.setValue(texto);
    abertos.set(c, a);
    if (vista) ed.restoreViewState(vista);
  }
  a.salvo = a.modelo.getAlternativeVersionId();
  if (fontes.has(c)) fontes.set(c, texto);
  if (folha?.caminho === c) folha.nota.desenhar();
  lerGit(c, a);
}

/** O app voltou para a frente: outros apps podem ter mexido nos arquivos. */
let acordando = false;
async function acordar() {
  if (!raiz || acordando) return;
  acordando = true;
  folha?.nota.terminar();
  try {
    const l = [...abertos.entries()];
    const d = partes(await pedir('datas', ...l.map(x => cheio(x[0]))));
    for (let i = 0; i < l.length; i++) {
      const [c, a] = l[i];
      if (+d[i] === 0) { if (!sujo(a)) for (const x of abas.filter(x => x.caminho === c && x.tipo !== 'diff')) await fechar(x); }
      else if (+d[i] !== a.data) { if (sujo(a)) salvar(c); else await recarregar(c, a); }
      else lerGit(c, a);
    }
    filhos.clear();
    await Promise.all([atualizarEstado(), listarProjeto()]);
    if (painel === 'historico' && filtro.tipo === 'projeto') carregarHistorico();
  } catch (e) { falhou(e); } finally { acordando = false; }
}

function abaDe(id: string, cria: () => Aba): Aba {
  let a = abas.find(x => x.id === id);
  if (a) return a;
  a = cria();
  const i = abas.findIndex(x => x.previa && (x.tipo === 'diff') === (a!.tipo === 'diff'));
  if (a.previa && i >= 0) { const v = abas[i]; abas[i] = a; largar(v); } else abas.push(a);
  return a;
}

async function abrir(c: string, previa = true) {
  try {
    if (/\.(png|jpe?g|gif|webp|ico|bmp|avif)$/i.test(c)) return mostrar(abaDe('i:' + c, () => ({ id: 'i:' + c, tipo: 'imagem', caminho: c, titulo: ultimoNome(c), previa })));
    const r = await carregar(c);
    if (typeof r === 'string') return mostrar(abaDe('o:' + c, () => ({ id: 'o:' + c, tipo: 'outro', caminho: c, titulo: ultimoNome(c), previa, motivo: r })));
    if (linguaDe(c) === 'markdown' && !abas.some(x => x.id === c)) return mostrar(abaDe('n:' + c, () => ({ id: 'n:' + c, tipo: 'nota', caminho: c, titulo: ultimoNome(c), previa })));
    mostrar(abaDe(c, () => ({ id: c, tipo: 'texto', caminho: c, titulo: ultimoNome(c), previa })));
  } catch (e) { falhou(e); }
}

async function irPara(c: string, linha: number, coluna = 1, trecho?: number) {
  if (atual?.tipo === 'texto') voltas.push({ caminho: atual.caminho, linha: ed.getPosition()?.lineNumber || 1 });
  if (voltas.length > 50) voltas.shift();
  const r = await carregar(c).catch(e => { falhou(e); return ''; });
  if (typeof r === 'string') return;
  mostrar(abaDe(c, () => ({ id: c, tipo: 'texto', caminho: c, titulo: ultimoNome(c), previa: true })));
  ed.setPosition({ lineNumber: linha, column: coluna });
  ed.revealLineInCenter(linha);
  achados.set(trecho ? [{ range: new monaco.Range(linha, coluna, linha, coluna + trecho), options: { className: 'achei' } }] : []);
}
async function voltarLugar() {
  const v = voltas.pop();
  if (!v) return false;
  await irPara(v.caminho, v.linha);
  voltas.pop();
  botoesTopo();
  return true;
}

function espiarBiblioteca(r: monaco.Uri, onde: any) {
  const c = r.path.slice(raiz.length + 1), t = fontes.get(c) ?? monaco.editor.getModel(r)?.getValue();
  if (t == null) return;
  const id = 'b:' + c;
  const a = abaDe(id, () => ({ id, tipo: 'texto', caminho: c, titulo: ultimoNome(c), previa: true, depois: monaco.editor.createModel(t, 'typescript', monaco.Uri.from({ scheme: 'biblioteca', path: '/' + c })) }));
  voltas.push({ caminho: atual!.caminho, linha: ed.getPosition()?.lineNumber || 1 });
  mostrar(a);
  if (onde) ed.revealLineInCenter(onde.startLineNumber || onde.lineNumber || 1);
}

function guardarVista() {
  if (atual?.tipo === 'texto') atual.rolagem = ed.saveViewState();
  if (atual?.tipo === 'diff') atual.rolagem = dif.saveViewState();
  if (atual?.tipo === 'nota') { folha?.nota.terminar(); atual.rolagem = $doc.scrollTop; }
}

function mostrar(a: Aba | null) {
  if (a !== atual) guardarVista();
  const mesma = a === atual;
  if (a?.tipo !== 'nota') { folha?.nota.terminar(); folha = null; $barraNota.hidden = true; }
  atual = a;
  $ed.hidden = a?.tipo !== 'texto'; $dif.hidden = a?.tipo !== 'diff'; $doc.hidden = !!a && (a.tipo === 'texto' || a.tipo === 'diff');
  if (!a) {
    ed.setModel(null);
    $doc.replaceChildren(h('div.nada', {}, h('div', {}, 'Escolha um arquivo para ler.', h('br'), h('button.b', { estilo: 'margin-top:16px', onclick: irParaArquivo }, icone('search'), 'Ir para arquivo'))));
  } else if (a.tipo === 'texto') {
    const m = a.depois || abertos.get(a.caminho)!.modelo;
    if (ed.getModel() !== m) { ed.setModel(m); if (a.rolagem) ed.restoreViewState(a.rolagem); }
    ed.updateOptions({ readOnly: !editando || !!a.depois, domReadOnly: !editando || !!a.depois });
  } else if (a.tipo === 'diff') {
    if (!mesma) { dif.setModel({ original: a.antes!, modified: a.depois! }); if (a.rolagem) dif.restoreViewState(a.rolagem); }
    const vivo = abertos.get(a.caminho)?.modelo === a.depois;
    dif.updateOptions({ readOnly: !editando || !vivo }); dif.getModifiedEditor().updateOptions({ domReadOnly: !editando || !vivo });
  } else if (a.tipo === 'imagem') $doc.replaceChildren(h('div.foto', {}, h('img', { src: disco(cheio(a.caminho)), alt: a.titulo })));
  else if (a.tipo === 'nota') nota(a);
  else $doc.replaceChildren(h('div.nada', {}, a.motivo!));
  if (estreito() && a) mostrarPainel('');
  if (a && !mesma && !a.depois) for (let p = pastaDe(a.caminho); p; p = pastaDe(p)) expandidas.add(p);
  desenharAbas(); marcar(); linhaAtual(); rodape(); lembrarLugar(); colunaAutores();
  $teclas.hidden = !(editando && a && (a.tipo === 'texto' || a.tipo === 'diff'));
  if (painel === 'arquivos') desenharArvore();
}

function largar(a: Aba) {
  if (atual === a) { guardarVista(); atual = null; ed.setModel(null); dif.setModel(null); }
  if (a.tipo === 'diff') { if (dif.getModel()?.original === a.antes) dif.setModel(null); a.antes?.dispose(); if (abertos.get(a.caminho)?.modelo !== a.depois) a.depois?.dispose(); }
  if (a.id.startsWith('b:')) a.depois?.dispose();
  const x = abertos.get(a.caminho);
  if (x && !abas.some(y => y !== a && y.caminho === a.caminho && (y.tipo !== 'diff' || y.depois === x.modelo))) {
    abertos.delete(a.caminho);
    const estava = fontes.get(a.caminho), novo = x.modelo.getValue();
    x.modelo.dispose();
    if (estava != null && estava !== novo) fontes.set(a.caminho, novo);
    if (estava != null) agendarBibliotecas();
  }
}

async function fechar(a: Aba) {
  await salvar(a.caminho);
  const i = abas.indexOf(a);
  if (i < 0) return;
  const era = atual === a;
  abas.splice(i, 1);
  largar(a);
  if (era) mostrar(abas[Math.min(i, abas.length - 1)] || null); else { desenharAbas(); lembrarLugar(); }
}

function desenharAbas() {
  $abas.replaceChildren(...abas.map(a => {
    const m = estado.mudancas.find(x => x.caminho === a.caminho);
    return h('div.aba', { classe: (a === atual ? 'on ' : '') + (a.previa ? 'previa' : ''), role: 'tab', title: a.caminho, onclick: () => a === atual ? (a.previa = false, desenharAbas()) : mostrar(a), onauxclick: () => fechar(a) },
      a.tipo === 'diff' ? icone('git-compare') : figura(a.caminho), h('span', { texto: a.titulo, classe: m && a.tipo !== 'diff' ? 'g' + m.letra : '' }), botao('close', 'Fechar', () => fechar(a)));
  }));
  $abas.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $caminho.replaceChildren(...(atual ? [h('span', { texto: atual.caminho.split('/').join(' › ') }), atual.commit && h('span', { texto: '· ' + atual.commit.id.slice(0, 7) + ' ' + atual.commit.titulo })].filter(Boolean) as Node[] : []));
  $caminho.hidden = !atual;
  botoesTopo();
}

function botoesTopo() {
  const a = atual, b: HTMLElement[] = [];
  if (voltas.length) b.push(botao('arrow-left', 'Voltar ao lugar anterior', voltarLugar));
  if (a?.tipo === 'diff') {
    b.push(botao('arrow-up', 'Mudança anterior', () => dif.goToDiff('previous')), botao('arrow-down', 'Próxima mudança', () => dif.goToDiff('next')));
    b.push(botao('split-horizontal', op.ladoALado ? 'Ver em uma coluna' : 'Ver lado a lado', () => { op.ladoALado = !op.ladoALado; opcoesDiff(); guardarOpcoes(); botoesTopo(); }, 'so-largo' + (op.ladoALado ? ' on' : '')));
    b.push(botao('fold', 'Ocultar linhas iguais', () => { op.ocultarIguais = !op.ocultarIguais; opcoesDiff(); guardarOpcoes(); botoesTopo(); }, op.ocultarIguais ? 'on' : ''));
    b.push(botao('go-to-file', 'Abrir o arquivo', () => irPara(a.caminho, dif.getModifiedEditor().getPosition()?.lineNumber || 1)));
  } else if (a && a.tipo !== 'outro') {
    if (a.tipo === 'nota' && !op.notaTravada) b.push(botao('discard', 'Desfazer', () => { folha?.nota.terminar(); (abertos.get(a.caminho)!.modelo as any).undo(); folha?.nota.desenhar(); }));
    if (linguaDe(a.caminho) === 'markdown') b.push(botao(a.tipo === 'nota' ? 'code' : 'open-preview', a.tipo === 'nota' ? 'Ver o Markdown' : 'Ver formatado', () => alternarNota(a)));
    if (a.tipo === 'texto' && !a.depois) {
      if (git && marcasDe(abertos.get(a.caminho)!).length) b.push(botao('git-compare', 'Ver o que mudou', () => verAlteracoes()));
      if (git) b.push(botao('account', 'Autor de cada linha', () => { verAutores = !verAutores; colunaAutores(); botoesTopo(); }, 'so-largo' + (verAutores ? ' on' : '')));
      b.push(botao('list-tree', 'Símbolos do arquivo', () => { ed.focus(); ed.trigger('traco', 'editor.action.quickOutline', null); }));
      b.push(botao('search', 'Localizar', () => { ed.focus(); ed.trigger('traco', 'actions.find', null); }));
    }
  }
  if (a && !a.id.startsWith('b:') && (a.tipo === 'texto' || a.tipo === 'diff' && a.depois === abertos.get(a.caminho)?.modelo)) b.push(botao(editando ? 'book' : 'edit', editando ? 'Voltar à leitura' : 'Editar', alternarEdicao, editando ? 'on' : ''));
  if (a?.tipo === 'nota') b.push(botao(op.notaTravada ? 'lock' : 'unlock', op.notaTravada ? 'Permitir edição' : 'Travar para só ler', () => { op.notaTravada = !op.notaTravada; guardarOpcoes(); folha?.nota.terminar(); mostrar(atual); aviso(op.notaTravada ? 'Só leitura' : 'Toque no texto e escreva.'); }));
  if (a) b.push(botao('ellipsis', 'Mais', e => menuArquivo(e, a.caminho, true)));
  $botoes.replaceChildren(...b);
  $botoes.hidden = !b.length;
}

function alternarEdicao() {
  editando = !editando;
  folha?.nota.terminar();
  mostrar(atual);
  if (editando && atual?.tipo === 'texto') ed.focus(); else (document.activeElement as HTMLElement)?.blur();
  aviso(editando ? 'Editando. O Traço salva sozinho.' : 'Modo leitura');
}

function alternarNota(a: Aba) {
  const c = a.caminho, novo: Aba = a.tipo === 'nota' ? { id: c, tipo: 'texto', caminho: c, titulo: a.titulo, previa: a.previa } : { id: 'n:' + c, tipo: 'nota', caminho: c, titulo: a.titulo, previa: a.previa };
  const outra = abas.find(x => x.id === novo.id);
  if (outra) return mostrar(outra);
  guardarVista(); atual = null; ed.setModel(null);
  abas[abas.indexOf(a)] = novo;
  mostrar(novo);
}

const resolver = (base: string, alvo: string) => {
  const p = (alvo.startsWith('/') ? [] : pastaDe(base).split('/').filter(Boolean));
  for (const x of alvo.split('/')) x === '..' ? p.pop() : x && x !== '.' && p.push(x);
  return p.join('/');
};
let folha: { caminho: string; nota: Nota } | null = null;
function nota(a: Aba) {
  if (folha?.caminho !== a.caminho || !folha.nota.el.isConnected) {
    const m = () => abertos.get(a.caminho)!.modelo, LF = monaco.editor.EndOfLinePreference.LF;
    folha = { caminho: a.caminho, nota: new Nota({
      fonte: () => m().getValue(LF),
      trocar: l => {
        const x = m(), txt = x.getValue(LF), p = (i: number) => { const c = txt.slice(0, i).split('\n'); return [c.length, c[c.length - 1].length + 1]; };
        x.pushStackElement();
        x.pushEditOperations([], l.map(k => { const [a1, a2] = p(k.a), [b1, b2] = p(k.b); return { range: new monaco.Range(a1, a2, b1, b2), text: k.texto }; }), () => null);
        x.pushStackElement();
      },
      enfeitar: e => enfeitar(e, a.caminho),
      foco: sim => { $barraNota.hidden = !sim; },
      recusar: t => { copiar(t); aviso('Não consegui mudar só esse trecho. Seu texto foi copiado; use o botão </> para editar o Markdown.', true); },
    }) };
    $barraNota.hidden = true;
    $doc.replaceChildren(folha.nota.el); $doc.scrollTop = a.rolagem || 0;
  }
  folha.nota.modo(!op.notaTravada);
}

/** Imagens, links e cores de código dentro do texto formatado. */
async function enfeitar(e: HTMLElement, caminho: string) {
  for (const i of e.querySelectorAll('img')) {
    const s = i.getAttribute('src') || '';
    if (!/^[a-z]+:|^\/\//i.test(s)) i.src = disco(cheio(resolver(caminho, decodeURI(s.split(/[?#]/)[0]))));
    else if (!s.startsWith('data:')) i.replaceWith(h('em', { 'data-n': '', contenteditable: 'false', texto: '[imagem da internet' + (i.alt ? ': ' + i.alt : '') + ']' }));
  }
  for (const l of e.querySelectorAll('a')) l.addEventListener('click', ev => {
    ev.preventDefault();
    if (l.closest('[data-b]')?.contains(document.activeElement)) return;
    const s = l.getAttribute('href') || '';
    if (/^https?:/i.test(s)) aparelho('abrir', s);
    else if (s.startsWith('#')) [...$doc.querySelectorAll('h1,h2,h3,h4,h5')].find(x => slug(x.textContent!) === decodeURIComponent(s.slice(1)).toLowerCase())?.scrollIntoView();
    else if (s) abrir(resolver(caminho, decodeURI(s.split('#')[0])));
  });
  for (const p of e.querySelectorAll('pre > code')) {
    const l = /language-(\w+)/.exec(p.className)?.[1];
    if (l === 'mermaid') { diagrama(p as HTMLElement, tema); continue; }
    if (l) { const html = await monaco.editor.colorize(p.textContent!, linguaDe('x.' + ({ typescript: 'ts', javascript: 'js', bash: 'sh', shell: 'sh', python: 'py', delphi: 'pas', pascal: 'pas' } as any)[l] || 'x.' + l), {}); if (p !== document.activeElement) p.innerHTML = html.replace(/(<br\/?>)+$/, '').replace(/<br\/?>/g, '\n').replace(/&nbsp;|&#160;|\u00a0/g, ' '); }
  }
}
const slug = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');

// ── Git dentro do editor ─────────────────────────────────────────────────

async function lerGit(c: string, a: Aberto) {
  if (!git) return;
  try {
    a.base = await git.conteudo('HEAD', c);
    if (atual?.caminho === c) { marcar(); botoesTopo(); }
    await lerAutoria(c, a);
  } catch { /* o arquivo continua legível sem o Git */ }
}
async function lerAutoria(c: string, a: Aberto) {
  if (!git) return;
  const v = a.modelo.getAlternativeVersionId();
  const l = await git.autoria(c).catch(() => []);
  if (a.modelo.isDisposed() || v !== a.modelo.getAlternativeVersionId()) return;
  a.autoria = l;
  if (atual?.caminho === c) { linhaAtual(); colunaAutores(); }
}

interface Marca { tipo: 'mais' | 'muda' | 'menos'; de: number; ate: number }
function marcasDe(a: Aberto | undefined): Marca[] {
  if (!git || !a || a.base == null) return [];
  if (a.base === '' && !estado.mudancas.some(m => m.caminho === caminhoDe(a))) return [];
  const antes = a.base === '' ? [] : a.base.split(/\r\n|\r|\n/), depois = a.modelo.getLinesContent();
  const d = diffArrays(antes, depois, { maxEditLength: 4000, timeout: 150 } as any);
  const r: Marca[] = [];
  let n = 1;
  for (let i = 0; d && i < d.length; i++) {
    const x = d[i], q = x.value.length;
    if (x.added) { r.push({ tipo: d[i - 1]?.removed ? 'muda' : 'mais', de: n, ate: n + q - 1 }); n += q; }
    else if (x.removed) { if (!d[i + 1]?.added) r.push({ tipo: 'menos', de: Math.max(1, n - 1), ate: Math.max(1, n - 1) }); else { i++; r.push({ tipo: 'muda', de: n, ate: n + d[i].value.length - 1 }); n += d[i].value.length; } }
    else n += q;
  }
  return r;
}
const caminhoDe = (a: Aberto) => { for (const [c, x] of abertos) if (x === a) return c; return ''; };

function marcar() {
  if (atual?.tipo !== 'texto' || atual.depois) return marcas?.clear();
  const cor = { mais: tema.cores[2], muda: tema.cores[4], menos: tema.cores[1] };
  marcas.set(marcasDe(abertos.get(atual.caminho)).map(m => ({ range: new monaco.Range(m.de, 1, m.ate, 1), options: { isWholeLine: true, linesDecorationsClassName: 'm-' + m.tipo, overviewRuler: { color: cor[m.tipo], position: monaco.editor.OverviewRulerLane.Left } } })));
}

let verAutores = false;
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
const bola = (n: string) => { let s = 0; for (const x of n) s = s * 31 + x.charCodeAt(0) >>> 0; return h('span.bola', { estilo: `background:var(--c${1 + s % 6})`, texto: iniciais(n) || '?' }); };

function colunaAutores() {
  const a = atual?.tipo === 'texto' && !atual.depois ? abertos.get(atual.caminho) : null;
  const on = verAutores && !!a?.autoria?.length;
  $centro.classList.toggle('autores', on);
  ed.updateOptions(on ? {
    lineNumbersMinChars: 30,
    lineNumbers: (n: number) => {
      if (n > a!.autoria!.length) return ' '.repeat(26) + String(n).padStart(5);
      const x = a!.autoria![n - 1], y = a!.autoria![n - 2], num = String(n).padStart(5);
      if (n > 1 && x?.id === y?.id) return ' '.repeat(26) + num;
      const quem = x ? x.autor.split(' ')[0].slice(0, 10).padEnd(11) + haQuanto(x.data).replace('há ', '').replace(/ minutos?/, ' min') : 'Você agora';
      return quem.slice(0, 25).padEnd(26) + num;
    },
  } : { lineNumbers: 'on', lineNumbersMinChars: 4 });
}

function linhaAtual() {
  const a = atual?.tipo === 'texto' ? atual : null, p = ed?.getPosition();
  $contexto.hidden = !a || !p;
  if (!a || !p) return fantasma?.clear();
  const x = abertos.get(a.caminho), limpo = !!x && !sujo(x), quem = !a.depois && limpo ? x!.autoria?.[p.lineNumber - 1] : undefined;
  const m = ed.getModel()!;
  const nova = !a.depois && limpo && x!.autoria?.length && p.lineNumber <= x!.autoria.length && !quem;
  fantasma.set(op.autoria && quem && m.getLineLength(p.lineNumber) ? [{ range: new monaco.Range(p.lineNumber, m.getLineMaxColumn(p.lineNumber), p.lineNumber, m.getLineMaxColumn(p.lineNumber)), options: { showIfCollapsed: true, after: { content: '\u00a0'.repeat(6) + quem.autor + ', ' + haQuanto(quem.data) + ' • ' + quem.titulo.slice(0, 70), inlineClassName: 'autoria', cursorStops: monaco.editor.InjectedTextCursorStops.None } } } as any] : []);
  const pal = m.getWordAtPosition(p), ts = /^(type|java)script/.test(m.getLanguageId());
  const sel = ed.getSelection()!, nl = sel.endLineNumber - sel.startLineNumber + 1;
  if (!sel.isEmpty()) {
    $contexto.replaceChildren(h('div.quem', {}, h('span', { texto: nl > 1 ? nl + ' linhas selecionadas' : 'Trecho selecionado' })),
      h('button.acao', { onpointerdown: (e: Event) => e.preventDefault(), onclick: () => copiar(m.getValueInRange(ed.getSelection()!)) }, icone('copy'), h('span', { texto: 'Copiar' })),
      h('button.acao', { 'aria-label': 'Limpar seleção', onpointerdown: (e: Event) => e.preventDefault(), onclick: () => ed.setPosition(ed.getPosition()!) }, icone('close')));
    return;
  }
  $contexto.replaceChildren(
    quem ? h('button.quem', { onclick: () => cartao(quem) }, bola(quem.autor), h('span', {}, h('b', { texto: quem.autor }), ' ' + haQuanto(quem.data) + ' • ' + quem.titulo))
      : h('div.quem', {}, h('span', { texto: nova ? 'Linha alterada por você, ainda sem commit' : git || !raiz ? '' : 'Pasta sem Git' })),
    ...(ts && pal && /^[A-Za-z_$]/.test(pal.word) && a.depois?.uri.scheme !== 'biblioteca' ? [acao('symbol-method', 'Definição', 'editor.action.revealDefinition'), acao('references', 'Referências', 'editor.action.goToReferences'), acao('info', 'Tipo', 'editor.action.showHover')] : []));
}
const acao = (i: string, n: string, id: string) => h('button.acao', { 'aria-label': n, onpointerdown: (e: Event) => e.preventDefault(), onclick: () => { ed.focus(); ed.trigger('traco', id, id.endsWith('showHover') ? { focus: 'noAutoFocus' } : null); } }, icone(i), h('span', { texto: n }));

async function cartao(q: Autoria) {
  const c = await git!.commit(q.id).catch(() => null);
  if (!c) return;
  const linha = ed.getPosition()!.lineNumber, onde = atual!.caminho;
  const fim = janela([
    h('div.lado', { estilo: 'gap:12px' }, bola(c.autor), h('div', {}, h('b', { texto: c.autor }), h('p', { texto: dataCheia(c.data) + ' · ' + haQuanto(c.data) }))),
    h('h2', { texto: c.titulo }), c.corpo && h('p', { estilo: 'white-space:pre-wrap', texto: c.corpo }), h('p', { texto: 'Commit ' + c.id.slice(0, 10) }),
    h('div.acoes', {},
      h('button.b', { onclick: () => { fim(); filtrar({ tipo: 'linha', caminho: onde, linha, autoria: q }); } }, 'História da linha'),
      h('button.b', { onclick: () => { fim(); filtrar({ tipo: 'projeto', abrir: c }); } }, 'Ver o commit'),
      h('button.b.cheio', { onclick: () => { fim(); compararCommit(c, q.caminhoLa); } }, 'Ver a mudança')),
  ]);
}

function opcoesDiff() {
  dif.updateOptions({ renderSideBySide: op.ladoALado, hideUnchangedRegions: { enabled: op.ocultarIguais, contextLineCount: 4, minimumLineCount: 4, revealLineCount: 20 } });
}

const versao = (id: string, c: string, t: string) => monaco.editor.createModel(t, linguaDe(c), monaco.Uri.from({ scheme: 'versao', path: '/' + c, query: id + '.' + Math.random().toString(36).slice(2) }));

/** O arquivo de agora comparado com o último commit (ou só com o que está preparado). */
async function verAlteracoes(linha = 0, c = atual!.caminho) {
  if (!git) return;
  const x = await carregar(c).catch(() => '');
  const id = 'd:' + c, m = estado.mudancas.find(y => y.caminho === c && y.antes);
  const base = await git.conteudo('HEAD', m?.antes || c);
  if (base == null || typeof x === 'string' && x) return aviso('Este arquivo não é de texto.');
  const sumiu = typeof x === 'string';
  mostrar(abaDe(id, () => ({ id, tipo: 'diff', caminho: c, titulo: ultimoNome(c), previa: true, antes: versao('HEAD', c, base), depois: sumiu ? versao('agora', c, '') : x.modelo })));
  if (linha) setTimeout(() => dif.getModifiedEditor().revealLineInCenter(linha), 150);
}

async function compararCommit(c: Commit, caminho: string, antes?: string) {
  if (!git) return;
  try {
    const f = antes ? undefined : (await git.arquivosDo(c)).find(x => x.caminho === caminho);
    const [a, b] = await Promise.all([git.conteudo(c.pais[0] || '', antes || f?.antes || caminho), git.conteudo(c.id, caminho)]);
    if (a == null || b == null) return aviso('Este arquivo não é de texto.');
    const id = 'c:' + c.id + ':' + caminho;
    mostrar(abaDe(id, () => ({ id, tipo: 'diff', caminho, titulo: ultimoNome(caminho) + ' · ' + c.id.slice(0, 7), previa: true, commit: c, antes: versao(c.pais[0] || 'nada', caminho, a), depois: versao(c.id, caminho, b) })));
  } catch (e) { falhou(e); }
}

let vezEstado = 0;
async function atualizarEstado() {
  if (!git) return;
  const v = ++vezEstado;
  try {
    const e = await git.estado();
    if (v !== vezEstado) return;
    estado = e;
  } catch (e) { return falhou(e); }
  desenharLateral(); rodape(); desenharAbas(); marcar();
  if (painel === 'arquivos') desenharArvore();
  if (painel === 'mudancas') desenharMudancas();
}

// ── lateral e painéis ────────────────────────────────────────────────────

function desenharLateral() {
  const n = new Set(estado.mudancas.map(m => m.caminho)).size;
  const b = (p: Painel, i: string, nome: string, selo = 0) => h('button', { classe: painel === p ? 'on' : '', title: nome, 'aria-label': nome, onclick: () => mostrarPainel(painel === p ? '' : p) }, icone(i), selo > 0 && h('span.selo', { texto: selo > 99 ? '99+' : String(selo) }));
  $lateral.replaceChildren(...[b('arquivos', 'files', 'Arquivos'), b('buscar', 'search', 'Buscar no projeto'), git && b('mudancas', 'source-control', 'Alterações', n), git && b('historico', 'history', 'Histórico'), h('i'),
    h('button', { title: 'Cores', 'aria-label': 'Cores', onclick: () => escolherCores() }, icone('symbol-color')), h('button', { title: 'Ajustes', 'aria-label': 'Ajustes', onclick: ajustes }, icone('settings-gear'))].filter(Boolean) as Node[]);
}

function mostrarPainel(p: Painel | '') {
  if (p === painel && p !== 'historico') return;
  painel = p;
  $painel.hidden = !p;
  desenharLateral();
  if (p === 'arquivos') desenharArvore();
  if (p === 'buscar') desenharBusca();
  if (p === 'mudancas') { desenharMudancas(); atualizarEstado(); }
  if (p === 'historico') { desenharHistorico(); carregarHistorico(); }
}

const ordem = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
async function lerPasta(d: string) {
  const l = partes(await pedir('listar', d ? cheio(d) : raiz)).filter(x => x.slice(1) !== '.git');
  l.sort((a, b) => a[0] === b[0] ? ordem.compare(a.slice(1), b.slice(1)) : a[0] === 'd' ? -1 : 1);
  filhos.set(d, l);
  return l;
}

let vezArvore = 0;
async function desenharArvore() {
  const v = ++vezArvore;
  const letras = new Map<string, string>(), pastas = new Map<string, string>();
  for (const m of estado.mudancas) {
    letras.set(m.caminho, m.letra);
    for (let p = pastaDe(m.caminho); p; p = pastaDe(p)) if (pastas.get(p) !== 'M') pastas.set(p, m.letra === 'U' || m.letra === 'A' ? 'U' : 'M');
  }
  const linhas: HTMLElement[] = [];
  const andar = async (d: string, nivel: number, ig: boolean): Promise<void> => {
    for (const x of filhos.get(d) || await lerPasta(d).catch(() => [])) {
      const nome = x.slice(1), c = d ? d + '/' + nome : nome, dir = x[0] === 'd', g = ig || ignorados.has(c), l = dir ? pastas.get(c) : letras.get(c), on = expandidas.has(c);
      linhas.push(h('button.linha', { classe: (g ? 'ig ' : '') + (atual?.caminho === c ? 'on' : ''), estilo: `padding-left:${10 + nivel * 14}px`, 'data-c': c, oncontextmenu: (e: MouseEvent) => { e.preventDefault(); menuArquivo(e, c, false, dir); },
        onclick: () => { if (!dir) return abrir(c); on ? expandidas.delete(c) : expandidas.add(c); desenharArvore(); } },
        dir ? icone(on ? 'chevron-down' : 'chevron-right') : figura(nome), h('span.nome', { texto: nome, classe: l ? 'g' + l : '' }), h('span.resto'), l && h('span.letra', { classe: 'g' + l, texto: dir ? '•' : l })));
      if (dir && on) await andar(c, nivel + 1, g);
    }
  };
  await andar('', 0, false);
  if (v !== vezArvore || painel !== 'arquivos') return;
  const velho = $painel.querySelector('.rola.arv'), y = velho?.scrollTop || 0;
  const r = h('div.rola.arv', {}, linhas.length ? linhas : h('div.recado', { texto: 'Pasta vazia.' }));
  $painel.replaceChildren(h('div.titulo', {}, h('span', { texto: ultimoNome(raiz) }), botao('go-to-file', 'Ir para arquivo', irParaArquivo), botao('new-file', 'Novo arquivo', () => novo('')), botao('collapse-all', 'Fechar pastas', () => { expandidas.clear(); desenharArvore(); }), botao('folder-library', 'Trocar de projeto', inicio)), r);
  r.scrollTop = y;
}

async function novo(d: string, pasta = false) {
  const r = await perguntar(pasta ? 'Nova pasta' : 'Novo arquivo', [{ dica: pasta ? 'nome-da-pasta' : 'nome.tsx' }], 'Criar', 'Em ' + (d || ultimoNome(raiz)));
  if (!r) return;
  const c = resolver('', (d ? d + '/' : '') + r[0]);
  try {
    await pedir('criar', cheio(c), pasta ? 'pasta' : 'arquivo');
    for (let p = pastaDe(c); p; p = pastaDe(p)) expandidas.add(p);
    filhos.clear();
    await Promise.all([atualizarEstado(), listarProjeto()]);
    desenharArvore();
    if (!pasta) { editando = true; abrir(c, false); }
  } catch (e) { falhou(e); }
}

function menuArquivo(e: MouseEvent, c: string, aberto: boolean, pasta = false) {
  menu(e, [
    ...(pasta ? [['new-file', 'Novo arquivo', () => novo(c)], ['new-folder', 'Nova pasta', () => novo(c, true)], null] as any : []),
    ...(git && !pasta ? [['history', 'História do arquivo', () => filtrar({ tipo: 'arquivo', caminho: c })], ['git-compare', 'Comparar com o último commit', () => verAlteracoes(0, c)], ['account', 'Autor de cada linha', async () => { await irPara(c, atual?.caminho === c ? ed.getPosition()?.lineNumber || 1 : 1); verAutores = !verAutores; colunaAutores(); botoesTopo(); }], null] as any : []),
    ['copy', 'Copiar caminho', () => copiar(c)],
    ...(aberto && atual?.tipo === 'texto' ? [['clippy', 'Copiar o arquivo todo', () => copiar(ed.getModel()!.getValue())], ['check', 'Fechar as outras abas', async () => { for (const a of [...abas]) if (a !== atual) await fechar(a); }]] as any : []),
    null, ['edit', 'Renomear', () => renomear(c)], ['trash', 'Apagar', () => apagar(c, pasta)],
  ]);
}
const copiar = (t: string) => { if (window.Android) aparelho('copiar', t); else navigator.clipboard?.writeText(t); aviso('Copiado'); };

async function renomear(c: string) {
  const r = await perguntar('Renomear', [{ dica: 'novo nome', valor: ultimoNome(c) }], 'Renomear');
  if (!r || r[0] === ultimoNome(c)) return;
  const n = (pastaDe(c) ? pastaDe(c) + '/' : '') + r[0];
  try {
    await salvarTudo();
    await pedir('renomear', cheio(c), cheio(n));
    const era = atual?.caminho === c;
    for (const a of abas.filter(a => a.caminho === c || a.caminho.startsWith(c + '/'))) await fechar(a);
    filhos.clear(); await Promise.all([atualizarEstado(), listarProjeto()]); desenharArvore();
    if (era) abrir(n, false);
  } catch (e) { falhou(e); }
}
async function apagar(c: string, pasta: boolean) {
  if (!await confirmar('Apagar ' + ultimoNome(c) + '?', (pasta ? 'A pasta e tudo o que há nela serão apagados' : 'O arquivo será apagado') + ' do tablet. O que nunca entrou em um commit não pode ser recuperado.', 'Apagar', true)) return;
  try {
    for (const a of abas.filter(a => a.caminho === c || a.caminho.startsWith(c + '/'))) await fechar(a);
    await pedir('apagar', cheio(c));
    filhos.clear(); await Promise.all([atualizarEstado(), listarProjeto()]); desenharArvore();
  } catch (e) { falhou(e); }
}

// ── buscar ───────────────────────────────────────────────────────────────

const busca = { texto: '', regex: false, caixa: false, r: [] as Awaited<ReturnType<Git['buscar']>>, msg: '' };
let relogioBusca = 0, vezBusca = 0;
function desenharBusca() {
  const campo = h('input.campo', { type: 'search', placeholder: 'Buscar no projeto', valor: busca.texto, autocapitalize: 'off', spellcheck: 'false', oninput: () => { busca.texto = campo.value; clearTimeout(relogioBusca); relogioBusca = window.setTimeout(buscar, 350); } }) as HTMLInputElement;
  const chave = (k: 'regex' | 'caixa', i: string, n: string) => { const b = botao(i, n, () => { busca[k] = !busca[k]; b.classList.toggle('on', busca[k]); buscar(); }, busca[k] ? 'on' : ''); return b; };
  $painel.replaceChildren(h('div.titulo', {}, h('span', { texto: 'Buscar' }), chave('caixa', 'case-sensitive', 'Diferenciar maiúsculas'), chave('regex', 'regex', 'Expressão regular')), h('div.caixa', {}, campo), h('div.rola.bus'));
  desenharAchados();
  if (!busca.texto) campo.focus();
}
async function buscar() {
  const v = ++vezBusca;
  busca.r = []; busca.msg = '';
  if (busca.texto.length >= 2) {
    await salvarTudo();
    try { const r = await (git || new Git(raiz)).buscar(busca.texto, busca.regex, busca.caixa, !!git); if (v !== vezBusca) return; busca.r = r; if (!r.length) busca.msg = 'Nada encontrado.'; }
    catch (e: any) { if (v !== vezBusca) return; busca.msg = e.message; }
  }
  if (painel === 'buscar') desenharAchados();
}
function desenharAchados() {
  const alvo = $painel.querySelector('.rola.bus');
  if (!alvo) return;
  const g = new Map<string, typeof busca.r>();
  for (const x of busca.r) (g.get(x.caminho) || g.set(x.caminho, []).get(x.caminho)!).push(x);
  let re: RegExp | null = null;
  try { re = new RegExp(busca.regex ? busca.texto : busca.texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), busca.caixa ? '' : 'i'); } catch { }
  const f: HTMLElement[] = [];
  let n = 0;
  for (const [c, l] of g) {
    f.push(h('div.linha', { estilo: 'padding-left:14px', title: c }, figura(c), h('span.nome', { texto: ultimoNome(c) }), h('span.resto', { texto: pastaDe(c) }), h('span.num', { texto: String(l.length) })));
    for (const x of l.slice(0, 60)) {
      if (++n > 800) break;
      const m = re?.exec(x.texto), i = m?.index ?? 0, q = m?.[0].length || 0, ini = Math.max(0, i - 24);
      f.push(h('button.achado', { onclick: () => irPara(c, x.linha, i + 1, q) }, h('small', { texto: String(x.linha) }), (ini ? '…' : '') + x.texto.slice(ini, i).replace(/^\s+/, ''), h('mark', { texto: x.texto.slice(i, i + q) }), x.texto.slice(i + q, i + q + 120)));
    }
  }
  alvo.replaceChildren(...(f.length ? [h('div.secao', {}, h('span', { texto: `${busca.r.length}${busca.r.length >= 2000 ? '+' : ''} em ${g.size} ${g.size === 1 ? 'arquivo' : 'arquivos'}` })), ...f] : [h('div.recado', { texto: busca.msg || 'Digite ao menos duas letras.' })]));
}

/** Ctrl+P: abre um arquivo por pedaços do nome. */
function irParaArquivo() {
  const campo = h('input.campo', { placeholder: 'Nome do arquivo', autocapitalize: 'off', spellcheck: 'false', oninput: () => { sel = 0; ver(); }, onkeydown: (e: KeyboardEvent) => {
    if (e.key === 'Enter' && achou[sel]) ir(achou[sel]); else if (e.key === 'Escape') fecharJanela();
    else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, achou.length - 1); ver(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); ver(); e.preventDefault(); }
  } }) as HTMLInputElement;
  const l = h('div'); let sel = 0, achou: string[] = [];
  const nota = (c: string, q: string) => {
    const n = c.toLowerCase(), base = ultimoNome(n);
    if (base.startsWith(q)) return 1000 - base.length;
    if (base.includes(q)) return 800 - base.length;
    if (n.includes(q)) return 600 - n.length / 10;
    let i = 0; for (const x of n) if (x === q[i]) i++;
    return i === q.length ? 100 - n.length / 10 : -1;
  };
  const ver = () => {
    const q = campo.value.toLowerCase().replace(/\s+/g, '');
    achou = q ? lista.map(c => [c, nota(c, q)] as const).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1]).slice(0, 40).map(x => x[0]) : [...new Set([...abas.map(a => a.caminho), ...estado.mudancas.map(m => m.caminho), ...lista])].slice(0, 40);
    l.replaceChildren(...achou.map((c, i) => h('button.linha', { classe: i === sel ? 'on' : '', estilo: 'padding-left:8px;border-radius:6px', onclick: () => ir(c) }, figura(c), h('span.nome', { texto: ultimoNome(c) }), h('span.resto', { texto: pastaDe(c) }))));
  };
  const ir = (c: string) => { fim(); abrir(c); };
  const fim = janela([campo, l], 'alto');
  ver(); campo.focus();
}

// ── alterações ───────────────────────────────────────────────────────────

let mensagem = '';
function desenharMudancas() {
  if (painel !== 'mudancas') return;
  const velho = document.activeElement?.classList.contains('msg') ? document.activeElement as HTMLTextAreaElement : null, pos = velho?.selectionStart;
  const pre = estado.mudancas.filter(m => m.preparada), alt = estado.mudancas.filter(m => !m.preparada);
  const campo = h('textarea.campo.msg', { rows: 2, placeholder: 'Mensagem do commit', valor: mensagem, oninput: () => { mensagem = campo.value; b.toggleAttribute('disabled', !mensagem.trim() || !estado.mudancas.length); } }) as HTMLTextAreaElement;
  const b = h('button.b.cheio', { disabled: !mensagem.trim() || !estado.mudancas.length, onclick: commitar }, icone('check'), pre.length ? `Commit (${pre.length})` : 'Commit de tudo');
  const fazer = (f: () => Promise<any>) => async () => { try { await salvarTudo(); await f(); } catch (e) { falhou(e); } await atualizarEstado(); };
  const linha = (m: Mudanca) => h('button.linha', { estilo: 'padding-left:14px', title: m.caminho, onclick: () => verAlteracoes(0, m.caminho) }, figura(m.caminho), h('span.nome', { texto: ultimoNome(m.caminho), classe: 'g' + m.letra }), h('span.resto', { texto: m.antes ? 'era ' + m.antes : pastaDe(m.caminho) }),
    !m.preparada && botao('discard', 'Descartar', () => descartar(m)), botao(m.preparada ? 'remove' : 'add', m.preparada ? 'Tirar do commit' : 'Preparar para o commit', fazer(() => m.preparada ? git!.tirar(m.antes ? [m.caminho, m.antes] : [m.caminho], estado.vazio) : git!.preparar([m.caminho]))), h('span.letra', { classe: 'g' + m.letra, texto: m.letra }));
  const y = $painel.querySelector('.rola.mud')?.scrollTop || 0;
  const r = h('div.rola.mud', {},
    pre.length > 0 && h('div.secao', {}, h('span', { texto: 'Vão no commit' }), botao('remove', 'Tirar tudo', fazer(() => git!.tirar(['.'], estado.vazio)))), pre.map(linha),
    alt.length > 0 && h('div.secao', {}, h('span', { texto: 'Alterações' }), botao('add', 'Preparar tudo', fazer(() => git!.preparar(['.'])))), alt.map(linha),
    !estado.mudancas.length && h('div.recado', { texto: 'Nada alterado desde o último commit.' }));
  $painel.replaceChildren(h('div.titulo', {}, h('span', { texto: 'Alterações' }), botao('refresh', 'Atualizar', acordar)), h('div.caixa', {}, campo, b,
    (estado.frente > 0 || estado.atras > 0) && h('p', { estilo: 'margin:0;font-size:12px;color:var(--apagado)', texto: [estado.frente && `${estado.frente} ${estado.frente === 1 ? 'commit' : 'commits'} para enviar`, estado.atras && `${estado.atras} para receber`].filter(Boolean).join(' · ') }),
    h('button.b', { onclick: async () => { await salvarTudo(); if (window.Android && aparelho('laco') !== 'ok') aviso('O Laço não está instalado neste tablet.', true); } }, icone('sync'), 'Sincronizar no Laço')), r);
  r.scrollTop = y;
  if (velho) { campo.focus(); campo.setSelectionRange(pos!, pos!); }
}

async function descartar(m: Mudanca) {
  const nova = m.letra === 'U';
  if (!await confirmar('Descartar ' + ultimoNome(m.caminho) + '?', nova ? 'O arquivo é novo e será apagado. Não dá para desfazer.' : 'As alterações que não estão em um commit serão perdidas. Não dá para desfazer.', 'Descartar', true)) return;
  try {
    const a = abertos.get(m.caminho);
    if (a) { clearTimeout(relogios.get(m.caminho)); await gravando.get(m.caminho); }
    if (nova) { for (const x of abas.filter(x => x.caminho === m.caminho)) await fechar(x); await pedir('apagar', cheio(m.caminho)); }
    else { await git!.descartar(m.caminho); if (a) await recarregar(m.caminho, a); }
  } catch (e) { falhou(e); }
  filhos.clear();
  await atualizarEstado();
}

async function quemSou(trocar = false): Promise<[string, string] | null> {
  let q = lembrar('autor');
  if (q && !trocar) return q;
  const r = await perguntar('Quem assina os commits?', [{ dica: 'Seu nome', valor: q?.[0] }, { dica: 'E-mail do GitHub', valor: q?.[1] }], 'Guardar', 'Use o e-mail da sua conta do GitHub, para os commits aparecerem no seu perfil.');
  if (r) lembrar('autor', r);
  return r as any;
}

async function commitar() {
  const q = await quemSou();
  if (!q) return;
  try {
    await salvarTudo();
    if (!estado.mudancas.some(m => m.preparada)) await git!.preparar(['.']);
    await git!.gravarCommit(mensagem.trim(), q[0], q[1]);
    mensagem = '';
    aviso('Commit feito. O Laço envia na próxima sincronização.');
    for (const [c, a] of abertos) lerGit(c, a);
  } catch (e) { falhou(e); }
  await atualizarEstado();
}

// ── histórico ────────────────────────────────────────────────────────────

type Filtro = { tipo: 'projeto'; abrir?: Commit } | { tipo: 'arquivo'; caminho: string } | { tipo: 'linha'; caminho: string; linha: number; autoria: Autoria };
let filtro: Filtro = { tipo: 'projeto' }, commits: Commit[] = [], fimHist = false, buscaHist = '', todosRamos = false, abertoHist = '', vezHist = 0, relogioHist = 0;

function filtrar(f: Filtro) {
  filtro = f; buscaHist = ''; commits = [];
  abertoHist = f.tipo === 'projeto' && f.abrir ? f.abrir.id : '';
  mostrarPainel('historico');
}

async function carregarHistorico(mais = false) {
  if (!git) return;
  const v = ++vezHist;
  try {
    let r: Commit[];
    if (filtro.tipo === 'arquivo') { r = await git.historicoArquivo(filtro.caminho); fimHist = true; }
    else if (filtro.tipo === 'linha') { r = await git.historicoLinha(filtro.autoria); fimHist = true; }
    else {
      const pular = mais ? commits.length : 0;
      r = await git.historico(pular, 100, buscaHist, todosRamos);
      fimHist = r.length < 100;
      if (mais) r = [...commits, ...r];
      if (filtro.abrir && !r.some(x => x.id === abertoHist)) r = [filtro.abrir, ...r];
    }
    if (v !== vezHist) return;
    commits = r;
    desenharHistorico();
  } catch (e) { falhou(e); }
}

/** Trilhos do gráfico: para cada commit, a coluna dele e as linhas que passam. */
function trilhos(l: Commit[]) {
  let t: (string | null)[] = [];
  return l.map(c => {
    let col = t.indexOf(c.id);
    if (col < 0) { col = t.indexOf(null); if (col < 0) col = t.length; }
    const topo = t.slice(); const novo = t.map(x => x === c.id ? null : x);
    if (c.pais[0]) novo[col] = c.pais[0]; else novo[col] = null;
    for (const p of c.pais.slice(1)) if (!novo.includes(p)) { const i = novo.indexOf(null); i < 0 ? novo.push(p) : novo[i] = p; }
    while (novo.length && novo[novo.length - 1] == null) novo.pop();
    const tr: [number, number, number][] = []; // de, para, cor; metade de cima quando para < 0
    topo.forEach((x, i) => { if (x === c.id) tr.push([i, col, i]); else if (x) tr.push([i, i, i]); });
    const baixo: [number, number, number][] = [];
    c.pais.forEach(p => { const i = novo.indexOf(p); if (i >= 0) baixo.push([col, i, i]); });
    t = novo;
    return { col, tr, baixo, n: Math.max(topo.length, novo.length, col + 1), id: c.id };
  });
}
const MAX_TRILHOS = 7;
function grafico(g: ReturnType<typeof trilhos>[0], largura: number) {
  const x = (i: number) => 14 + Math.min(i, MAX_TRILHOS) * 12, cor = (i: number) => `var(--c${[5, 4, 2, 3, 6, 1][i % 6]})`;
  let s = '';
  for (const [a, b, k] of g.tr) s += a === b && b !== g.col ? `<path d="M${x(a)} 0V48" stroke="${cor(k)}"/>` : `<path d="M${x(a)} 0C${x(a)} 14 ${x(b)} 10 ${x(b)} 24" stroke="${cor(k)}"/>`;
  for (const [a, b, k] of g.baixo) s += `<path d="M${x(a)} 24C${x(a)} 38 ${x(b)} 34 ${x(b)} 48" stroke="${cor(k)}"/>`;
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('width', String(20 + Math.min(largura, MAX_TRILHOS + 1) * 12)); e.setAttribute('height', '48');
  e.innerHTML = `<g fill="none" stroke-width="2">${s}</g><circle cx="${x(g.col)}" cy="24" r="4.5" fill="${cor(g.col)}"/>`;
  return e;
}

function desenharHistorico() {
  if (painel !== 'historico') return;
  const f = filtro, ex = $painel.querySelector('.rola.his'), y = ex?.scrollTop || 0;
  const foco = document.activeElement?.classList.contains('bh');
  const titulo = f.tipo === 'projeto' ? 'Histórico' : f.tipo === 'arquivo' ? ultimoNome(f.caminho) : `${ultimoNome(f.caminho)}, linha ${f.linha}`;
  const campo = h('input.campo.bh', { type: 'search', placeholder: 'Buscar na mensagem', valor: buscaHist, oninput: () => { buscaHist = campo.value; clearTimeout(relogioHist); relogioHist = window.setTimeout(() => carregarHistorico(), 350); } }) as HTMLInputElement;
  const g = f.tipo === 'projeto' && !buscaHist && !f.abrir ? trilhos(commits) : null, larg = g ? Math.max(1, ...g.map(x => x.n)) : 1;
  const r = h('div.rola.his', { onscroll: () => { if (!fimHist && !carregandoMais && r.scrollTop + r.clientHeight > r.scrollHeight - 400) { carregandoMais = true; carregarHistorico(true).finally(() => carregandoMais = false); } } },
    commits.length ? commits.flatMap((c, i) => {
      const alvo = c.caminho || (f.tipo !== 'projeto' ? f.caminho : '');
      const linha = h('button.commit', { classe: abertoHist === c.id ? 'on' : '', 'data-id': c.id, onclick: () => { if (f.tipo !== 'projeto') { abertoHist = c.id; r.querySelectorAll('.commit.on').forEach(x => x.classList.remove('on')); linha.classList.add('on'); return compararCommit(c, alvo, c.antes); } abertoHist = abertoHist === c.id ? '' : c.id; desenharHistorico(); } },
        g ? grafico(g[i], larg) : h('span', { estilo: 'padding:12px 6px 0 12px' }, bola(c.autor)),
        h('div.t', {}, h('div', { title: c.titulo }, ...c.refs.map(x => h('span.ref', { texto: x.replace('HEAD -> ', '') })), c.titulo), h('div', { texto: `${c.autor} · ${haQuanto(c.data)} · ${c.id.slice(0, 7)}` })));
      return f.tipo === 'projeto' && abertoHist === c.id ? [linha, detalhe(c)] : [linha];
    }) : h('div.recado', { texto: buscaHist ? 'Nenhum commit com esse texto.' : 'Nenhum commit por aqui.' }));
  $painel.replaceChildren(h('div.titulo', {}, h('span', { texto: titulo }), f.tipo !== 'projeto' || f.abrir ? botao('close', 'Ver o projeto todo', () => filtrar({ tipo: 'projeto' })) : botao('git-branch', 'Todos os ramos', () => { todosRamos = !todosRamos; carregarHistorico(); }, todosRamos ? 'on' : ''), botao('refresh', 'Atualizar', () => carregarHistorico())), ...(f.tipo === 'projeto' ? [h('div.caixa', {}, campo)] : []), r);
  r.scrollTop = y;
  if (foco) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
}
let carregandoMais = false;

function detalhe(c: Commit) {
  const l = h('div', {}, h('p', { texto: 'Carregando…' }));
  git!.arquivosDo(c).then(a => l.replaceChildren(...a.slice(0, 500).map(x => h('button.linha', { title: x.caminho, onclick: () => compararCommit(c, x.caminho, x.antes || x.caminho) }, figura(x.caminho), h('span.nome', { texto: ultimoNome(x.caminho) }), h('span.resto', { texto: x.antes ? 'era ' + x.antes : pastaDe(x.caminho) }),
    h('span.num', {}, x.mais > 0 && h('b', { texto: '+' + x.mais }), x.mais > 0 && x.menos > 0 && ' ', x.menos > 0 && h('i', { texto: '−' + x.menos })), h('span.letra', { classe: 'g' + x.letra, texto: x.letra }))))).catch(falhou);
  return h('div.detalhe', {}, h('p', {}, h('b', { texto: c.titulo }), c.corpo && '\n\n' + c.corpo), h('p', { estilo: 'color:var(--apagado)', texto: `${c.autor} <${c.email}>\n${dataCheia(c.data)}` }), l);
}

async function trocarRamo() {
  if (!git) return;
  const r = await git.ramos().catch(e => { falhou(e); return []; });
  const fim = janela([h('h2', { texto: 'Trocar de ramo' }), h('div', {}, r.map(x => h('button.linha', { classe: x.atual ? 'on' : '', estilo: 'padding-left:10px;min-height:48px;border-radius:8px', onclick: async () => {
    fim();
    if (x.atual) return;
    try { await salvarTudo(); await git!.trocarRamo(x.nome, x.remoto); aviso('Agora em ' + x.nome.replace(/^origin\//, '')); } catch (e) { falhou(e); }
    await acordar();
  } }, icone(x.atual ? 'check' : x.remoto ? 'cloud' : 'git-branch'), h('span.nome', { texto: x.nome }), h('span.resto', { texto: haQuanto(x.data) + ' · ' + x.titulo }))))]);
}

// ── rodapé, teclas e ajustes ─────────────────────────────────────────────

function rodape() {
  const p = ed?.getPosition(), t = atual?.tipo === 'texto' ? ed.getModel() : null, a = atual ? abertos.get(atual.caminho) : null;
  $rodape.replaceChildren(...[
    git && h('button', { onclick: trocarRamo, title: 'Trocar de ramo' }, icone('git-branch'), h('span', { texto: estado.ramo === '(detached)' ? 'sem ramo' : estado.ramo }), (estado.frente > 0 || estado.atras > 0) && h('span', { texto: `${estado.atras}↓ ${estado.frente}↑` })),
    h('i'), t && p && h('span.t', { texto: `Lin ${p.lineNumber}, Col ${p.column}` }), a && t && a.codificacao !== 'UTF-8' && h('span.t.so-largo', { texto: a.codificacao }), t && h('span.t.so-largo', { texto: nomeLingua(t.getLanguageId()) }), atual && h('span.t', { texto: atual.tipo === 'nota' ? (op.notaTravada ? 'Só leitura' : 'Toque para editar') : editando ? 'Editando' : 'Leitura' }),
  ].filter(Boolean) as Node[]);
}

function montarBarraNota() {
  const b = (i: string, n: string, f: () => void) => h('button', { 'aria-label': n, title: n, onpointerdown: (x: Event) => x.preventDefault(), onmousedown: (x: Event) => x.preventDefault(), onclick: f }, icone(i));
  const f = (x: Parameters<Nota['formatar']>[0]) => () => folha?.nota.formatar(x);
  $barraNota.replaceChildren(b('text-size', 'Título', f('titulo')), b('bold', 'Negrito', f('negrito')), b('italic', 'Itálico', f('italico')), b('code', 'Código', f('codigo')), b('list-unordered', 'Lista', f('lista')), b('checklist', 'Tarefa', f('tarefa')),
    b('check', 'Concluir', () => { (document.activeElement as HTMLElement)?.blur(); folha?.nota.terminar(); }));
  $doc.addEventListener('click', e => { const u = folha?.nota.el; if (u && (e.target === $doc || e.target === u) && e.clientY > (u.lastElementChild?.getBoundingClientRect().bottom ?? 0)) folha!.nota.noFim(); });
}

function montarTeclas() {
  const e = () => atual?.tipo === 'diff' ? dif.getModifiedEditor() : ed;
  const cmd = (id: string) => () => e().trigger('teclas', id, null);
  const t: [string, () => void][] = [['⇥', cmd('tab')], ['⇤', cmd('outdent')], ['↶', cmd('undo')], ['↷', cmd('redo')], ['←', cmd('cursorLeft')], ['→', cmd('cursorRight')], ['↑', cmd('cursorUp')], ['↓', cmd('cursorDown')],
    ...['{', '}', '(', ')', '[', ']', '<', '>', '/', '=', '=>', "'", '"', '`', ';', ':', '$', '&', '|', '!'].map(x => [x, () => e().trigger('teclas', 'type', { text: x })] as [string, () => void]), ['//', cmd('editor.action.commentLine')]];
  $teclas.replaceChildren(...t.map(([n, f]) => h('button', { onpointerdown: (x: Event) => x.preventDefault(), onclick: () => { f(); e().focus(); } }, n)));
}

function aplicarOpcoes() { ed.updateOptions(opcoesEditor()); dif.updateOptions({ ...opcoesEditor(), readOnly: true }); guardarOpcoes(); mostrar(atual); }

function ajustes() {
  const chave = (k: 'quebra' | 'minimapa' | 'autoria', n: string) => { const c = h('span.chave', { classe: op[k] ? 'on' : '' }); return h('button.opcao', { estilo: 'width:100%;text-align:left', role: 'switch', 'aria-checked': String(op[k]), onclick: () => { op[k] = !op[k]; c.classList.toggle('on', op[k]); aplicarOpcoes(); } }, h('span', { texto: n }), c); };
  const n = h('b', { texto: String(op.letra) }), letra = (d: number) => () => { tamanho(op.letra + d); n.textContent = String(op.letra); };
  janela([h('h2', { texto: 'Ajustes' }), h('div', {},
    h('div.opcao', {}, h('span', { texto: 'Tamanho da letra' }), botao('remove', 'Menor', letra(-1)), n, botao('add', 'Maior', letra(1))),
    chave('quebra', 'Quebrar linhas longas'), chave('autoria', 'Autor no fim da linha'), chave('minimapa', 'Miniatura do código'),
    git && h('button.opcao', { estilo: 'width:100%;text-align:left', onclick: () => quemSou(true) }, h('span', { texto: 'Assinatura dos commits' }), icone('chevron-right')),
    h('button.opcao', { estilo: 'width:100%;text-align:left', onclick: () => { while (fecharJanela()); inicio(); } }, h('span', { texto: 'Trocar de projeto' }), icone('chevron-right')), h('p', { estilo: 'padding-top:12px;font-size:12px', texto: 'Traço ' + VERSAO }))]);
}
function tamanho(n: number) { op.letra = Math.max(9, Math.min(32, Math.round(n))); ed.updateOptions({ fontSize: op.letra }); dif.updateOptions({ fontSize: op.letra }); guardarOpcoes(); }

/** O Monaco só trata margem e dobras com mouse; aqui elas passam a valer para o dedo. */
function toques() {
  let x = 0, y = 0, em = 0;
  $ed.addEventListener('touchstart', e => { em = e.touches.length === 1 ? Date.now() : 0; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { capture: true, passive: true });
  $ed.addEventListener('touchend', e => {
    const f = e.changedTouches[0];
    if (!em || Date.now() - em > 450 || Math.hypot(f.clientX - x, f.clientY - y) > 12) return;
    if (estreito() && painel) mostrarPainel('');
    const a = ed.getTargetAtClientPoint(f.clientX, f.clientY), T = monaco.editor.MouseTargetType;
    if (!a?.position) return;
    const n = a.position.lineNumber, cl = String(a.element?.className || ''), m = ed.getModel()!;
    if (a.type === T.GUTTER_LINE_NUMBERS) {
      // Primeiro toque marca a linha; o seguinte, em outra linha, estende até ela.
      const s = ed.getSelection()!, inteira = !s.isEmpty() && s.startColumn === 1;
      const de = inteira ? Math.min(s.startLineNumber, n) : n, ate = inteira ? Math.max(n, s.endLineNumber - (s.endColumn === 1 ? 1 : 0)) : n;
      const so = inteira && de === n && ate === n;
      ed.setSelection(so ? new monaco.Range(n, 1, n, 1) : new monaco.Range(de, 1, ate, m.getLineMaxColumn(ate)));
    } else if (a.type === T.GUTTER_LINE_DECORATIONS && /folding/.test(cl) || /inline-folded/.test(cl)) { ed.setPosition({ lineNumber: n, column: 1 }); ed.trigger('toque', 'editor.toggleFold', null); }
    else if (a.type === T.GUTTER_LINE_DECORATIONS && marcasDe(abertos.get(atual!.caminho)).some(k => n >= k.de && n <= k.ate)) verAlteracoes(n);
    else return;
    e.preventDefault(); e.stopPropagation();
  }, { capture: true, passive: false });
}

/** Dois dedos mudam o tamanho da letra. */
function pinca() {
  let d0 = 0, l0 = 0;
  const d = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const alvo = $ed.parentElement!;
  alvo.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = d(e); l0 = op.letra; e.stopPropagation(); } }, { capture: true, passive: true });
  alvo.addEventListener('touchmove', e => { if (d0 && e.touches.length === 2) { const n = Math.round(l0 * d(e) / d0); if (n !== op.letra) tamanho(n); e.preventDefault(); e.stopPropagation(); } }, { capture: true, passive: false });
  alvo.addEventListener('touchend', e => { if (e.touches.length < 2) d0 = 0; }, { capture: true, passive: true });
}

function vestir(t: Tema) { tema = t; pintar(t); aplicarCores(t); aparelho('barras', t.barra, t.claro ? '1' : '0'); }

function escolherCores(primeira = false): Promise<void> {
  return new Promise(r => {
    const fim = janela([h('h2', { texto: 'Escolha as cores' }), h('div.temas', {}, temas.map(t => {
      const c = (i: number, x: string) => h('span', { estilo: 'color:' + t.cores[i], texto: x });
      return h('button.tema', { classe: t.id === tema.id && !primeira ? 'on' : '', estilo: `background:${t.fundo};color:${t.texto};` + (t.id === tema.id && !primeira ? '' : `border-color:${t.linha}`), onclick: () => { vestir(t); lembrar('cores', t.id); if (ed) { marcar(); rodape(); folha?.nota.terminar(); folha?.nota.desenhar(); } fim(); r(); } },
        h('span', {}, c(5, 'const'), ' App = () => {\n  ', c(5, 'return'), ' <', c(1, 'h1'), '>\n    ', c(2, "'Olá'"), '\n  </', c(1, 'h1'), '>\n}'), h('strong', { texto: t.nome }));
    }))], 'larga', primeira, () => r());
  });
}

// ── projeto ──────────────────────────────────────────────────────────────

async function listarProjeto() {
  if (git) [lista, ignorados] = await Promise.all([git.arquivos(), git.ignorados()]);
  else { lista = partes(await pedir('andar', raiz)); ignorados = new Set(); }
  lista.sort(ordem.compare);
}

let relogioBib = 0;
function agendarBibliotecas() { clearTimeout(relogioBib); relogioBib = window.setTimeout(() => bibliotecas(raiz, [...fontes].map(([caminho, texto]) => ({ caminho, texto }))), 400); }

/** Entrega o código do projeto ao serviço do TypeScript, para "definição" e "referências" valerem entre arquivos. */
async function conhecerProjeto() {
  const dir = raiz, cod = lista.filter(c => /\.([cm]?ts|tsx|jsx?|mjs|cjs)$/.test(c) && !/(^|\/)(dist|build|out|coverage|vendor|node_modules)\/|\.min\.js$/.test(c)).slice(0, 2500);
  fontes.clear();
  let extra: any = {}, total = 0;
  for (const n of ['tsconfig.json', 'tsconfig.app.json', 'jsconfig.json']) if (lista.includes(n)) {
    const t = partesTexto(await pedir('lerVarios', dir, n))[0]?.[1] || '';
    try {
      const o = JSON.parse(t.replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, '$1').replace(/,(\s*[}\]])/g, '$1')).compilerOptions || {};
      if (o.paths || o.baseUrl) extra = { baseUrl: monaco.Uri.file(dir + '/' + resolver('', o.baseUrl || '.')).toString(true).replace(/\/$/, ''), paths: o.paths };
    } catch { /* um tsconfig com erro só perde os atalhos de caminho */ }
  }
  opcoesTs(extra);
  for (let i = 0; i < cod.length && total < 12e6; i += 150) {
    for (const [c, t] of partesTexto(await pedir('lerVarios', dir, ...cod.slice(i, i + 150)))) { fontes.set(c, t); total += t.length; }
    if (dir !== raiz) return;
  }
  bibliotecas(dir, [...fontes].map(([caminho, texto]) => ({ caminho, texto })));
}
function partesTexto(s: string) {
  const r: [string, string][] = [];
  for (let i = 0; i < s.length;) { const a = s.indexOf('\0', i), b = s.indexOf('\0', a + 1), n = +s.slice(a + 1, b); r.push([s.slice(i, a), s.slice(b + 1, b + 1 + n)]); i = b + 1 + n; }
  return r;
}

const lembrarLugar = () => { if (raiz) lembrar('lugar:' + raiz, { abas: abas.filter(a => a.tipo !== 'diff' && !a.depois).map(a => a.caminho), atual: atual?.caminho }); };

async function abrirProjeto(dir: string) {
  try {
    await salvarTudo();
    let g: Git | null = new Git(dir);
    const topo = await g.raiz().catch(() => null);
    if (topo) g = new Git(dir = topo); else g = null;
    await pedir('listar', dir);
    for (const a of [...abas]) { abas.splice(abas.indexOf(a), 1); largar(a); }
    for (const m of monaco.editor.getModels()) m.dispose();
    raiz = dir; git = g; atual = null; verAutores = false; painel = estreito() ? '' : 'arquivos'; voltas.length = 0;
    estado = { ramo: '', frente: 0, atras: 0, vazio: false, mudancas: [] };
    expandidas.clear(); filhos.clear(); abertos.clear(); commits = []; filtro = { tipo: 'projeto' }; busca.texto = ''; busca.r = []; mensagem = '';
    lembrar('projeto', raiz);
    lembrar('recentes', [raiz, ...(lembrar('recentes') || []).filter((x: string) => x !== raiz)].slice(0, 12));
    const l = lembrar('lugar:' + raiz) || {};
    montar(); montarTeclas(); desenharLateral(); $painel.hidden = !painel; mostrar(null);
    await Promise.all([atualizarEstado(), listarProjeto()]);
    if (lista.some(c => c.startsWith('src/'))) expandidas.add('src');
    for (const c of l.abas || []) if (lista.includes(c)) await abrir(c, false);
    const a = abas.find(x => x.caminho === l.atual);
    if (a) mostrar(a); else if (!abas.length) { const r = lista.find(c => /^readme\.md$/i.test(c)); if (r) await abrir(r); }
    desenharArvore();
    if (estreito() && !abas.length) mostrarPainel('arquivos');
    conhecerProjeto().catch(falhou);
  } catch (e) { falhou(e); inicio(); }
}

const LOGO = '<svg viewBox="0 0 108 108" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--c4)"/><stop offset="1" stop-color="var(--destaque)"/></linearGradient></defs><rect x="4" y="4" width="100" height="100" rx="24" fill="var(--barra)" stroke="var(--linha)" stroke-width="2"/><path d="M31 70C43 70 41 38 52 38S60 70 69 70 75 52 77 42" fill="none" stroke="url(#g)" stroke-width="7.5" stroke-linecap="round"/><circle cx="31" cy="70" r="8.2" fill="var(--c6)"/><circle cx="77" cy="39" r="8.2" fill="var(--c2)"/></svg>';

async function inicio() {
  await salvarTudo();
  raiz = '';
  const marca = h('div.marca'); marca.innerHTML = LOGO; marca.append(h('div', {}, h('h1', { texto: 'Traço' }), h('p', { texto: 'Leia, compare e edite seu código.' })));
  const l = h('div', {}, h('div.recado', { texto: 'Procurando projetos no tablet…' }));
  $raiz.replaceChildren(h('div.inicio', {}, h('div', {}, marca, l, h('div.lado', { estilo: 'gap:8px;margin-top:16px;flex-wrap:wrap' }, h('button.b.cheio', { onclick: () => aparelho('pasta') }, icone('folder-opened'), 'Abrir uma pasta'), h('button.b', { onclick: () => escolherCores() }, icone('symbol-color'), 'Cores')))));
  if (window.Android && aparelho('permissao') !== 'ok') return l.replaceChildren(h('div.recado', { texto: 'O Traço precisa de acesso aos arquivos para abrir seus projetos.' }), h('button.b.cheio', { onclick: () => aparelho('pedirPermissao') }, 'Permitir'));
  try {
    const rec: string[] = lembrar('recentes') || [], achou = partes(await pedir('projetos', window.Android ? aparelho('armazenamento') : (window as any).__base));
    const tem = partes(await pedir('datas', ...rec)), todos = [...rec.filter((_, i) => +tem[i] > 0), ...achou.filter(x => !rec.includes(x))];
    const base = window.Android ? aparelho('armazenamento') + '/' : (window as any).__base + '/';
    l.replaceChildren(...(todos.length ? todos.map(p => h('button.projeto', { onclick: () => abrirProjeto(p) }, icone(achou.includes(p) ? 'repo' : 'folder'), h('div', {}, h('div', {}, h('b', { texto: ultimoNome(p) })), h('div', { texto: p.replace(base, '') })))) : [h('div.recado', { texto: 'Nenhum repositório no tablet ainda. Traga um com o Laço ou abra uma pasta.' })]));
  } catch (e) { falhou(e); }
}

// ── o aparelho chama ─────────────────────────────────────────────────────

addEventListener('resize', () => { if (raiz) desenharAbas(); });
window.__acordar = () => { if (raiz) acordar(); else if ($raiz.querySelector('.inicio')) inicio(); };
window.__pasta = (p: string) => abrirProjeto(p);
/** Botão voltar do Android. Devolve false quando não há o que fechar. */
window.__voltar = () => {
  if (fecharJanela()) return true;
  if (folha?.nota.editando) { (document.activeElement as HTMLElement)?.blur(); folha.nota.terminar(); return true; }
  if (!raiz) return false;
  if ($centro.querySelector('.find-widget.visible, .peekview-widget, .quick-input-widget:not([style*="none"])')) { ed.trigger('traco', 'closeFindWidget', null); ed.trigger('traco', 'closeReferenceSearch', null); (document.activeElement as HTMLElement)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as any)); return true; }
  if (estreito() && painel) { mostrarPainel(''); return true; }
  if (editando) { alternarEdicao(); return true; }
  if (voltas.length) { voltarLugar(); return true; }
  if (atual?.tipo === 'diff') { fechar(atual); return true; }
  return false;
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { salvarTudo(); lembrarLugar(); } else if (!window.Android) acordar(); });
document.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('input,textarea,.md,.monaco-editor')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || !raiz) return;
  if (k === 'p') irParaArquivo(); else if (k === 's') salvarTudo(); else if (k === 'f' && e.shiftKey) mostrarPainel('buscar'); else if (k === 'e' && e.shiftKey) mostrarPainel('arquivos'); else if (k === 'g' && e.shiftKey) mostrarPainel('mudancas'); else if (k === 'b') mostrarPainel(painel ? '' : 'arquivos'); else if (k === 'e') alternarEdicao(); else if (k === 'w') { if (atual) fechar(atual); } else return;
  e.preventDefault(); e.stopPropagation();
}, true);

(async () => {
  tema = temas.find(t => t.id === lembrar('cores')) || temas[0];
  pintar(tema);
  Object.assign(op, lembrar('opcoes') || {});
  await Promise.all([prepararLinguagens(temas), document.fonts.load('15px Traco')]);
  vestir(tema); opcoesTs(); montar(); montarBarraNota();
  if (!lembrar('cores')) await escolherCores(true);
  const p = lembrar('projeto');
  if (p && (!window.Android || aparelho('permissao') === 'ok')) await abrirProjeto(p); else await inicio();
  aparelho('pronto');
})().catch(falhou);

(window as any).__traco = { abrirProjeto, irPara, abrir, get ed() { return ed; }, get dif() { return dif; }, get estado() { return estado; }, get abas() { return abas; }, get atual() { return atual; }, abertos, monaco };
