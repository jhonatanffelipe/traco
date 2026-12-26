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
    def espera(js, ms=12000):
        fim = time.time() + ms / 1000
        while time.time() < fim:
            if p.evaluate('() => !!(' + js + ')'): return True
            p.wait_for_timeout(80)
        return False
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
    c = p.locator('.md strong', has_text='negrito').bounding_box(); p.touchscreen.tap(c['x'] + c['width'] - 3, c['y'] + 8); p.wait_for_timeout(200)
    ve('um toque, sem lápis, já põe o cursor', p.evaluate("document.activeElement.isContentEditable && getSelection().anchorNode.parentElement.closest('strong') !== null")); ve('barra de formatação aparece', p.get_by_role('button', name='Negrito').is_visible())
    sair(); ve('sair sem mudar não toca no arquivo', arq() == T and not p.get_by_role('button', name='Negrito').is_visible())
    cursor('strong', 'negrito'); p.keyboard.type('s'); p.wait_for_timeout(200)
    sair(); troca('palavra no negrito', '**negrito forte**', '**negritos forte**'); ve('continua formatado', p.locator('.md strong', has_text='negritos').count() == 1)
    cursor('h1', 'Meu'); p.keyboard.type(' novo'); sair(); troca('título', 'Meu projeto', 'Meu novo projeto')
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
    cursor('p', 'Texto'); p.keyboard.type(' 2 * 3 e a_b'); sair(); troca('sinais soltos ficam como texto', 'Texto com', 'Texto 2 * 3 e a_b com')
    cursor('li', 'e meio'); p.keyboard.type(' **já**'); sair(); troca('digitar **isto** vira negrito', 'um e meio', 'um e meio **já**'); ve('negrito aparece sem os sinais', p.locator('.md li strong', has_text='já').count() == 1 and '**' not in p.locator('.md').inner_text())
    cursor('li', 'um e meio'); p.keyboard.type(' <b'); sair(); a = arq(); ve('sinal que sumiria é protegido', '<b' in p.locator('.md li').first.inner_text(), a[180:300]); atual = a
    cursor('p', 'itálicos'); apaga(8); sair(); troca('apagar o itálico inteiro leva os sinais', '_itálicos_', '')
    c = p.locator('.md [data-m]').first; c.click(); troca('marcar tarefa', '- [ ] tarefa aberta', '- [x] tarefa aberta')
    c = p.locator('.md pre code').bounding_box(); p.touchscreen.tap(c['x'] + 200, c['y'] + 8); p.wait_for_timeout(200); ve('código se edita sem as crases', p.evaluate("document.activeElement.tagName") == 'CODE' and '```' not in p.locator('.md').inner_text())
    p.keyboard.press('End'); p.keyboard.press('Backspace'); p.keyboard.press('Backspace'); p.keyboard.type('2;'); p.keyboard.press('Enter'); p.keyboard.type('const b = 3;')
    if telas: p.screenshot(path=telas + '/nota-codigo.png')
    sair(); troca('bloco de código com linha nova', 'const a = 1;', 'const a = 2;\r\nconst b = 3;')
    p.get_by_role('button', name='Desfazer').click(); troca('desfazer', 'const a = 2;\r\nconst b = 3;', 'const a = 1;')
    # escrever como no Obsidian
    ent = lambda: p.keyboard.press('Enter')
    cursor('li', 'quarto'); ent(); p.keyboard.type('quinto'); ent(); p.keyboard.type('sexto'); ent(); ent(); p.keyboard.type('Depois da lista'); sair()
    troca('Enter cria itens numerados; vazio sai da lista', '4) quarto\r\n', '4) quarto\r\n5) quinto\r\n6) sexto\r\n\r\nDepois da lista\r\n')
    cursor('li', 'tarefa feita'); ent(); p.keyboard.type('nova tarefa'); sair(); troca('Enter em tarefa cria tarefa aberta', '- [x] tarefa feita', '- [x] tarefa feita\r\n- [ ] nova tarefa')
    cursor('li li', 'filhote do dois'); ent(); p.keyboard.type('irmão'); sair(); troca('Enter em item de dentro', '    + filhote do dois', '    + filhote do dois\r\n    + irmão')
    cursor('p', 'Depois da'); ent(); sair(); troca('Enter no meio divide o parágrafo', 'Depois da lista', 'Depois da\r\n\r\nlista')
    cursor('p', 'lista', False); p.keyboard.press('Backspace'); p.keyboard.type(' '); sair(); troca('apagar no começo junta de volta', 'Depois da\r\n\r\nlista', 'Depois da lista')
    cursor('h1', 'projeto'); ent(); p.keyboard.type('## Seção nova'); ent(); p.keyboard.type('- [ ] a fazer'); ent(); p.keyboard.type('outra'); sair(); troca('título e lista digitados viram formatação', '===\r\n', '===\r\n\r\n## Seção nova\r\n\r\n- [ ] a fazer\r\n- [ ] outra\r\n'); ve('aparecem formatados', p.locator('.md h2', has_text='Seção nova').count() == 1 and p.locator('.md li', has_text='a fazer').count() == 1)
    cursor('li', 'outra'); apaga(5); sair(); troca('esvaziar um item apaga a linha', '- [ ] outra\r\n', '')
    cursor('td', 'dez'); p.keyboard.press('Control+a'); p.keyboard.press('Backspace'); sair(); a = arq(); ve('esvaziar a célula', p.locator('.md td').nth(1).inner_text() == '' and p.locator('.md table tr').count() == 3, a); p.locator('.md td').nth(1).click(); p.keyboard.type('onze'); sair(); a = arq(); ve('escrever em célula vazia', 'onze' in p.locator('.md td').nth(1).inner_text(), a); atual = a
    # botões
    bt = lambda n: p.get_by_role('button', name=n, exact=True).click()
    cursor('p', 'Depois'); bt('Negrito'); sair(); troca('botão de negrito na palavra', 'Depois da lista', '**Depois** da lista'); cursor('strong', 'Depo'); bt('Negrito'); sair(); troca('botão de novo tira', '**Depois** da', 'Depois da')
    cursor('p', 'Depois da lista'); bt('Título'); sair(); troca('botão de título', '\nDepois da lista', '\n# Depois da lista'); cursor('h1', 'Depois'); bt('Lista'); sair(); troca('botão de lista', '# Depois da lista', '- Depois da lista'); cursor('li', 'Depois'); bt('Tarefa'); sair(); troca('botão de tarefa', '- Depois da lista', '- [ ] Depois da lista')
    # Mermaid
    cursor('h1', 'Meu novo'); p.keyboard.press('End'); ent(); p.keyboard.type('```mermaid'); ent(); p.keyboard.type('flowchart LR'); ent(); p.keyboard.type('A[Início] ==> B["Fim<br/>dois"]'); sair(); troca('escrever um diagrama', '===\r\n\r\n## Seção', '===\r\n\r\n```mermaid\r\nflowchart LR\r\nA[Início] ==> B["Fim<br/>dois"]\r\n```\r\n\r\n## Seção')
    ve('o diagrama aparece desenhado', espera("document.querySelectorAll('.arte svg .node').length === 2") and not p.locator('.md pre').first.is_visible() and 'Início' in p.locator('.arte').inner_text())
    p.locator('.arte').click(); ve('toque amplia', p.locator('.cheia svg').count() == 1); ve('voltar fecha', p.evaluate('__voltar()') and p.locator('.cheia').count() == 0)
    bt('Editar o diagrama'); ve('lápis mostra o código', p.evaluate("document.activeElement.tagName") == 'CODE' and not p.locator('.arte').is_visible()); sair(); ve('sair sem mudar volta ao desenho', p.locator('.arte').is_visible() and arq() == atual)
    bt('Editar o diagrama'); p.keyboard.press('Control+End'); ent(); p.keyboard.type('B --> C'); sair(); troca('mudar o diagrama', 'dois"]\r\n', 'dois"]\r\nB --> C\r\n'); ve('redesenha', espera("document.querySelectorAll('.arte svg .node').length === 3"))
    bt('Editar o diagrama'); p.keyboard.press('Control+End'); ent(); p.keyboard.type('D[['); sair(); atual = arq(); ve('erro explica e deixa o código à mão', espera("/linha 4/.test(document.querySelector('.falha')?.textContent)") and p.locator('.md pre').first.is_visible(), p.locator('.falha').all_inner_texts())
    # fim da página e teclado que compõe a palavra antes de confirmar, como o do Android
    p.evaluate("document.querySelector('.doc').scrollTop = 1e6"); p.wait_for_timeout(200); p.touchscreen.tap(700, 780); p.wait_for_timeout(200); s0 = p.context.new_cdp_session(p)
    for x in ['F', 'Fi', 'Fim']: s0.send('Input.imeSetComposition', {'text': x, 'selectionStart': len(x), 'selectionEnd': len(x)})
    s0.send('Input.insertText', {'text': 'Fim'}); p.keyboard.type(' aqui'); sair(); a = arq(); ve('tocar no vazio escreve no fim', a.endswith('repetido\r\n\r\nFim aqui\r\n'), a[-60:]); atual = a
    cursor('p', 'Fim'); s0.send('Input.imeSetComposition', {'text': 'inho', 'selectionStart': 4, 'selectionEnd': 4}); s0.send('Input.insertText', {'text': 'inho'}); sair(); troca('palavra composta no meio', 'Fim aqui', 'Fiminho aqui')
    p.evaluate("document.querySelector('.doc').scrollTop = 0")
    if telas: cursor('li', 'a fazer'); p.wait_for_timeout(200); p.screenshot(path=telas + '/nota-edicao.png'); sair()
    # tocar direto de um bloco para outro, sem perder o segundo toque
    p.set_viewport_size({'width': 1280, 'height': 1700}); p.wait_for_timeout(300)
    cursor('h1', 'novo'); p.keyboard.type('s'); c = p.locator('.md li span', has_text='quarto').first.bounding_box(); p.touchscreen.tap(c['x'] + c['width'] - 2, c['y'] + 8); p.wait_for_timeout(150); p.keyboard.type('X'); sair(); a = arq(); ve('de um bloco direto para outro', 'Meu novos projeto' in a and ('quartoX' in a or 'quartXo' in a), a[:60]); atual = a
    # outro app mudou o arquivo no meio da digitação
    cursor('h1', 'novos'); p.keyboard.type('ABC'); open(F, 'w', newline='').write(atual + 'de fora\r\n'); os.utime(F, (time.time() + 5,) * 2); p.evaluate("__acordar()"); p.wait_for_timeout(1500); ve('pergunta antes de passar por cima', p.locator('.janela', has_text='mudou fora').count() == 1 and 'de fora' in open(F).read()); p.locator('.janela button', has_text='Cancelar').click(); a = arq(); ve('fica com a versão de fora', a.endswith('de fora\r\n') and 'ABC' not in a and 'ABC' not in p.locator('.md h1').inner_text(), a[-60:])
    p.get_by_role('button', name='Travar para só ler').click(); ve('trava para só ler', p.locator('.md [contenteditable]').count() == 0)
    p.get_by_role('button', name='Ver o Markdown').click(); p.wait_for_timeout(300); ve('Markdown puro continua a um toque', p.evaluate("__traco.atual.tipo") == 'texto'); ve('sem erros', not erros, erros); b.close()
print(f'{ok} ok, {falhas} falhas'); shutil.rmtree(base, ignore_errors=True); sys.exit(bool(falhas))
