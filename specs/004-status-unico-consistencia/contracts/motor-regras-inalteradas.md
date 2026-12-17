# Contrato: regras do motor inalteradas

- Nenhuma alteração em `deficit.ts`, `fila.ts`, `divisao.ts`, `arredondamento.ts`, `types.ts` (exceto exportar tipos novos de agregação, se necessário).
- `simulacao.ts` ganha **apenas** `simularPorCategoria(porAlvo: SimulacaoAlvo[], categoriaPorAlvo: Record<string, string|null>): SimulacaoCategoria[]` — agrega percentuais antes/depois (somando bps de alvos da mesma categoria canônica) e aporte (soma de centavos). "Sem categoria" por último.
- Todos os testes existentes em `tests/motor/` passam sem alterar expectativas.
- Verificação: `git diff --stat src/core/motor` mostra só `simulacao.ts` (+ teste novo).
