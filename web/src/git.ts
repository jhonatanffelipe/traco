import { pedir, partes } from './ponte';

export interface Mudanca { caminho: string; antes?: string; letra: string; preparada: boolean }
export interface Commit { id: string; pais: string[]; autor: string; email: string; data: number; refs: string[]; titulo: string; corpo: string; caminho?: string; antes?: string }
export interface Autoria { id: string; autor: string; email: string; data: number; titulo: string; linhaLa: number; caminhoLa: string; antes?: string }
export interface Arquivo { letra: string; caminho: string; antes?: string; mais: number; menos: number }

const FORMATO = '%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1f%b%x1f';

export class Git {
  constructor(public dir: string) { }

  async rodar(...a: string[]): Promise<{ codigo: number; out: string; err: string }> {
    const s = await pedir('git', this.dir, ...a);
    const i = s.indexOf('\0'), j = s.indexOf('\0', i + 1), n = +s.slice(i + 1, j);
    return { codigo: +s.slice(0, i), out: s.slice(j + 1, j + 1 + n), err: s.slice(j + 1 + n) };
  }

  async exigir(...a: string[]): Promise<string> {
    const r = await this.rodar(...a);
    if (r.codigo) throw new Error(explicar(r.err || r.out));
    return r.out;
  }

  async raiz(): Promise<string | null> {
    const r = await this.rodar('rev-parse', '--show-toplevel');
    return r.codigo ? null : r.out.trim();
  }

  async estado() {
    const p = (await this.exigir('status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all')).split('\0');
    const r = { ramo: '', frente: 0, atras: 0, vazio: false, mudancas: [] as Mudanca[] };
    for (let i = 0; i < p.length; i++) {
      const l = p[i];
      if (l.startsWith('# branch.head ')) r.ramo = l.slice(14);
      else if (l === '# branch.oid (initial)') r.vazio = true;
      else if (l.startsWith('# branch.ab ')) { const m = /\+(\d+) -(\d+)/.exec(l)!; r.frente = +m[1]; r.atras = +m[2]; }
      else if (l[0] === '?') r.mudancas.push({ caminho: l.slice(2), letra: 'U', preparada: false });
      else if (l[0] === 'u') r.mudancas.push({ caminho: l.split(' ').slice(10).join(' '), letra: '!', preparada: false });
      else if (l[0] === '1' || l[0] === '2') {
        const c = l.split(' '), caminho = c.slice(l[0] === '1' ? 8 : 9).join(' '), antes = l[0] === '2' ? p[++i] : undefined;
        if (c[1][0] !== '.') r.mudancas.push({ caminho, antes, letra: c[1][0], preparada: true });
        if (c[1][1] !== '.') r.mudancas.push({ caminho, letra: c[1][1], preparada: false });
      }
    }
    return r;
  }

  async arquivos() { return [...new Set(partes(await this.exigir('ls-files', '-z', '-co', '--exclude-standard')))]; }

  async ignorados() { return new Set(partes(await this.exigir('ls-files', '-z', '-oi', '--exclude-standard', '--directory')).map(x => x.replace(/\/$/, ''))); }

  /** O arquivo como estava em uma versão. Vazio quando não existia; null quando não é texto. */
  async conteudo(versao: string, caminho: string): Promise<string | null> {
    if (!versao) return '';
    const s = await pedir('blob', this.dir, versao + ':' + caminho), i = s.indexOf('\0'), c = s.slice(0, i);
    return c === 'nada' ? '' : c === 'binario' || c === 'grande' ? null : s.slice(i + 1);
  }

  private commits(out: string): Commit[] {
    return out.split('\x1e').slice(1).map(b => {
      const c = b.split('\x1f');
      const k: Commit = { id: c[0], pais: c[1] ? c[1].split(' ') : [], autor: c[2], email: c[3], data: +c[4], refs: c[5] ? c[5].split(', ') : [], titulo: c[6], corpo: c[7].trim() };
      const n = (c[8] || '').trim().split('\n')[0];
      if (n) { const f = n.split('\t'); k.caminho = f[f.length - 1]; if (f.length > 2) k.antes = f[1]; }
      return k;
    });
  }

  async historico(pular: number, quantos: number, busca = '', todos = false) {
    const r = await this.rodar('log', '--topo-order', '--format=' + FORMATO, '--skip=' + pular, '-n' + quantos, ...(busca ? ['-i', '--fixed-strings', '--grep=' + busca] : []), ...(todos ? ['--branches', '--remotes', 'HEAD'] : []), '--');
    if (r.codigo) { if (/does not have any commits|bad revision|unknown revision/.test(r.err)) return []; throw new Error(explicar(r.err)); }
    return this.commits(r.out);
  }

  async historicoArquivo(caminho: string) {
    return this.commits(await this.exigir('log', '--follow', '-M', '--name-status', '-n300', '--format=' + FORMATO, '--', caminho));
  }

  /** Commits que mexeram em uma linha, a partir do lugar em que ela estava no commit que a escreveu. */
  async historicoLinha(a: Autoria) {
    return this.commits(await this.exigir('log', '-s', '-n100', '--format=' + FORMATO, '-L' + a.linhaLa + ',' + a.linhaLa + ':' + a.caminhoLa, a.id));
  }

  async commit(id: string) { return this.commits(await this.exigir('log', '-n1', '--format=' + FORMATO, id, '--'))[0]; }

  async arquivosDo(c: Commit): Promise<Arquivo[]> {
    const base = c.pais.length ? ['diff', '--no-ext-diff', '-z', '-M', c.pais[0], c.id] : ['diff-tree', '--root', '-r', '-z', '-M', '--no-commit-id', c.id];
    const com = (x: string) => [base[0], x, ...base.slice(1)];
    const [ns, nu] = await Promise.all([this.exigir(...com('--name-status')), this.exigir(...com('--numstat'))]);
    const r: Arquivo[] = [], conta = new Map<string, [number, number]>();
    const u = nu.split('\0');
    for (let i = 0; i < u.length - 1; i++) {
      const [m, n, cam] = u[i].split('\t');
      conta.set(cam || (i += 2, u[i]), [+m || 0, +n || 0]);
    }
    const s = ns.split('\0');
    for (let i = 0; i < s.length - 1;) {
      const letra = s[i++][0], antes = letra === 'R' || letra === 'C' ? s[i++] : undefined, caminho = s[i++], n = conta.get(caminho) || [0, 0];
      r.push({ letra, caminho, antes, mais: n[0], menos: n[1] });
    }
    return r;
  }

  /** Quem escreveu cada linha do arquivo que está no disco. */
  async autoria(caminho: string): Promise<(Autoria | null)[]> {
    const r = await this.rodar('blame', '--porcelain', '--', caminho);
    if (r.codigo) return [];
    const vistos = new Map<string, any>(), linhas: (Autoria | null)[] = [];
    let atual: any = null, la = 0, aqui = 0;
    for (const l of r.out.split('\n')) {
      const m = /^([0-9a-f]{40}) (\d+) (\d+)/.exec(l);
      if (l[0] === '\t') {
        linhas[aqui - 1] = /^0+$/.test(atual.id) ? null : { id: atual.id, autor: atual.autor, email: atual.email, data: atual.data, titulo: atual.titulo, caminhoLa: atual.caminho, antes: atual.antes, linhaLa: la };
      } else if (m) {
        la = +m[2]; aqui = +m[3];
        if (!vistos.has(m[1])) vistos.set(m[1], { id: m[1] });
        atual = vistos.get(m[1]);
      } else if (l.startsWith('author ')) atual.autor = l.slice(7);
      else if (l.startsWith('author-mail ')) atual.email = l.slice(13, -1);
      else if (l.startsWith('author-time ')) atual.data = +l.slice(12);
      else if (l.startsWith('summary ')) atual.titulo = l.slice(8);
      else if (l.startsWith('filename ')) atual.caminho = l.slice(9);
    }
    return linhas;
  }

  async buscar(texto: string, regex: boolean, caixa: boolean, comGit: boolean) {
    const r = await this.rodar('grep', '-n', '-I', '--column', '-z', '--full-name', ...(caixa ? [] : ['-i']), regex ? '-E' : '-F', ...(comGit ? ['--untracked'] : ['--no-index', '--exclude-standard']), '-e', texto, '--', '.', ':(exclude)*.lock', ':(exclude)package-lock.json');
    if (r.codigo > 1) throw new Error(/regex|unmatched|parenthes|brac|repetition|backslash/i.test(r.err) ? 'A expressão regular está incompleta.' : explicar(r.err));
    // caminho \0 linha \0 coluna \0 texto \n
    const out: { caminho: string; linha: number; coluna: number; texto: string }[] = [];
    for (const l of r.out.split('\n')) {
      const p = l.split('\0');
      if (p.length < 4) continue;
      out.push({ caminho: p[0], linha: +p[1], coluna: +p[2], texto: p.slice(3).join('\0') });
      if (out.length >= 2000) break;
    }
    return out;
  }

  async ramos() {
    const o = await this.exigir('for-each-ref', '--sort=-committerdate', '--format=%(refname)%1f%(HEAD)%1f%(committerdate:unix)%1f%(subject)', 'refs/heads', 'refs/remotes');
    const l = o.split('\n').filter(Boolean).map(x => x.split('\x1f')).filter(x => !x[0].endsWith('/HEAD'));
    const locais = new Set(l.filter(x => x[0].startsWith('refs/heads/')).map(x => x[0].slice(11)));
    return l.map(x => ({ nome: x[0].replace(/^refs\/(heads|remotes)\//, ''), remoto: x[0].startsWith('refs/remotes/'), atual: x[1] === '*', data: +x[2], titulo: x[3] }))
      .filter(x => !x.remoto || !locais.has(x.nome.slice(x.nome.indexOf('/') + 1)));
  }

  trocarRamo(nome: string, remoto: boolean) { return remoto ? this.exigir('switch', '--track', nome) : this.exigir('switch', nome); }

  async preparar(c: string[]) { await this.exigir('add', '-A', '--', ...c); }

  async tirar(c: string[], vazio: boolean) { vazio ? await this.exigir('rm', '--cached', '-q', '-r', '--', ...c) : await this.exigir('reset', '-q', 'HEAD', '--', ...c); }

  /** Volta o arquivo ao que está preparado ou no último commit. */
  async descartar(c: string) { await this.exigir('checkout', '--', c); }

  async gravarCommit(mensagem: string, nome: string, email: string) {
    await this.exigir('-c', 'user.name=' + nome, '-c', 'user.email=' + email, 'commit', '-q', '-m', mensagem);
  }
}

export function explicar(e: string): string {
  if (/would be overwritten by checkout/.test(e)) return 'Há alterações que se perderiam na troca. Faça o commit ou descarte antes.';
  if (/index\.lock/.test(e)) return 'Outro app está usando este repositório agora. Tente de novo em instantes.';
  if (/not a git repository/.test(e)) return 'Esta pasta não é um repositório Git.';
  if (/unmerged|needs merge|conflict/i.test(e)) return 'Há um conflito em aberto. Resolva os arquivos marcados com ! antes.';
  return e.trim().split('\n').slice(-3).join('\n').replace(/^(fatal|error): /, '') || 'O Git não conseguiu concluir.';
}
