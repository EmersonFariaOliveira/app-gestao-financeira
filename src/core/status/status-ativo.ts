/**
 * src/core/status/status-ativo.ts — regra ÚNICA de status de um ativo
 * (feature 004, FR-001..FR-003; research.md R1/R2; data-model.md). Lógica
 * pura, zero I/O: Dashboard, Vínculos, Posições manuais, Carteira alvo,
 * menu e calculadora derivam status e contagem de pendências daqui.
 *
 * Prioridade única: IGNORADO → FORA_DA_CARTEIRA → RESERVA → VINCULADO →
 * PENDENTE. `VINCULADO` exige alvo na vigência aberta e ativo.
 *
 * Decisões de borda (documentadas):
 * - `temMapeamento` só é considerado para origem CSV (chave sem
 *   `ativo_mapeado`). Para MANUAL a própria posição manual é o registro;
 *   quem chama pode passar `true`.
 * - `ignorar` só vale para CSV. Manual com `ignorar=true` é estado
 *   inválido: não vira IGNORADO, apenas marca `conflito: true` (o status
 *   sai dos demais campos).
 * - `conflito` = mais de um flag de estado entre {ignorar, fora, reserva}
 *   (para manual, `ignorar=true` já conta como conflito por si só).
 * - CSV sem mapeamento: flags residuais são ignorados e não há conflito.
 */

export type StatusAtivo = "PENDENTE" | "VINCULADO" | "FORA_DA_CARTEIRA" | "RESERVA" | "IGNORADO";
export type OrigemAtivo = "CSV" | "MANUAL";
export type MotivoPendencia = "SEM_MAPEAMENTO" | "SEM_ALVO" | "ALVO_ENCERRADO";

export interface EntradaStatus {
  origem: OrigemAtivo;
  temMapeamento: boolean;
  ignorar: boolean;
  fora: boolean;
  reserva: boolean;
  alvoId: string | null;
  /** O alvo existe, está na vigência aberta (vigencia_fim null) e ativo. */
  alvoAberto: boolean;
}

export interface ResultadoStatus {
  status: StatusAtivo;
  /** Só presente quando `status === "PENDENTE"`. */
  motivo?: MotivoPendencia;
  /** Mais de um flag de estado ligado (ou `ignorar` em posição manual). */
  conflito: boolean;
}

export const ROTULO_STATUS: Record<StatusAtivo, string> = {
  PENDENTE: "Pendente de vínculo",
  VINCULADO: "Vinculado",
  FORA_DA_CARTEIRA: "Fora da carteira",
  RESERVA: "Reserva de emergência",
  IGNORADO: "Ignorado (substituído por posição manual)",
};

export function derivarStatus(e: EntradaStatus): ResultadoStatus {
  if (e.origem === "CSV" && !e.temMapeamento) {
    return { status: "PENDENTE", motivo: "SEM_MAPEAMENTO", conflito: false };
  }

  const flagsLigados = [e.ignorar, e.fora, e.reserva].filter(Boolean).length;
  // Manual não pode ser "ignorado": qualquer ignorar=true é conflito.
  const conflito = flagsLigados > 1 || (e.origem === "MANUAL" && e.ignorar);

  if (e.origem === "CSV" && e.ignorar) return { status: "IGNORADO", conflito };
  if (e.fora) return { status: "FORA_DA_CARTEIRA", conflito };
  if (e.reserva) return { status: "RESERVA", conflito };
  if (e.alvoId !== null && e.alvoAberto) return { status: "VINCULADO", conflito };

  return {
    status: "PENDENTE",
    motivo: e.alvoId !== null ? "ALVO_ENCERRADO" : "SEM_ALVO",
    conflito,
  };
}

/**
 * Conjunto único de pendências (FR-003): itens com status PENDENTE, na ordem
 * de entrada, sem repetir o mesmo par (origem, chave).
 */
export function conjuntoPendencias(
  itens: { chave: string; origem: OrigemAtivo; status: ResultadoStatus }[],
): { chave: string; origem: OrigemAtivo; motivo: MotivoPendencia }[] {
  const vistos = new Set<string>();
  const resultado: { chave: string; origem: OrigemAtivo; motivo: MotivoPendencia }[] = [];
  for (const item of itens) {
    if (item.status.status !== "PENDENTE") continue;
    const id = `${item.origem}|${item.chave}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    resultado.push({ chave: item.chave, origem: item.origem, motivo: item.status.motivo ?? "SEM_ALVO" });
  }
  return resultado;
}

export function contarPorStatus(itens: { status: ResultadoStatus }[]): Record<StatusAtivo, number> {
  const contagem: Record<StatusAtivo, number> = {
    PENDENTE: 0,
    VINCULADO: 0,
    FORA_DA_CARTEIRA: 0,
    RESERVA: 0,
    IGNORADO: 0,
  };
  for (const item of itens) contagem[item.status.status] += 1;
  return contagem;
}
