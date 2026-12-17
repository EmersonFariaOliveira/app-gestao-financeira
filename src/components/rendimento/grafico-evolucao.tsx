"use client";

/**
 * src/components/rendimento/grafico-evolucao.tsx — gráfico A da tela 6.10:
 * "Evolução patrimonial" (valor atual × valor investido, eixo Y ajustado aos
 * dados, rendimento como faixa entre as curvas e no tooltip) + barras
 * "Rendimento acumulado por sessão" (`serie[].rendimentoCentavos`, dado
 * pronto — sem delta calculado aqui).
 *
 * Um ponto por sessão VIGENTE já montado por `montarSerieRendimento`; `null`
 * em investido/rendimento (FR-010) vira gap (`connectNulls={false}`) / barra
 * ausente, nunca 0. FR-020: sempre "rendimento", nunca "rentabilidade".
 */
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import { corDoSinal } from "@/components/rendimento/celulas";
import {
  CaixaTooltip,
  ContainerGrafico,
  dominioAjustado,
  MARGEM,
  TICK_PROPS,
} from "@/components/rendimento/grafico-base";
import {
  formatCentavosParaReais,
  formatMesCurto,
  formatPercentual,
  formatReaisAbreviado,
  formatReaisAbreviadoComSinal,
  iconeTendencia,
} from "@/components/rendimento/formatadores";
import type { SerieRendimento } from "@/services/rendimento-service";

interface PontoGrafico {
  mes: string;
  valorInvestidoCentavos: number | null;
  valorAtualCentavos: number;
  rendimentoCentavos: number | null;
  rendimentoPct: number | null;
  /** Faixa entre as duas curvas (formato de dado do Recharts para área de intervalo). */
  faixa: [number, number] | null;
}

const SEM_HISTORICO = "sem histórico suficiente";

function RendimentoTexto({ ponto }: { ponto: Pick<PontoGrafico, "rendimentoCentavos" | "rendimentoPct"> }) {
  if (ponto.rendimentoCentavos === null) return <>{SEM_HISTORICO}</>;
  return (
    <>
      {iconeTendencia(ponto.rendimentoCentavos)} {formatCentavosParaReais(ponto.rendimentoCentavos)}
      {ponto.rendimentoPct !== null && ` (${formatPercentual(ponto.rendimentoPct)})`}
    </>
  );
}

function TooltipEvolucao({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload: PontoGrafico }>;
}) {
  const ponto = payload?.[0]?.payload;
  if (!active || !ponto) return null;
  return (
    <CaixaTooltip titulo={`Mês: ${ponto.mes}`}>
      <span>Valor atual: {formatCentavosParaReais(ponto.valorAtualCentavos)}</span>
      <span>
        Valor investido:{" "}
        {ponto.valorInvestidoCentavos === null ? SEM_HISTORICO : formatCentavosParaReais(ponto.valorInvestidoCentavos)}
      </span>
      <span>
        Rendimento: <RendimentoTexto ponto={ponto} />
      </span>
    </CaixaTooltip>
  );
}

function TooltipBarras({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload: PontoGrafico }>;
}) {
  const ponto = payload?.[0]?.payload;
  if (!active || !ponto) return null;
  return (
    <CaixaTooltip titulo={`Mês: ${ponto.mes}`}>
      <span>
        Rendimento acumulado: <RendimentoTexto ponto={ponto} />
      </span>
    </CaixaTooltip>
  );
}

/** Tick do eixo X das barras: mês + valor com ícone/sinal (sinal visível mesmo sem a cor). */
function TickMesComValor({
  dados,
  x = 0,
  y = 0,
  index = 0,
}: {
  dados: PontoGrafico[];
  x?: number;
  y?: number;
  index?: number;
}) {
  const p = dados[index];
  if (!p) return null;
  const v = p.rendimentoCentavos;
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={14} textAnchor="middle" fontSize={12} fill={CHART_COLORS.textMuted}>
        {p.mes}
      </text>
      <text
        x={0}
        y={29}
        textAnchor="middle"
        fontSize={11}
        fill={v === null ? CHART_COLORS.textMuted : (corDoSinal(v) ?? CHART_COLORS.textMuted)}
      >
        {v === null ? "s/ hist." : `${iconeTendencia(v)} ${formatReaisAbreviadoComSinal(v)}`}
      </text>
    </g>
  );
}

export function GraficoEvolucaoRendimento({ serie }: { serie: SerieRendimento }) {
  const dados: PontoGrafico[] = serie.map((p) => ({
    mes: formatMesCurto(p.mesReferencia),
    valorInvestidoCentavos: p.valorInvestidoCentavos,
    valorAtualCentavos: p.valorAtualCentavos,
    rendimentoCentavos: p.rendimentoCentavos,
    rendimentoPct: p.rendimentoPct,
    faixa:
      p.valorInvestidoCentavos === null
        ? null
        : [
            Math.min(p.valorInvestidoCentavos, p.valorAtualCentavos),
            Math.max(p.valorInvestidoCentavos, p.valorAtualCentavos),
          ],
  }));
  const semHistorico = dados.filter((d) => d.rendimentoCentavos === null).map((d) => d.mes);

  return (
    <div className="flex flex-col gap-6">
      <figure className="flex flex-col gap-2">
        <figcaption className="text-sm font-medium">Evolução patrimonial</figcaption>
        <ContainerGrafico
          altura={320}
          descricao="Gráfico de linhas: valor atual e valor investido por sessão de import, com a faixa de rendimento entre as duas curvas."
        >
          <ComposedChart data={dados} margin={MARGEM}>
            <CartesianGrid stroke={CHART_COLORS.gridline} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="mes" stroke={CHART_COLORS.textMuted} tick={TICK_PROPS} tickLine={false} />
            <YAxis
              stroke={CHART_COLORS.textMuted}
              tick={TICK_PROPS}
              tickLine={false}
              axisLine={false}
              width={88}
              domain={dominioAjustado}
              tickFormatter={(v: number) => formatReaisAbreviado(v)}
            />
            <Tooltip content={(p) => <TooltipEvolucao {...(p as unknown as Parameters<typeof TooltipEvolucao>[0])} />} />
            <Legend formatter={(value) => <span style={{ color: CHART_COLORS.textSecondary }}>{value}</span>} />
            <Area
              type="monotone"
              dataKey="faixa"
              name="Rendimento (faixa)"
              legendType="none"
              stroke="none"
              fill={CHART_COLORS.baseline}
              fillOpacity={0.2}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="valorAtualCentavos"
              name="Valor atual"
              stroke={CHART_COLORS.series2Orange}
              strokeWidth={2}
              dot={{ r: 4, fill: CHART_COLORS.series2Orange, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="valorInvestidoCentavos"
              name="Valor investido"
              stroke={CHART_COLORS.series1Blue}
              strokeWidth={2}
              dot={{ r: 4, fill: CHART_COLORS.series1Blue, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              connectNulls={false}
            />
          </ComposedChart>
        </ContainerGrafico>
        <p className="text-xs text-muted-foreground">
          A faixa cinza entre as curvas é o rendimento em cada sessão (valor atual − valor investido); passe o mouse
          para ver os valores exatos. O eixo vertical não começa em zero.
        </p>
      </figure>

      <figure className="flex flex-col gap-2">
        <figcaption className="text-sm font-medium">Rendimento acumulado por sessão</figcaption>
        <ContainerGrafico
          altura={220}
          descricao="Gráfico de barras: rendimento acumulado em cada sessão de import; verde para ganho, vermelho para perda."
        >
          <BarChart data={dados} margin={{ ...MARGEM, bottom: 24 }}>
            <CartesianGrid stroke={CHART_COLORS.gridline} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="mes"
              stroke={CHART_COLORS.textMuted}
              tickLine={false}
              height={44}
              interval="preserveStartEnd"
              tick={<TickMesComValor dados={dados} />}
            />
            <YAxis
              stroke={CHART_COLORS.textMuted}
              tick={TICK_PROPS}
              tickLine={false}
              axisLine={false}
              width={88}
              tickFormatter={(v: number) => formatReaisAbreviado(v)}
            />
            <Tooltip
              cursor={{ fill: CHART_COLORS.gridline, opacity: 0.4 }}
              content={(p) => <TooltipBarras {...(p as unknown as Parameters<typeof TooltipBarras>[0])} />}
            />
            <ReferenceLine y={0} stroke={CHART_COLORS.baseline} />
            <Bar dataKey="rendimentoCentavos" name="Rendimento acumulado" maxBarSize={48} isAnimationActive={false}>
              {dados.map((d) => (
                <Cell
                  key={d.mes}
                  fill={d.rendimentoCentavos !== null && d.rendimentoCentavos < 0 ? CHART_COLORS.statusCritical : CHART_COLORS.statusGood}
                />
              ))}
            </Bar>
          </BarChart>
        </ContainerGrafico>
        {semHistorico.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Sem barra = sem histórico suficiente nessa sessão ({semHistorico.join(", ")}).
          </p>
        )}
      </figure>
    </div>
  );
}
