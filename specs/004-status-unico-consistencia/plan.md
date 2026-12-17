# Implementation Plan: Usabilidade, Navegação e Consistência

**Branch**: `004-status-unico-consistencia` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-status-unico-consistencia/spec.md`

**Autoridade**: `docs/app-gestao-aportes.md` (a atualizar nas seções 4, 6.1, 6.3, 6.4, 6.5 e 7 — FR-046) + `.specify/memory/constitution.md` v1.1.0. Nenhuma emenda à constitution é necessária.

## Summary

A feature transforma o app de "conjunto de telas" em "fluxo mensal guiado" sem mexer nas regras do motor. O núcleo é uma **regra única de status** (`src/core/status/`) e um **verificador de consistência** (`src/core/consistencia/`), ambos lógica pura, consumidos por um único serviço agregador (`src/services/painel-service.ts`) que alimenta Dashboard, checklist mensal, badges do menu, Vínculos, Posições manuais, Carteira alvo e o bloqueio da calculadora. Sobre essa base vêm: Dashboard orientado a decisão (bloco de atenção, busca, ordenação visível, base/data), edição de alvos em lote com diff de vigências (`src/core/vigencia/`), sugestão de vínculo pura (`src/core/vinculo/`), aporte com antes/depois por categoria, controle deslizante, simulações salvas e lista de compras exportável, e o pacote rápido (menu agrupado, categorias normalizadas, estados vazios, confirmação com consequência e desfazer), histórico de vigências comparável com desfazer, acessibilidade e cartões em telas estreitas.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), Node.js 20+ — inalterado.

**Primary Dependencies**: Next.js 15.5 (App Router, server actions, React 19), Prisma 6.19 (sqlite), Tailwind 4 + shadcn/ui (@base-ui/react), sonner (toast com `action` para Desfazer), lucide-react, Vitest 4 + @testing-library/react + jsdom. **Nenhuma dependência nova** (slider: `@base-ui/react` já instalado expõe Slider; fallback `<input type="range">`).

**Storage**: SQLite via Prisma. Uma migration: tabela `vigencia_alvo` (metadados por vigência), tabela `simulacao_aporte`, coluna `alvo.origem_alvo_id Int?` (linhagem entre vigências). Ver [data-model.md](./data-model.md).

**Testing**: Vitest. Novos testes puros em `tests/core/{status,consistencia,vigencia,vinculo,checklist}`; serviços em `tests/services/` (SQLite de teste como hoje); componentes críticos em `tests/components/`. Suíte de `tests/motor/` deve continuar verde sem alteração de expectativas.

**Target Platform**: localhost — inalterado.

**Project Type**: Web app full-stack local (projeto único Next.js).

**Performance Goals**: Dashboard com checklist + checagens em < 1 s com dezenas de alvos/ativos; recálculo do controle deslizante percebido como imediato (debounce ~200 ms sobre server action local).

**Constraints**: Motor (`src/core/motor/**`) sem mudança de regra — só uma função nova de agregação por categoria em `simulacao.ts` ([contracts/motor-regras-inalteradas.md](./contracts/motor-regras-inalteradas.md)); centavos inteiros; sessões de import imutáveis; posições só via import; `src/core/**` sem I/O.

**Scale/Scope**: single-user; ~9 telas tocadas, 4 módulos puros novos, 1 serviço agregador novo, 1 migration.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Princípio | Avaliação | Status |
|---|---|---|---|
| I | Escopo Negativo | Nada de cotação, preço médio, imposto, rentabilidade, proventos automáticos. Sugestão de vínculo associa um ativo **já possuído** a um alvo **já declarado** pelo usuário — não recomenda ativo. Lista de compras só reexpõe a sugestão do motor. | ✅ |
| II | Camadas Isoladas | Status, consistência, diff de vigência, sugestão de vínculo, checklist e lista de compras são módulos puros em `src/core/**` (sem Prisma/Next/fs). Serviços fazem I/O e chamam o core. UI só chama actions. Parser não é tocado. | ✅ |
| III | Fonte Única da Verdade | Nenhuma ação nova escreve em `posicao`/`posicao_manual_valor`. Simulação salva não é aporte e não gera incremento nem consome dividendo/troco. | ✅ |
| IV | Imutabilidade | Sessões de import intocadas. "Desfazer abertura de vigência" só é permitido sem aporte posterior e sem vínculo a alvo novo (R6) — aportes nunca são re-vinculados. Simulações guardam o resultado calculado e a sessão de origem; nunca recalculadas em silêncio. Desfazer de dividendo só para dividendo sem `aporte_id` (já é a regra de exclusão). | ✅ |
| V | Falhar Alto | Checagens de consistência tornam visíveis falhas hoje silenciosas (manual sem snapshot omitida, valor em alvo encerrado). Desfazer é atômico ou falha com mensagem. Calculadora continua bloqueada por pendência, agora com o conjunto único (FR-003). | ✅ |
| VI | Dinheiro é Inteiro | Simulação e lista de compras em centavos `Int`; JSON com inteiros; percentuais em bps. Conversão só na UI. | ✅ |
| VII | Local-First | Sem serviço externo; exportação = download/clipboard local; preferências em `localStorage`. | ✅ |
| VIII | Veto Humano | Sugestões de vínculo nunca aplicadas sem confirmação; slider só simula; registrar continua explícito. | ✅ |
| IX | Stack Fixa | Sem enum nativo; listas como JSON String; sem dependência nova. | ✅ |
| X | Conflitos no Spec | FR-046: `docs/app-gestao-aportes.md` atualizado na Phase 1 de tasks, antes do código. | ✅ |

**Pré-Phase 0**: PASS. **Pós-Phase 1**: PASS — data-model mantém `alvo` como registro por vigência (clonagem atual preservada), adiciona só metadados e linhagem; contratos confirmam motor sem mudança de regra.

## Project Structure

### Documentation (this feature)

```text
specs/004-status-unico-consistencia/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── core-status-consistencia.md   # status único, checagens, checklist (calculista-aporte)
│   ├── core-vigencia-vinculo.md      # diff de vigências, sugestão de vínculo, categorias, lista de compras (calculista-aporte)
│   ├── motor-regras-inalteradas.md   # garantia + função nova de agregação por categoria
│   └── server-actions.md             # actions novas/alteradas (desenvolvedor-ui / arquiteto-dados)
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
prisma/
├── schema.prisma                 # + vigencia_alvo, simulacao_aporte, alvo.origem_alvo_id
└── migrations/<ts>_vigencia_simulacao_linhagem/

src/core/
├── status/status-ativo.ts        # NOVO — derivarStatus, contarPorStatus, conjuntoPendencias
├── consistencia/checagens.ts     # NOVO — verificarConsistencia → AvisoConsistencia[]
├── checklist/checklist-mensal.ts # NOVO — montarChecklist
├── vigencia/diff.ts              # NOVO — diffVigencias, validarEdicaoLote
├── vinculo/sugestao.ts           # NOVO — sugerirVinculos (normalização + similaridade)
├── categoria/categoria.ts        # NOVO — normalizarCategoria, agrupar equivalentes
├── aporte/lista-compras.ts       # NOVO — montarListaCompras, paraCsv
└── motor/simulacao.ts            # + simularPorCategoria (agregação; regras inalteradas)

src/services/
├── painel-service.ts             # NOVO — carrega uma vez, deriva status/pendências/avisos/checklist/badges
├── dashboard-service.ts          # usa core/status; expõe base/data; remove regra própria
├── mapeamento-service.ts         # usa core/status; zera ignorar ao mudar estado; desfazer ignorar; ações em lote; sugestões
├── posicao-manual-service.ts     # usa core/status (corrige "Pendente" errado)
├── alvo-service.ts               # contagem via core/status; novaVigenciaEmLote; listar/comparar vigências; desfazerUltimaVigencia; categorias
├── aporte-service.ts             # pendências via painel-service; simulações salvas; lista de compras
└── dividendo-service.ts          # restaurarDividendo (desfazer)

src/app/
├── layout.tsx                    # busca badges (server) → SidebarNav
├── page.tsx                      # checklist, avisos, bloco atenção, base/data, busca
├── alvos/                        # edição em lote, histórico/comparação de vigências, desfazer
├── vinculos/page.tsx             # filtros persistentes, busca, seleção em lote, sugestões, desfazer ignorar
├── posicoes-manuais/page.tsx     # status único
├── aporte/page.tsx               # antes/depois por categoria, slider, salvar/listar simulações, exportar
├── dividendos/ historico/ rendimento/  # estados vazios com ação; confirmação + desfazer
└── actions/*.ts                  # actions novas (contracts/server-actions.md)

src/components/
├── nav/sidebar-nav.tsx           # grupos + badges (props)
├── painel/                       # NOVO — checklist-mensal, avisos-consistencia, atencao-agora, ajuda (tooltip)
├── alvos/                        # NOVO — editor-lote, diff-vigencia
├── ui/                           # + slider, tooltip, empty-state, categoria-select
└── dashboard/                    # busca + cartões responsivos + ordenação indicada

tests/
├── core/{status,consistencia,checklist,vigencia,vinculo,categoria,aporte}/
├── services/painel-service.test.ts, alvo-service (lote/desfazer), simulacao, mapeamento (lote)
└── motor/                        # inalterado (+ simularPorCategoria)
```

**Structure Decision**: Projeto único existente. Lógica pura nova em subpastas de `src/core/` (dono: `calculista-aporte`, que já é dono do código puro do core); persistência e serviços (dono: `arquiteto-dados`); telas, componentes e actions (dono: `desenvolvedor-ui`). `painel-service` é o único ponto que agrega status/avisos — telas não recalculam status.

## Delegação por camada

| Camada | Subagente | Escopo nesta feature |
|---|---|---|
| `src/core/**` (puro) | calculista-aporte | status, consistência, checklist, diff de vigência, sugestão de vínculo, categoria, lista de compras, `simularPorCategoria` |
| `prisma/**`, `src/services/**` | arquiteto-dados | migration, painel-service, refactors de serviços, vigência em lote/desfazer, simulações, desfazer |
| `src/app/**`, `src/components/**` | desenvolvedor-ui | todas as telas, actions, menu, slider, tooltips, cartões, a11y |
| `docs/app-gestao-aportes.md` | (thread principal) | FR-046 — documentação, não código |

## Complexity Tracking

Sem violações — não aplicável.
