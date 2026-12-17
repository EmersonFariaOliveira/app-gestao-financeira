# Contrato: core de status, consistência e checklist (dono: calculista-aporte)

Módulos puros — sem Prisma, Next, fs, Date.now() implícito. Tipos em [data-model.md](../data-model.md).

## `src/core/status/status-ativo.ts`

```ts
derivarStatus(e: EntradaStatus): ResultadoStatus
conjuntoPendencias(itens: {chave: string; origem; status: ResultadoStatus}[]): {chave; origem; motivo}[]
contarPorStatus(itens: {status: ResultadoStatus}[]): Record<StatusAtivo, number>
ROTULO_STATUS: Record<StatusAtivo, string>  // "Pendente de vínculo", "Vinculado", "Fora da carteira", "Reserva de emergência", "Ignorado (substituído por posição manual)"
```

Casos obrigatórios de teste: cada um dos 5 estados × CSV/manual; manual com `ignorar=true` é inválido → tratado como conflito; alvo fechado → PENDENTE/ALVO_ENCERRADO; sem mapeamento → PENDENTE/SEM_MAPEAMENTO; dois flags → status pela prioridade + `conflito: true`.

## `src/core/consistencia/checagens.ts`

```ts
verificarConsistencia(e: {
  alvosAbertos: {id; nome; percentualBps; tag: string|null}[];
  toleranciaSomaBps: number;                      // 1
  totalNaCarteiraCentavos: number;
  valorPorCategoriaCentavos: {categoria: string; valorCentavos: number}[];
  itens: {chave; rotulo; origem; status: ResultadoStatus; valorCentavos: number|null; alvoId: string|null}[];
  manuaisSemValorNaSessao: {chave; rotulo}[];     // ativas, não pendentes, sem snapshot
  haSessaoVigente: boolean;
}): AvisoConsistencia[]
```

- `SOMA_ALVOS`: |Σbps − 10000| > tolerância → diferencaBps = Σ − 10000.
- `SOMA_CATEGORIAS`: Σ categorias ≠ total → diferencaCentavos.
- `VALOR_ALVO_ENCERRADO`: itens com motivo ALVO_ENCERRADO e valor > 0.
- `MANUAL_SEM_VALOR`, `ESTADO_CONFLITANTE` (itens com conflito), `ALVO_SEM_POSICAO` (alvo aberto sem nenhum item VINCULADO a ele; INFORMATIVO).
- Sem sessão vigente: só `SOMA_ALVOS` e `ESTADO_CONFLITANTE`.
- Ordem estável: bloqueantes primeiro, depois por tipo na ordem acima.

## `src/core/checklist/checklist-mensal.ts`

```ts
montarChecklist(e: {
  hoje: {ano: number; mes: number};               // injetado
  mesRefVigente: string|null;                     // "YYYY-MM"
  qtdPendencias: number;
  avisos: AvisoConsistencia[];
  somaAlvosOk: boolean;
  vigenciaInicio: Date|null;
  ultimoAporteDoMesRef: Date|null;
}): {passos: PassoChecklist[]; tudoConcluido: boolean; proximoPasso: PassoChecklist["id"]|null}
```

- IMPORT: concluído se mesRefVigente ∈ {mês de hoje, mês anterior}; referência "último import: <mês/ano>" ou "nenhum import".
- VINCULOS: concluído se qtdPendencias = 0.
- ALVOS: concluído se somaAlvosOk e nenhum aviso BLOQUEANTE de tipo SOMA_ALVOS/SOMA_CATEGORIAS/VALOR_ALVO_ENCERRADO/ESTADO_CONFLITANTE; avisos anexados ao passo pelo destino.
- APORTE: concluído se ultimoAporteDoMesRef ≠ null.
- `proximo` = primeiro não concluído.
- `calcularBadges(painel) : Badges` no mesmo módulo.
