"use client";

/**
 * src/components/rendimento/grafico-alvos.tsx — gráfico C da tela 6.10:
 * ranking de rendimento no período por alvo (barras horizontais divergentes
 * em torno de zero). Ordenar/fatiar é só exibição; mostra os N maiores
 * ganhos e as N piores variações, com toggle "ver todos". Sem linguagem de
 * recomendação — é uma leitura do que aconteceu no período.
 */
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { CHART_COLORS } from "@/components/charts/chart-colors";
import { Button } from "@/components/ui/button";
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
import type { RendimentoPorAlvo } from "@/services/rendimento-service";

const TOP_N = 5;

export interface Barra {
  rotulo: string;
  valor: number | null;
  pct: number | null;
  tag: string | null;
}

function TooltipAlvo({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload: Barra }> }) {
  const b = payload?.[0]?.payload;
  if (!active || !b) return null;
  return (
    <CaixaTooltip titulo={b.rotulo}>
      {b.tag && <span>Tag: {b.tag}</span>}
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

/**
 * Seleção para exibição (sem cálculo de regra): ordena por rendimento desc,
 * mostra os TOP_N maiores e TOP_N piores (ou todos). Alvos sem histórico
 * (`null`) só aparecem em "ver todos"; `semHistoricoOmitidos` conta os omitidos.
 */
export function selecionarBarrasAlvos(
  porAlvo: RendimentoPorAlvo[],
  verTodos: boolean,
): { dados: Barra[]; total: number; semHistoricoOmitidos: number } {
  const todos: Barra[] = porAlvo.map((a) => ({
    rotulo: a.nomeAlvo,
    valor: a.rendimento.rendimentoCentavos,
    pct: a.rendimento.rendimentoPct,
    tag: a.tag,
  }));
  const comValor = todos.filter((b) => b.valor !== null).sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0));
  const semValor = todos.filter((b) => b.valor === null);
  const cabe = comValor.length <= TOP_N * 2;
  const base = verTodos || cabe ? comValor : [...comValor.slice(0, TOP_N), ...comValor.slice(-TOP_N)];
  return {
    dados: verTodos ? [...base, ...semValor] : base,
    total: todos.length,
    semHistoricoOmitidos: verTodos ? 0 : semValor.length,
  };
}

export function GraficoRankingAlvos({ porAlvo }: { porAlvo: RendimentoPorAlvo[] }) {
  const [verTodos, setVerTodos] = useState(false);

  const { dados, total, semHistoricoOmitidos } = useMemo(
    () => selecionarBarrasAlvos(porAlvo, verTodos),
    [porAlvo, verTodos],
  );

  if (porAlvo.length === 0) return null;
  const podeAlternar = total > TOP_N * 2;

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-medium">
          Rendimento no período por alvo{!verTodos && podeAlternar ? ` — ${TOP_N} maiores ganhos e ${TOP_N} piores` : ""}
        </figcaption>
        {podeAlternar && (
          <Button variant="outline" size="sm" aria-pressed={verTodos} onClick={() => setVerTodos((v) => !v)}>
            {verTodos ? "Ver só extremos" : `Ver todos (${total})`}
          </Button>
        )}
      </div>
      <ContainerGrafico
        altura={dados.length * 44 + 40}
        descricao="Gráfico de barras horizontais: rendimento no período de cada alvo, ordenado do maior ganho para a maior perda, em torno de zero."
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
            content={(p) => <TooltipAlvo {...(p as unknown as Parameters<typeof TooltipAlvo>[0])} />}
          />
          <ReferenceLine x={0} stroke={CHART_COLORS.baseline} />
          <Bar dataKey="valor" name="Rendimento no período" maxBarSize={18} isAnimationActive={false}>
            {dados.map((d, i) => (
              <Cell
                key={`${d.rotulo}-${i}`}
                fill={d.valor !== null && d.valor < 0 ? CHART_COLORS.statusCritical : CHART_COLORS.statusGood}
              />
            ))}
          </Bar>
        </BarChart>
      </ContainerGrafico>
      {semHistoricoOmitidos > 0 && (
        <p className="text-xs text-muted-foreground">
          {semHistoricoOmitidos} {semHistoricoOmitidos === 1 ? "alvo sem histórico" : "alvos sem histórico"} no período
          {" "}(não exibido{semHistoricoOmitidos === 1 ? "" : "s"}).
        </p>
      )}
    </figure>
  );
}
