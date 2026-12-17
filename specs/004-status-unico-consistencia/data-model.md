# Data Model: Usabilidade, Navegação e Consistência

Convenções inalteradas: dinheiro `*_centavos Int`, percentuais `*_bps Int`, sem enum nativo (String + validação/CHECK), listas como JSON String.

## Alterações persistidas (1 migration: `<ts>_vigencia_simulacao_linhagem`)

### `alvo` (alterada)

| Campo | Tipo | Regra |
|---|---|---|
| `origem_alvo_id` | `String?` FK → `alvo.id` (`onDelete: SetNull`) | Alvo da vigência anterior de que este foi clonado/editado. `null` = alvo novo ou legado. Preenchido por `novaVigencia` e `novaVigenciaEmLote`. |

### `vigencia_alvo` (nova)

| Campo | Tipo | Regra |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `inicio` | `DateTime @unique` | Igual ao `vigencia_inicio` de todos os alvos da vigência. |
| `nome` | `String?` | Opcional, ex.: "Revisão Finclass dez/2026". |
| `descricao` | `String?` | Opcional. |
| `desvinculados` | `String` (JSON, default `"[]"`) | `{tipo: "CSV"\|"MANUAL", id: string, alvoIdAnterior: string}[]` — vínculos zerados por remoção de alvo na abertura; usado pelo desfazer. |
| `criado_em` | `DateTime @default(now())` | |

Vigências anteriores à feature não têm registro: aparecem na lista com nome nulo, comparáveis (por nome), mas não desfazíveis.

### `simulacao_aporte` (nova)

| Campo | Tipo | Regra |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `nome` | `String` | Obrigatório, 1–80 caracteres após trim. |
| `sessao_import_id` | `String` FK → `sessao_import` (`onDelete: Restrict`) | Sessão sobre a qual foi calculada. |
| `valor_total_centavos` | `Int` | ≥ 0. |
| `parametros` | `String` (JSON) | `{valorAporteCentavos, aporteMinimoCentavos, incluirDividendos, dividendosCentavos, incluirTroco, trocoCentavos, ajustes: AjusteUsuario[]}` — inteiros. |
| `resultado` | `String` (JSON) | `{linhas: LinhaAporte[], porAlvo: SimulacaoAlvo[], porCategoria: SimulacaoCategoria[], trocoCentavos}` — exatamente o que foi exibido. |
| `criado_em` | `DateTime @default(now())` | |

Nunca lida pelo motor, por dividendos, por troco nem por incrementos. Exclusão física permitida (não é dado de auditoria), com desfazer.

## Entidades derivadas (não persistidas, `src/core/**`)

### `StatusAtivo`
`"PENDENTE" | "VINCULADO" | "FORA_DA_CARTEIRA" | "RESERVA" | "IGNORADO"`

`EntradaStatus = { origem: "CSV"|"MANUAL"; temMapeamento: boolean; ignorar: boolean; fora: boolean; reserva: boolean; alvoId: string|null; alvoAberto: boolean /* alvo existe, vigencia_fim null e ativo */ }`

`ResultadoStatus = { status: StatusAtivo; motivo?: "SEM_MAPEAMENTO"|"SEM_ALVO"|"ALVO_ENCERRADO"; conflito: boolean /* >1 flag de estado */ }`

Regra: `ignorar`(só CSV) → `fora` → `reserva` → (`alvoId && alvoAberto`) VINCULADO → PENDENTE. Manual com `ativo=false` não entra em nenhum conjunto.

### `AvisoConsistencia`
`{ tipo: "SOMA_ALVOS"|"SOMA_CATEGORIAS"|"VALOR_ALVO_ENCERRADO"|"MANUAL_SEM_VALOR"|"ALVO_SEM_POSICAO"|"ESTADO_CONFLITANTE"; severidade: "BLOQUEANTE"|"INFORMATIVO"; titulo: string; detalhe: string; diferencaCentavos?: number; diferencaBps?: number; itens: {chave: string; rotulo: string}[]; destino: "/alvos"|"/vinculos"|"/posicoes-manuais"|"/import" }`

### `PassoChecklist`
`{ id: "IMPORT"|"VINCULOS"|"ALVOS"|"APORTE"; titulo: string; concluido: boolean; proximo: boolean; referencia: string /* "novembro/2026", "desde 03/12/2026", "registrado em 05/12/2026" */; pendencias: number; destino: string; avisos: AvisoConsistencia[] }`

### `Badges`
`{ vinculos: number; posicoesManuais: number /* manuais sem valor na sessão vigente */; alvos: number /* 1 se soma ≠ 100% ou aviso de alvo, senão 0 */ }`

### `SugestaoVinculo`
`{ chave: string; alvoId: string; alvoNome: string; motivo: "NOME_IGUAL_ALVO"|"PARECIDO_ALVO"|"PARECIDO_ATIVO"; referencia?: string /* ativo parecido */; score: number /* 0–1000 inteiro */; alternativas: {alvoId; alvoNome; motivo; score}[] }`

### `DiffVigencia`
`{ entraram: {nome, percentualBps, tag}[]; sairam: {alvoId, nome, percentualBps, qtdVinculos}[]; mudaram: {alvoIdAnterior, nome, deBps, paraBps, deTag, paraTag, renomeadoDe?}[]; inalterados: number }`

### `LinhaListaCompras`
`{ alvoNome: string; ativos: string[] /* 1 = ativo definido; >1 = candidatos */; valorCentavos: number; cotas?: number; precoUnitarioCentavos?: number }` + `totalCentavos`.

### `SimulacaoCategoria`
`{ categoria: string /* canônica ou "Sem categoria" */; percentualAntesBps; aporteCentavos; percentualDepoisBps }`

## Regras de integridade

1. Estados mutuamente exclusivos: toda escrita em `ativo_mapeado`/`posicao_manual` que define um estado zera os demais flags (inclusive `ignorar_no_import`).
2. `vigencia_alvo.inicio` sempre igual ao `vigencia_inicio` dos alvos criados na mesma transação.
3. Desfazer vigência apaga apenas alvos da vigência aberta e seu `vigencia_alvo`, sob as guardas de research.md R6.
4. Nenhuma alteração em `sessao_import`, `posicao`, `aporte`, `dividendo.aporte_id`, `posicao_manual_valor`.
