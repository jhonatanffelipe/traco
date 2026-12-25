"""Testa a interface de ponta a ponta, com o mesmo Motor do APK. Uso: testar.py <git> [pasta das telas]"""
import atexit, os, shutil, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
aqui = os.path.dirname(os.path.abspath(__file__)); raiz = os.path.dirname(aqui)
git = sys.argv[1] if len(sys.argv) > 1 else 'git'; telas = sys.argv[2] if len(sys.argv) > 2 else None
base = tempfile.mkdtemp(prefix='traco-'); loja = base + '/www/loja'; cls = base + '/cls'; os.makedirs(cls)
env = {k: v for k, v in os.environ.items() if k not in ('JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS')}
subprocess.check_call([aqui + '/projeto.sh', loja])
subprocess.check_call(['javac', '-nowarn', '-d', cls, raiz + '/app/java/br/com/jhonatan/traco/Motor.java', aqui + '/Servidor.java'], env=env)
srv = subprocess.Popen(['java', '-cp', cls, 'br.com.jhonatan.traco.Servidor', raiz + '/app/assets/web', '8941', git], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); atexit.register(srv.kill); time.sleep(1.5)
ok = falhas = 0
def ve(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1; print('  ok   ', nome)
    else: falhas += 1; print('  FALHA', nome, str(extra)[:400])
def ler(c): return open(loja + '/' + c, 'rb').read()
def g(*a): return subprocess.check_output(['git', '-C', loja, *a], text=True).strip()
LISTA = 'src/components/ListaDeProdutos.tsx'
erros = []
with sync_playwright() as pw:
    b = pw.chromium.launch(); cx = b.new_context(viewport={'width': 1280, 'height': 800}, has_touch=True, locale='pt-BR'); p = cx.new_page(); p.set_default_timeout(8000)
    p.on('pageerror', lambda e: erros.append(str(e)) if str(e) != 'Canceled' else None); p.on('console', lambda m: erros.append(m.text) if m.type == 'error' and '400 (Bad' not in m.text else None)
    p.add_init_script(f"window.__base='{base}'")
    def foto(n):
        if telas: p.wait_for_timeout(350); p.screenshot(path=f'{telas}/{n}.png')
    def espera(js, ms=15000):
        fim = time.time() + ms / 1000  # a política de segurança da página não deixa o Playwright esperar por conta própria
        while time.time() < fim:
            try:
                if p.evaluate('() => !!(' + js + ')'): return True
            except Exception: pass
            p.wait_for_timeout(80)
        return False
    sem = lambda: p.evaluate("document.querySelector('.aviso')?.remove()")
    p.goto('http://127.0.0.1:8941/')
    p.wait_for_selector('.tema'); ve('seis temas na primeira abertura', p.locator('.tema').count() == 6); foto('cores')
    p.locator('.tema').first.click(); p.wait_for_selector('.projeto'); ve('acha o repositório sozinho', p.locator('.projeto', has_text='loja').count() == 1); foto('inicio')
    p.locator('.projeto', has_text='loja').click(); p.wait_for_selector('.md h1')
    ve('README formatado', p.locator('.md table').count() == 1 and espera("document.querySelector('.md img')?.naturalWidth === 64")); foto('nota')
    ve('árvore com estado do Git', p.locator('.arv .gM', has_text='src').count() >= 1); ve('selo com duas alterações', p.locator('.selo').inner_text() == '2')
    # leitura
    p.evaluate(f"__traco.irPara('{LISTA}', 6, 32)"); espera("document.querySelectorAll('.m-mais,.m-muda').length >= 3")
    ve('marcas do que mudou', p.locator('.m-muda').count() == 2 and p.locator('.m-mais').count() == 1, (p.locator('.m-muda').count(), p.locator('.m-mais').count()))
    ve('cores do TSX', p.evaluate("new Set([...document.querySelectorAll('.view-line span span')].map(e=>getComputedStyle(e).color)).size") >= 6)
    ve('autor no fim da linha', espera("/Ana Souza, há/.test(document.querySelector('.view-lines').textContent.replace(/\\u00a0/g,' '))")); ve('barra do autor', 'Ana Souza' in p.locator('.quem').inner_text()); foto('leitura')
    ve('modo leitura não abre teclado', p.evaluate("document.querySelector('.palco textarea.inputarea')?.readOnly ?? true"))
    p.evaluate("__traco.ed.setPosition({lineNumber:8,column:10})"); ve('linha sem commit', 'ainda sem commit' in p.locator('.quem').inner_text())
    # TypeScript entre arquivos
    p.wait_for_timeout(2500); p.evaluate("__traco.ed.setPosition({lineNumber:7,column:22})"); p.locator('.acao', has_text='Definição').click()
    ve('definição em outro arquivo, com atalho @/', espera("__traco.atual.caminho === 'src/hooks/useProdutos.ts' && __traco.ed.getPosition().lineNumber === 4"), p.evaluate("[__traco.atual.caminho, __traco.ed.getPosition().lineNumber]"))
    p.locator('.acao', has_text='Referências').click(); ve('referências no projeto', espera("document.querySelector('.peekview-widget')?.textContent.includes('ListaDeProdutos')")); foto('referencias')
    ve('voltar fecha as referências', p.evaluate("__voltar()") and espera("!document.querySelector('.peekview-widget')"))
    ve('voltar retorna ao lugar', p.evaluate("__voltar()") and espera(f"__traco.atual.caminho === '{LISTA}'"))
    p.evaluate("__traco.ed.setPosition({lineNumber:6,column:32})"); p.locator('.acao', has_text='Tipo').click(); ve('tipo do useState sem node_modules', espera("[...document.querySelectorAll('.monaco-hover')].some(e=>/Dispatch|useState/.test(e.textContent))")); foto('tipo')
    p.evaluate("__traco.ed.setPosition({lineNumber:9,column:1})"); p.keyboard.press('Escape')
    # dedo
    def tocar(sel, i=0):
        c = p.locator(sel).nth(i).bounding_box(); p.touchscreen.tap(c['x'] + c['width'] / 2, c['y'] + c['height'] / 2); p.wait_for_timeout(350)
    linhas = lambda: p.locator('.palco > div:not([hidden]) .view-line').count()
    antes = linhas(); tocar('.codicon-folding-expanded'); ve('dedo dobra o trecho', linhas() < antes, (antes, linhas())); tocar('.codicon-folding-collapsed'); ve('dedo desdobra', linhas() == antes, (antes, linhas()))
    n = lambda l: p.evaluate("(l)=>{const a=[...document.querySelectorAll('.palco > div:not([hidden]) .line-numbers')].find(e=>e.textContent.trim()===String(l)).getBoundingClientRect();return [a.x+a.width/2,a.y+a.height/2]}", l)
    p.touchscreen.tap(*n(11)); p.wait_for_timeout(200); p.touchscreen.tap(*n(14)); p.wait_for_timeout(300); ve('dedo seleciona várias linhas', '4 linhas' in p.locator('.contexto').inner_text(), p.locator('.contexto').inner_text()); foto('selecao')
    p.locator('.contexto .acao').last.click()
    k = p.locator('.view-line span', has_text='useProdutos').last.bounding_box(); p.touchscreen.tap(k['x'] + 10, k['y'] + 8); p.wait_for_timeout(400); ve('dedo escolhe o símbolo', p.locator('.acao', has_text='Definição').count() == 1)
    s0 = cx.new_cdp_session(p); p.set_viewport_size({'width': 1280, 'height': 420}); p.wait_for_timeout(300); s0.send('Input.synthesizeScrollGesture', {'x': 800, 'y': 260, 'yDistance': -160, 'gestureSourceType': 'touch'}); p.wait_for_timeout(500); ve('dedo rola o código', p.evaluate('__traco.ed.getScrollTop()') > 60, p.evaluate('__traco.ed.getScrollTop()')); p.set_viewport_size({'width': 1280, 'height': 800}); p.wait_for_timeout(300)
    tocar('.m-mais'); ve('dedo na marca abre a comparação', p.evaluate("__traco.atual.tipo") == 'diff'); p.evaluate("__voltar()"); p.wait_for_timeout(300)
    # diferenças
    p.get_by_role('button', name='Ver o que mudou').click(); p.wait_for_timeout(1500)
    ve('comparação com o último commit', p.evaluate("__traco.dif.getLineChanges()?.length") == 2, p.evaluate("JSON.stringify(__traco.dif.getLineChanges())")); foto('diferencas')
    # autoria
    p.locator('.aba', has_text='ListaDeProdutos').first.click(); p.get_by_role('button', name='Autor de cada linha').click(); p.wait_for_timeout(500)
    ve('coluna de autores', 'Bruno' in p.locator('.margin-view-overlays').first.inner_text(), p.locator('.margin-view-overlays').first.inner_text()); foto('autores'); p.get_by_role('button', name='Autor de cada linha').click()
    p.evaluate("__traco.ed.setPosition({lineNumber:13,column:12})"); p.locator('.quem').click(); p.wait_for_selector('.janela'); ve('cartão do commit', 'Dica no campo de busca' in p.locator('.janela').inner_text()); foto('cartao')
    p.locator('.janela button', has_text='História da linha').click(); ve('história da linha', espera("document.querySelectorAll('.commit').length === 2 && /Dica no campo/.test(document.querySelector('.commit').textContent)"), p.locator('.his').inner_text())
    p.evaluate("__traco.ed.setPosition({lineNumber:14,column:12})"); p.wait_for_timeout(200); p.locator('.quem').click(); p.locator('.janela button', has_text='Ver a mudança').click(); ve('mudança que escreveu a linha', espera("__traco.atual.tipo === 'diff' && __traco.atual.commit")); p.wait_for_timeout(500)
    p.get_by_role('button', name='Mais').click(); p.locator('.menu button', has_text='História do arquivo').click()
    ve('história do arquivo segue a troca de nome', espera("document.querySelectorAll('.commit').length === 3"), p.locator('.his').inner_text()); p.locator('.commit').nth(1).click(); p.wait_for_timeout(900); foto('historia-arquivo')
    ve('versão antiga com o nome antigo', p.evaluate("__traco.atual.caminho") == 'src/components/Lista.tsx' and p.evaluate("__traco.dif.getLineChanges()?.length") == 1, p.evaluate("[__traco.atual.caminho, __traco.dif.getModel().original.getValueLength()]"))
    p.get_by_role('button', name='Ver o projeto todo').click(); ve('histórico do projeto', espera("document.querySelectorAll('.commit').length === 8"))
    p.locator('.commit', has_text='Tela principal').click(); ve('arquivos do commit, com renomeação', espera("/era src\\/components\\/Lista.tsx/.test(document.querySelector('.detalhe')?.textContent)")); foto('historico')
    p.locator('.commit', has_text='Início do projeto').click(); ve('primeiro commit', espera("/tipos.ts/.test(document.querySelector('.detalhe')?.textContent)"))
    p.locator('.bh').fill('reais'); ve('busca no histórico', espera("document.querySelectorAll('.commit').length === 2"))
    # busca
    p.get_by_role('button', name='Buscar no projeto').click(); p.locator('.painel input').fill('useProdutos'); ve('busca no projeto', espera("document.querySelectorAll('.achado').length === 3"), p.locator('.bus').inner_text()); foto('busca')
    p.locator('.achado').last.click(); ve('abre o achado', espera("document.querySelector('.achei')"))
    p.locator('.painel input').fill('useProd('); p.get_by_role('button', name='Expressão regular').click(); ve('expressão incompleta avisa', espera("/incompleta/.test(document.querySelector('.bus').textContent)"), p.locator('.bus').inner_text())
    p.keyboard.press('Control+p'); p.locator('.janela input').fill('preco'); p.keyboard.press('Enter'); ve('ir para arquivo', espera("__traco.atual.caminho === 'src/components/Preco.tsx'"))
    # edição
    p.get_by_role('button', name='Editar').click(); p.evaluate("__traco.ed.setPosition({lineNumber:1,column:1})"); p.wait_for_timeout(200); sem()
    p.locator('.teclas button', has_text='//').click(); p.keyboard.type('Ação: '); p.wait_for_timeout(1800); ve('salva sozinho em UTF-8', 'Ação: '.encode() in ler('src/components/Preco.tsx'), ler('src/components/Preco.tsx')[:80]); ve('marca nova aparece', p.locator('.m-muda').count() == 1); foto('edicao')
    p.locator('.teclas button', has_text='↶').click(); p.wait_for_timeout(100)
    for _ in range(12): p.locator('.teclas button', has_text='↶').click()
    p.wait_for_timeout(1500); ve('desfazer devolve o arquivo', g('status', '--short', 'src/components/Preco.tsx') == '')
    p.evaluate("__traco.abrir('docs/Legado.pas')"); espera("__traco.atual.caminho.endsWith('.pas')"); ve('acentos do Windows-1252', 'Função antiga, codificação' in p.evaluate("__traco.ed.getValue()"))
    p.evaluate("(()=>{const e=__traco.ed;e.setPosition({lineNumber:5,column:4});e.trigger('t','type',{text:'é '})})()"); p.wait_for_timeout(1500); d = ler('docs/Legado.pas'); ve('mantém codificação e fim de linha', b'// \xe9 Fun\xe7\xe3o' in d and d.count(b'\r\n') == d.count(b'\n') == 15, d[:90])
    p.evaluate("__traco.ed.trigger('t','type',{text:'→'})"); p.wait_for_timeout(1500); ve('caractere impossível não estraga o arquivo', ler('docs/Legado.pas') == d and 'windows-1252' in p.locator('.aviso').inner_text()); sem()
    p.evaluate("__traco.ed.trigger('t','undo')"); p.evaluate("__traco.ed.trigger('t','undo')"); p.wait_for_timeout(1300); sem()
    # outro app mexe no arquivo
    f = loja + '/src/tipos.ts'; p.evaluate("__traco.abrir('src/tipos.ts')"); espera("__traco.atual.caminho === 'src/tipos.ts'"); time.sleep(.05)
    open(f, 'a').write('export type Id = number;\n'); p.evaluate("__acordar()"); ve('percebe mudança de fora', espera("__traco.ed.getValue().includes('type Id')"))
    p.wait_for_timeout(500); open(f, 'a').write('// de fora\n'); os.utime(f, (time.time() + 5,) * 2); p.evaluate("__traco.ed.setPosition({lineNumber:1,column:1});__traco.ed.trigger('t','type',{text:'// meu\\n'})")
    ve('não passa por cima do outro app', espera("/mudou fora/.test(document.querySelector('.janela')?.textContent)") and b'// meu' not in ler('src/tipos.ts')); p.locator('.janela button', has_text='A que estou').click(); p.wait_for_timeout(1200); ve('grava quando a pessoa escolhe', b'// meu' in ler('src/tipos.ts'))
    # alterações
    p.get_by_role('button', name='Alterações').click(); p.wait_for_selector('.mud .linha'); foto('alteracoes')
    p.locator('.mud .linha', has_text='tipos.ts').get_by_role('button', name='Descartar').click(); p.locator('.janela button', has_text='Descartar').click(); p.wait_for_timeout(1200); ve('descartar volta ao commit', g('status', '--short', 'src/tipos.ts') == '' and p.evaluate("!__traco.ed.getValue().includes('meu')"), g('status', '--short'))
    p.locator('.mud .linha', has_text='Botao.tsx').get_by_role('button', name='Preparar para o commit').click(); espera("/Vão no commit/.test(document.querySelector('.mud').textContent)")
    p.locator('.msg').fill('Botão "novo"; $HOME'); p.locator('button', has_text='Commit (1)').click(); p.wait_for_selector('.janela'); c = p.locator('.janela input'); c.nth(0).fill('Ana Souza'); c.nth(1).fill('ana@exemplo.com'); p.locator('.janela button', has_text='Guardar').click()
    espera("/Commit feito/.test(document.querySelector('.aviso')?.textContent)"); ve('commit só do preparado', g('log', '-1', '--format=%an <%ae> %s') == 'Ana Souza <ana@exemplo.com> Botão "novo"; $HOME' and g('show', '--name-only', '--format=') == 'src/components/Botao.tsx', g('log', '-1', '--stat'))
    ve('nenhuma coautoria', 'o-authored' not in g('log', '-1', '--format=%B')); sem()
    # ramos
    p.locator('.rodape button').first.click(); p.locator('.janela .linha', has_text='preco-em-reais').click(); espera("/perderiam|Agora em/.test(document.querySelector('.aviso')?.textContent)"); ve('não troca de ramo perdendo alterações', 'perderiam' in p.locator('.aviso').inner_text() and g('branch', '--show-current') == 'main', p.locator('.aviso').inner_text()); sem()
    p.locator('.msg').fill('Lista avisa quando não acha nada'); p.locator('button', has_text='Commit de tudo').click(); p.wait_for_timeout(1500); ve('commit de tudo', g('status', '--short') == '', g('status', '--short')); sem()
    p.locator('.rodape button').first.click(); p.locator('.janela .linha', has_text='preco-em-reais').click(); ve('troca de ramo', espera("__traco.estado.ramo === 'preco-em-reais'")); p.wait_for_timeout(800); ve('fecha o que não existe no ramo', not p.evaluate("__traco.abas.some(a=>a.tipo==='texto' && a.caminho.includes('ListaDeProdutos'))"), p.evaluate("__traco.abas.map(a=>a.id)"))
    p.locator('.rodape button').first.click(); p.locator('.janela .linha', has_text='main').click(); espera("__traco.estado.ramo === 'main'")
    ve('nada gravado na configuração do repositório', 'safe' not in ler('.git/config').decode())
    # reabrir
    p.evaluate(f"__traco.irPara('{LISTA}', 5)"); p.wait_for_timeout(600); p.reload(); ve('volta onde estava', espera(f"window.__traco?.atual?.caminho === '{LISTA}'"), p.evaluate("JSON.stringify([{...localStorage}, window.__traco?.abas?.map(a=>a.id), document.querySelector('.aviso')?.textContent])")); p.wait_for_timeout(500)
    # tablet em pé e tela estreita, em tema claro
    p.get_by_role('button', name='Cores').click(); p.locator('.tema', has_text='GitHub').click(); p.wait_for_timeout(600); foto('claro')
    p.set_viewport_size({'width': 800, 'height': 1280}); p.wait_for_timeout(500); foto('em-pe'); p.set_viewport_size({'width': 400, 'height': 800}); p.wait_for_timeout(500)
    if p.locator('.painel').is_visible(): p.evaluate("__voltar()")
    foto('celular'); ve('nada vaza da tela', p.evaluate("document.documentElement.scrollWidth") <= 400)
    ve('sem erros na página', not erros, erros[:3]); b.close()
srv.kill(); print(f'{ok} ok, {falhas} falhas'); shutil.rmtree(base, ignore_errors=True); sys.exit(bool(falhas))
