/**
 * src/components/rendimento/kpis.tsx — KPIs da "Visão geral" (tela 6.10).
 * Tudo vem de `dados.consolidado` (já pronto); aqui só formata. Pill de
 * tendência destacada só nestes cards.
 */
import type { PeriodoDisponivel, RendimentoPeriodo } from "@/services/rendimento-service";
import { Ajuda } from "@/components/rendimento/ajuda";
import { BadgeTendencia, CelulaValor, SemHistorico } from "@/components/rendimento/celulas";
import { formatCentavosParaReais, formatMesCurto } from "@/components/rendimento/formatadores";

function Kpi({
  titulo,
  subtitulo,
  ajuda,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  ajuda?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="kpi" className="relative flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <span className="tracking-wide uppercase">{titulo}</span>
        {ajuda && <Ajuda rotulo={titulo} ancora="container">{ajuda}</Ajuda>}
      </div>
      {subtitulo && <span className="text-xs text-muted-foreground">{subtitulo}</span>}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">{children}</div>
    </div>
  );
}

export function KpisRendimento({
  consolidado,
  mesInicioId,
  mesFimId,
  periodosDisponiveis,
}: {
  consolidado: RendimentoPeriodo;
  mesInicioId: string | null;
  mesFimId: string | null;
  periodosDisponiveis: PeriodoDisponivel[];
}) {
  const mesDe = (id: string | null) => {
    const m = id ? periodosDisponiveis.find((p) => p.sessaoImportId === id)?.mesReferencia : undefined;
    return m ? formatMesCurto(m) : null;
  };
  const mesInicio = mesDe(mesInicioId);
  const mesFim = mesDe(mesFimId);
  const { pontoFim } = consolidado;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi titulo="Patrimônio atual" subtitulo={mesFim ? `em ${mesFim}` : undefined}>
        <span className="text-2xl font-semibold tabular-nums">{formatCentavosParaReais(pontoFim.valorAtualCentavos)}</span>
      </Kpi>

      <Kpi titulo="Valor investido" subtitulo={mesFim ? `em ${mesFim}` : undefined}>
        {pontoFim.valorInvestidoCentavos === null ? (
          <SemHistorico />
        ) : (
          <span className="text-2xl font-semibold tabular-nums">
            {formatCentavosParaReais(pontoFim.valorInvestidoCentavos)}
          </span>
        )}
      </Kpi>

      <Kpi
        titulo="Rendimento acumulado"
        subtitulo={mesFim ? `até ${mesFim}` : undefined}
        ajuda={
          <>
            O <strong>acumulado</strong> é o rendimento total do patrimônio desde o capital investido, medido na
            sessão final. O rendimento <strong>no período</strong> é só a variação entre a sessão de início e a de
            fim do intervalo escolhido — por isso os dois números diferem (e coincidem quando há uma única
            sessão).
          </>
        }
      >
        {pontoFim.rendimentoCentavos === null ? (
          <SemHistorico />
        ) : (
          <>
            <CelulaValor centavos={pontoFim.rendimentoCentavos} className="text-2xl font-semibold" />
            {pontoFim.rendimentoPct !== null && <BadgeTendencia pct={pontoFim.rendimentoPct} />}
          </>
        )}
      </Kpi>

      <Kpi
        titulo="Rendimento no período"
        subtitulo={mesInicio && mesFim ? `${mesInicio} → ${mesFim}` : undefined}
        ajuda={
          <>
            Variação do rendimento entre a primeira e a última sessão do período selecionado. O percentual é o
            ganho sobre o capital investido no início do período (razão simples, não ponderada por tempo).
          </>
        }
      >
        {consolidado.rendimentoCentavos === null ? (
          <SemHistorico />
        ) : (
          <>
            <CelulaValor centavos={consolidado.rendimentoCentavos} className="text-2xl font-semibold" />
            {consolidado.rendimentoPct !== null && <BadgeTendencia pct={consolidado.rendimentoPct} />}
          </>
        )}
      </Kpi>
    </div>
  );
}
