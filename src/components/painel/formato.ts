/** Formata diferença em bps como pontos percentuais ("1,50 p.p.") — só exibição. */
export function formatPp(bps: number): string {
  const sinal = bps < 0 ? "-" : "";
  const abs = Math.abs(bps);
  const inteiro = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sinal}${inteiro},${frac} p.p.`;
}
