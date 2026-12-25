import texto from '../../app/temas.txt';

export interface Tema { id: string; nome: string; claro: boolean; fundo: string; texto: string; barra: string; linha: string; apagado: string; destaque: string; cores: string[] }

/** Os mesmos seis temas do Terminal e do Laço (app/temas.txt). */
export const temas: Tema[] = texto.trim().split('\n').map((l: string) => {
  const f = l.split('|'), c = (x: string) => '#' + x;
  return { id: f[0], nome: f[1], claro: f[2] === '1', fundo: c(f[3]), texto: c(f[4]), barra: c(f[6]), linha: c(f[7]), apagado: c(f[8]), destaque: c(f[9]), cores: f[10].split(' ').map(c) };
});

export function pintar(t: Tema) {
  const s = document.documentElement.style;
  for (const k of ['fundo', 'texto', 'barra', 'linha', 'apagado', 'destaque'] as const) s.setProperty('--' + k, t[k]);
  t.cores.forEach((c, i) => s.setProperty('--c' + i, c));
  s.colorScheme = t.claro ? 'light' : 'dark';
}
