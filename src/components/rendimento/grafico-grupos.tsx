"use client";

/**
 * src/components/rendimento/grafico-grupos.tsx — gráfico B da tela 6.10:
 * rendimento no período por grupo (reserva, carteira alvo, fora da carteira,
 * pendentes). Cada barra vem do `.rendimentoCentavos` do total do próprio
 * grupo (nada é somado aqui; o consolidado vem de `dados.consolidado`).
 * Grupo com `null` aparece como "sem histórico" (FR-010).
 */
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import {
  CaixaTooltip,
  ContainerGrafico,
  LARGURA_EIXO_CATEGORIA,
  MARGEM,
  MAX_CHARS_CATEGORIA,
  TICK_PROPS,
  TickCategoria,
} from "@/components/rendimento/grafico-base";
import {
  formatCentavosParaReais,
  formatPercentual,
  formatReaisAbreviado,
  iconeTendencia,
} from "@/components/rendimento/formatadores";
import type { RendimentoPeriodo } from "@/services/rendimento-service";

export interface GrupoRendimento {
  rotulo: string;
  periodo: RendimentoPeriodo;
}

interface Barra {
  rotulo: string;
  valor: number | null;
  pct: number | null;
}

function TooltipGrupo({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload: Barra }> }) {
  const b = payload?.[0]?.payload;
  if (!active || !b) return null;
  return (
    <CaixaTooltip titulo={b.rotulo}>
      <span>
        Rendimento no período:{" "}
        {b.valor === null ? (
          "sem histórico suficiente"
        ) : (
          <>
            {iconeTendencia(b.valor)} {formatCentavosParaReais(b.valor)}
            {b.pct !== null && ` (${formatPercentual(b.pct)})`}
          </>
        )}
      </span>
    </CaixaTooltip>
  );
}

/** Monta os 4 grupos na ordem de exibição, a partir dos totais prontos do serviço (nada é somado). */
export function montarGruposRendimento(totais: {
  reservaEmergencia: RendimentoPeriodo;
  carteiraAlvoTotal: RendimentoPeriodo;
  foraDaCarteiraTotal: RendimentoPeriodo;
  pendentesTotal: RendimentoPeriodo;
}): GrupoRendimento[] {
  return [
    { rotulo: "Reserva de emergência", periodo: totais.reservaEmergencia },
    { rotulo: "Carteira alvo", periodo: totais.carteiraAlvoTotal },
    { rotulo: "Fora da carteira", periodo: totais.foraDaCarteiraTotal },
    { rotulo: "Pendentes de vínculo", periodo: totais.pendentesTotal },
  ];
}

export function GraficoRendimentoPorGrupo({ grupos }: { grupos: GrupoRendimento[] }) {
  const dados: Barra[] = grupos.map((g) => ({
    rotulo: g.rotulo,
    valor: g.periodo.rendimentoCentavos,
    pct: g.periodo.rendimentoPct,
  }));

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">Rendimento no período por grupo</figcaption>
      <ContainerGrafico
        altura={dados.length * 52 + 40}
        descricao="Gráfico de barras horizontais: rendimento no período de cada grupo (reserva de emergência, carteira alvo, fora da carteira e pendentes), verde para ganho e vermelho para perda."
      >
        <BarChart data={dados} layout="vertical" margin={{ ...MARGEM, left: 16 }}>
          <CartesianGrid stroke={CHART_COLORS.gridline} strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            stroke={CHART_COLORS.textMuted}
            tick={TICK_PROPS}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatReaisAbreviado(v)}
          />
          <YAxis
            type="category"
            dataKey="rotulo"
            width={LARGURA_EIXO_CATEGORIA}
            tickLine={false}
            axisLine={false}
            interval={0}
            tick={<TickCategoria dados={dados} maxChars={MAX_CHARS_CATEGORIA} />}
          />
          <Tooltip
            cursor={{ fill: CHART_COLORS.gridline, opacity: 0.4 }}
            content={(p) => <TooltipGrupo {...(p as unknown as Parameters<typeof TooltipGrupo>[0])} />}
          />
          <ReferenceLine x={0} stroke={CHART_COLORS.baseline} />
          <Bar dataKey="valor" name="Rendimento no período" maxBarSize={22} isAnimationActive={false}>
            {dados.map((d) => (
              <Cell
                key={d.rotulo}
                fill={d.valor !== null && d.valor < 0 ? CHART_COLORS.statusCritical : CHART_COLORS.statusGood}
              />
            ))}
          </Bar>
        </BarChart>
      </ContainerGrafico>
    </figure>
  );
}
