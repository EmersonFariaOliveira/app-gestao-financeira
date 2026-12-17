"use client";

/**
 * src/components/rendimento/grafico-base.tsx — peças comuns dos gráficos da
 * tela 6.10 (padrão de src/components/historico/*.tsx: grid horizontal
 * tracejado, ticks 12px textMuted, eixos em R$ abreviado, tooltip com valor
 * completo). Só apresentação.
 */
import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import { corDoSinal } from "@/components/rendimento/celulas";
import { formatReaisAbreviadoComSinal, iconeTendencia } from "@/components/rendimento/formatadores";

export const TICK_PROPS = { fill: CHART_COLORS.textMuted, fontSize: 12 } as const;
/** Largura do eixo de categorias dos gráficos B/C e limite de caracteres do rótulo: ~26 chars x ~8px (maiúsculas) cabem em 230px - 8px de folga. */
export const LARGURA_EIXO_CATEGORIA = 230;
export const MAX_CHARS_CATEGORIA = 26;
export const MARGEM = { top: 8, right: 16, bottom: 8, left: 8 } as const;

/**
 * Envolve o `ResponsiveContainer` com `role="img"` + descrição. Sem
 * `ResizeObserver` (SSR/jsdom) não renderiza o Recharts — o dado continua
 * disponível nas tabelas da tela.
 */
export function ContainerGrafico({
  altura,
  descricao,
  children,
}: {
  altura: number;
  descricao: string;
  children: ReactElement;
}) {
  const suportado = typeof ResizeObserver !== "undefined";
  return (
    <div role="img" aria-label={descricao} style={{ height: altura }} className="w-full">
      {suportado && (
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function CaixaTooltip({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div
      className="flex flex-col gap-1 rounded-md border px-3 py-2 text-sm"
      style={{
        background: CHART_COLORS.surface1,
        borderColor: CHART_COLORS.gridline,
        color: CHART_COLORS.textPrimary,
      }}
    >
      <span className="font-medium" style={{ color: CHART_COLORS.textSecondary }}>
        {titulo}
      </span>
      {children}
    </div>
  );
}

/** Domínio do eixo Y ajustado aos dados: folga proporcional ao intervalo (não ancora em zero). */
export function dominioAjustado([min, max]: readonly [number, number]): [number, number] {
  const amplitude = max - min;
  const folga = amplitude > 0 ? amplitude * 0.15 : Math.max(Math.abs(max) * 0.02, 100);
  return [Math.floor(min - folga), Math.ceil(max + folga)];
}

/**
 * Tick de categoria em duas linhas (nome truncado + valor com ícone/sinal,
 * colorido por status). Usado como `tick={<TickCategoria dados={...} />}` nos
 * gráficos de barras horizontais B e C: o Recharts injeta x/y/index. O sinal
 * fica visível mesmo sem barra (valor `null` = "sem histórico").
 */
export function TickCategoria({
  dados,
  maxChars = MAX_CHARS_CATEGORIA,
  x = 0,
  y = 0,
  index = 0,
}: {
  dados: Array<{ rotulo: string; valor: number | null }>;
  maxChars?: number;
  x?: number;
  y?: number;
  index?: number;
}) {
  const item = dados[index];
  if (!item) return null;
  const nome = item.rotulo.length > maxChars ? `${item.rotulo.slice(0, maxChars - 1)}…` : item.rotulo;
  const valor = item.valor;
  return (
    <g transform={`translate(${x},${y})`}>
      <title>{item.rotulo}</title>
      <text x={-8} y={-3} textAnchor="end" fill={CHART_COLORS.textPrimary} fontSize={12} fontWeight={500}>
        {nome}
      </text>
      <text
        x={-8}
        y={12}
        textAnchor="end"
        fontSize={11}
        fill={valor === null ? CHART_COLORS.textMuted : (corDoSinal(valor) ?? CHART_COLORS.textMuted)}
      >
        {valor === null ? "sem histórico" : `${iconeTendencia(valor)} ${formatReaisAbreviadoComSinal(valor)}`}
      </text>
    </g>
  );
}
