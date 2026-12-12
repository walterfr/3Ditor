# 3Ditor — regras do projeto

## Documentação sempre em dia (obrigatório)

Toda função nova, mudada ou removida (botão, atalho, gesto do Quest, modo, opção de importação…) atualiza, **no mesmo PR**:

- **MANUAL.md** — seção certa + tabela de atalhos (§13) ou de gestos do Quest (§11), se mudou alguma tecla/gesto.
- **README.md** — lista "O que dá para fazer", só se a função for de destaque.
- O cartão **Atalhos Espaciais** em `index.html`, se mudou um atalho.

PR que muda comportamento sem mexer no MANUAL.md está incompleto.

## Commits e PRs

Seguir o [CONTRIBUTING.md](CONTRIBUTING.md): Conventional Commits com tipo em inglês e descrição em português (`feat(fita): …`), testes passando, MANUAL.md atualizado.
