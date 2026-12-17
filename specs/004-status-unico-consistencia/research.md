# Research: Usabilidade, Navegação e Consistência

Decisões técnicas da feature 004. Fatos do código atual levantados em 2026-12-17 (mapa em `plan.md`).

## R1 — Onde mora a regra única de status

- **Decision**: Módulo puro `src/core/status/status-ativo.ts` com `derivarStatus(entrada)` para CSV e manual, mais `conjuntoPendencias(...)`. Prioridade única: `IGNORADO → FORA_DA_CARTEIRA → RESERVA → VINCULADO → PENDENTE`. `VINCULADO` exige que o alvo esteja na vigência aberta e `ativo=true`; vínculo a alvo fechado/inativo é `PENDENTE` com `motivo: "ALVO_ENCERRADO"` (e gera aviso de consistência).
- **Rationale**: Hoje há 4 implementações (dashboard-service:289, mapeamento-service:251, posicao-manual-service:360 com ordem reserva/fora invertida, e posicoes-manuais/page.tsx:644 que mostra "Pendente" para manual fora/reserva). Uma função pura testável fecha SC-001.
- **Alternatives**: coluna `status` persistida — rejeitada (duplicaria fonte de verdade, exigiria sincronização em todo write).

## R2 — Conjunto único de pendências

- **Decision**: Pendências = chaves da **sessão vigente mais recente** cujo status é `PENDENTE` (inclui chave sem `ativo_mapeado`) + posições manuais `ativo=true` com status `PENDENTE`. Calculado em `painel-service.carregarPainel()`; `contarPendencias()` global de mapeamento-service deixa de ser usado para UI. Calculadora (`aporte-service`) usa o mesmo conjunto.
- **Rationale**: Elimina divergência banner × lista × bloqueio (FR-003).

## R3 — Serviço agregador

- **Decision**: `src/services/painel-service.ts` faz as leituras uma vez (sessão vigente, posições, mapeamentos, manuais + snapshot da sessão, alvos abertos, último aporte, config) e chama o core para status, avisos, checklist e badges. Exporta `carregarPainel()` (completo, para Dashboard) e `carregarBadges()` (leve, para o layout).
- **Rationale**: Uma só leitura coerente; telas não reimplementam regra.

## R4 — Checagens de consistência

- **Decision**: `src/core/consistencia/checagens.ts` → `verificarConsistencia(entrada): AvisoConsistencia[]`. Tipos: `SOMA_ALVOS` (bloqueante), `SOMA_CATEGORIAS` (bloqueante; compara soma por tag vs. total na carteira alvo), `VALOR_ALVO_ENCERRADO` (bloqueante; ativos/manuais com valor apontando para alvo fechado/inativo), `MANUAL_SEM_VALOR` (bloqueante; manual ativa não-pendente sem snapshot na sessão vigente), `ALVO_SEM_POSICAO` (informativo), `ESTADO_CONFLITANTE` (bloqueante; mais de um flag de estado). Avaliado a cada carregamento (o app é server-rendered; "a cada mudança" = toda mutação já chama `revalidatePath`, que reavalia).
- **Rationale**: Pure + determinístico; cobre o bug histórico (manual não re-apontada → `VALOR_ALVO_ENCERRADO` e `SOMA_CATEGORIAS`).
- **Alternatives**: rodar no write e persistir — rejeitado (estado derivado persistido = nova fonte de verdade).

## R5 — Checklist mensal

- **Decision**: `src/core/checklist/checklist-mensal.ts` → `montarChecklist({hoje, mesRefVigente, qtdPendencias, avisos, somaAlvosOk, vigenciaInicio, ultimoAporte})`. Passo 1 concluído se `mesRefVigente ∈ {mês corrente, mês anterior}`. Passo 4 concluído se existe aporte cuja sessão tem `mes_referencia == mesRefVigente`. `hoje` é parâmetro (testável). Estado "recolhido" é preferência de UI em `localStorage` — mas recolhe automaticamente quando tudo está concluído.

## R6 — Linhagem e desfazer de vigência

- **Decision**: `alvo.origem_alvo_id String?` (FK opcional para o alvo da vigência anterior de que foi clonado/editado). Nova tabela `vigencia_alvo` (id, `inicio` DateTime único, `nome?`, `descricao?`, `desvinculados` JSON, `criado_em`). `novaVigencia` e `novaVigenciaEmLote` preenchem ambos. `desfazerUltimaVigencia()` permitido somente se: (a) a vigência aberta tem registro em `vigencia_alvo` e todos os seus alvos com linhagem ou sem vínculo; (b) nenhum `aporte.criado_em >= inicio`; (c) nenhum `ativo_mapeado`/`posicao_manual` aponta para alvo aberto sem `origem_alvo_id`; (d) todo item de `desvinculados` continua pendente. Execução em transação: re-aponta vínculos para `origem_alvo_id`, restaura `desvinculados`, reabre (`vigencia_fim=null`) os alvos da vigência anterior (os de `vigencia_fim == inicio`), apaga os alvos e o registro da vigência desfeita.
- **Rationale**: Sem aporte posterior não há auditoria a proteger (Princípio IV cobre imports/aportes); linhagem evita casar por nome. Vigências antigas (sem registro) não podem ser desfeitas — limitação explícita na UI.
- **Alternatives**: soft-undo (marcar vigência como cancelada) — rejeitado; complica todas as consultas de "alvos abertos".

## R7 — Edição em lote

- **Decision**: Core `src/core/vigencia/diff.ts`: `validarEdicaoLote(linhas)` (soma em bps com a mesma tolerância de `alvo-service` — 1 bps —, nomes não vazios e únicos normalizados) e `diffVigencias(anterior, nova)` casando por `origem_alvo_id` (fallback por nome normalizado para vigências legadas). Serviço `novaVigenciaEmLote({nome?, linhas: {origemAlvoId?, nome, percentualBps, tag?}[]})` numa transação: fecha abertos, cria novos, re-aponta vínculos dos mantidos, zera `alvo_id` dos vínculos de removidos (registrando-os em `desvinculados`). Prévia via action `previsualizarEdicaoLote` (diff + contagem de ativos que ficarão pendentes) — sem escrita.
- O fluxo antigo (botão "A carteira de referência mudou" + edição alvo a alvo) é substituído pelo editor em lote, pré-preenchido; CRUD alvo-a-alvo da vigência aberta continua disponível para ajustes pequenos.

## R8 — Sugestão de vínculo

- **Decision**: `src/core/vinculo/sugestao.ts`. Normalização: minúsculas, sem acentos, sem pontuação, espaços colapsados. Regras em ordem: (1) igualdade exata com nome de alvo aberto → `motivo: "NOME_IGUAL_ALVO"`; (2) similaridade com alvo (token-set Jaccard ≥ 0,5 ou um contém o outro com ≥ 4 caracteres) → `"PARECIDO_ALVO"`; (3) similaridade com ativo já vinculado (mesmas métricas, removendo tokens numéricos tipo ano/série; também prefixo de ticker de 4 letras igual, ex.: `ITSA4`/`ITSA3`) → alvo desse ativo, `"PARECIDO_ATIVO"`. Empate resolvido por score e depois ordem alfabética (determinístico). Retorna principal + até 3 alternativas.
- **Rationale**: Sem dependência; resultado explicável (motivo exibido).

## R9 — Simulações salvas e lista de compras

- **Decision**: Tabela `simulacao_aporte` (nome, `sessao_import_id`, `valor_total_centavos`, `parametros` JSON, `resultado` JSON com `LinhaAporte[]` + por-categoria, `criado_em`). Reabrir mostra os números gravados (nunca recalcula); aviso se a sessão de origem não é mais VIGENTE. Lista de compras: `src/core/aporte/lista-compras.ts` → `montarListaCompras(linhas, ativosPorAlvo)` + `listaComprasParaCsv` (`;` como separador, BOM UTF-8, valor com vírgula decimal pt-BR) + texto copiável. Alvo com vários ativos lista os candidatos sem escolher.

## R10 — Controle deslizante

- **Decision**: Slider de `@base-ui/react` (já instalado) sincronizado com o campo; chama a action `calcular` existente com debounce de 200 ms; faixa 0 → max(3× último valor, soma dos déficits) em passos de R$ 50.
- **Alternatives**: rodar o motor no cliente — rejeitado (cálculo depende de dados carregados no servidor; manter um único caminho).

## R11 — Antes/depois por categoria

- **Decision**: Nova função pura `simularPorCategoria(simulacaoPorAlvo, tagPorAlvo)` em `src/core/motor/simulacao.ts` que **agrega** o resultado já existente (`simulacao.ts:19`); nenhuma regra do motor muda.

## R12 — Desfazer (toast)

- **Decision**: Cada action destrutiva retorna um `snapshot` mínimo do estado anterior; o toast do sonner (`action: {label: "Desfazer"}`, `duration: 8000`) chama a action de restauração correspondente: `restaurarDividendo(snapshot)` (recria com os mesmos campos, só se `aporte_id` nulo), `reativarAlvo(id)`, `restaurarEstadoVinculo(snapshot)`, `restaurarSimulacao(snapshot)`. Restauração é transacional e valida que o estado atual ainda permite (senão erro claro).

## R13 — Menu agrupado e badges

- **Decision**: `layout.tsx` (server) chama `carregarBadges()` e passa para `SidebarNav` (client) via props; grupos Carteira / Dados / Configuração. Mutations já chamam `revalidatePath`; acrescentar `revalidatePath("/", "layout")` nas actions que mudam pendências/alvos/manuais.

## R14 — Categorias

- **Decision**: Sem mudança de schema. `src/core/categoria/categoria.ts`: `normalizarCategoria` (trim, colapsa espaços, compara sem acento/caixa) e `agruparEquivalentes`. UI: `CategoriaSelect` (combobox: escolher existente ou "Criar 'X'"; se equivalente a existente, oferece a existente). Cor continua `corParaTag` (já determinística) aplicada ao rótulo canônico. Ação "Unificar categorias" na Carteira alvo renomeia a tag nos alvos **da vigência aberta** (vigências fechadas não são reescritas).

## R15 — Filtros persistentes, a11y, telas menores

- **Decision**: Hook `usePreferenciaLocal(chave, padrão)` (localStorage). Tooltips acessíveis (focáveis, `aria-describedby`). Foco visível via `focus-visible:ring` nos componentes de `src/components/ui`. Tabela de alocação e lista de alvos: `hidden md:table` + lista de cartões `md:hidden`.
