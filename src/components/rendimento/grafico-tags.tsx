"use client";

/**
 * src/components/rendimento/grafico-tags.tsx — gráfico D da tela 6.10:
 * barras agrupadas por tag, rendimento acumulado (`pontoFim.rendimentoCentavos`)
 * × no período (`rendimentoCentavos`). Duas séries categóricas (azul/laranja)
 * com legenda — o sinal fica no eixo/valor, não na cor. Valores prontos do
 * serviço; nada é calculado aqui.
 */
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import { corDoSinal } from "@/components/rendimento/celulas";
import { CaixaTooltip, ContainerGrafico, MARGEM, TICK_PROPS } from "@/components/rendimento/grafico-base";
import {
  formatCentavosParaReais,
  formatPercentual,
  formatReaisAbreviado,
  formatReaisAbreviadoComSinal,
  iconeTendencia,
} from "@/components/rendimento/formatadores";
import type { RendimentoPorTag } from "@/services/rendimento-service";

interface Grupo {
  tag: string;
  acumulado: number | null;
  acumuladoPct: number | null;
  periodo: number | null;
  periodoPct: number | null;
}

function Linha({ rotulo, valor, pct }: { rotulo: string; valor: number | null; pct: number | null }) {
  return (
    <span>
      {rotulo}:{" "}
      {valor === null ? (
        "sem histórico suficiente"
      ) : (
        <>
          {iconeTendencia(valor)} {formatCentavosParaReais(valor)}
          {pct !== null && ` (${formatPercentual(pct)})`}
        </>
      )}
    </span>
  );
}

interface PropsRotulo {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: number | string | null;
}

/** Rótulo "▲ +R$ 1,4 mil" à direita do fim da barra positiva e à esquerda da negativa (largura pode vir negativa do Recharts). */
function RotuloValor({ x, y, width, height, value }: PropsRotulo) {
  if (value === null || value === undefined || typeof value === "string") return null;
  const px = Number(x ?? 0);
  const py = Number(y ?? 0);
  const w = Number(width ?? 0);
  const h = Number(height ?? 0);
  const negativo = value < 0;
  const fim = negativo ? Math.min(px, px + w) : Math.max(px, px + w);
  return (
    <text
      x={negativo ? fim - 6 : fim + 6}
      y={py + h / 2}
      dominantBaseline="central"
      textAnchor={negativo ? "end" : "start"}
      fontSize={11}
      fontWeight={600}
      fill={corDoSinal(value) ?? CHART_COLORS.textMuted}
    >
      {iconeTendencia(value)} {formatReaisAbreviadoComSinal(value)}
    </text>
  );
}

function TooltipTag({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload: Grupo }> }) {
  const g = payload?.[0]?.payload;
  if (!active || !g) return null;
  return (
    <CaixaTooltip titulo={`Tag: ${g.tag}`}>
      <Linha rotulo="Acumulado" valor={g.acumulado} pct={g.acumuladoPct} />
      <Linha rotulo="No período" valor={g.periodo} pct={g.periodoPct} />
    </CaixaTooltip>
  );
}

export function GraficoRendimentoPorTag({ porTag }: { porTag: RendimentoPorTag[] }) {
  if (porTag.length === 0) return null;
  const dados: Grupo[] = porTag.map((t) => ({
    tag: t.tag,
    acumulado: t.rendimento.pontoFim.rendimentoCentavos,
    acumuladoPct: t.rendimento.pontoFim.rendimentoPct,
    periodo: t.rendimento.rendimentoCentavos,
    periodoPct: t.rendimento.rendimentoPct,
  }));

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">Rendimento por tag: acumulado × no período</figcaption>
      <ContainerGrafico
        altura={Math.max(240, dados.length * 84 + 80)}
        descricao="Gráfico de barras agrupadas: rendimento acumulado e rendimento no período de cada tag da carteira alvo."
      >
        <BarChart data={dados} layout="vertical" barGap={4} barCategoryGap="22%" margin={{ ...MARGEM, left: 8, bottom: 20 }}>
          <CartesianGrid stroke={CHART_COLORS.gridline} strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            stroke={CHART_COLORS.textMuted}
            tick={TICK_PROPS}
            tickLine={false}
            axisLine={false}
            // folga só visual para caber o rótulo ao lado da barra mais longa
            domain={[(min: number) => Math.min(0, min) * 1.5, (max: number) => Math.max(0, max) * 1.5]}
            tickFormatter={(v: number) => formatReaisAbreviado(v)}
          />
          <YAxis
            type="category"
            dataKey="tag"
            stroke={CHART_COLORS.textMuted}
            tick={TICK_PROPS}
            tickLine={false}
            axisLine={false}
            interval={0}
            width={96}
          />
          <Tooltip
            cursor={{ fill: CHART_COLORS.gridline, opacity: 0.4 }}
            content={(p) => <TooltipTag {...(p as unknown as Parameters<typeof TooltipTag>[0])} />}
          />
          <Legend formatter={(value) => <span style={{ color: CHART_COLORS.textSecondary }}>{value}</span>} />
          <ReferenceLine x={0} stroke={CHART_COLORS.baseline} />
          <Bar dataKey="acumulado" name="Acumulado" fill={CHART_COLORS.series1Blue} maxBarSize={22} isAnimationActive={false}>
            <LabelList dataKey="acumulado" content={(p) => <RotuloValor {...(p as PropsRotulo)} />} />
          </Bar>
          <Bar dataKey="periodo" name="No período" fill={CHART_COLORS.series2Orange} maxBarSize={22} isAnimationActive={false}>
            <LabelList dataKey="periodo" content={(p) => <RotuloValor {...(p as PropsRotulo)} />} />
          </Bar>
        </BarChart>
      </ContainerGrafico>
    </figure>
  );
}
