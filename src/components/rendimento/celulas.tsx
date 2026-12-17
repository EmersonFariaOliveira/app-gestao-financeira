/**
 * src/components/rendimento/celulas.tsx — blocos de apresentação de
 * rendimento (valor R$ + percentual). Cor de status (verde/vermelho) NUNCA é
 * a única pista: sempre há ícone (▲/▼/—) e o sinal do número. FR-010: `null`
 * é "sem histórico", nunca 0. FR-020: nunca "rentabilidade".
 */
import { Minus, TrendingDown, TrendingUp } from "lucide-react";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import { formatCentavosParaReais, formatPercentual, iconeTendencia } from "@/components/rendimento/formatadores";
import { cn } from "@/lib/utils";

export function corDoSinal(valor: number): string | undefined {
  if (valor === 0) return undefined;
  return valor > 0 ? CHART_COLORS.statusGood : CHART_COLORS.statusCritical;
}

export function SemHistorico({ className }: { className?: string }) {
  return <span className={cn("text-xs whitespace-normal italic text-muted-foreground", className)}>sem histórico</span>;
}

/** Valor em R$ de um rendimento: verde/vermelho, muted quando zero, nota quando `null`. */
export function CelulaValor({ centavos, className }: { centavos: number | null; className?: string }) {
  if (centavos === null) return <SemHistorico />;
  const zero = centavos === 0;
  const cor = corDoSinal(centavos);
  return (
    <span
      className={cn("font-medium tabular-nums", zero && "text-muted-foreground", className)}
      style={cor ? { color: cor } : undefined}
    >
      {formatCentavosParaReais(centavos)}
    </span>
  );
}

/** Valor ABSOLUTO (investido/atual): sempre neutro. `null` = sem histórico. */
export function CelulaValorAbsoluto({ centavos, className }: { centavos: number | null; className?: string }) {
  if (centavos === null) return <SemHistorico />;
  return <span className={cn("tabular-nums text-foreground", className)}>{formatCentavosParaReais(centavos)}</span>;
}

/**
 * Percentual em texto colorido com ícone ▲/▼/— (peso leve, para tabelas e
 * barras de resumo). O texto do percentual fica num nó próprio.
 */
export function PctTexto({ pct, className }: { pct: number; className?: string }) {
  const cor = corDoSinal(pct);
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", pct === 0 && "text-muted-foreground", className)}
      style={cor ? { color: cor } : undefined}
    >
      <span aria-hidden className="text-[0.65rem]">
        {iconeTendencia(pct)}
      </span>
      <span>{formatPercentual(pct)}</span>
    </span>
  );
}

/** Pill destacada (só nos KPIs). */
export function BadgeTendencia({ pct }: { pct: number }) {
  const zero = pct === 0;
  const cor = zero ? CHART_COLORS.textMuted : pct > 0 ? CHART_COLORS.statusGood : CHART_COLORS.statusCritical;
  const Icone = zero ? Minus : pct > 0 ? TrendingUp : TrendingDown;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-sm font-semibold tabular-nums"
      style={{ color: cor }}
    >
      <Icone className="size-4 shrink-0" aria-hidden />
      {formatPercentual(pct)}
    </span>
  );
}

/** Célula de tabela: rendimento em R$ + % (texto leve com ícone). */
export function CelulaRendimento({
  centavos,
  pct,
  className,
}: {
  centavos: number | null;
  pct: number | null;
  className?: string;
}) {
  if (centavos === null) return <SemHistorico />;
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5">
      <CelulaValor centavos={centavos} className={className} />
      {pct !== null && <PctTexto pct={pct} />}
    </div>
  );
}

/**
 * Barra de resumo de um bucket: "Rendimento total" (acumulado) e "No período
 * selecionado". Quando ambos são `null`, mostra "sem histórico suficiente"
 * uma única vez.
 */
export function BarraResumoBucket({
  totalCentavos,
  totalPct,
  periodoCentavos,
  periodoPct,
  escopo,
}: {
  totalCentavos: number | null;
  totalPct: number | null;
  periodoCentavos: number | null;
  periodoPct: number | null;
  /** Nome do bucket, prefixado nos rótulos para não ser confundido com os KPIs globais. */
  escopo?: string;
}) {
  if (totalCentavos === null && periodoCentavos === null) {
    return (
      <div data-slot="barra-resumo-bucket" className="rounded-lg bg-muted/30 px-4 py-3 text-center">
        <span className="text-xs italic text-muted-foreground">sem histórico suficiente</span>
      </div>
    );
  }
  return (
    <div
      data-slot="barra-resumo-bucket"
      className="flex flex-col divide-y divide-border rounded-lg bg-muted/30 sm:flex-row sm:divide-x sm:divide-y-0"
    >
      <GrupoResumo label={escopo ? `${escopo} — rendimento total` : "Rendimento total"} centavos={totalCentavos} pct={totalPct} />
      <GrupoResumo label={escopo ? `${escopo} — no período selecionado` : "No período selecionado"} centavos={periodoCentavos} pct={periodoPct} />
    </div>
  );
}

function GrupoResumo({ label, centavos, pct }: { label: string; centavos: number | null; pct: number | null }) {
  return (
    <div className="flex flex-1 flex-col gap-1 px-4 py-3">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      {centavos === null ? (
        <span className="text-xs italic text-muted-foreground">sem histórico</span>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <CelulaValor centavos={centavos} className="text-xl" />
          {pct !== null && <PctTexto pct={pct} className="text-sm" />}
        </div>
      )}
    </div>
  );
}
