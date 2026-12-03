# Handoff — Editor de Texto Espacial para Realidade Aumentada

> **Objetivo deste documento:** Fornecer contexto técnico, estado atual do protótipo e próximos passos para continuar o desenvolvimento deste projeto no **Claude Code**.

---

## 1. Visão do Produto

Um editor de texto espacial (3D / Realidade Aumentada) que abandona o fluxo linear 1D tradicional e trata o documento como uma **árvore hierárquica manipulável em 3D (eixos X, Y e Z)**.

O usuário pode:
- Manipular blocos de texto livremente em largura (X), altura (Y) e profundidade (Z).
- Quebrar e reagrupar texto dinamicamente em 5 níveis: **Parágrafo → Período → Palavra → Sílaba (PT-BR) → Letra**.
- Alternar macrovisualizações de páginas (**Empilhadas em Z**, **Lado a Lado em mural curvo**, **Cascata vertical**).
- Reconstruir e exportar o texto final em Markdown respeitando a nova ordem espacial.

---

## 2. Estado Atual do Protótipo

O protótipo original está em `prototype/editor_de_texto_espacial_ar.html` (referência, não editar). A aplicação modular está em `src/` — ver seção 7.

### Stack atual
- **Renderização 3D:** Three.js (`0.160.0`) + `OrbitControls` via CDN (`importmap`).
- **UI / HUD:** HTML + Tailwind CSS via CDN, estética *glassmorphism* (inspirada no visionOS).
- **Tipografia 3D:** Texturas geradas dinamicamente em `Canvas 2D` High-DPI (`scale = 3`) aplicadas em `THREE.PlaneGeometry`.

### Funcionalidades já implementadas
- **Hierarquia e Quebra Granular:**
  - 5 níveis com código de cores: `paragraph`, `sentence`, `word`, `syllable`, `letter`.
  - Clique duplo ou `Espaço` quebra o bloco selecionado no próximo nível.
  - Algoritmo heurístico de separação silábica para português brasileiro (`splitSyllablesPT`).
  - **Reagrupar Família:** remonta blocos filhos na nova ordem espacial (Y descendente, X ascendente).
  - **Unir Selecionados:** multiseleção com `Shift + Clique` para fundir blocos arbitrários.
- **Manipulação Espacial (X, Y, Z):**
  - Arraste livre em X/Y com o mouse.
  - Controle de profundidade (Z) via `Shift + Arrastar`, `Scroll` durante o arraste, teclas `W/S` ou `Q/E`, e sliders no **Inspetor Espacial**.
  - Fios de referência (*tether lines*) ligando blocos soltos à página de origem.
  - Botão para **Ancorar na Página Próxima**.
- **Layouts e Câmera:**
  - Modos: `stack` (Empilhadas em Z com folheamento), `side` (Mural curvo) e `cascade` (Cascata vertical).
  - Presets de câmera: *Ver Tudo* (macro), *Focar* (no bloco selecionado) e *Resetar*.
  - **Foco Z:** reduz opacidade de blocos distantes do plano focal em Z.
  - Alternância de tema: **Espaço Escuro** vs. **AR Claro Simulado**.
- **Edição e Exportação:**
  - Modal para criar novos blocos flutuantes, novas páginas ou editar texto existente.
  - Gaveta lateral **Texto Montado** com reconstrução em tempo real, cópia para área de transferência e download em `.md`.

---

## 3. Limitações Conhecidas (Dívida Técnica)

1. **Arquivo único monolítico:** Todo o código está em `editor-espacial-ar.html`, sem bundler, TypeScript ou testes automatizados.
2. **Tipografia em Canvas 2D:** Consome memória de GPU com muitos blocos e perde nitidez em zooms extremos; ideal migrar para MSDF (`troika-three-text`).
3. **Sem Undo/Redo (Ctrl+Z / Ctrl+Y):** Ações de quebra, exclusão e movimentação não possuem pilha de histórico.
4. **Sem persistência:** Recarregar a página perde o estado atual (falta `localStorage` ou exportação/importação de estado JSON).
5. **Encaixe magnético básico:** Ao arrastar um bloco de volta para uma página, não há pré-visualização visual de inserção nem afastamento automático dos blocos vizinhos.
6. **WebXR ainda não integrado:** Atualmente roda apenas em viewport 3D convencional (mouse/teclado), sem sessão `immersive-ar` ou rastreamento de mãos.

---

## 4. Arquitetura Recomendada para Evolução

Ao migrar do protótipo para um projeto estruturado:

- **Build & Linguagem:** Vite + TypeScript.
- **Estado:** Zustand (com middleware de histórico para Undo/Redo e persistência em JSON/`localStorage`).
- **3D & Tipografia:** Three.js (ou React Three Fiber) + `troika-three-text` para renderização vetorial MSDF nítida em qualquer zoom.
- **Modelo de Dados Dual:**
  - `DocumentTree` (AST lógica: Páginas → Parágrafos → Períodos → Palavras → Sílabas → Letras).
  - `SpatialScene` (coordenadas `x, y, z`, rotação, escala, estado `anchored | floating`, `familyId`).
- **Realidade Aumentada:** WebXR Device API (`THREE.WebGLRenderer.xr`) com suporte a *passthrough* e interação *pinch/gaze*.

---

## 5. Roadmap Sugerido (Por Fases)

### Fase 1 — Fundação e Produtividade
- [x] Converter o protótipo em projeto Vite + TypeScript modular (`src/model`, `src/linguistics`, `src/store`, `src/scene`, `src/ui`).
- [x] Implementar pilha de **Undo / Redo** (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`).
- [x] Adicionar salvamento automático em `localStorage` e importar/exportar projeto em `.json`.
- [x] Criar testes unitários (Vitest) para o separador silábico `splitSyllablesPT`.

### Fase 2 — Experiência Espacial Avançada
- [x] Substituir texturas Canvas 2D por `troika-three-text` (MSDF) — ver seção 8.
- [x] Implementar **encaixe magnético** com pré-visualização de slot ao arrastar blocos sobre uma página.
- [x] Permitir arrastar múltiplos blocos simultaneamente quando selecionados com `Shift + Clique`.
- [x] Adicionar edição inline rápida sem depender apenas de modal.

### Fase 3 — Realidade Aumentada (WebXR)
- [x] Integrar botão `Entrar em AR` via WebXR (`immersive-ar`).
- [x] Mapear gestos de pinça (*hand tracking*) ou controles VR para arrastar em X/Y/Z e quebrar/reagrupar blocos. (modo C, autoteste 18/18)
- [x] Implementar entrada híbrida (teclado físico + ditado por voz via Web Speech API). PC: botão Ditar (pt-BR; frase → campo em foco ou bloco novo; áudio vai aos servidores do Google no Chrome). Quest: botão Novo no painel; teclado do sistema (com o microfone dele) ou físico no mesmo campo.

---

## 6. Prompt Inicial para o Claude Code

Copie e cole no Claude Code após colocar `editor-espacial-ar.html` e `HANDOFF.md` na pasta do projeto:

```text
Leia o arquivo HANDOFF.md e o protótipo atual em editor-espacial-ar.html.
Quero evoluir este protótipo para uma aplicação modular em Vite + TypeScript.
Antes de escrever código, proponha a estrutura de pastas e o plano de execução para a Fase 1 (modularização, Undo/Redo, persistência em localStorage/JSON e testes do separador silábico).
```

---

## 7. Estado após a Fase 1 (dez/2026)

### Comandos
`npm run dev` · `npm test` · `npm run build` · `http://localhost:5173/?stress` (cenário de estresse, não salva nada).

### Decisões que mudam o modelo do protótipo
- **Árvore sem perdas** (`src/model/doc.ts`): quebrar = expandir (o pai continua existindo); reagrupar = recolher e volta ao estado espacial do pai. Texto dos filhos concatenado === texto do pai (espaços e pontuação preservados). Teste: explodir tudo até letras e reagrupar devolve o texto original.
- **Ordem do texto é lógica**, não espacial. Mover blocos só explora; o botão **⇅ Aplicar Ordem Espacial** grava a disposição da família como nova ordem. Markdown sai da ordem lógica.
- **Ancorar em outra página** move o bloco para o fim do texto daquela página.
- **Quebrar desce níveis** quando um nível não divide (período único → palavras; monossílabo → letras).
- **Segmentação**: `Intl.Segmenter` (períodos, grafemas) + lista de abreviações pt (`Sr.`, `Dra.`…). Separador silábico com regras novas: ditongos nasais (`mãe`), hiato `i/u + vogal` (`pi-a-no`), hiato `i/u + m/n/l/r/z/nh` (`ru-im`, `ra-i-nha`). Erros conhecidos documentados em `it.fails`: `sub-li-mi-nar`, `ca-iu`.
- **Store próprio** (`src/store/store.ts`, sem Zustand): histórico por snapshot (100 passos); câmera, layout, tema e seleção ficam fora do histórico. Arraste/sliders mexem só no mesh e viram um commit ao soltar; um clique simples não desancora mais.
- **Persistência** (`src/store/persistence.ts`): chave `3ditor:doc`, formato `{version: 1, doc, prefs}`, validação completa na importação (trust boundary). Importar pode ser desfeito.
- **IDs** via `crypto.randomUUID()`.

### Medição (cenário `?stress`)
Documento inicial explodido até letras: **798 blocos ≈ 220 MB de texturas Canvas**. Isso confirma que trocar para troika/MSDF (Fase 2) é prioridade antes de qualquer teste em headset. FPS ainda não medido com o painel visível (rodar `?stress` com a aba em primeiro plano; resultado em `window.stressReport`).

### Correções à visão original
- Safari do iPhone **não** tem `immersive-ar` via WebXR. AR web: Android (Chrome/ARCore), Quest, Vision Pro.
- Gestos da Fase 3 precisam cobrir dois modelos: raio de mão/controle (Quest) e olhar + pinça via `transient-pointer` (Vision Pro).
- Alvo de AR mais barato: Android com `dom-overlay` (HUD em HTML e teclado nativo continuam funcionando).
- Antes da Fase 3: definir o uso principal (pedagógico/sílabas vs. escrita longa) e testar com usuários no desktop.

---

## 8. Fase 2 — texto vetorial (troika)

- Cartão = moldura em geometria (fundo, borda, ponto de nível; cores por vértice, 1 draw call) + `Text` do troika (`src/scene/card.ts`). Fonte Inter local via `@fontsource/inter` (`.woff`; troika não lê `.woff2`). Páginas continuam em Canvas (só uma textura por página).
- three atualizado para 0.187 (troika 0.54 usava API removida e enchia o console de avisos no 0.160).
- **Ordenação própria de transparentes** (`renderer.setTransparentSort` em `view.ts`): o three ordena pelo centro da geometria, que difere entre texto e moldura; com câmera inclinada o texto sumia atrás da própria moldura. Agora cada cartão usa a profundidade do grupo e desenha moldura → texto. Texto não grava profundidade, para que um cartão sobreposto no mesmo plano o cubra inteiro.
- Fios de referência num único `LineSegments`.
- Rótulo de nível ("PALAVRA", "SÍLABA", "LETRA") só em parágrafo/período; nos cartões pequenos o ponto e a borda coloridos indicam o nível.

| `?stress` (798 blocos) | Canvas (antes) | troika (depois) |
|---|---|---|
| Memória de texturas dos blocos | ~220 MB | ~1 MB (atlas de glifos compartilhado) |
| Texturas | 801 | 4 |
| Draw calls | 2402 | 2393 |
| ms/quadro (quadro forçado + `readPixels`) | 38 (1 execução) | ~32 (2 execuções) |

O tempo de quadro varia ±10 ms entre execuções nesta máquina; o ganho seguro é a memória. Medido em desktop, não em headset.

## 9. Fase 2 — páginas em fluxo (decisões)

- **Ancorado = no fluxo da página.** A posição de um bloco ancorado não é mais um offset livre: vem da ordem do texto (folhas visíveis ancoradas da página, em ordem de leitura), em linhas centralizadas que quebram pela largura da página (`layoutFlow` em `src/scene/view.ts`). `offset` ficou só como reserva antes do primeiro layout.
- **Encaixe:** arrastar sobre uma página calcula o ponto de inserção (`spatialCompare` contra as posições do fluxo) e abre o espaço ao vivo; soltar chama `place()` (`src/model/doc.ts`): o bloco entra na árvore antes/depois do vizinho (na família dele) e fica ancorado. Soltar fora de página = flutuante, e a página fecha o buraco. Um commit, um Undo.
- **Espaços:** peça encaixada no meio de outras ganha espaço final se não tinha (exceto sílaba/letra).
- **Paginação ao colar texto:** "Criar nova página" distribui parágrafos em várias páginas por altura estimada (contagem de caracteres). Limite conhecido: encaixes posteriores não repaginam; página cheia demais transborda para baixo.
- "Aplicar Ordem Espacial" continua útil para blocos flutuantes; dentro de páginas o fluxo já é a ordem.

- **Edição inline:** Enter/F2 abre um campo HTML sobre o bloco selecionado (tamanho projetado na tela); Enter/clicar fora confirma (um Undo), Esc cancela, Shift+Enter quebra linha. Só na tela 2D — em WebXR imersivo vai precisar de teclado/ditado na cena.

## 10. Fase 3 — Entrar em AR (decisões)

- `src/scene/xr.ts`: sessão `immersive-ar` com `dom-overlay` (a interface HTML fica por cima da câmera; Chrome/Android). Botão desativado, com explicação, onde não há suporte.
- Escala: a cena desktop usa "unidades de página" (página 6,4 × 8). Em AR 1 unidade = 1 m, então a cena inteira é reduzida (`scene.scale = 0.08`, página ≈ 51 × 64 cm) e posta ~1,3 m à frente (espaço de referência `local`). Chão e eixos somem em AR.
- Toque na cena (fora da interface) seleciona o bloco atingido; toques no overlay não viram `select` (`beforexrselect`). Quebrar/reagrupar/editar seguem pelos botões do HUD.
- Ordenação de transparentes usa a câmera do XR quando em sessão.
- Testar no celular sem certificado: `adb reverse tcp:5173 tcp:5173` e abrir `http://localhost:5173` no Chrome do aparelho (localhost conta como contexto seguro).
- Ainda não: arrastar em AR (gestos/pinça), ancorar a cena numa superfície real (hit-test), teclado/ditado.
- **AR sem aparelho (IWER):** `?xr-emulador` instala um Quest 3 emulado (`iwer`, dependência de desenvolvimento, carregada sob demanda num pedaço separado do build) quando não há AR nativo; o dispositivo fica em `window.xrDevice` (API `remote`: `look_at`, `select`, `set_transform`…). `?xr-emulador&xr-autoteste` roda `src/scene/xr-selftest.ts`: entra em AR, toca num bloco, toca no vazio, sai — resultado no console e em `window.xrTestReport`. Limite: valida lógica e geometria, não legibilidade nem conforto; a imagem renderizada pelo emulador na aba não corresponde ao tamanho real.
- **Aparelhos-alvo (decidido):** óculos **Meta Quest** e **PC com monitor grande ou dois monitores**. AR em celular não é alvo (o que existe continua funcionando, sem mais investimento). Consequência: no Quest não há dom-overlay, então a interface em AR precisa ir para dentro da cena.
- **Interface no Quest (decidido):** **A + modo C** — painel flutuante próprio (mesmos cartões/texto troika; botões essenciais; teclado do sistema do Quest via campo HTML invisível) **e** um modo alternativo só de gestos, alternável.
- **Base técnica pronta:** o conteúdo vive no grupo `content` (setup.ts); AR escala só ele. Mouse e controle/mão XR passam por `grab/dragTo/release` (interaction.ts): arrastar com controle já funciona em AR. Autoteste AR: 7/7.
- **Orçamento de quadro (medido no PC, 2026-12-03):** ~3 draw calls por bloco; lógica JS do quadro ≈ 0,2 ms (irrelevante). 363 blocos = 1104 calls ≈ 11 ms de CPU de render no PC. No Quest (≈3× mais lento, dois olhos) o limite estimado é **~50–60 blocos visíveis** a 72 Hz — uma página quebrada em palavras (~360) passa 4–6× disso. **Feito:** molduras num `BatchedMesh` + textos num `BatchedText` (card.ts) → 4 calls para todos os cartões; 447 blocos: 1358 → 21 calls, 15,8 → 1,9 ms. Concessões: texto atrás de cartão esmaecido some/aparece por limiar (alfa 0,5); cartões não são escurecidos por página translúcida à frente; cartões no mesmo z exato mostram os dois textos.
- **Painel A feito** (xr-panel.ts): 7 botões na cena AR (Quebrar, Reagrupar, Unir, Editar, Excluir, Desfazer, Refazer), linha de status, toque no painel nunca mexe em blocos. Editar = textarea invisível focado (teclado do Quest: **não verificado** no emulador). Autoteste AR: 11/11. Falta: confirmar no Quest posição/leitura do painel e o teclado.
- **Modo C feito** (xr.ts): todo o vocabulário de gestos, com controle ou mão; vale também com o painel à vista. Palma para cima alterna A ↔ C (histerese 0,7/0,3); em C o painel reaparece só durante uma edição. Excluir = soltar abaixo da página (só em AR). Limiares (1 s, aproximar 40%, palma) a ajustar no aparelho.
- **Gestos do modo C (aprovados, ajustáveis com o uso):** apontar + pinça rápida = selecionar; pinçar e segurar + mover = arrastar (com encaixe); pinça dupla = quebrar; pinça com as duas mãos aproximando = reagrupar; pinçar e segurar parado (~1 s) = editar (teclado do Quest); arrastar para baixo, fora da página, e soltar = excluir (desfazível); palma para cima = alterna painel (A) / só gestos (C).
