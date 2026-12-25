"""Edição do Markdown no lugar. Uso: nota.py <git> [pasta das telas]"""
import atexit, os, shutil, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
aqui = os.path.dirname(os.path.abspath(__file__)); raiz = os.path.dirname(aqui)
git = sys.argv[1] if len(sys.argv) > 1 else 'git'; telas = sys.argv[2] if len(sys.argv) > 2 else None
base = tempfile.mkdtemp(prefix='traco-'); d = base + '/www/notas'; cls = base + '/cls'; os.makedirs(cls); os.makedirs(d)
env = {k: v for k, v in os.environ.items() if k not in ('JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS')}
F = d + '/README.md'
T = """Meu projeto
===

Texto com **negrito forte**, _itálico_, `codigo()` e [um link](https://exemplo.com "dica").
Segunda linha do  mesmo parágrafo &amp; pronto.

* item um
* item **dois** aqui
  continua o dois
    + filho do dois
- [ ] tarefa aberta
- [x] tarefa feita

3) terceiro
4) quarto

| Nome | Valor |
|:--|--:|
| a \\| b | **dez** |
| repetido | repetido |

> citação de
> duas linhas

```ts
const a = 1;
```

<div align="center">

Dentro do HTML

</div>

repetido
""".replace('\n', '\r\n')
open(F, 'w', newline='').write(T)
subprocess.check_call(['git', 'init', '-q', d]); subprocess.check_call(['git', '-C', d, 'add', '.']); subprocess.check_call(['git', '-C', d, '-c', 'user.name=A', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x'])
subprocess.check_call(['javac', '-nowarn', '-d', cls, raiz + '/app/java/br/com/jhonatan/traco/Motor.java', aqui + '/Servidor.java'], env=env)
srv = subprocess.Popen(['java', '-cp', cls, 'br.com.jhonatan.traco.Servidor', raiz + '/app/assets/web', '8942', git], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); atexit.register(srv.kill); time.sleep(1.5)
ok = falhas = 0; atual = T
with sync_playwright() as pw:
    b = pw.chromium.launch(); p = b.new_context(viewport={'width': 1280, 'height': 900}, has_touch=True).new_page(); p.set_default_timeout(6000); erros = []; p.on('pageerror', lambda e: erros.append(str(e)))
    p.add_init_script(f"window.__base='{base}';localStorage.cores='\"dracula\"';localStorage.projeto='\"{d}\"'"); p.goto('http://127.0.0.1:8942/'); p.wait_for_selector('.md h1')
    def ve(n, c, x=''):
        global ok, falhas
        if c: ok += 1; print('  ok   ', n)
        else: falhas += 1; print('  FALHA', n, repr(x)[:600])
    def arq(): p.wait_for_timeout(1250); return open(F, newline='').read()
    def troca(n, de, para):
        """só esse pedaço do arquivo pode ter mudado"""
        global atual
        assert atual.count(de) == 1, de
        novo = atual.replace(de, para); a = arq(); ve(n, a == novo, '' if a == novo else [x for x in a.split('\r\n') if x not in novo.split('\r\n')]); atual = a
    def cursor(sel, texto, fim=True):
        """toca no texto e põe o cursor no fim (ou no começo) do pedaço pedido"""
        p.evaluate("""([s,t,f])=>{for(const e of document.querySelectorAll('.md '+s)){const w=document.createTreeWalker(e,4);let n;while(n=w.nextNode()){const i=n.data.indexOf(t);if(i>=0){n.parentElement.closest('[contenteditable]').focus();const k=i+(f?t.length:0);getSelection().setBaseAndExtent(n,k,n,k);return}}}throw 'nao achei '+t}""", [sel, texto, fim])
    sair = lambda: p.evaluate("document.activeElement.blur()")
    apaga = lambda n: [p.keyboard.press('Backspace') for _ in range(n)]
    ve('leitura não edita', p.locator('.md [contenteditable]').count() == 0)
    c = p.locator('.md p span', has_text='Segunda linha').first.bounding_box(); p.mouse.dblclick(c['x'] + 24, c['y'] + 12); ve('dois toques editam só o bloco', p.locator('.md [contenteditable]').count() == 1 and p.evaluate("document.activeElement.tagName") == 'P'); sair(); ve('sai sem mudar nada', arq() == T and p.locator('.md [contenteditable]').count() == 0)
    p.get_by_role('button', name='Editar').click(); ve('lápis mantém formatado', p.locator('.md h1').is_visible() and p.evaluate("__traco.atual.tipo") == 'nota')
    c = p.locator('.md strong', has_text='negrito').bounding_box(); p.touchscreen.tap(c['x'] + c['width'] - 3, c['y'] + 8); p.wait_for_timeout(200); ve('um toque põe o cursor', p.evaluate("document.activeElement.isContentEditable && getSelection().anchorNode.parentElement.closest('strong') !== null"))
    cursor('strong', 'negrito'); p.keyboard.type('s'); p.wait_for_timeout(200)
    if telas: p.screenshot(path=telas + '/nota-edicao.png')
    sair(); troca('palavra no negrito', '**negrito forte**', '**negritos forte**'); ve('continua formatado', p.locator('.md strong', has_text='negritos').count() == 1)
    cursor('h1', 'Meu'); p.keyboard.type(' novo'); p.keyboard.press('Enter'); troca('título; Enter termina', 'Meu projeto', 'Meu novo projeto')
    cursor('p', 'mesmo'); apaga(5); p.keyboard.type('único'); sair(); troca('espaços e &amp; ficam como estavam', 'do  mesmo', 'do  único')
    cursor('em', 'itálico'); p.keyboard.type('s'); sair(); troca('itálico com _', '_itálico_', '_itálicos_')
    cursor('code', 'codigo'); p.keyboard.type('Novo'); sair(); troca('código no meio do texto', '`codigo()`', '`codigoNovo()`')
    cursor('a', 'um link'); p.keyboard.type(' bom'); sair(); troca('texto do link', '[um link]', '[um link bom]')
    cursor('li', 'item um'); p.keyboard.type(' e meio'); sair(); troca('item de lista', '* item um', '* item um e meio')
    cursor('li', 'continua'); p.keyboard.type('rá'); sair(); troca('segunda linha do item', 'continua o dois', 'continuará o dois')
    cursor('li li', 'filho'); p.keyboard.type('te'); sair(); troca('item dentro de item', '+ filho', '+ filhote')
    cursor('li', 'terceiro'); p.keyboard.type('!'); sair(); troca('lista numerada', '3) terceiro', '3) terceiro!')
    cursor('td', 'repetido'); p.keyboard.type('s'); sair(); troca('célula certa da tabela', '| repetido | repetido |', '| repetidos | repetido |')
    cursor('td', 'a | b'); p.keyboard.type(' | c'); sair(); troca('barra dentro da célula', 'a \\| b', 'a \\| b \\| c')
    cursor('blockquote p', 'duas'); p.keyboard.type(' ou três'); sair(); troca('citação de duas linhas', '> duas', '> duas ou três')
    cursor('p', 'Dentro'); p.keyboard.type(' mesmo'); sair(); troca('texto dentro de HTML', 'Dentro do', 'Dentro mesmo do')
    cursor('p', 'Texto'); p.keyboard.type(' 2 * 3, a_b e *literal*'); sair(); a = arq(); ve('sinais digitados aparecem como digitados', 'Texto 2' in a and '\\*literal\\*' in a and p.locator('.md p', has_text='2 * 3, a_b e *literal* com').count() == 1, a[:200]); atual = a
    cursor('li', 'item um'); p.keyboard.press('Home'); p.keyboard.type('# '); sair(); ve('# no começo não vira título', p.locator('.md li h1').count() == 0 and '\\# item um' in arq(), arq()[200:420]); atual = arq()
    cursor('p', 'itálicos'); apaga(8); sair(); troca('apagar o itálico inteiro leva os sinais', '_itálicos_', '')
    c = p.locator('.md [data-m]').first; c.click(); troca('marcar tarefa', '- [ ] tarefa aberta', '- [x] tarefa aberta')
    p.locator('.md pre').click(); p.wait_for_timeout(200); ve('bloco de código abre só ele', p.locator('.md textarea').input_value().startswith('```ts') and p.locator('.md h1').is_visible())
    if telas: p.screenshot(path=telas + '/nota-codigo.png')
    p.locator('.md textarea').fill('```ts\nconst a = 2;\n```'); sair(); troca('grava o bloco de código', 'const a = 1;', 'const a = 2;')
    p.get_by_role('button', name='Desfazer').click(); troca('desfazer', 'const a = 2;', 'const a = 1;')
    # tocar direto de um bloco para outro, sem perder o segundo toque
    cursor('h1', 'novo'); p.keyboard.type('s'); c = p.locator('.md li span', has_text='quarto').first.bounding_box(); p.touchscreen.tap(c['x'] + c['width'] - 2, c['y'] + 8); p.wait_for_timeout(150); p.keyboard.type('X'); sair(); a = arq(); ve('de um bloco direto para outro', 'Meu novos projeto' in a and ('quartoX' in a or 'quartXo' in a), a[:60]); atual = a
    # outro app mudou o arquivo no meio da digitação
    cursor('h1', 'novos'); p.keyboard.type('ABC'); open(F, 'w', newline='').write(atual + 'de fora\r\n'); os.utime(F, (time.time() + 5,) * 2); p.evaluate("__acordar()"); p.wait_for_timeout(1500); ve('pergunta antes de passar por cima', p.locator('.janela', has_text='mudou fora').count() == 1 and 'de fora' in open(F).read()); p.locator('.janela button', has_text='Cancelar').click(); a = arq(); ve('fica com a versão de fora', a.endswith('de fora\r\n') and 'ABC' not in a and 'ABC' not in p.locator('.md h1').inner_text(), a[-60:])
    p.get_by_role('button', name='Voltar à leitura').click(); ve('volta à leitura', p.locator('.md [contenteditable]').count() == 0)
    p.get_by_role('button', name='Ver o Markdown').click(); p.wait_for_timeout(300); ve('Markdown puro continua a um toque', p.evaluate("__traco.atual.tipo") == 'texto'); ve('sem erros', not erros, erros); b.close()
print(f'{ok} ok, {falhas} falhas'); shutil.rmtree(base, ignore_errors=True); sys.exit(bool(falhas))
