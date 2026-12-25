#!/bin/bash
# Cria em $1 um projeto React pequeno, com histórico de três pessoas, ramos, merge e arquivos em codificação antiga.
set -e; mkdir -p "$1"; cd "$1"; git init -q -b main; git config commit.gpgsign false
t=$(($(date +%s) - 86400 * 200))
c() { t=$((t + 86400 * $1)); git add -A; GIT_AUTHOR_NAME="$2" GIT_AUTHOR_EMAIL="$3" GIT_COMMITTER_NAME="$2" GIT_COMMITTER_EMAIL="$3" GIT_AUTHOR_DATE="$t +0000" GIT_COMMITTER_DATE="$t +0000" git commit -q -m "$4" ${5:+-m "$5"}; }
A=("Ana Souza" ana@exemplo.com); B=("Bruno Lima" bruno@exemplo.com); C=("Carla Dias" carla@exemplo.com)
mkdir -p src/components src/hooks public docs
cat > package.json <<'X'
{
  "name": "loja",
  "private": true,
  "scripts": { "dev": "vite", "build": "vite build" },
  "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" }
}
X
cat > tsconfig.json <<'X'
{
  // atalhos de caminho
  "compilerOptions": { "jsx": "react-jsx", "strict": true, "baseUrl": ".", "paths": { "@/*": ["src/*"], }, }
}
X
printf 'node_modules\ndist\n.env\n' > .gitignore
cat > README.md <<'X'
# Loja

Catálogo de produtos em **React** com TypeScript.

![Logo](public/logo.png)

## Como rodar

```bash
npm install
npm run dev
```

| Pasta | O que tem |
| --- | --- |
| `src/components` | Telas e botões |
| `src/hooks` | Estado e busca |

Veja o [guia](docs/guia.md).
X
echo '# Guia' > docs/guia.md
python3 -c "
import struct,zlib,sys
w=h=64; r=b''.join(b'\0'+bytes(sum(([255,121,198] if (x//8+y//8)%2 else [189,147,249] for x in range(w)),[])) for y in range(h))
k=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
open('public/logo.png','wb').write(b'\x89PNG\r\n\x1a\n'+k(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+k(b'IDAT',zlib.compress(r))+k(b'IEND',b''))"
cat > src/tipos.ts <<'X'
export interface Produto {
  id: number;
  nome: string;
  preco: number;
}
X
c 1 "${A[@]}" "Início do projeto"
cat > src/hooks/useProdutos.ts <<'X'
import { useEffect, useState } from 'react';
import type { Produto } from '@/tipos';

export function useProdutos(busca: string) {
  const [produtos, setProdutos] = useState<Produto[]>([]);

  useEffect(() => {
    fetch('/api/produtos?q=' + busca)
      .then(r => r.json())
      .then(setProdutos);
  }, [busca]);

  return produtos;
}
X
cat > src/components/Preco.tsx <<'X'
export function Preco({ valor }: { valor: number }) {
  return <strong>{valor.toFixed(2)}</strong>;
}
X
c 20 "${B[@]}" "Busca de produtos com hook próprio" "O hook refaz a busca quando o texto muda."
cat > src/components/Lista.tsx <<'X'
import { useState } from 'react';
import { useProdutos } from '@/hooks/useProdutos';
import { Preco } from './Preco';

export function Lista() {
  const [busca, setBusca] = useState('');
  const produtos = useProdutos(busca);

  return (
    <section>
      <input value={busca} onChange={e => setBusca(e.target.value)} />
      <ul>
        {produtos.map(p => (
          <li key={p.id}>
            {p.nome} <Preco valor={p.preco} />
          </li>
        ))}
      </ul>
    </section>
  );
}
X
c 14 "${A[@]}" "Lista de produtos"
git switch -q -c preco-em-reais
cat > src/components/Preco.tsx <<'X'
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function Preco({ valor }: { valor: number }) {
  return <strong className="preco">{reais.format(valor)}</strong>;
}
X
c 30 "${C[@]}" "Preço formatado em reais"
git switch -q main
sed -i 's/<input value/<input\n        placeholder="Buscar produto"\n        value/; ' src/components/Lista.tsx
c 5 "${B[@]}" "Dica no campo de busca"
t=$((t+86400*3)); GIT_AUTHOR_NAME="${A[0]}" GIT_AUTHOR_EMAIL="${A[1]}" GIT_COMMITTER_NAME="${A[0]}" GIT_COMMITTER_EMAIL="${A[1]}" GIT_AUTHOR_DATE="$t +0000" GIT_COMMITTER_DATE="$t +0000" git merge -q --no-ff -m "Merge: preço em reais" preco-em-reais
git mv src/components/Lista.tsx src/components/ListaDeProdutos.tsx
cat > src/App.tsx <<'X'
import { Lista } from './components/ListaDeProdutos';

export default function App() {
  return (
    <main>
      <h1>Loja</h1>
      <Lista />
    </main>
  );
}
X
c 40 "${C[@]}" "Tela principal"
printf 'unit Legado;\r\n\r\ninterface\r\n\r\n// Fun\xe7\xe3o antiga, codifica\xe7\xe3o Windows\r\nfunction Soma(A, B: Integer): Integer;\r\n\r\nimplementation\r\n\r\nfunction Soma(A, B: Integer): Integer;\r\nbegin\r\n  Result := A + B;\r\nend;\r\n\r\nend.\r\n' > docs/Legado.pas
c 60 "${A[@]}" "Unidade antiga do Delphi para consulta"
# em aberto, sem commit
python3 - <<'X'
p='src/components/ListaDeProdutos.tsx'; s=open(p).read()
s=s.replace("  const produtos = useProdutos(busca);\n","  const produtos = useProdutos(busca.trim());\n  const vazio = produtos.length === 0;\n").replace("      <ul>\n","      {vazio && <p>Nada encontrado.</p>}\n      <ul>\n")
open(p,'w').write(s)
X
cat > src/components/Botao.tsx <<'X'
export const Botao = ({ texto }: { texto: string }) => <button>{texto}</button>;
X
mkdir -p node_modules/react; echo 'module.exports = {}' > node_modules/react/index.js; echo 'SENHA=1' > .env
