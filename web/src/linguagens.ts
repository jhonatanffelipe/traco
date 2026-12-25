import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution.js';
import { conf as confTs } from 'monaco-editor/esm/vs/basic-languages/typescript/typescript.js';
import { conf as confCss } from 'monaco-editor/esm/vs/basic-languages/css/css.js';
import { conf as confHtml } from 'monaco-editor/esm/vs/basic-languages/html/html.js';
import { conf as confPy } from 'monaco-editor/esm/vs/basic-languages/python/python.js';
import { conf as confSql } from 'monaco-editor/esm/vs/basic-languages/sql/sql.js';
import { conf as confYaml } from 'monaco-editor/esm/vs/basic-languages/yaml/yaml.js';
import { conf as confSh } from 'monaco-editor/esm/vs/basic-languages/shell/shell.js';
import { conf as confPas } from 'monaco-editor/esm/vs/basic-languages/pascal/pascal.js';
import { conf as confJava } from 'monaco-editor/esm/vs/basic-languages/java/java.js';
import { conf as confMd } from 'monaco-editor/esm/vs/basic-languages/markdown/markdown.js';
import { createHighlighterCoreSync } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import tsx from '@shikijs/langs/tsx'; import typescript from '@shikijs/langs/typescript'; import jsx from '@shikijs/langs/jsx';
import json from '@shikijs/langs/json'; import jsonc from '@shikijs/langs/jsonc'; import css from '@shikijs/langs/css'; import scss from '@shikijs/langs/scss'; import less from '@shikijs/langs/less';
import html from '@shikijs/langs/html'; import markdown from '@shikijs/langs/markdown'; import yaml from '@shikijs/langs/yaml'; import sql from '@shikijs/langs/sql';
import pascal from '@shikijs/langs/pascal'; import python from '@shikijs/langs/python'; import shell from '@shikijs/langs/shellscript'; import java from '@shikijs/langs/java';
import docker from '@shikijs/langs/docker'; import ini from '@shikijs/langs/ini'; import toml from '@shikijs/langs/toml'; import xml from '@shikijs/langs/xml';
import prisma from '@shikijs/langs/prisma'; import graphql from '@shikijs/langs/graphql'; import vue from '@shikijs/langs/vue'; import dotenv from '@shikijs/langs/dotenv';
import diff from '@shikijs/langs/diff'; import c from '@shikijs/langs/c'; import cpp from '@shikijs/langs/cpp'; import csharp from '@shikijs/langs/csharp'; import go from '@shikijs/langs/go'; import kotlin from '@shikijs/langs/kotlin'; import php from '@shikijs/langs/php';
import dracula from '@shikijs/themes/dracula'; import nord from '@shikijs/themes/nord'; import onedark from '@shikijs/themes/one-dark-pro';
import github from '@shikijs/themes/github-light'; import latte from '@shikijs/themes/catppuccin-latte'; import solarized from '@shikijs/themes/solarized-light';
import tiposReact from 'tipos:react';
import type { Tema } from './temas';

const confJson = { brackets: [['{', '}'], ['[', ']']], comments: { lineComment: '//' }, autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '"', close: '"' }] };
/** id no editor: [gramática, nome para a pessoa, comportamento] */
const LINGUAS: Record<string, [string, string, any]> = {
  typescript: ['typescript', 'TypeScript', confTs], typescriptreact: ['tsx', 'TypeScript React', confTs], javascript: ['jsx', 'JavaScript', confTs],
  json: ['json', 'JSON', confJson], jsonc: ['jsonc', 'JSON com comentários', confJson], css: ['css', 'CSS', confCss], scss: ['scss', 'SCSS', confCss], less: ['less', 'Less', confCss],
  html: ['html', 'HTML', confHtml], xml: ['xml', 'XML', confHtml], vue: ['vue', 'Vue', confHtml], markdown: ['markdown', 'Markdown', confMd], yaml: ['yaml', 'YAML', confYaml], sql: ['sql', 'SQL', confSql],
  pascal: ['pascal', 'Delphi / Pascal', confPas], python: ['python', 'Python', confPy], shell: ['shellscript', 'Shell', confSh], java: ['java', 'Java', confJava], c: ['c', 'C', confJava], cpp: ['cpp', 'C++', confJava],
  csharp: ['csharp', 'C#', confJava], go: ['go', 'Go', confJava], kotlin: ['kotlin', 'Kotlin', confJava], php: ['php', 'PHP', confJava], docker: ['docker', 'Dockerfile', confSh], ini: ['ini', 'INI', confSh], toml: ['toml', 'TOML', confSh],
  dotenv: ['dotenv', 'Variáveis de ambiente', confSh], prisma: ['prisma', 'Prisma', confJava], graphql: ['graphql', 'GraphQL', confSh], diff: ['diff', 'Diff', {}],
};
const EXTENSOES: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'typescriptreact', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json', jsonc: 'jsonc', webmanifest: 'json', map: 'json',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less', html: 'html', htm: 'html', xml: 'xml', svg: 'xml', plist: 'xml', dproj: 'xml', csproj: 'xml', vue: 'vue', md: 'markdown', mdx: 'markdown', markdown: 'markdown',
  yml: 'yaml', yaml: 'yaml', sql: 'sql', pas: 'pascal', dpr: 'pascal', dpk: 'pascal', pp: 'pascal', dfm: 'pascal', fmx: 'pascal', inc: 'pascal', py: 'python', sh: 'shell', bash: 'shell', zsh: 'shell', java: 'java', c: 'c', h: 'cpp', cpp: 'cpp', hpp: 'cpp', cc: 'cpp',
  cs: 'csharp', go: 'go', kt: 'kotlin', kts: 'kotlin', php: 'php', ini: 'ini', conf: 'ini', cfg: 'ini', properties: 'ini', editorconfig: 'ini', gitconfig: 'ini', toml: 'toml', prisma: 'prisma', graphql: 'graphql', gql: 'graphql', diff: 'diff', patch: 'diff',
};
export const nomeLingua = (id: string) => LINGUAS[id]?.[1] || 'Texto';

export function linguaDe(caminho: string): string {
  const n = caminho.slice(caminho.lastIndexOf('/') + 1).toLowerCase();
  if (/^dockerfile/.test(n)) return 'docker';
  if (/^\.env/.test(n)) return 'dotenv';
  if (/^(tsconfig|jsconfig).*\.json$|^\.(eslintrc|babelrc|prettierrc|swcrc)(\.json)?$/.test(n)) return 'jsonc';
  if (/^\.(gitignore|dockerignore|npmrc|gitattributes|prettierignore|eslintignore|yarnrc)$/.test(n)) return 'ini';
  if (/^\.(bashrc|zshrc|profile)$/.test(n)) return 'shell';
  return EXTENSOES[n.slice(n.lastIndexOf('.') + 1)] || 'plaintext';
}

const TEMAS: Record<string, any> = { dracula, nord, onedark, github, latte, solarized };
let realce: ReturnType<typeof createHighlighterCoreSync>;

class Estado implements monaco.languages.IState {
  constructor(public pilha: any) { }
  clone() { return this; }
  equals(o: any) { return o === this || !!o && (o.pilha === this.pilha || !!this.pilha && !!o.pilha && this.pilha.equals(o.pilha)); }
}

/** As mesmas gramáticas e o mesmo motor de cores do VS Code (TextMate com Oniguruma). */
export async function prepararLinguagens(temas: Tema[]) {
  const motor = await createOnigurumaEngine(import('shiki/wasm'));
  realce = createHighlighterCoreSync({
    engine: motor, themes: temas.map(t => ({ ...TEMAS[t.id], name: t.id })),
    langs: [tsx, typescript, jsx, json, jsonc, css, scss, less, html, markdown, yaml, sql, pascal, python, shell, java, docker, ini, toml, xml, prisma, graphql, vue, dotenv, diff, c, cpp, csharp, go, kotlin, php],
  });
  for (const [id, [gramatica, nome, conf]] of Object.entries(LINGUAS)) {
    monaco.languages.register({ id, aliases: [nome] });
    monaco.languages.setLanguageConfiguration(id, conf);
    const g: any = realce.getLanguage(gramatica);
    monaco.languages.setTokensProvider(id, {
      getInitialState: () => new Estado(null),
      tokenizeEncoded(linha: string, e: Estado) {
        if (linha.length > 5000) return { tokens: new Uint32Array([0, 1 << 15]), endState: e };
        const r = g.tokenizeLine2(linha, e.pilha, 200), t: Uint32Array = r.tokens, lid = monaco.languages.getEncodedLanguageId(id);
        // O Monaco usa os bits do idioma e de "conta colchetes" para casar os pares.
        for (let i = 1; i < t.length; i += 2) t[i] = ((t[i] & ~0xff) | lid | ((t[i] >>> 8 & 3) === 0 ? 1024 : 0)) >>> 0;
        return { tokens: t, endState: new Estado(r.ruleStack) };
      },
    } as any);
  }
  const ts = monaco.languages.typescript;
  for (const d of [ts.typescriptDefaults, ts.javascriptDefaults]) {
    // Só erros de sintaxe: sem node_modules no tablet, os de tipo seriam quase todos falsos.
    d.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true });
    d.setEagerModelSync(false);
  }
}

export function opcoesTs(extra: any = {}) {
  const ts = monaco.languages.typescript;
  const o: any = {
    target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: 100, jsx: ts.JsxEmit.ReactJSX, allowJs: true, checkJs: false,
    esModuleInterop: true, allowSyntheticDefaultImports: true, resolveJsonModule: true, allowNonTsExtensions: true, noEmit: true, strict: true, skipLibCheck: true, ...extra,
  };
  ts.typescriptDefaults.setCompilerOptions(o);
  ts.javascriptDefaults.setCompilerOptions(o);
}

export function bibliotecas(raiz: string, fontes: { caminho: string; texto: string }[]) {
  const ts = monaco.languages.typescript;
  const l = fontes.map(f => ({ filePath: monaco.Uri.file(raiz + '/' + f.caminho).toString(true), content: f.texto }));
  const tem = new Set(fontes.map(f => f.caminho));
  for (const [n, content] of Object.entries(tiposReact as Record<string, string>)) if (!tem.has('node_modules/' + n)) l.push({ filePath: monaco.Uri.file(raiz + '/node_modules/' + n).toString(true), content });
  ts.typescriptDefaults.setExtraLibs(l);
  ts.javascriptDefaults.setExtraLibs(l);
}

const mistura = (a: string, b: string, p: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - p) + parseInt(b.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');

export function aplicarCores(t: Tema) {
  const x: any = realce.getTheme(t.id);
  const v = t.cores[2], r = t.cores[1], az = t.cores[4];
  monaco.editor.defineTheme(t.id, {
    base: t.claro ? 'vs' : 'vs-dark', inherit: true, rules: [{ token: '', foreground: t.texto.slice(1), background: t.fundo.slice(1) }],
    colors: {
      ...Object.fromEntries(Object.entries(x.colors || {}).filter(([, c]) => /^#[0-9a-f]{3,8}$/i.test(c as string))) as any,
      'editor.background': t.fundo, 'editor.foreground': t.texto, 'editorCursor.foreground': t.destaque, 'editorGutter.background': t.fundo,
      'editorLineNumber.foreground': mistura(t.apagado, t.fundo, .25), 'editorLineNumber.activeForeground': t.texto, 'editor.lineHighlightBackground': mistura(t.fundo, t.texto, .055), 'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': t.linha + (t.claro ? '' : 'cc'), 'editorWidget.background': t.barra, 'editorWidget.border': t.linha, 'editorHoverWidget.background': t.barra, 'editorHoverWidget.border': t.linha, 'editorHoverWidget.foreground': t.texto,
      'editorSuggestWidget.background': t.barra, 'editorSuggestWidget.border': t.linha, 'editorSuggestWidget.foreground': t.texto, 'editorSuggestWidget.selectedBackground': t.linha, 'input.background': t.fundo, 'input.foreground': t.texto, 'input.border': t.linha, 'focusBorder': t.destaque,
      'editorStickyScroll.background': t.fundo, 'editorStickyScroll.shadow': '#00000040', 'editorStickyScrollHover.background': t.barra, 'minimap.background': t.fundo, 'scrollbarSlider.background': t.apagado + '55', 'scrollbarSlider.hoverBackground': t.apagado + '88', 'scrollbarSlider.activeBackground': t.apagado + 'aa', 'scrollbar.shadow': '#00000000',
      'peekView.border': t.destaque, 'peekViewEditor.background': t.barra, 'peekViewEditorGutter.background': t.barra, 'peekViewResult.background': t.barra, 'peekViewResult.selectionBackground': t.linha, 'peekViewResult.selectionForeground': t.texto, 'peekViewResult.lineForeground': t.texto, 'peekViewResult.fileForeground': t.texto, 'peekViewTitle.background': t.barra, 'peekViewTitleLabel.foreground': t.texto, 'peekViewTitleDescription.foreground': t.apagado,
      'diffEditor.insertedTextBackground': v + '40', 'diffEditor.removedTextBackground': r + '40', 'diffEditor.insertedLineBackground': v + '1f', 'diffEditor.removedLineBackground': r + '1f', 'diffEditor.diagonalFill': t.linha + '60', 'diffEditor.border': t.linha, 'diffEditorGutter.insertedLineBackground': v + '33', 'diffEditorGutter.removedLineBackground': r + '33',
      'diffEditor.unchangedRegionBackground': t.barra, 'diffEditor.unchangedRegionForeground': t.apagado, 'diffEditor.unchangedCodeBackground': '#00000000', 'editorIndentGuide.background1': t.linha + '88', 'editorIndentGuide.activeBackground1': t.apagado, 'quickInput.background': t.barra, 'quickInput.foreground': t.texto, 'quickInputList.focusBackground': t.linha, 'quickInputList.focusForeground': t.texto, 'list.hoverBackground': t.linha + '66', 'list.focusBackground': t.linha,
      'menu.background': t.barra, 'menu.foreground': t.texto, 'menu.selectionBackground': t.linha, 'menu.selectionForeground': t.texto, 'menu.border': t.linha, 'widget.shadow': '#00000055', 'editorLink.activeForeground': az, 'editorOverviewRuler.border': '#00000000',
    },
  });
  monaco.editor.setTheme(t.id);
  const { colorMap } = realce.setTheme(t.id);
  const m: any = colorMap.slice(); // 1 = texto comum, 2 = fundo
  m[1] = t.texto; m[2] = t.fundo;
  monaco.languages.setColorMap(m);
}

export { monaco };
