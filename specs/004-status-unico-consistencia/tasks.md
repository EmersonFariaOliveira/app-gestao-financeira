# Tasks: Usabilidade, Navegação e Consistência

**Input**: Design documents from `/specs/004-status-unico-consistencia/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (core-status-consistencia.md, core-vigencia-vinculo.md, motor-regras-inalteradas.md, server-actions.md), quickstart.md

**Tests**: INCLUÍDOS — padrão das features 001–003 (lógica pura e serviços cobertos antes da UI). Testes do core não usam banco.

**Organization**: por user story (US1–US9). Cada task indica o subagente dono da camada: `[calculista-aporte]` (`src/core/**`, puro), `[arquiteto-dados]` (`prisma/**`, `src/services/**`), `[desenvolvedor-ui]` (`src/app/**`, `src/components/**`, `src/hooks/**`), `[principal]` (documentação).

## Format: `[ID] [P?] [Story] [subagente] Description`

---

## Phase 1: Setup

- [X] T001 [arquiteto-dados] Backup manual datado de `data/app.db` em `backup/` (via `src/services/backup-service.ts`) antes da migration desta feature
- [X] T002 [principal] Atualizar `docs/app-gestao-aportes.md` (FR-046): seção 4 (vigencia_alvo, simulacao_aporte, alvo.origem_alvo_id, status único de 5 estados), 6.1 (checklist, avisos de consistência, bloco de atenção, base/data), 6.3 (sugestão, lote, filtros, desfazer ignorar), 6.4 (edição em lote, diff, histórico, desfazer), 6.5 (por categoria, slider, simulação salva, lista de compras), menu agrupado e tabela da seção 7

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: regra única de status, migration e serviço agregador — base de todas as stories.

- [X] T003 [calculista-aporte] Testes em `tests/core/status/status-ativo.test.ts` cobrindo os casos obrigatórios de `contracts/core-status-consistencia.md` (5 estados × CSV/manual, ALVO_ENCERRADO, SEM_MAPEAMENTO, conflito)
- [X] T004 [calculista-aporte] Implementar `src/core/status/status-ativo.ts` (`derivarStatus`, `conjuntoPendencias`, `contarPorStatus`, `ROTULO_STATUS`) conforme `data-model.md` (StatusAtivo, EntradaStatus, ResultadoStatus) — depende de T003
- [X] T005 [P] [arquiteto-dados] Schema em `prisma/schema.prisma`: `alvo.origem_alvo_id`, modelo `vigencia_alvo` (`vigencia_alvo.inicio` único, `vigencia_alvo.desvinculados` JSON default `"[]"`) e modelo `simulacao_aporte` (`simulacao_aporte.nome`, `simulacao_aporte.sessao_import_id` Restrict, `simulacao_aporte.parametros`, `simulacao_aporte.resultado`) exatamente conforme `data-model.md`; gerar migration `vigencia_simulacao_linhagem` com `npm run db:migrate`
- [X] T006 [arquiteto-dados] Criar `src/services/painel-service.ts` com `carregarStatusItens()` e `carregarBadges()` (pendências = conjunto único de research.md R2) usando `src/core/status` — depende de T004, T005
- [X] T007 [arquiteto-dados] Testes em `tests/services/painel-service.test.ts`: conjunto de pendências escopado à sessão vigente + manuais ativas; chave sem `ativo_mapeado` pendente; manual vinculada a alvo fechado pendente — depende de T006

**Checkpoint**: `npm test` verde; migration aplicada.

---

## Phase 3: User Story 1 — Mesmo ativo, mesmo status em todas as telas (P1) 🎯 MVP

**Independent Test**: carteira com um ativo de cada estado (CSV e manual); as 4 telas mostram o mesmo rótulo; contagens iguais em Dashboard, menu, lista e bloqueio do Aporte.

- [X] T008 [US1] [arquiteto-dados] Refatorar `classificarPosicoesDaSessao` e `qtdPendencias` em `src/services/dashboard-service.ts` para usar `src/core/status` e o conjunto do painel-service (remover regra própria e `contarPendencias()` global da UI)
- [X] T009 [P] [US1] [arquiteto-dados] Refatorar `listarVinculos` em `src/services/mapeamento-service.ts` e a classificação de manuais em `src/services/posicao-manual-service.ts` (corrigir ordem reserva/fora) para usar `derivarStatus`
- [X] T010 [US1] [arquiteto-dados] Em `src/services/mapeamento-service.ts`: toda mudança de estado zera os demais flags (incl. `ignorar_no_import`) — regra 1 de `data-model.md`; nova `desfazerIgnorar(chave)`; equivalente para manuais em `posicao-manual-service.ts`
- [X] T011 [P] [US1] [arquiteto-dados] Contagem de vinculados por alvo em `src/services/alvo-service.ts` via status único (CSV + manuais ativas, só VINCULADO)
- [X] T012 [US1] [arquiteto-dados] Pendências da calculadora em `src/services/aporte-service.ts` via painel-service (mesmo conjunto)
- [X] T013 [US1] [arquiteto-dados] Testes em `tests/services/` (dashboard, mapeamento, posicao-manual, alvo, aporte): mesmo item → mesmo status; mesmas contagens; vincular ignorado remove ignorar; desfazer ignorar
- [X] T014 [US1] [desenvolvedor-ui] `src/app/posicoes-manuais/page.tsx`: exibir `ROTULO_STATUS` vindo do serviço (fim do "Pendente" indevido); `src/app/alvos/page.tsx`: rótulo "inclui posições manuais" na contagem
- [X] T015 [US1] [desenvolvedor-ui] `src/app/vinculos/page.tsx` + `src/app/actions/vinculos.ts`: ação "Desfazer ignorar" na seção Ignorados; rótulos via `ROTULO_STATUS`

---

## Phase 4: User Story 2 — Checagens de consistência (P1)

**Independent Test**: provocar cada inconsistência de FR-007 → um aviso nomeado com link; corrigir → some.

- [X] T016 [P] [US2] [calculista-aporte] Testes em `tests/core/consistencia/checagens.test.ts` para cada tipo de `AvisoConsistencia` (`data-model.md`) e a ordem estável (`contracts/core-status-consistencia.md`), incluindo o cenário do bug de manual não re-apontada
- [X] T017 [US2] [calculista-aporte] Implementar `src/core/consistencia/checagens.ts` (`verificarConsistencia`) — depende de T016
- [X] T018 [US2] [arquiteto-dados] `carregarPainel()` em `src/services/painel-service.ts`: monta entrada de `verificarConsistencia` (soma por categoria canônica, total na carteira alvo, manuais sem snapshot), retorna `avisos` e `baseCalculo`; testes em `tests/services/painel-service.test.ts` — depende de T017
- [X] T019 [US2] [desenvolvedor-ui] `src/components/painel/avisos-consistencia.tsx` + uso em `src/app/page.tsx` e `src/app/actions/dashboard.ts`: lista de avisos com severidade, diferença (R$/p.p.) e link `destino`

---

## Phase 5: User Story 3 — Checklist mensal e badges (P1)

**Independent Test**: último import de 2 meses atrás → passo 1 é o próximo; completar passos → recolhe.

- [X] T020 [P] [US3] [calculista-aporte] Testes `tests/core/checklist/checklist-mensal.test.ts` (virada de ano, mês anterior aceito, próximo passo, tudo concluído, `calcularBadges`)
- [X] T021 [US3] [calculista-aporte] Implementar `src/core/checklist/checklist-mensal.ts` (`montarChecklist`, `calcularBadges`) conforme `data-model.md` (PassoChecklist, Badges) — depende de T020
- [X] T022 [US3] [arquiteto-dados] Incluir `checklist` e `badges` em `carregarPainel()`/`carregarBadges()` (último aporte do mês de referência vigente, início da vigência) + testes — depende de T021
- [X] T023 [US3] [desenvolvedor-ui] `src/components/painel/checklist-mensal.tsx` no topo de `src/app/page.tsx` (próximo passo destacado, referência, links, recolhido quando concluído, preferência em localStorage via novo `src/hooks/use-preferencia-local.ts`)
- [X] T024 [US3] [desenvolvedor-ui] `src/app/layout.tsx` busca `carregarBadges()` e passa a `src/components/nav/sidebar-nav.tsx` (badges em Vínculos, Posições manuais, Carteira alvo); `revalidatePath("/", "layout")` nas actions de vínculos, alvos, posições manuais, import e aporte

---

## Phase 6: User Story 4 — Dashboard orientado a decisão (P1)

**Independent Test**: alvos dentro/fora da banda; bloco lista só os fora + 3 maiores faltas; clique filtra; busca/ordenação; base e data visíveis.

- [X] T025 [US4] [arquiteto-dados] `atencao` (`foraDaBanda`, `maioresFaltas` top 3) em `carregarPainel()` usando banda da config + testes
- [X] T026 [P] [US4] [desenvolvedor-ui] `src/components/ui/ajuda.tsx` (tooltip acessível por foco/hover) com textos de banda, desvio, pendente de vínculo
- [X] T027 [US4] [desenvolvedor-ui] `src/components/painel/atencao-agora.tsx` + filtro da tabela; busca e indicador de ordenação (coluna/direção, `aria-sort`) em `src/components/dashboard/alocacao-atual-vs-alvo.tsx` e `alocacao-por-tag.tsx`; linha "Base: % sobre R$ X na carteira alvo… · Posições de dd/mm/aaaa" em `src/app/page.tsx`; "p.p." para diferenças

---

## Phase 7: User Story 5 — Edição de alvos em lote (P2)

**Independent Test**: editor em lote, soma em tempo real, bloqueio ≠ 100%, resumo de diferenças, vínculos dos mantidos preservados, removidos ficam pendentes.

- [X] T028 [P] [US5] [calculista-aporte] Testes + implementação `src/core/vigencia/diff.ts` (`validarEdicaoLote`, `diffVigencias`) conforme `contracts/core-vigencia-vinculo.md` e `data-model.md` (DiffVigencia) em `tests/core/vigencia/diff.test.ts`
- [X] T029 [US5] [arquiteto-dados] `src/services/alvo-service.ts`: `novaVigenciaEmLote` (transação; preenche `alvo.origem_alvo_id`, `vigencia_alvo.inicio`, `vigencia_alvo.nome`, `vigencia_alvo.descricao`, `vigencia_alvo.desvinculados` de `data-model.md`); `previsualizarEdicaoLote`; `novaVigencia` existente também passa a gravar linhagem e `vigencia_alvo` + testes — depende de T028
- [X] T030 [US5] [desenvolvedor-ui] `src/components/alvos/editor-lote.tsx` + `src/components/alvos/diff-vigencia.tsx`; botão "A carteira de referência mudou" em `src/app/alvos/page.tsx` abre o editor; actions `previsualizarEdicaoLote`/`abrirVigenciaEmLote` em `src/app/actions/alvos.ts`

---

## Phase 8: User Story 6 — Vínculos assistidos (P2)

**Independent Test**: sugestões corretas com motivo; lote fora/reserva; filtro persiste.

- [X] T031 [P] [US6] [calculista-aporte] Testes + implementação `src/core/vinculo/sugestao.ts` (R8; `SugestaoVinculo` de `data-model.md`) em `tests/core/vinculo/sugestao.test.ts`
- [X] T032 [US6] [arquiteto-dados] `src/services/mapeamento-service.ts`: sugestões em `listarVinculos`, `confirmarSugestoes`, `marcarEmLote` (CSV + manuais, retorna snapshot), `restaurarEstadoVinculo` + testes — depende de T031
- [X] T033 [US6] [desenvolvedor-ui] `src/app/vinculos/page.tsx` + `src/app/actions/vinculos.ts`: sugestão com Confirmar/Trocar, seleção múltipla e ações em lote com confirmação listando afetados, filtros por estado + busca persistidos (`use-preferencia-local`), toast com Desfazer

---

## Phase 9: User Story 7 — Aporte com antes e depois (P2)

**Independent Test**: slider recalcula; visão por categoria; salvar/reabrir simulação; exportar soma = total.

- [X] T034 [P] [US7] [calculista-aporte] `simularPorCategoria` em `src/core/motor/simulacao.ts` (`contracts/motor-regras-inalteradas.md`) + `src/core/categoria/categoria.ts` + `src/core/aporte/lista-compras.ts` com testes em `tests/motor/simulacao-categoria.test.ts`, `tests/core/categoria/`, `tests/core/aporte/`
- [X] T035 [US7] [arquiteto-dados] `src/services/aporte-service.ts`: `porCategoria` no cálculo; `salvarSimulacao`/`listarSimulacoes`/`obterSimulacao`/`excluirSimulacao`/`restaurarSimulacao` (campos `simulacao_aporte.*` de `data-model.md`; `simulacao_aporte.nome` validado 1–80 após trim); `gerarListaCompras` + testes — depende de T034
- [X] T036 [US7] [desenvolvedor-ui] `src/app/aporte/page.tsx` + `src/app/actions/aporte.ts`: tabela antes/depois por alvo e por categoria, slider (`src/components/ui/slider.tsx`, debounce 200 ms), salvar/listar/reabrir/excluir simulações (aviso se sessão não vigente), exportar CSV e copiar texto

---

## Phase 10: User Story 8 — Pacote rápido (P3)

**Independent Test**: menu em 3 grupos; categoria equivalente reutilizada; estados vazios com ação; excluir dividendo confirma e desfaz.

- [X] T037 [P] [US8] [desenvolvedor-ui] Menu agrupado (Carteira, Dados, Configuração) em `src/components/nav/sidebar-nav.tsx`
- [X] T038 [US8] [arquiteto-dados] `listarCategorias`/`unificarCategorias` (só vigência aberta) em `src/services/alvo-service.ts`; `consequenciaRemocaoAlvo`/`reativarAlvo`; `excluirDividendo` retornando snapshot + `restaurarDividendo` em `src/services/dividendo-service.ts` + testes
- [X] T039 [US8] [desenvolvedor-ui] `src/components/ui/categoria-select.tsx` (escolher/criar, oferece equivalente) em alvos e editor em lote; "Unificar categorias" em `src/app/alvos/page.tsx`
- [X] T040 [US8] [desenvolvedor-ui] `src/components/ui/empty-state.tsx` aplicado em Dividendos, Histórico, Posições manuais, Rendimento; confirmação com consequência + toast "Desfazer" (8 s) em remover alvo, excluir dividendo, mudar estado de vínculo, excluir simulação

---

## Phase 11: User Story 9 — Vigências comparáveis, a11y, telas menores (P3)

**Independent Test**: comparar duas vigências; desfazer a última quando permitido; navegação por teclado; cartões em janela estreita.

- [X] T041 [US9] [arquiteto-dados] `listarVigencias` (com `desfazivel`/motivo), `compararVigencias`, `desfazerUltimaVigencia` (guardas research R6, transação) em `src/services/alvo-service.ts` + testes (bloqueio com aporte posterior, com vínculo a alvo novo, desvinculado re-vinculado; sucesso restaura vínculos)
- [X] T042 [US9] [desenvolvedor-ui] Seção "Histórico de vigências" em `src/app/alvos/page.tsx` (lista, comparar duas, desfazer com confirmação e motivo quando indisponível)
- [X] T043 [P] [US9] [desenvolvedor-ui] Acessibilidade: `focus-visible` nos componentes de `src/components/ui/*`, `aria-sort` nas tabelas ordenáveis, rótulos em formulários, ordem de tabulação
- [X] T044 [P] [US9] [desenvolvedor-ui] Cartões em telas estreitas na alocação do Dashboard e na lista de alvos (`md:hidden` / `hidden md:table`)

---

## Phase 12: Polish

- [X] T045 Rodar `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`; conferir `git diff --stat src/core/motor` (só simulacao.ts)
- [X] T046 Pós-implementação obrigatória (CLAUDE.md): engenheiro-testes → guardiao-spec → gerente-release (propor commits, perguntar "Quer que eu commite?")

---

## Phase 13: Lacunas do documento (follow-up)

- [X] T047 [US6] [arquiteto-dados] `vincularAtivo` e `vincularPosicaoManual` (e demais mudanças individuais de estado) retornam `snapshot` compatível com `restaurarEstadoVinculo` em `src/services/mapeamento-service.ts` / `src/services/posicao-manual-service.ts` (FR-039a) + testes
- [X] T048 [US6] [desenvolvedor-ui] Toast "Desfazer" em toda mudança individual de vínculo em `src/app/vinculos/page.tsx` (CSV e manual) usando o snapshot de T047
- [X] T049 [US7] [desenvolvedor-ui] Comparar duas simulações salvas lado a lado em `src/components/aporte/simulacoes-salvas.tsx` (FR-033)
- [X] T050 [US8] [desenvolvedor-ui] Ícone estável por categoria (derivado do rótulo canônico, como `corParaTag`) em `src/components/ui/tag-badge.tsx` e `src/components/ui/categoria-select.tsx` (FR-036)

## Dependencies

- Setup → Foundational → US1 → (US2 → US3) → US4. US2 depende do status único; US3 depende de US2 (avisos no checklist).
- US5, US6, US7, US8, US9 dependem só do Foundational; US8 (T039) usa `categoria.ts` de T034; US9 (T041) usa linhagem de T029.
- Dentro de cada story: core (testes → impl) → serviço → UI.

## Parallel Opportunities

- Core puro em paralelo: T016, T020, T028, T031, T034 (arquivos distintos, só dependem de T004).
- Serviços em arquivos distintos: T009 ∥ T011.
- UI: T026, T037, T043, T044.

## Implementation Strategy

MVP = Phase 1–3 (status único). Depois US2+US3+US4 (prioridade alta do documento), então US5–US7, por fim US8–US9. Cada fase termina com `npm test` verde.
