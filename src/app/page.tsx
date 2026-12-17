"use client";

/**
 * src/app/page.tsx — Dashboard (tela 6.1, docs/app-gestao-aportes.md seção
 * 6.1: "a visão de 10 segundos: como estou vs. onde deveria estar").
 *
 * Regras de camada (CLAUDE.md): esta página NUNCA acessa o banco nem
 * reimplementa consolidação/percentuais/desvio — ela apenas chama
 * `src/app/actions/dashboard.ts` (que delega a
 * `src/services/dashboard-service.ts`) e exibe o resultado. Toda formatação
 * monetária usa `formatCentavosParaReais`/`formatBps` (src/core/money) na
 * borda de exibição; os valores trafegam em centavos/bps inteiros em todo o
 * restante do fluxo.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, Calculator, TrendingUp, Upload } from "lucide-react";

import { carregarPainel, dadosDashboard } from "@/app/actions/dashboard";
import { AtencaoAgora } from "@/components/painel/atencao-agora";
import { AvisosConsistencia } from "@/components/painel/avisos-consistencia";
import { ChecklistMensal } from "@/components/painel/checklist-mensal";
import { Ajuda, TEXTO_AJUDA } from "@/components/ui/ajuda";
import { AlocacaoAtualVsAlvo } from "@/components/dashboard/alocacao-atual-vs-alvo";
import { AlocacaoPorTag } from "@/components/dashboard/alocacao-por-tag";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCentavosParaReais } from "@/core/money";
import { useSortableRows } from "@/hooks/use-sortable-rows";
import type { DadosDashboardOutput } from "@/services/dashboard-service";
import type { PainelOutput } from "@/services/painel-service";

type FaseCarregamento = "carregando" | "erro" | "pronto";

/** `Date` (já resolvido pela action) -> "DD/MM/AAAA" para "posições de DD/MM/AAAA". */
function formatarData(data: Date): string {
  const d = new Date(data);
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  return `${dia}/${mes}/${d.getFullYear()}`;
}

export default function DashboardPage() {
  const [fase, setFase] = useState<FaseCarregamento>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [dados, setDados] = useState<DadosDashboardOutput | null>(null);
  const [painel, setPainel] = useState<PainelOutput | null>(null);
  const [filtroAlvoId, setFiltroAlvoId] = useState<string | null>(null);

  // Hooks chamados incondicionalmente (regra dos hooks), com fallback `[]`
  // antes de `dados` carregar / quando `dados.vazio` (DashboardVazio não tem
  // `foraDaCarteira`/`pendentes` — só o estado com dados, ver
  // src/services/dashboard-service.ts).
  const foraDaCarteiraOrdenados = useSortableRows(
    dados && !dados.vazio ? dados.foraDaCarteira : [],
    {
      chaveExport: (a) => a.chaveExport,
      valorCentavos: (a) => a.valorCentavos,
    },
  );
  const pendentesOrdenados = useSortableRows(dados && !dados.vazio ? dados.pendentes : [], {
    chaveExport: (a) => a.chaveExport,
    valorCentavos: (a) => a.valorCentavos,
  });
  const reservaEmergenciaOrdenados = useSortableRows(
    dados && !dados.vazio ? dados.reservaEmergencia : [],
    {
      chaveExport: (a) => a.chaveExport,
      valorCentavos: (a) => a.valorCentavos,
    },
  );

  useEffect(() => {
    let cancelado = false;
    (async () => {
      // Uma única leitura: o painel já carrega o `dashboard`. Só se o painel
      // falhar caímos para `dadosDashboard()` para não perder a tela.
      const respPainel = await carregarPainel();
      if (cancelado) return;
      let resp: Awaited<ReturnType<typeof dadosDashboard>>;
      if (respPainel.ok) {
        setPainel(respPainel.data);
        resp = { ok: true, data: respPainel.data.dashboard };
      } else {
        resp = await dadosDashboard();
        if (cancelado) return;
      }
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
  }, []);

  if (fase === "carregando") {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <p className="text-sm text-muted-foreground">Carregando dashboard…</p>
      </div>
    );
  }

  if (fase === "erro" || !dados) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <Card>
          <CardHeader>
            <CardTitle>Não foi possível carregar o dashboard</CardTitle>
            <CardDescription>{erro}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (dados.vazio) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <Card>
          <CardHeader>
            <CardTitle>Nenhum import ainda</CardTitle>
            <CardDescription>
              Importe os CSVs do MyCapital do mês (um por instituição) para começar a
              acompanhar sua carteira vs. a carteira alvo. O dashboard fica pronto assim
              que o primeiro import for confirmado.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button render={<Link href="/import" />}>
              <Upload className="size-4" />
              Novo import
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Cabecalho />

      {painel && <ChecklistMensal checklist={painel.checklist} mesRef={painel.sessao?.mesRef} />}
      {painel && <AvisosConsistencia avisos={painel.avisos} />}

      {dados.qtdPendencias > 0 && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              {dados.qtdPendencias} ativo(s) pendente(s) de vínculo
              <Ajuda texto={TEXTO_AJUDA.pendente} rotulo="Ajuda: pendente de vínculo" />
            </CardTitle>
            <CardDescription>
              Ativos novos do último import ainda não foram vinculados a um alvo. A
              calculadora de aporte fica bloqueada até resolver — uma pendência
              distorceria os déficits silenciosamente.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="outline" render={<Link href="/vinculos" />}>
              Resolver vínculos pendentes
            </Button>
          </CardFooter>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Patrimônio consolidado</CardTitle>
          <CardDescription>Posições de {formatarData(dados.dataExport)}.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Estatistica
              titulo="Total"
              valor={formatCentavosParaReais(dados.patrimonioTotalCentavos)}
            />
            <Estatistica
              titulo="Na carteira alvo"
              valor={formatCentavosParaReais(dados.patrimonioNaCarteiraCentavos)}
            />
            <Estatistica
              titulo="Fora da carteira"
              valor={formatCentavosParaReais(dados.patrimonioForaDaCarteiraCentavos)}
            />
            <Estatistica
              titulo="Reserva de emergência"
              valor={formatCentavosParaReais(dados.patrimonioReservaEmergenciaCentavos)}
            />
            <Estatistica
              titulo="Pendente de vínculo"
              valor={formatCentavosParaReais(dados.patrimonioPendenteCentavos)}
              destaque={dados.patrimonioPendenteCentavos > 0}
            />
          </div>
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button render={<Link href="/import" />}>
            <Upload className="size-4" />
            Novo import
          </Button>
          <Button variant="outline" render={<Link href="/aporte" />}>
            <Calculator className="size-4" />
            Calcular aporte
          </Button>
          <Button variant="outline" render={<Link href="/rendimento" />}>
            <TrendingUp className="size-4" />
            Ver rendimento da carteira
          </Button>
        </CardFooter>
      </Card>

      {painel && (
        <AtencaoAgora
          atencao={painel.atencao}
          filtroAlvoId={filtroAlvoId}
          onFiltrar={setFiltroAlvoId}
          onLimpar={() => setFiltroAlvoId(null)}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Alocação atual vs. alvo</CardTitle>
          <CardDescription>
            Percentual de cada alvo sobre o patrimônio na carteira alvo, comparado ao
            percentual definido em /alvos. Banda de tolerância:{" "}
            {(dados.bandaToleranciaBps / 100).toFixed(2)} p.p.{" "}
            <Ajuda texto={TEXTO_AJUDA.banda} rotulo="Ajuda: banda de tolerância" />
          </CardDescription>
          <p className="text-sm" data-testid="base-calculo">
            {painel?.baseCalculo.descricao ??
              `Percentuais sobre ${formatCentavosParaReais(dados.patrimonioNaCarteiraCentavos)} na carteira alvo.`}{" "}
            · Posições de {formatarData(dados.dataExport)}
          </p>
        </CardHeader>
        <CardContent>
          <AlocacaoAtualVsAlvo
            alocacao={dados.alocacao}
            filtroAlvoId={filtroAlvoId}
            onLimparFiltro={() => setFiltroAlvoId(null)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alocação por carteira/tag</CardTitle>
          <CardDescription>
            Mesma comparação atual vs. alvo, agrupada pela tag livre de cada alvo (ver{" "}
            <Link href="/alvos" className="underline">
              /alvos
            </Link>
            ). Alvos sem tag entram em &quot;Sem tag&quot;.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AlocacaoPorTag alocacaoPorTag={dados.alocacaoPorTag} />
        </CardContent>
      </Card>

      {dados.foraDaCarteira.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Fora da carteira alvo</CardTitle>
            <CardDescription>
              Ativos legados marcados como &quot;Fora da carteira alvo&quot; — excluídos
              da base de cálculo dos percentuais e do aporte, exibidos aqui só para
              referência.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    sortDirection={foraDaCarteiraOrdenados.sortDirectionFor("chaveExport")}
                    onSort={() => foraDaCarteiraOrdenados.toggleSort("chaveExport")}
                  >
                    Ativo
                  </SortableTableHead>
                  <SortableTableHead
                    sortDirection={foraDaCarteiraOrdenados.sortDirectionFor("valorCentavos")}
                    onSort={() => foraDaCarteiraOrdenados.toggleSort("valorCentavos")}
                  >
                    Valor
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {foraDaCarteiraOrdenados.sortedRows.map((ativo) => (
                  <TableRow key={ativo.chaveExport}>
                    <TableCell>{ativo.chaveExport}</TableCell>
                    <TableCell>{formatCentavosParaReais(ativo.valorCentavos)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {(dados.patrimonioReservaEmergenciaCentavos > 0 || dados.reservaEmergencia.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>Reserva de emergência</CardTitle>
            <CardDescription>
              Ativos reconhecidos do export, mas isolados tanto da carteira alvo quanto do
              &quot;Fora da carteira&quot; — não entram nos percentuais nem no aporte.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Estatistica
              titulo="Total em reserva de emergência"
              valor={formatCentavosParaReais(dados.patrimonioReservaEmergenciaCentavos)}
            />
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    sortDirection={reservaEmergenciaOrdenados.sortDirectionFor("chaveExport")}
                    onSort={() => reservaEmergenciaOrdenados.toggleSort("chaveExport")}
                  >
                    Ativo
                  </SortableTableHead>
                  <SortableTableHead
                    sortDirection={reservaEmergenciaOrdenados.sortDirectionFor("valorCentavos")}
                    onSort={() => reservaEmergenciaOrdenados.toggleSort("valorCentavos")}
                  >
                    Valor
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reservaEmergenciaOrdenados.sortedRows.map((ativo) => (
                  <TableRow key={ativo.chaveExport}>
                    <TableCell>{ativo.chaveExport}</TableCell>
                    <TableCell>{formatCentavosParaReais(ativo.valorCentavos)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {dados.pendentes.length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle>Ativos pendentes de vínculo</CardTitle>
            <CardDescription>
              Ainda sem alvo nem marcação de &quot;Fora da carteira&quot; — resolva em{" "}
              <Link href="/vinculos" className="underline">
                /vinculos
              </Link>
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    sortDirection={pendentesOrdenados.sortDirectionFor("chaveExport")}
                    onSort={() => pendentesOrdenados.toggleSort("chaveExport")}
                  >
                    Ativo
                  </SortableTableHead>
                  <SortableTableHead
                    sortDirection={pendentesOrdenados.sortDirectionFor("valorCentavos")}
                    onSort={() => pendentesOrdenados.toggleSort("valorCentavos")}
                  >
                    Valor
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendentesOrdenados.sortedRows.map((ativo) => (
                  <TableRow key={ativo.chaveExport}>
                    <TableCell>{ativo.chaveExport}</TableCell>
                    <TableCell>{formatCentavosParaReais(ativo.valorCentavos)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Estatistica({
  titulo,
  valor,
  destaque = false,
}: {
  titulo: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
      <span className="text-xs text-muted-foreground">{titulo}</span>
      <span
        className={
          destaque
            ? "text-lg font-semibold text-destructive"
            : "text-lg font-semibold"
        }
      >
        {valor}
      </span>
    </div>
  );
}

function Cabecalho() {
  return (
    <div>
      <h1 className="text-2xl font-heading font-semibold tracking-tight">Dashboard</h1>
      <p className="text-sm text-muted-foreground">
        Visão de 10 segundos: como a carteira está vs. onde deveria estar.
      </p>
    </div>
  );
}
