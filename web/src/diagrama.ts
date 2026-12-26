import { h, botao, janela } from './interface';
import type { Tema } from './temas';

let motor: Promise<any> | null = null, fila: Promise<any> = Promise.resolve(), n = 0;
const prontos = new Map<string, string>();

function carregar(): Promise<any> {
  return motor ||= new Promise((sim, nao) => {
    const s = document.createElement('script');
    s.src = 'mermaid.js';
    s.onload = () => sim((window as any).mermaid);
    s.onerror = () => { motor = null; nao(new Error('Não consegui abrir o desenhista de diagramas.')); };
    document.head.append(s);
  });
}

const mistura = (a: string, b: string, p: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - p) + parseInt(b.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');

function cores(t: Tema) {
  const no = mistura(t.fundo, t.destaque, .16), grupo = mistura(t.fundo, t.texto, .05), series = [1, 2, 3, 4, 5, 6].map(i => t.cores[i]);
  return {
    darkMode: !t.claro, background: t.fundo, fontFamily: 'system-ui, sans-serif', fontSize: '15px', textColor: t.texto, lineColor: mistura(t.texto, t.fundo, .35),
    primaryColor: no, primaryTextColor: t.texto, primaryBorderColor: t.destaque, secondaryColor: mistura(t.fundo, t.cores[4], .18), secondaryTextColor: t.texto, secondaryBorderColor: t.cores[4],
    tertiaryColor: grupo, tertiaryTextColor: t.texto, tertiaryBorderColor: t.linha, clusterBkg: grupo, clusterBorder: t.linha, titleColor: t.texto, edgeLabelBackground: t.fundo,
    noteBkgColor: mistura(t.fundo, t.cores[3], .2), noteTextColor: t.texto, noteBorderColor: t.cores[3], errorBkgColor: t.barra, errorTextColor: t.cores[1],
    ...Object.fromEntries(series.flatMap((c, i) => [[`pie${i + 1}`, c], [`git${i}`, c], [`cScale${i}`, mistura(t.fundo, c, .3)], [`cScaleLabel${i}`, t.texto]])), pieTitleTextColor: t.texto, pieLegendTextColor: t.texto, pieSectionTextColor: t.fundo,
  };
}

/** Texto do Mermaid -> SVG nas cores do tema. */
function desenhar(texto: string, t: Tema): Promise<string> {
  const chave = t.id + '\n' + texto;
  // Um por vez: o Mermaid mede o desenho na própria página.
  return fila = fila.catch(() => 0).then(async () => {
    if (prontos.has(chave)) return prontos.get(chave)!;
    const m = await carregar(), id = 'diagrama' + ++n;
    m.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'base', themeVariables: cores(t), maxTextSize: 200000, maxEdges: 2000, flowchart: { wrappingWidth: 340 } });
    try {
      const { svg } = await m.render(id, texto);
      if (prontos.size > 40) prontos.clear();
      prontos.set(chave, svg);
      return svg;
    } finally { document.getElementById(id)?.remove(); document.getElementById('d' + id)?.remove(); }
  });
}

/** Troca o código pelo desenho. O lápis mostra o código daquele diagrama; ao sair, ele é redesenhado. */
export function diagrama(codigo: HTMLElement, t: Tema) {
  const pre = codigo.parentElement!, texto = codigo.textContent!.replace(/\n$/, '');
  if (!texto.trim()) return;
  const arte = h('div.arte', { onclick: () => arte.querySelector('svg') && ampliar(arte.innerHTML) });
  const fig = h('div.diagrama', { 'data-n': '' }, arte, h('div.sobre', {},
    botao('zoom-in', 'Ampliar', () => ampliar(arte.innerHTML)),
    botao('edit', 'Editar o diagrama', () => { fig.hidden = true; pre.hidden = false; codigo.focus(); }, 'editar')));
  codigo.addEventListener('blur', () => { if (pre.isConnected && fig.querySelector('svg')) { pre.hidden = true; fig.hidden = false; } });
  const por = (svg: string) => { arte.innerHTML = svg; pre.before(fig); if (document.activeElement !== codigo) pre.hidden = true; else fig.hidden = true; };
  const ja = prontos.get(t.id + '\n' + texto);
  if (ja) return por(ja);
  desenhar(texto, t).then(svg => { if (pre.isConnected) por(svg); }, e => {
    if (!pre.isConnected) return;
    const m = String(e?.message || e), l = /line (\d+)/i.exec(m)?.[1];
    pre.after(h('p.falha', { 'data-n': '', texto: `O Mermaid não entendeu ${l ? 'a linha ' + l : 'este diagrama'}.\n${m.split('\n')[0]}` }));
  });
}

/** Tela cheia: um dedo arrasta, dois ampliam, dois toques voltam ao começo. */
function ampliar(svg: string) {
  const quadro = h('div.quadro'), palco = h('div.lona', {}, quadro);
  quadro.innerHTML = svg;
  const s = quadro.querySelector('svg')!, vb = s.viewBox.baseVal, l = vb?.width || 800, a = vb?.height || 600;
  s.style.maxWidth = 'none'; s.setAttribute('width', String(l)); s.setAttribute('height', String(a));
  const fim = janela([palco, botao('close', 'Fechar', () => fim(), 'fechar')], 'cheia');
  let z = 1, x = 0, y = 0, toque = 0;
  const por = () => { quadro.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
  const caber = () => { const r = palco.getBoundingClientRect(); z = Math.min((r.width - 32) / l, (r.height - 32) / a, 2.5); x = (r.width - l * z) / 2; y = (r.height - a * z) / 2; por(); };
  const zoom = (cx: number, cy: number, k: number) => { const n = Math.min(12, Math.max(.05, z * k)); x = cx - (cx - x) * n / z; y = cy - (cy - y) * n / z; z = n; por(); };
  const dedos = new Map<number, [number, number]>();
  palco.addEventListener('pointerdown', e => { palco.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); });
  palco.addEventListener('pointermove', e => {
    const p = dedos.get(e.pointerId);
    if (!p) return;
    const agora: [number, number] = [e.clientX, e.clientY], outro = [...dedos].find(([i]) => i !== e.pointerId)?.[1], r = palco.getBoundingClientRect();
    if (outro) { zoom((agora[0] + outro[0]) / 2 - r.left, (agora[1] + outro[1]) / 2 - r.top, Math.hypot(agora[0] - outro[0], agora[1] - outro[1]) / (Math.hypot(p[0] - outro[0], p[1] - outro[1]) || 1)); x += (agora[0] - p[0]) / 2; y += (agora[1] - p[1]) / 2; }
    else { x += agora[0] - p[0]; y += agora[1] - p[1]; }
    dedos.set(e.pointerId, agora); por();
  });
  const solta = (e: PointerEvent) => dedos.delete(e.pointerId);
  palco.addEventListener('pointerup', solta); palco.addEventListener('pointercancel', solta);
  palco.addEventListener('click', e => { if (e.timeStamp - toque < 320) caber(); toque = e.timeStamp; });
  palco.addEventListener('wheel', e => { e.preventDefault(); const r = palco.getBoundingClientRect(); zoom(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  caber();
}
