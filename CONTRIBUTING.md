# Contribuindo com o 3Ditor

Obrigado pelo interesse! Este documento explica como relatar problemas, propor mudanças e o que esperar da revisão.

## Antes de começar

- **Bugs e ideias vão em [Issues](https://github.com/walterfr/3Ditor/issues).** Para bug, inclua:
  - o que você esperava e o que aconteceu;
  - onde: PC (navegador e versão) ou Meta Quest (modelo);
  - os passos para repetir. Se der, inclua o `.json` do projeto (botão **Salvar .json**) ou uma captura de tela.
- **Testou e quer só dar opinião?** Também vale uma issue. Diga o que foi confuso, o que faltou e o que funcionou bem, sobretudo no Quest.
- **Mudanças grandes ou que alteram o escopo do projeto:** abra uma issue antes de programar. Isso evita retrabalho se a direção não fizer sentido para o projeto.
- **Escopo do projeto:**
  - o 3Ditor é um editor de texto **espacial**: o texto vira blocos manipuláveis em 3D, em 5 níveis (parágrafo → letra), e a **ordem do texto** continua sendo a referência;
  - roda no navegador, sem instalar e sem cadastro, no PC (monitor grande ou dois monitores) e no Meta Quest (WebXR);
  - celular em AR está fora do escopo por enquanto.

## Ambiente de desenvolvimento

Requisitos: Node.js 20+ e npm.

```powershell
npm install
npm run dev
```

Abra o endereço que o Vite mostrar. Sem Quest, acrescente `?xr-emulador` ao endereço para emular um Quest 3 no Chrome.

Estrutura do repositório:

| Pasta | O quê |
|---|---|
| `src/model/` | Documento e regras (quebrar, reagrupar, encaixar, paginar). Código puro, sem 3D, com testes |
| `src/linguistics/` | Segmentação em períodos/palavras e divisão silábica do português |
| `src/store/` | Estado, desfazer/refazer e salvamento (localStorage e `.json`) |
| `src/scene/` | Cena 3D (three.js + troika-three-text), entrada de mouse/teclado, WebXR e painel do Quest |
| `src/ui/` | Painéis HTML: barra, Inspetor, Texto Montado, importação de PDF, tutorial, ditado, sons |
| `scripts/` | `xr-autotest.mjs`, o autoteste de AR num Quest 3 emulado |
| `prototype/` | Protótipo HTML original |

## Rodando os testes

```powershell
npm test           # Vitest: regras do documento, sílabas, store, PDF
npm run build      # checa os tipos (tsc) e gera dist/
npm run test:xr    # abre o app num Quest 3 emulado e testa gestos e painel
```

Nenhum teste precisa de rede nem de óculos. Se sua mudança tem lógica não trivial (um caso a mais, uma regra, um parser), inclua um teste em `*.test.ts`, no mesmo estilo dos que já existem. Se ela mexe em gesto ou botão do Quest, estenda `src/scene/xr-selftest.ts`.

## Estilo de commit

O projeto usa **[Conventional Commits](https://www.conventionalcommits.org/)** com uma convenção própria: **tipo em inglês, descrição em português**.

```
feat(fita): rolar páginas no Lado a Lado
fix(pdf): parágrafos perdidos em páginas com recuo
docs: atualiza o manual com a prateleira viva
```

Os tipos comuns são `feat`, `fix`, `docs`, `refactor`, `test` e `chore`. O escopo entre parênteses é opcional, mas ajuda: `pdf`, `xr`, `pilha`, `fita`, `prateleira`, `ui`.

## Pull Requests

1. Crie um branch a partir de `main`.
2. Deixe `npm test`, `npm run build` e, se tocou em AR ou entrada, `npm run test:xr` passando.
3. Se a mudança é **visível para o usuário** (função nova, botão, atalho, gesto, mudança de comportamento), atualize o **[MANUAL.md](MANUAL.md)** no mesmo PR:
   - a seção certa;
   - a tabela de atalhos (§13) ou de gestos do Quest (§11), se for o caso;
   - o cartão "Atalhos Espaciais" em `index.html`, se mudou um atalho.

   Função de destaque também entra na lista do [README.md](README.md).
4. Para mudança visual, anexe uma captura de tela, ou um vídeo curto se for no Quest.
5. PRs pequenos e focados em uma coisa são mais fáceis de revisar do que um que mistura funções sem relação.
6. Descreva o *porquê* da mudança, não só o *o quê*: o diff já mostra o quê.

Cada push na `main` publica o site no GitHub Pages automaticamente.

## Segurança e privacidade

- **Nunca** faça commit de tokens, chaves ou arquivos pessoais (como PDFs de terceiros usados em testes).
- O app não tem servidor: o texto fica no navegador de quem usa. Mantenha assim. Funções que enviam texto para fora (como o ditado do Chrome) precisam deixar isso claro na interface e no manual.
- Se encontrar uma vulnerabilidade, prefira reportar de forma privada ao mantenedor antes de abrir uma issue pública.

## Licença

Ao contribuir, você concorda que sua contribuição será licenciada sob a mesma licença do projeto ([AGPL-3.0](LICENSE)).
