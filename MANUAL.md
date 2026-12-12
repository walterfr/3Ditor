# Manual do 3Ditor

Editor de texto espacial: o texto vira blocos que você pega, quebra, junta e espalha em 3D — no PC (monitor grande ou dois monitores) ou no Meta Quest (realidade aumentada). Abra em **https://walterfr.github.io/3Ditor/**.

> Este manual acompanha o app. Toda função nova ou mudada entra aqui no mesmo PR.

## Sumário

1. [Conceitos](#1-conceitos)
2. [Tela do PC](#2-tela-do-pc)
3. [Páginas e layouts](#3-páginas-e-layouts)
4. [Blocos: selecionar, mover, profundidade](#4-blocos-selecionar-mover-profundidade)
5. [Quebrar, juntar e reorganizar o texto](#5-quebrar-juntar-e-reorganizar-o-texto)
6. [Criar, editar, ditar e excluir](#6-criar-editar-ditar-e-excluir)
7. [Mexer nas páginas](#7-mexer-nas-páginas)
8. [Texto Montado e exportação](#8-texto-montado-e-exportação)
9. [Abrir, importar e salvar (inclui PDF)](#9-abrir-importar-e-salvar-inclui-pdf)
10. [Aparência, filtro e câmera](#10-aparência-filtro-e-câmera)
11. [Meta Quest (realidade aumentada)](#11-meta-quest-realidade-aumentada)
12. [Tutorial, sons e avisos](#12-tutorial-sons-e-avisos)
13. [Atalhos de teclado](#13-atalhos-de-teclado)
14. [Para desenvolvedores](#14-para-desenvolvedores) · [Como contribuir](CONTRIBUTING.md)

---

## 1. Conceitos

- **Documento = páginas + blocos.** Cada página é uma folha (6,4 × 8) com seus blocos de texto.
- **Cinco níveis**, cada um com sua cor: **Parágrafo → Período → Palavra → Sílaba → Letra** (sílabas pela divisão silábica do português).
- **Família:** ao quebrar um bloco, as peças são "filhas" dele. Elas podem ser recolhidas, expandidas, reagrupadas ou reordenadas juntas.
- **Ordem do texto × posição no espaço:** mover um bloco não muda o texto montado; só **encaixar** numa página, **reencaixar** por colisão ou **⇅ Aplicar Ordem Espacial** mudam a ordem.
- **Três camadas por página:** **Frente** (parece 1,2×), **Papel** (1×) e **Fundo** (0,85×). O Z gruda na camada mais próxima (Alt = livre).
- **Tudo é desfazível** (Ctrl+Z / ↶; no Quest, botão B), exceto o que é só de visualização (layout, câmera, filtro, tema).
- **Salva sozinho** no navegador, meio segundo após cada mudança e ao fechar a aba.

## 2. Tela do PC

- **Barra de cima, linha 1:**
  - layouts (Empilhadas / Lado a Lado / Cascata);
  - navegação de páginas: ◀ Pág n/N ▶, ↺ Restaurar e ⤵ Repaginar (some na Cascata);
  - à direita, o **filtro por nível**.
- **Barra de cima, linha 2:**
  - câmera: ◀ ▶ histórico, Ver Tudo, Focar, Resetar;
  - aparência: Foco Z, AR Claro / Espaço Escuro, Moldura, Rótulos;
  - Entrar em AR, Som, **?** (tutorial), **</>** (código-fonte no GitHub, licença AGPL-3.0);
  - ↶ ↷, Salvar .json, Abrir…, + Novo Bloco, 🎤 Ditar, Ver Texto Montado.
- **Inspetor Espacial** (direita): caminho do bloco, posição X/Y/Z, camada, tamanho e as ações de estrutura. O botão **−** recolhe o painel.
- **Barra de ações** (embaixo): Quebrar, Microscópio, Recolher, Expandir, Reagrupar, Unir, Aplicar Ordem Espacial, Editar, Excluir.
- **Atalhos Espaciais** (canto inferior esquerdo): resumo dos atalhos; o botão **−** recolhe o cartão.
- A barra quebra em 2 linhas em telas estreitas; o Inspetor e os avisos ficam sempre abaixo dela.

## 3. Páginas e layouts

| Layout | Como fica |
|---|---|
| **Empilhadas (Z)** | Páginas uma atrás da outra em profundidade; a da frente é a ativa. ◀ ▶ folheiam (pulam as que estão na prateleira ou soltas). |
| **Lado a Lado** | **Fita rolável:** a página ativa no centro, as vizinhas pela metade nas bordas (esmaecidas). Em tela muito larga (dois monitores), 5 páginas inteiras. |
| **Cascata** | Páginas uma embaixo da outra (eixo Y); uma folha alongada empurra as de baixo. |

**Rolar a fita (Lado a Lado):**
- setas **← →**, **◀ ▶** da barra, **Shift + roda** do mouse ou rolagem horizontal do touchpad;
- **arrastar no vazio na horizontal** (o arraste na vertical continua girando a câmera);
- **clicar numa página da borda** (ela vem para o centro);
- **mapa da fita** embaixo: um traço por página (um maço de folhas grampeadas = um traço). Clique num traço para pular até ela; passe o mouse para ver o título.

**Restaurar demonstração (↺):** volta a página ativa ao texto original da demonstração.

**⤵ Repaginar:** quando a página enche, move o que passa do fim da folha para uma continuação "Título (2)", logo depois.

## 4. Blocos: selecionar, mover, profundidade

- **Clique** seleciona; **Shift + clique** soma à seleção; clique no vazio limpa.
- **Alt + arrastar no vazio:** seleção por retângulo. Depois de começar, Shift soma e Alt tira; azul = entra, vermelho = sai; Esc cancela.
- **Arrastar** move o bloco (ou toda a seleção, se o bloco faz parte dela). Tremor pequeno não conta como arraste.
- **Profundidade (Z):**
  - **Shift + arrastar** ou **roda do mouse** durante o arraste;
  - **W/Q** empurra e **S/E** puxa;
  - **↑ Trazer Frente** / **↓ Enviar Fundo** no Inspetor;
  - sliders **Camada** e **Tamanho**.

  O Z gruda nas 3 camadas (Alt = livre).
- **Inspetor:** X, Y, Z, camada e tamanho do bloco selecionado.
- **Caminho (breadcrumb):** mostra Página › Parágrafo › Período… Clicar num nível (ou **Alt+↑**) seleciona o bloco pai inteiro; **Alt+↓** volta às peças. Caminhos longos encolhem o meio em "…".
- **🧲 Ancorar na Página Próxima:** um bloco solto passa a pertencer à página mais perto e anda com ela.

## 5. Quebrar, juntar e reorganizar o texto

- **✦ Quebrar** (Espaço ou clique duplo): divide o bloco no próximo nível. Fora do Microscópio, para no **período**.
- **◎ Microscópio:** isola um bloco. Só nele Quebrar desce a **palavras, sílabas e letras**; clique duplo num período também abre o Microscópio. Para sair, use **Sair** ou Esc; as peças se recolhem no bloco.
- **▾ Recolher:** mostra o bloco pai com o texto atual das peças; as peças ficam guardadas onde estavam.
- **▸ Expandir:** traz as peças de volta, exatamente onde estavam.
- **↺ Reagrupar (fixar):** definitivo. A família vira um bloco único na ordem do texto, e as peças são apagadas.
- **Reencaixe por colisão:** arraste uma peça e **bata** numa irmã. Elas se juntam (com um clique sonoro), na ordem da batida.
- **⊕ Unir Selecionados:** junta blocos quaisquer (Shift + clique) num bloco novo, na ordem espacial.
- **⇅ Aplicar Ordem Espacial:** grava a disposição da família (de cima para baixo, da esquerda para a direita) como a nova ordem do texto. O número ao lado mostra quantos irmãos estão fora de ordem.
- **Encaixar numa página:** ao arrastar um bloco sobre uma página, uma marca mostra onde ele entra no texto, e a faixa **"Ordem ao soltar"** mostra o resultado. Soltar grava a nova ordem.

## 6. Criar, editar, ditar e excluir

- **+ Novo Bloco:** abre a janela "Novo Bloco / Colar Texto", com duas opções:
  - **Bloco flutuante no espaço**;
  - **Criar nova página** (separa parágrafos por linha vazia).

  Clique em **Confirmar** para criar (na janela, Enter só quebra a linha).
- **Edição rápida:** **Enter** ou **F2** com um bloco selecionado. O bloco voa para o centro da tela e vira um campo de texto:
  - **Enter** confirma e **Shift+Enter** quebra a linha;
  - **Esc** cancela;
  - clicar fora também confirma.
- **✎ Editar:** abre o texto do bloco na janela.
- **🎤 Ditar** (Chrome, pt-BR): cada frase vira um bloco novo na página ativa, ou entra no campo em edição, na posição do cursor. No Chrome, o áudio é reconhecido nos servidores do Google.
- **Excluir:** **✕ Excluir**, **Delete** ou **Backspace**. No Quest, também soltando o bloco na lixeira, abaixo da página.

## 7. Mexer nas páginas

- **Arrastar pela faixa do título:**
  - **devagar**, o texto ancorado vai junto;
  - com **Alt** (no Quest, com a outra mão) ou num **puxão rápido**, a folha sai por baixo e o texto fica no ar.
- **Onde soltar:**
  - **no centro** (lugar da página da frente): a página volta para a pilha como ativa;
  - **à esquerda**: vai para a **prateleira** (coluna de miniaturas);
  - **à direita**: fica onde caiu.

  **Toque duplo no título** devolve a página ao layout.
- **Prateleira viva:**
  - **Espiar:** pare o ponteiro (mouse ou raio do controle) uns 0,4 s sobre uma miniatura. Ela sai por cima em tamanho normal e volta quando o ponteiro sai.
  - **Segurar:** clique na página espiada e ela fica ao lado da página da frente, para arrastar blocos entre as duas. Clique no vazio, clique em outra miniatura ou aperte Esc para devolvê-la.
  - **Trocar:** use o botão **⇄ Trocar com a da frente** na página espiada, ou **Alt + clique** numa miniatura. A página espiada vai para a frente e a da frente vai para a prateleira. Ctrl+Z desfaz.
- **Folhas grampeadas** (PDF): várias folhas de uma mesma página do PDF formam um maço. Clique no título para folhear.
- **Folha alongada** (PDF): a folha cresce para baixo até caber a página inteira.

## 8. Texto Montado e exportação

- **Ver Texto Montado:** abre uma gaveta com o texto na ordem lógica, atualizado em tempo real.
  - Selecionar no 3D destaca o trecho na gaveta.
  - Clicar num trecho seleciona o bloco e leva a câmera até ele.
- **⧉ Abrir em janela:** abre o Texto Montado numa janela separada, por exemplo no segundo monitor.
- **Copiar Texto** e **Baixar .md** (Markdown).

## 9. Abrir, importar e salvar (inclui PDF)

- **Salvar .json:** baixa o projeto inteiro.
- **Abrir…:** abre um projeto `.json` ou importa texto (`.txt`, `.md`, `.pdf`) como **páginas novas no fim**. Também funciona **arrastando o arquivo** para a janela ou **colando** (Ctrl+V).
- **PDF:**
  - O texto digital é lido direto.
  - Páginas escaneadas, ou com texto ilegível, passam por **OCR em português**. As bibliotecas só baixam quando você abre um PDF.
  - Os parágrafos são reconhecidos pelo recuo da primeira linha ou pela linha anterior curta.
  - **1 página do PDF = 1 página do app.** Se alguma página não couber numa folha, o painel do PDF pede um modo e espera você clicar em **Importar**:
    1. **Folhas grampeadas** (padrão): a página do PDF vira um maço de folhas.
    2. **Folha alongada:** a folha cresce para baixo.
    3. **Letra menor:** o texto encolhe só nessa página (fica pequeno no Quest).

    O painel lembra a última escolha.
- **Autosave:** o documento fica guardado no navegador, deste aparelho. Para levar para outro aparelho, use Salvar .json.

## 10. Aparência, filtro e câmera

- **Filtro por nível** (chips coloridos):
  - clique liga ou desliga um nível;
  - **clique direito** mostra só aquele nível (para voltar, clique nos chips apagados);
  - **Só soltos** mostra só os blocos fora das páginas.

  Os níveis ocultos viram fantasmas, sem clique.
- **Foco Z:** esmaece os blocos distantes em profundidade.
- **AR Claro / Espaço Escuro:** tema do fundo.
- **Moldura dos blocos:** A · Linhas, B · Halo escuro, C · Halo colorido, D · Caixa justa, E · Bloco (antigo).
- **Rótulos:** mostra o nome do nível (PARÁGRAFO, PERÍODO) no cartão.
- **Câmera:**
  - arrastar no vazio gira a câmera e a roda dá zoom;
  - **Ver Tudo** mostra todas as páginas;
  - **Focar** voa até o bloco selecionado;
  - **Resetar** volta à posição padrão;
  - **◀ ▶** (Alt+← / Alt+→) percorrem o histórico de câmera.

## 11. Meta Quest (realidade aumentada)

Abra o site no navegador do Quest e toque em **Entrar em AR**. No PC, sem óculos, esse botão fica desativado. As páginas aparecem a ~1,3 m à sua frente, com cerca de 51 × 64 cm cada.

**Entrada:** controle (raio + gatilho), mãos (pinça) ou toque — tudo funciona igual ao mouse.

| Gesto / botão | Faz |
|---|---|
| Gatilho / pinça num bloco | Seleciona; segurar e mover = arrastar |
| Gatilho / pinça no vazio | Limpa a seleção (no Lado a Lado, arrastar gira a fita) |
| Pinça dupla / toque duplo no bloco | Quebrar |
| Soltar abaixo da página (lixeira vermelha) | Excluir (com aviso; B desfaz) |
| As duas mãos pinçando e se aproximando | Reagrupar |
| **A / X** | Editar o selecionado (sem seleção: bloco novo). Na edição: confirmar |
| **B / Y** | Desfazer. Na edição: cancelar. Segurar 1 s: pular o tutorial |
| **Alavanca para os lados** (Lado a Lado) | Gira a fita uma página |
| **Palma da mão para cima** | Alterna painel (A) ↔ só gestos (C) |

- **Painel A** (dentro da cena): Quebrar, Microscópio, Reagrupar, Recolher, Unir, Editar, Excluir, Desfazer, Refazer, Novo, Moldura, Rótulos, Filtro (Tudo → só Parágrafo → só Período → Só soltos), ? Tutorial, Som.
- **Editar no Quest:**
  - usa o teclado do sistema, que também tem microfone para ditar;
  - o bloco vem para perto dos olhos ("palco") enquanto você edita;
  - **A** confirma e **B** cancela.
- **Avisos 3D:** os avisos aparecem como uma faixa acima do painel; erros ficam em vermelho e vibram o controle. Cada passo de gesto também vibra.
- **Lado a Lado no Quest:** as páginas ficam num arco de raio fixo à sua frente, e as do fim do arco somem aos poucos.
- **Sem Quest?** Abra com `?xr-emulador` no endereço para emular um Quest 3 no Chrome do PC.

## 12. Tutorial, sons e avisos

- **? (Tutorial):** 6 passos num texto de exemplo: Selecionar, Mover, Quebrar, Reagrupar, Ver Texto Montado e Desfazer.
  - Cada passo avança sozinho quando você faz o gesto, ou com **Próximo ›**.
  - Abre sozinho na primeira visita.
  - Seu texto fica guardado e volta intacto ao terminar ou pular (Esc).
- **🔊 Som:** sons curtos nos gestos (encaixar, quebrar, reagrupar, excluir, desfazer). Liga e desliga, no PC e no Quest.
- **Avisos (toasts):** confirmam cada ação e dizem como desfazer.

## 13. Atalhos de teclado

| Tecla | Ação |
|---|---|
| Clique duplo / **Espaço** | Quebrar (período: Microscópio) |
| **Enter** / **F2** | Editar o bloco (na edição: Enter confirma, Shift+Enter quebra a linha, Esc cancela) |
| **Esc** | Sair do Microscópio · devolver página espiada/segurada · cancelar seleção por região · pular tutorial |
| **Shift + clique** | Somar à seleção |
| **Alt + arrastar no vazio** | Seleção por retângulo |
| **Shift + arrastar** / roda (arrastando) | Profundidade (Z) |
| **W / Q** · **S / E** | Empurrar · puxar em Z |
| **Delete** / **Backspace** | Excluir |
| **Ctrl+Z** · **Ctrl+Shift+Z** / **Ctrl+Y** | Desfazer · refazer |
| **← →** (Lado a Lado) | Rolar a fita |
| **Shift + roda** (Lado a Lado) | Rolar a fita |
| **Alt+← / Alt+→** | Histórico de câmera |
| **Alt+↑ / Alt+↓** | Subir ao bloco pai / voltar às peças |
| **Alt + clique** numa miniatura da prateleira | Trocar com a página da frente |
| **Alt** ao arrastar uma página | A folha sai sem o texto |
| **Alt** ao soltar em Z | Sem ímã nas camadas |
| **Ctrl+V** | Colar texto como páginas novas |

## 14. Para desenvolvedores

```powershell
npm install
npm run dev        # servidor local (Vite)
npm test           # testes (Vitest)
npm run build      # checa tipos e gera dist/
npm run test:xr    # autoteste AR num Quest 3 emulado
```

- Pilha: Vite + TypeScript + three.js + troika-three-text; PDF com pdfjs-dist; OCR com tesseract.js.
- Código:
  - `src/model`: documento e regras, puro e testado;
  - `src/store`: estado, desfazer e salvar;
  - `src/scene`: 3D, entrada e AR;
  - `src/ui`: painéis HTML.
- Parâmetros de endereço: `?xr-emulador` (Quest emulado) e `?stress` (mede o custo do documento quebrado até letras).
- Publicação: cada push na `main` publica no GitHub Pages.
- Quer contribuir? Veja [CONTRIBUTING.md](CONTRIBUTING.md).
- Licença: [AGPL-3.0](LICENSE) — versões modificadas publicadas (inclusive como site) precisam abrir o código.
