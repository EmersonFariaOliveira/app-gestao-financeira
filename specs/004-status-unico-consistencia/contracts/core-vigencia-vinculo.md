# Contrato: core de vigência, vínculo, categoria e lista de compras (dono: calculista-aporte)

Puros, determinísticos. Tipos em [data-model.md](../data-model.md).

## `src/core/vigencia/diff.ts`

```ts
validarEdicaoLote(linhas: {nome; percentualBps; tag?}[], toleranciaBps = 1):
  {ok: boolean; somaBps: number; faltamBps: number /* negativo = sobram */; erros: {indice?; mensagem}[]}
diffVigencias(
  anterior: {id; nome; percentualBps; tag}[],
  nova: {origemAlvoId: string|null; nome; percentualBps; tag}[],
  qtdVinculosPorAlvo: Record<string, number>,
): DiffVigencia
```
Casamento por `origemAlvoId`; se ausente, por nome normalizado (legado). Nome vazio/duplicado (normalizado) → erro. Percentual negativo ou > 10000 → erro.

## `src/core/vinculo/sugestao.ts`

```ts
normalizarNome(s: string): string
sugerirVinculos(
  pendentes: {chave: string}[],
  alvos: {id; nome}[],                       // abertos e ativos
  vinculados: {chave: string; alvoId: string}[],
): SugestaoVinculo[]                         // só pendentes com sugestão
```
Regras e pontuação: research.md R8. Nunca sugere alvo fechado. Mesma entrada → mesma saída.

## `src/core/categoria/categoria.ts`

```ts
chaveCategoria(tag: string): string          // trim, colapsa espaços, sem acento, minúsculas
rotuloCanonico(tags: string[]): Map<string /*chave*/, string /*rótulo mais usado; empate: primeiro alfabético*/>
```

## `src/core/aporte/lista-compras.ts`

```ts
montarListaCompras(linhas: LinhaAporte[], ativosPorAlvo: Record<string, string[]>): {linhas: LinhaListaCompras[]; totalCentavos: number}
listaComprasParaTexto(lista): string          // "WRLD11 — R$ 1.234,56 (12 cotas)" por linha + total
listaComprasParaCsv(lista): string            // BOM + "Alvo;Ativo;Valor (R$);Cotas" ; valores pt-BR
```
Linhas com valor 0 omitidas. Σ linhas = total (centavos exatos).

## `src/core/motor/simulacao.ts` — ver [motor-regras-inalteradas.md](./motor-regras-inalteradas.md)
