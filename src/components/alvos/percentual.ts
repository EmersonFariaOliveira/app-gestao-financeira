import { parseDecimalParaCentavos } from "@/core/money";

/**
 * Texto digitado ("12,5", "12.50%") -> bps inteiros (10000 = 100%).
 * Conversão de entrada apenas (borda de exibição); lança se inválido.
 * Mesma matemática "valor x 100 com 2 casas" de reais->centavos.
 */
export function parsePercentualParaBps(texto: string): number {
  return parseDecimalParaCentavos(texto.trim().replace(/%\s*$/, ""));
}

/** bps -> texto editável com 2 casas, sem "%". */
export function bpsParaTextoEditavel(bps: number): string {
  const negativo = bps < 0;
  const abs = Math.abs(bps);
  return `${negativo ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}
