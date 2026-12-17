"use client";

/**
 * src/components/rendimento/secoes.tsx — cards de seção da tela 6.10
 * (reserva de emergência, tags e alvos, fora da carteira / pendentes). Só
 * composição de apresentação sobre `RendimentoOutput` já pronto; descrições
 * longas viram resumo curto + `Ajuda` com o texto completo.
 */
import type {
  RendimentoAtivoForaDaCarteira,
  RendimentoOutput,
  RendimentoPeriodo,
} from "@/services/rendimento-service";
import { Ajuda } from "@/components/rendimento/ajuda";
import { BarraResumoBucket } from "@/components/rendimento/celulas";
import {
  BotaoRecolherTudo,
  TabelaRendimentoPorAtivo,
  TabelaTagsEAlvos,
  useAccordionTags,
} from "@/components/rendimento/tabelas";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Cabeçalho de card: título + ícone de ajuda (texto completo) + resumo curto. */
export function CabecalhoCard({
  titulo,
  resumo,
  ajuda,
  acao,
}: {
  titulo: string;
  resumo?: string;
  ajuda?: React.ReactNode;
  acao?: React.ReactNode;
}) {
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">
        {titulo}
        {ajuda && <Ajuda rotulo={titulo}>{ajuda}</Ajuda>}
      </CardTitle>
      {resumo && <CardDescription>{resumo}</CardDescription>}
      {acao}
    </CardHeader>
  );
}

function ResumoDoBucket({ total, escopo }: { total: RendimentoPeriodo; escopo: string }) {
  return (
    <BarraResumoBucket
      escopo={escopo}
      totalCentavos={total.pontoFim.rendimentoCentavos}
      totalPct={total.pontoFim.rendimentoPct}
      periodoCentavos={total.rendimentoCentavos}
      periodoPct={total.rendimentoPct}
    />
  );
}

export function SecaoReservaEmergencia({ dados }: { dados: RendimentoOutput }) {
  const itens = dados.reservaEmergenciaItens;
  return (
    <Card>
      <CabecalhoCard
        titulo="Reserva de emergência"
        resumo="Agregado do bucket e cada ativo marcado como reserva, no período selecionado."
        ajuda="Ativos/posições marcados como reserva de emergência, no período selecionado acima — o resumo abaixo é o agregado do bucket, nunca somado a nenhum outro (fora da carteira, tag/alvo ou pendentes)."
      />
      <CardContent className="flex flex-col gap-4">
        <ResumoDoBucket total={dados.reservaEmergencia} escopo="Reserva de emergência" />
        {itens.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum ativo marcado como reserva de emergência.</p>
        ) : (
          <TabelaRendimentoPorAtivo itens={itens} />
        )}
      </CardContent>
    </Card>
  );
}

export function SecaoTagsEAlvos({ dados }: { dados: RendimentoOutput }) {
  const accordion = useAccordionTags(dados.porTag, dados.porAlvo);
  return (
    <Card>
      <CabecalhoCard
        titulo="Rendimento por tag e por alvo"
        resumo="Rendimento por tag e, dentro de cada uma, por alvo. Clique numa linha para expandir."
        ajuda="Rendimento agrupado por tag da carteira alvo e, dentro de cada tag, o rendimento de cada alvo individualmente. Clique numa linha para expandir os alvos da tag."
        acao={<BotaoRecolherTudo tudoRecolhido={accordion.tudoRecolhido} onClick={accordion.alternarTudo} />}
      />
      <CardContent className="flex flex-col gap-4">
        <ResumoDoBucket total={dados.carteiraAlvoTotal} escopo="Carteira alvo" />
        <TabelaTagsEAlvos porTag={dados.porTag} porAlvo={dados.porAlvo} accordion={accordion} />
      </CardContent>
    </Card>
  );
}

/** "Fora da carteira alvo" / "Pendentes de vínculo" — vazio colapsa numa linha só, sem barra de resumo. */
export function SecaoAtivosFlat({
  titulo,
  resumo,
  ajuda,
  mensagemVazio,
  itens,
  total,
}: {
  titulo: string;
  resumo: string;
  ajuda: string;
  mensagemVazio: string;
  itens: RendimentoAtivoForaDaCarteira[];
  total: RendimentoPeriodo;
}) {
  if (itens.length === 0) {
    return (
      <Card size="sm">
        <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5 font-heading text-sm font-medium">
            {titulo}
            <Ajuda rotulo={titulo}>{ajuda}</Ajuda>
          </span>
          <span className="text-sm text-muted-foreground">{mensagemVazio}</span>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CabecalhoCard titulo={titulo} resumo={resumo} ajuda={ajuda} />
      <CardContent className="flex flex-col gap-4">
        <ResumoDoBucket total={total} escopo={titulo} />
        <TabelaRendimentoPorAtivo itens={itens} />
      </CardContent>
    </Card>
  );
}
