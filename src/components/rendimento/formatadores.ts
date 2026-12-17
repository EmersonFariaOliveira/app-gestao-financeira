/**
 * src/components/rendimento/formatadores.ts — formatadores de exibição da tela
 * de rendimento (6.10). Só apresentação: nenhum número de negócio é derivado
 * aqui. `formatPercentual` é a ÚNICA definição (antes duplicada em page.tsx e
 * grafico-evolucao.tsx).
 */
import { formatCentavosParaReais } from "@/core/money";

/** `number` (percentual já dividido, ex.: 12.5) -> "12,50%", sem passar por `Intl` (convenção pt-BR do app). */
export function formatPercentual(pct: number): string {
  const negativo = pct < 0;
  const abs = Math.abs(pct);
  const formatado = abs.toFixed(2).replace(".", ",");
  return `${negativo ? "-" : ""}${formatado}%`;
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-07" -> "jul/26". Qualquer outro formato é devolvido como veio (nunca quebra a tela). */
export function formatMesCurto(mesReferencia: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mesReferencia);
  if (!m) return mesReferencia;
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return mesReferencia;
  return `${MESES_CURTOS[mes - 1]}/${m[1].slice(2)}`;
}

/** Centavos -> "R$ 280 mil" / "R$ 1,4 mil" / "R$ 2,1 mi" / "R$ 850" (eixos de gráfico, sem centavos). */
export function formatReaisAbreviado(centavos: number): string {
  const reais = Math.abs(centavos) / 100;
  const sinal = centavos < 0 ? "-" : "";
  const arredonda = (n: number, casas: number) => {
    const s = n.toFixed(casas);
    return (casas > 0 ? s.replace(/\.?0+$/, "") : s).replace(".", ",");
  };
  if (reais >= 1_000_000) return `${sinal}R$ ${arredonda(reais / 1_000_000, 1)} mi`;
  if (reais >= 1_000) {
    const k = reais / 1_000;
    return `${sinal}R$ ${arredonda(k, k >= 100 ? 0 : 1)} mil`;
  }
  return `${sinal}R$ ${arredonda(reais, 0)}`;
}

/** Valor com sinal explícito para rótulos de gráfico: "+R$ 1,4 mil", "-R$ 300", "R$ 0". */
export function formatReaisAbreviadoComSinal(centavos: number): string {
  if (centavos > 0) return `+${formatReaisAbreviado(centavos)}`;
  return formatReaisAbreviado(centavos);
}

/** Ícone textual de tendência (cor nunca é a única pista). */
export function iconeTendencia(centavos: number): string {
  if (centavos > 0) return "▲";
  if (centavos < 0) return "▼";
  return "—";
}

export { formatCentavosParaReais };
