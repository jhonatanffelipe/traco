// Junta a interface em ../app/assets/web. Uso: npm run build
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const saida = path.resolve('../app/assets/web');
fs.rmSync(saida, { recursive: true, force: true });
fs.mkdirSync(saida, { recursive: true });

const troca = (texto, de, para, vezes = 1) => {
  const n = texto.split(de).length - 1;
  if (vezes ? n !== vezes : n < 1) throw new Error(`Esperava ${vezes || 'ao menos 1'} e achei ${n}: ${de}`);
  return texto.split(de).join(para);
};
const js = (args, muda) => ({ contents: muda(fs.readFileSync(args.path, 'utf8')), loader: 'js' });

/** Ajustes no Monaco: textos em português e o TypeScript valendo também para TSX. */
const ajustes = {
  name: 'ajustes',
  setup(b) {
    b.onLoad({ filter: /esm\/vs\/nls\.js$/ }, a => js(a, t =>
      troca(t, 'function _format(message, args) {', 'function _format(message, args) {\n    message = globalThis.__textos?.[message] ?? message;')));
    b.onLoad({ filter: /language\/typescript\/tsMode\.js$/ }, a => js(a, t => {
      t = troca(t, 'typeScriptWorker = setupMode(defaults, "typescript");', 'if (!typeScriptWorker) typeScriptWorker = setupMode(defaults, "typescript");');
      t = troca(t, 'model.getLanguageId() !== _selector', '!__vale(_selector, model.getLanguageId())');
      t = t.replace(/(languages\.register\w+Provider\(\s*)modeId/g, '$1__seletor(modeId)');
      return t.replace(/model\.getLanguageId\(\) === this\._modeId/g, '__vale(this._modeId, model.getLanguageId())')
        + '\nfunction __seletor(m) { return m === "typescript" ? ["typescript", "typescriptreact"] : m; }\nfunction __vale(m, l) { return l === m || m === "typescript" && l === "typescriptreact"; }\n';
    }));
    b.onLoad({ filter: /language\/typescript\/monaco\.contribution\.js$/ }, a => js(a, t =>
      troca(t, 'languages.onLanguage("typescript", () => {', 'for (const l of ["typescript", "typescriptreact"]) monaco_editor_core_exports.languages.onLanguage(l, () => {')
        .replace(/monaco_editor_core_exports\.for \(/, 'for (')));
  },
};

/** Tipos do React, para o editor explicar useState e companhia mesmo sem node_modules. */
const tipos = {
  name: 'tipos',
  setup(b) {
    b.onResolve({ filter: /^tipos:react$/ }, () => ({ path: 'react', namespace: 'tipos' }));
    b.onLoad({ filter: /.*/, namespace: 'tipos' }, () => {
      const r = {};
      for (const f of ['index.d.ts', 'global.d.ts', 'jsx-runtime.d.ts', 'jsx-dev-runtime.d.ts', 'package.json']) r['@types/react/' + f] = fs.readFileSync('node_modules/@types/react/' + f, 'utf8');
      r['csstype/index.d.ts'] = fs.readFileSync('node_modules/csstype/index.d.ts', 'utf8');
      r['csstype/package.json'] = fs.readFileSync('node_modules/csstype/package.json', 'utf8');
      return { contents: JSON.stringify(r), loader: 'json' };
    });
  },
};

const versao = /versionName="([^"]+)"/.exec(fs.readFileSync('../app/AndroidManifest.xml', 'utf8'))[1];
const comum = { define: { VERSAO: JSON.stringify(versao) }, bundle: true, minify: true, target: 'chrome80', legalComments: 'none', logLevel: 'warning', outdir: saida, plugins: [ajustes, tipos] };
await esbuild.build({ ...comum, entryPoints: { app: 'src/app.ts' }, format: 'iife', loader: { '.ttf': 'file', '.txt': 'text' }, assetNames: '[name]' });
await esbuild.build({ ...comum, entryPoints: { mermaid: 'src/mermaid.ts' }, format: 'iife' });
await esbuild.build({ ...comum, entryPoints: {
  'editor.worker': 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js',
  'ts.worker': 'node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js',
}, format: 'iife' });
fs.copyFileSync('src/index.html', path.join(saida, 'index.html'));
for (const f of fs.readdirSync(saida)) console.log(f.padEnd(20), (fs.statSync(path.join(saida, f)).size / 1e6).toFixed(2), 'MB');
