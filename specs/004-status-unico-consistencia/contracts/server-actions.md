# Contrato: serviços e server actions

Actions em `src/app/actions/*.ts` (dono: desenvolvedor-ui) delegam a serviços (dono: arquiteto-dados). Toda action que muda pendências, alvos, vínculos ou manuais chama `revalidatePath("/", "layout")`. Retorno padrão `{ok: true, ...} | {ok: false, erro: string}` (padrão existente).

## painel-service (novo)
- `carregarPainel(hoje?)` → `{sessao: {id, mesRef, dataExport}|null, baseCalculo: {totalNaCarteiraCentavos, descricao}, itens: ItemStatus[], pendencias, avisos: AvisoConsistencia[], checklist, badges, atencao: {foraDaBanda: AlvoAlocacao[], maioresFaltas: AlvoAlocacao[]}}`
- `carregarBadges()` → `Badges` (leve; usado no layout).
- `carregarStatusItens()` → itens com status (Vínculos, Posições manuais, Carteira alvo usam isto).

## dashboard (`actions/dashboard.ts`)
- `obterDashboard()` passa a incluir `painel` (checklist, avisos, atencao, baseCalculo). Busca/ordenação são client-side.

## vínculos (`actions/vinculos.ts`)
- `listarVinculos()` → itens com `status` da regra única + `sugestao?`.
- `confirmarSugestoes(chaves: string[])` → aplica sugestões principais.
- `marcarEmLote({chaves: {chave, origem}[], estado: "FORA_DA_CARTEIRA"|"RESERVA"})` → `{ok, snapshot}`.
- `desfazerIgnorar(chave)`.
- `restaurarEstadoVinculo(snapshot)` (desfazer).
- Todas as mudanças de estado zeram os demais flags (data-model regra 1).

## alvos (`actions/alvos.ts`)
- `previsualizarEdicaoLote(linhas)` → `{validacao, diff}` (sem escrita).
- `abrirVigenciaEmLote({nome?, descricao?, linhas})` → `{ok, vigenciaInicio}`; recusa se `validacao.ok=false`.
- `listarVigencias()` → `{inicio, fim, nome, qtdAlvos, desfazivel: boolean, motivoNaoDesfazivel?}[]`.
- `compararVigencias(inicioA, inicioB)` → `DiffVigencia`.
- `desfazerUltimaVigencia()` → `{ok}|{ok:false, erro}` (guardas research R6).
- `removerAlvo(id)` → inclui `consequencia` prévia via `consequenciaRemocaoAlvo(id)`; `reativarAlvo(id)` (desfazer).
- `listarCategorias()` → `{chave, rotulo, qtd}[]`; `unificarCategorias(de: string[], para: string)` (só vigência aberta).

## aporte (`actions/aporte.ts`)
- `prepararCalculadora()` usa pendências do painel-service.
- `calcular(...)` passa a retornar também `porCategoria`.
- `salvarSimulacao({nome, parametros, resultado, sessaoImportId})`, `listarSimulacoes()`, `obterSimulacao(id)` (inclui `sessaoAindaVigente`), `excluirSimulacao(id)` → `{ok, snapshot}`, `restaurarSimulacao(snapshot)`.
- `gerarListaCompras(linhas)` → `{texto, csv, lista}`.

## dividendos (`actions/dividendos.ts`)
- `excluirDividendo(id)` → `{ok, snapshot}` (UI confirma antes); `restaurarDividendo(snapshot)`.

## posições manuais
- Listagem usa status da regra única (corrige rótulo "Pendente" indevido).
