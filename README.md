# 3Ditor

Editor de texto **espacial**: o texto vira blocos que você pega, quebra, junta e espalha em 3D — no PC (monitor grande ou dois monitores) ou no **Meta Quest** em realidade aumentada.

**Abrir:** https://walterfr.github.io/3Ditor/ · **Manual completo:** [MANUAL.md](MANUAL.md)

## O que dá para fazer

- **Quebrar e reagrupar** o texto em 5 níveis: Parágrafo → Período → Palavra → Sílaba → Letra (Microscópio para descer abaixo do período).
- **Reorganizar no espaço:** arrastar blocos em X, Y e Z (3 camadas por página), bater uma peça na outra para reencaixar, e gravar a posição como nova ordem do texto.
- **Páginas em 3 layouts:** Empilhadas, Lado a Lado (fita rolável) e Cascata; prateleira lateral para espiar, segurar e trocar páginas.
- **Importar** `.txt`, `.md` e **PDF** (com OCR em português para páginas escaneadas) — cada página do PDF vira uma página do app.
- **Texto Montado** em tempo real, também numa janela separada (2º monitor); exporta Markdown.
- **Meta Quest:** controle ou mãos, painel dentro da cena, gestos (pinça dupla quebra, lixeira exclui, duas mãos reagrupam), teclado e ditado do sistema.
- Ditado por voz, desfazer ilimitado, salvamento automático, tutorial de 6 passos e sons nos gestos.

## Rodar localmente

```powershell
npm install
npm run dev
```

Testes: `npm test` · AR emulado: `npm run test:xr` · detalhes em [MANUAL.md § Para desenvolvedores](MANUAL.md#14-para-desenvolvedores).

## Como contribuir

Testes, relatos de bug, ideias e código são bem-vindos — principalmente de quem tem um **Meta Quest**.

- **Testou?** Conte o que achou em [Issues](https://github.com/walterfr/3Ditor/issues) (o que confundiu, o que faltou, o que funcionou).
- **Achou um bug?** Abra uma issue com os passos para repetir e onde foi (PC/navegador ou Quest).
- **Quer programar?** Leia o [CONTRIBUTING.md](CONTRIBUTING.md): ambiente, testes, estilo de commit e o que um PR precisa ter.

## Apoie o projeto

Se este projeto te ajudou, considere apoiar o desenvolvimento — qualquer contribuição ajuda a manter e melhorar o projeto:

- ❤️ [GitHub Sponsors](https://github.com/sponsors/walterfr)
- ☕ [Ko-fi](https://ko-fi.com/walterfr)
- ☕ [Buy Me a Coffee](https://buymeacoffee.com/walterfr)

### Pix (Brasil)

Escaneie o QR code no app do seu banco, ou use a chave **copia e cola** abaixo:

<img src="https://raw.githubusercontent.com/walterfr/UltraStarKaraokeMaker/main/docs/pix-qr.png" alt="QR Code Pix" width="200" />

```
00020101021126400014br.gov.bcb.pix0118walterfr@gmail.com5204000053039865802BR5915WALTER REBOUCAS6009FORTALEZA62070503***63045603
```

## Licença

[AGPL-3.0](LICENSE). Você pode usar, estudar, modificar e redistribuir o 3Ditor; quem publicar uma versão modificada — inclusive como site — precisa abrir o código dela sob a mesma licença.
