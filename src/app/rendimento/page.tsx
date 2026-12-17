"use client";

/**
 * src/app/rendimento/page.tsx — Análise de Rendimento (tela 6.10,
 * specs/003-dashboard-analise-rendimento/research.md R9).
 *
 * Regras de camada (CLAUDE.md): esta página NUNCA acessa o banco nem
 * reimplementa a fórmula de rendimento — apenas chama
 * `src/app/actions/rendimento.ts` (-> `rendimento-service`) e exibe o
 * resultado. Dinheiro chega em centavos inteiros; formatação só na borda
 * (`formatCentavosParaReais`).
 *
 * Organização (redesenho de UX, só apresentação): barra de período sticky +
 * 3 abas — "Visão geral" (KPIs, evolução, grupos), "Carteira alvo" (tags,
 * accordion tag->alvos, ranking por alvo) e "Reserva, fora e pendentes". As
 * abas usam `keepMounted` para preservar ordenação/accordion ao trocar de
 * aba. Ao trocar o período, o conteúdo anterior permanece com opacidade
 * reduzida (`aria-busy`) em vez de ser substituído por "Carregando…".
 *
 * Cor de status (verde/vermelho) NUNCA é a única pista — sempre há ícone
 * (▲/▼/—) e sinal. FR-010: `null` = "sem histórico", nunca 0. FR-020: o
 * percentual nunca é "rentabilidade" — é ganho sobre o capital investido.
 */
import { useEffect, useState } from "react";

import { dadosRendimento } from "@/app/actions/rendimento";
import type { PeriodoInput, RendimentoOutput } from "@/app/actions/rendimento";
import { Ajuda } from "@/components/rendimento/ajuda";
import { GraficoRankingAlvos } from "@/components/rendimento/grafico-alvos";
import { GraficoEvolucaoRendimento } from "@/components/rendimento/grafico-evolucao";
import { GraficoRendimentoPorGrupo, montarGruposRendimento } from "@/components/rendimento/grafico-grupos";
import { GraficoRendimentoPorTag } from "@/components/rendimento/grafico-tags";
import { KpisRendimento } from "@/components/rendimento/kpis";
import { SeletorPeriodo } from "@/components/rendimento/seletor-periodo";
import {
  CabecalhoCard,
  SecaoAtivosFlat,
  SecaoReservaEmergencia,
  SecaoTagsEAlvos,
} from "@/components/rendimento/secoes";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type FaseCarregamento = "carregando" | "erro" | "pronto";

export default function RendimentoPage() {
  const [fase, setFase] = useState<FaseCarregamento>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [dados, setDados] = useState<RendimentoOutput | null>(null);
  const [periodoSelecionado, setPeriodoSelecionado] = useState<PeriodoInput>({ tipo: "3M" });

  useEffect(() => {
    let cancelado = false;
    setFase("carregando");
    (async () => {
      const resp = await dadosRendimento(periodoSelecionado);
      if (cancelado) return;
      if (!resp.ok) {
        setErro(resp.erro);
        setFase("erro");
        return;
      }
      setDados(resp.data);
      setFase("pronto");
    })();
    return () => {
      cancelado = true;
    };
  }, [periodoSelecionado]);

  const carregando = fase === "carregando";

  return (
    <div className="flex flex-col gap-4">
      <Cabecalho />

      <SeletorPeriodo
        periodoSelecionado={periodoSelecionado}
        onChange={setPeriodoSelecionado}
        periodo={dados?.periodo ?? null}
        periodosDisponiveis={dados?.periodosDisponiveis ?? []}
        quantidadeSessoes={dados && !dados.vazio ? dados.serie.length : null}
        carregando={carregando && dados !== null}
      />

      {carregando && !dados && <p className="text-sm text-muted-foreground">Carregando rendimento…</p>}

      {fase === "erro" && (
        <Card>
          <CardHeader>
            <CardTitle>Não foi possível carregar o rendimento</CardTitle>
            <CardDescription>{erro}</CardDescription>
          </CardHeader>
        </Card>
      )}

      {dados && fase !== "erro" && (
        <div
          aria-busy={carregando}
          className={cn("transition-opacity", carregando && "pointer-events-none opacity-60")}
        >
          <Conteudo dados={dados} />
        </div>
      )}
    </div>
  );
}

function Conteudo({ dados }: { dados: RendimentoOutput }) {
  if (dados.vazio) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rendimento consolidado</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            titulo="Nenhum import confirmado ainda"
            descricao="Importe os CSVs do mês para começar a acompanhar o rendimento da carteira."
            acao={{ rotulo: "Ir para Import", href: "/import" }}
          />
        </CardContent>
      </Card>
    );
  }

  const temTagOuAlvo = dados.porTag.length > 0 || dados.porAlvo.length > 0;

  return (
    <Tabs defaultValue="visao-geral">
      <TabsList>
        <TabsTrigger value="visao-geral">Visão geral</TabsTrigger>
        <TabsTrigger value="carteira-alvo">Carteira alvo</TabsTrigger>
        <TabsTrigger value="outros">Reserva, fora e pendentes</TabsTrigger>
      </TabsList>

      <TabsContent value="visao-geral" keepMounted className="flex flex-col gap-4 pt-4">
        <KpisRendimento
          consolidado={dados.consolidado}
          mesInicioId={dados.periodo.sessaoInicioId}
          mesFimId={dados.periodo.sessaoFimId}
          periodosDisponiveis={dados.periodosDisponiveis}
        />
        {dados.semPeriodoAnteriorParaComparacao && (
          <p className="text-xs text-muted-foreground">
            Nota: ainda não há período anterior para comparação — os dois números acima
            coincidem porque ambos vêm da única sessão de import disponível (o rendimento
            acumulado desde o início e o rendimento &ldquo;no período selecionado&rdquo; são, neste caso,
            o mesmo cálculo).
          </p>
        )}
        <CardEvolucao dados={dados} />
        <Card>
          <CabecalhoCard
            titulo="Rendimento por grupo"
            resumo="Rendimento no período de cada grupo do patrimônio."
            ajuda="Cada barra é o rendimento no período do próprio grupo (reserva de emergência, carteira alvo, fora da carteira e pendentes de vínculo). Os grupos não são somados entre si; o total do patrimônio está nos indicadores no topo."
          />
          <CardContent>
            <GraficoRendimentoPorGrupo
              grupos={montarGruposRendimento(dados)}
            />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="carteira-alvo" keepMounted className="flex flex-col gap-4 pt-4">
        {temTagOuAlvo ? (
          <>
            {dados.porTag.length > 0 && (
              <Card>
                <CabecalhoCard
                  titulo="Rendimento por tag"
                  resumo="Acumulado e no período, lado a lado, para cada tag."
                  ajuda="Barras agrupadas por tag da carteira alvo: a azul é o rendimento acumulado até a sessão final; a laranja, o rendimento apenas no período selecionado. O sinal está no valor (eixo e dica), não na cor."
                />
                <CardContent>
                  <GraficoRendimentoPorTag porTag={dados.porTag} />
                </CardContent>
              </Card>
            )}
            <SecaoTagsEAlvos dados={dados} />
            {dados.porAlvo.length > 0 && (
              <Card>
                <CabecalhoCard
                  titulo="Ranking por alvo"
                  resumo="Rendimento no período de cada alvo, do maior ganho à maior perda."
                  ajuda="Leitura do que aconteceu no período selecionado, em R$, ordenada do maior ganho para a maior perda. Por padrão mostra os 5 maiores ganhos e as 5 piores variações; use “Ver todos” para listar todos os alvos."
                />
                <CardContent>
                  <GraficoRankingAlvos porAlvo={dados.porAlvo} />
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma tag ou alvo com dado disponível neste período.</p>
        )}
      </TabsContent>

      <TabsContent value="outros" keepMounted className="flex flex-col gap-4 pt-4">
        <SecaoReservaEmergencia dados={dados} />
        <SecaoAtivosFlat
          titulo="Ativos fora da carteira alvo"
          resumo="Cada ativo fora da carteira alvo, individualmente."
          ajuda="Rendimento de cada ativo marcado como fora da carteira alvo, individualmente — o total acima resume o bucket, mas nenhum ativo é somado ao rendimento de um alvo/tag. Ordenado por rendimento em R$, maior ganho primeiro."
          mensagemVazio="Nenhum ativo fora da carteira alvo."
          itens={dados.foraDaCarteira}
          total={dados.foraDaCarteiraTotal}
        />
        <SecaoAtivosFlat
          titulo="Pendentes de vínculo"
          resumo="Ativos ainda sem vínculo a um alvo da carteira."
          ajuda="Ativos ainda sem vínculo a um alvo da carteira — não fora da carteira nem reserva de emergência. O total acima resume o bucket, mas nenhum ativo é somado ao rendimento de nenhum alvo ou tag; entram apenas no consolidado do patrimônio total."
          mensagemVazio="Nenhum ativo pendente de vínculo."
          itens={dados.pendentes}
          total={dados.pendentesTotal}
        />
      </TabsContent>
    </Tabs>
  );
}

/**
 * Gráfico A. Sem gráfico com menos de 2 pontos — um único ponto não forma
 * evolução (o KPI/nota cobre esse caso).
 */
function CardEvolucao({ dados }: { dados: RendimentoOutput }) {
  if (dados.serie.length < 2) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Evolução do rendimento</CardTitle>
          <CardDescription>
            É preciso pelo menos duas sessões vigentes no período selecionado para
            desenhar a evolução — escolha um período mais amplo.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          Evolução do rendimento
          <Ajuda rotulo="Evolução do rendimento">
            Valor investido, valor atual e rendimento em cada sessão de import vigente do período
            selecionado. Passe o mouse (ou toque) sobre um ponto para ver os valores exatos.
          </Ajuda>
        </CardTitle>
        <CardDescription>Valor atual × valor investido por sessão, e rendimento acumulado em cada uma.</CardDescription>
      </CardHeader>
      <CardContent>
        <GraficoEvolucaoRendimento serie={dados.serie} />
      </CardContent>
    </Card>
  );
}

function Cabecalho() {
  return (
    <div>
      <h1 className="text-2xl font-heading font-semibold tracking-tight">Análise de rendimento</h1>
      <p className="text-sm text-muted-foreground">
        Quanto o patrimônio variou em R$ e em ganho sobre o capital investido, num período
        escolhido.
      </p>
    </div>
  );
}
