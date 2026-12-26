<p align="center"><img src="docs/icone.png" width="120" alt="Ícone do Traço"></p>

# Traço

Leitor e editor de código para tablet Android, com o Git à mostra.

![Código React aberto, com o autor no fim da linha](docs/prints/01-leitura.png)

O Traço abre os projetos que estão no tablet, com as cores e o motor de edição do VS Code. Ele mostra o que você está mudando, quem escreveu cada linha e como o arquivo chegou até aqui.

## Instalar

1. Baixe o [Traco.apk](https://github.com/jhonatanffelipe/traco/raw/download/Traco.apk) (7 MB) no tablet.
2. Abra o arquivo e permita a instalação de fontes desconhecidas.
3. Escolha as cores, permita o acesso aos arquivos e toque em um projeto.

Requisitos: Android 8 ou superior, processador ARM64 e Android System WebView 90 ou mais novo.

## Ler

- Cores para TypeScript, React, JavaScript, CSS, HTML, JSON, SQL, Delphi, Python e outras linguagens.
- O arquivo abre em modo leitura, sem teclado. O lápis libera a edição, e o Traço salva sozinho.
- Toque em um nome para ver **Definição**, **Referências** ou **Tipo**, inclusive entre arquivos e com atalhos do `tsconfig`.
- Toque nos números para selecionar linhas e copiar. Dois dedos mudam o tamanho da letra.
- Busca no projeto inteiro e abertura de arquivo pelo nome.

## Git

| O que mudou | Histórico |
| --- | --- |
| ![Comparação lado a lado](docs/prints/02-diferencas.png) | ![Gráfico de commits e arquivos de um commit](docs/prints/03-historico.png) |
| **Autor da linha** | **Referências** |
| ![Cartão com autor, data e mensagem](docs/prints/04-autor.png) | ![Referências no projeto](docs/prints/05-referencias.png) |

- Marcas na margem e comparação com o último commit.
- Autor, data e mensagem no fim da linha, com a história daquela linha.
- Histórico do projeto e de cada arquivo, seguindo mudanças de nome.
- Commit, descarte e troca de ramo. O envio ao GitHub fica com o [Laço](https://github.com/jhonatanffelipe/laco).

## Markdown

![README formatado, com um parágrafo em edição](docs/prints/08-markdown.png)

O texto formatado é o próprio editor. Toque em qualquer ponto e escreva; Enter cria parágrafo ou item, e apagar no começo junta com o de cima.

- Uma barra traz título, negrito, itálico, código, lista e tarefa. Digitar `**assim**` ou `- item` também funciona.
- Tabelas, blocos de código e tarefas são editados no lugar.
- Blocos `mermaid` aparecem desenhados, nas cores do tema. Toque para ampliar; o lápis abre o código.
- Só o que você mexeu muda no arquivo. O botão `</>` abre o Markdown puro, e o cadeado trava para só ler.

![Fluxograma Mermaid desenhado no meio do texto](docs/prints/09-mermaid.png)

## Cores

| Seis temas | GitHub Claro |
| --- | --- |
| ![Os seis temas](docs/prints/06-cores.png) | ![Tema claro](docs/prints/07-claro.png) |

São os mesmos do [Terminal](https://github.com/jhonatanffelipe/terminal) e do Laço.

## Limites

- Não instala extensões do VS Code.
- Não roda o projeto. Para isso, use o Terminal.
- Aponta só erros de sintaxe; os de tipo dependeriam do `node_modules`.
- Arquivos acima de 5 MB não abrem.
- O app não tem permissão de internet: seu código não sai do tablet por ele, e imagens online não aparecem.

## Como funciona

A tela é uma página dentro do app, com o [Monaco](https://github.com/microsoft/monaco-editor) e as gramáticas do [Shiki](https://shiki.style). Os arquivos e o Git 2.43 para ARM64 são acessados por um motor em Java.

| Arquivo | Papel |
| --- | --- |
| [`Motor.java`](app/java/br/com/jhonatan/traco/Motor.java) | Arquivos e Git, sem depender do Android |
| [`MainActivity.java`](app/java/br/com/jhonatan/traco/MainActivity.java) | Casca Android |
| [`app.ts`](web/src/app.ts) | Interface |
| [`git.ts`](web/src/git.ts) | Consultas ao Git |
| [`nota.ts`](web/src/nota.ts) | Markdown editável no lugar |

O `targetSdk` é 28 de propósito: a partir do 30, o Android corta o acesso direto às pastas, e o Git deixaria de funcionar nelas.

## Testes

`testes/testar.py` faz 57 verificações da interface e `testes/nota.py`, 59 da edição de Markdown. Os dois rodam em um navegador no computador, com o mesmo motor do APK. Os prints vêm desses testes, com um projeto de exemplo.

## Gerar o APK

Em um Ubuntu 24.04, com o `libgit.so` gerado pelo script `2-git.sh` do Laço:

```bash
SDK=/caminho/do/sdk GIT=/caminho/do/libgit.so scripts/apk.sh
```

## Licença

GPLv2, a mesma do [Git](https://git-scm.com). Também usa Monaco, Shiki, TypeScript, [Mermaid](https://mermaid.js.org), [marked](https://marked.js.org), [DOMPurify](https://github.com/cure53/DOMPurify), os tipos do React e [Nerd Fonts](https://github.com/ryanoasis/nerd-fonts), cada um com a própria licença.
