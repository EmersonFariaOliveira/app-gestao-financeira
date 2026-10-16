"use client";

/**
 * src/app/vinculos/page.tsx — Vínculo de ativos (tela 6.3,
 * docs/app-gestao-aportes.md seção 6.3).
 *
 * Regras de camada (CLAUDE.md): esta página NUNCA acessa o banco nem
 * reimplementa a regra de exclusão mútua alvo/fora-da-carteira — ela apenas
 * chama `src/app/actions/vinculos.ts` (que delega a
 * `src/services/mapeamento-service.ts`/`alvo-service.ts`) e
 * `src/app/actions/posicoes-manuais.ts` (que delega a
 * `src/services/posicao-manual-service.ts`) e exibe o resultado. Não há
 * totais em R$ por categoria: somar na UI seria derivar número de negócio,
 * então as abas mostram só contagem.
 *
 * Unificação (feature 002-posicoes-manuais-ajustes): posições manuais passam
 * pela MESMA máquina de estados pendente → vinculado/fora-da-carteira/
 * reserva-de-emergência que os ativos do CSV, misturadas nas MESMAS seções,
 * com a marcação "Manual". `chaveExport` e `posicaoManualId` nunca colidem
 * por construção, mas o estado por linha (`formsPendentes`) é chaveado com
 * prefixo (`csv:`/`manual:`) para deixar essa distinção explícita.
 *
 * Posições manuais NÃO têm "ignorar" (exclusivo de `ativo_mapeado`/CSV) nem
 * "Encerrar" (exclusivo da tela /posicoes-manuais).
 *
 * Percentual do alvo novo: "12,5" = 12,5% — `parseDecimalParaCentavos`
 * devolve 1250, que é exatamente 1250 bps (mesma convenção de 2 casas).
 *
 * Componentes de apresentação em `src/components/vinculos/**`.
 */
import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  listarPosicoesManuaisParaVinculo,
  vincularPosicaoManual,
} from "@/app/actions/posicoes-manuais";
import {
  listarAlvosParaDropdown,
  listarVinculos,
  vincularAtivo,
  type AlvoParaDropdown,
} from "@/app/actions/vinculos";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { valorOuTraco } from "@/components/vinculos/celulas";
import { PendenteCard } from "@/components/vinculos/pendente-card";
import { TabelaCategoria } from "@/components/vinculos/tabela-categoria";
import { TabelaIgnorados } from "@/components/vinculos/tabela-ignorados";
import {
  AVISO_IGNORAR,
  chaveLinha,
  formInicial,
  type AcaoVinculo,
  type FormPendente,
  type LinhaCategoria,
  type Origem,
  type RefLinha,
} from "@/components/vinculos/tipos";
import { parseDecimalParaCentavos } from "@/core/money";
import { normalizarBusca } from "@/lib/busca";
import type { ListarVinculosOutput, VincularAtivoInput } from "@/services/mapeamento-service";
import type {
  ListarPosicoesManuaisParaVinculoOutput,
  VincularPosicaoManualInput,
} from "@/services/posicao-manual-service";

type Fase = "carregando" | "erro" | "pronto";
type FiltroOrigem = "todos" | Origem;

export default function VinculosPage() {
  const [fase, setFase] = useState<Fase>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [vinculos, setVinculos] = useState<ListarVinculosOutput | null>(null);
  const [posicoesManuais, setPosicoesManuais] =
    useState<ListarPosicoesManuaisParaVinculoOutput | null>(null);
  const [alvos, setAlvos] = useState<AlvoParaDropdown[]>([]);

  const [formsPendentes, setFormsPendentes] = useState<Record<string, FormPendente>>({});
  const [salvandoChave, setSalvandoChave] = useState<string | null>(null);

  const [busca, setBusca] = useState("");
  const [filtroOrigem, setFiltroOrigem] = useState<FiltroOrigem>("todos");
  const [ignorarAlvo, setIgnorarAlvo] = useState<RefLinha | null>(null);

  const limparFiltro = () => {
    setBusca("");
    setFiltroOrigem("todos");
  };

  const carregar = useCallback(async () => {
    const [respVinculos, respAlvos, respPosicoesManuais] = await Promise.all([
      listarVinculos(),
      listarAlvosParaDropdown(),
      listarPosicoesManuaisParaVinculo(),
    ]);

    if (!respVinculos.ok) {
      setErro(respVinculos.erro);
      setFase("erro");
      return;
    }
    if (!respAlvos.ok) {
      setErro(respAlvos.erro);
      setFase("erro");
      return;
    }
    if (!respPosicoesManuais.ok) {
      setErro(respPosicoesManuais.erro);
      setFase("erro");
      return;
    }

    setVinculos(respVinculos.data);
    setAlvos(respAlvos.data);
    setPosicoesManuais(respPosicoesManuais.data);
    setFormsPendentes((prev) => {
      const novo: Record<string, FormPendente> = {};
      for (const pendente of respVinculos.data.pendentes) {
        const key = chaveLinha("csv", pendente.chaveExport);
        novo[key] = prev[key] ?? formInicial(respAlvos.data);
      }
      for (const pendente of respPosicoesManuais.data.pendentes) {
        const key = chaveLinha("manual", pendente.posicaoManualId);
        novo[key] = prev[key] ?? formInicial(respAlvos.data);
      }
      return novo;
    });
    setErro(null);
    setFase("pronto");
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function tentarNovamente() {
    setFase("carregando");
    void carregar();
  }

  function atualizarFormPendente(key: string, patch: Partial<FormPendente>) {
    setFormsPendentes((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? formInicial(alvos)), ...patch },
    }));
  }

  /** Executa uma ação sobre uma linha (CSV ou manual) e recarrega. */
  async function executar(ref: RefLinha, acao: AcaoVinculo) {
    setSalvandoChave(ref.key);
    try {
      if (ref.origem === "csv") {
        const base = { chaveExport: ref.rawId };
        let input: VincularAtivoInput;
        switch (acao.tipo) {
          case "alvo":
            input = { ...base, alvoId: acao.alvoId };
            break;
          case "novo":
            input = {
              ...base,
              novoAlvo: { nome: acao.nome, percentualBps: acao.percentualBps },
            };
            break;
          case "fora":
            input = { ...base, foraDaCarteira: true };
            break;
          case "reserva":
            input = { ...base, reservaEmergencia: true };
            break;
          case "ignorar":
            input = { ...base, ignorarNoImport: true };
            break;
        }
        const resp = await vincularAtivo(input);
        if (!resp.ok) {
          toast.error(resp.erro);
          return;
        }
        if (resp.data.ignorarNoImport) {
          toast.success(
            resp.data.posicaoManualPendente
              ? `"${ref.rotulo}" marcado como ignorado — cadastre a posição manual correspondente.`
              : `"${ref.rotulo}" marcado como ignorado.`,
          );
        } else {
          toast.success(`"${ref.rotulo}" vinculado com sucesso.`);
        }
      } else {
        // Posição manual não tem "ignorar" (a UI nunca oferece; defesa extra).
        if (acao.tipo === "ignorar") return;
        const base = { posicaoManualId: ref.rawId };
        let input: VincularPosicaoManualInput;
        switch (acao.tipo) {
          case "alvo":
            input = { ...base, alvoId: acao.alvoId };
            break;
          case "novo":
            input = {
              ...base,
              novoAlvo: { nome: acao.nome, percentualBps: acao.percentualBps },
            };
            break;
          case "fora":
            input = { ...base, foraDaCarteira: true };
            break;
          case "reserva":
            input = { ...base, reservaEmergencia: true };
            break;
        }
        const resp = await vincularPosicaoManual(input);
        if (!resp.ok) {
          toast.error(resp.erro);
          return;
        }
        toast.success(`"${ref.rotulo}" vinculado com sucesso.`);
      }
      await carregar();
    } finally {
      setSalvandoChave(null);
    }
  }

  async function resolverPendente(ref: RefLinha) {
    const form = formsPendentes[ref.key] ?? formInicial(alvos);

    if (form.modo === "fora") return executar(ref, { tipo: "fora" });
    if (form.modo === "reserva") return executar(ref, { tipo: "reserva" });

    if (form.modo === "existente") {
      if (!form.alvoId) {
        toast.error("Selecione um alvo existente.");
        return;
      }
      return executar(ref, { tipo: "alvo", alvoId: form.alvoId });
    }

    // modo === "novo"
    if (!form.novoNome.trim()) {
      toast.error("Informe o nome do novo alvo.");
      return;
    }
    let percentualBps: number;
    try {
      percentualBps = parseDecimalParaCentavos(form.novoPercentualTexto);
    } catch {
      toast.error("Percentual inválido — use um decimal (ex.: 12,5).");
      return;
    }
    if (!(percentualBps > 0)) {
      toast.error("Percentual do novo alvo deve ser maior que zero.");
      return;
    }
    return executar(ref, { tipo: "novo", nome: form.novoNome.trim(), percentualBps });
  }

  async function handleAcaoLinha(ref: RefLinha, acao: AcaoVinculo) {
    if (acao.tipo === "alvo" && !acao.alvoId) {
      toast.error("Selecione um alvo.");
      return;
    }
    await executar(ref, acao);
  }

  async function confirmarIgnorar() {
    if (!ignorarAlvo) return;
    const ref = ignorarAlvo;
    setIgnorarAlvo(null);
    await executar(ref, { tipo: "ignorar" });
  }

  if (fase === "carregando") {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <p className="text-sm text-muted-foreground">Carregando vínculos…</p>
      </div>
    );
  }

  if (fase === "erro" || !vinculos || !posicoesManuais) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <Card>
          <CardHeader>
            <CardTitle>Não foi possível carregar os vínculos</CardTitle>
            <CardDescription>{erro}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={tentarNovamente}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ---- Linhas unificadas CSV + posição manual (só mapeamento p/ exibição) ----
  const csvLinha = (chaveExport: string, valor: number | null) => ({
    key: chaveLinha("csv", chaveExport),
    rawId: chaveExport,
    origem: "csv" as const,
    rotulo: chaveExport,
    valorAtualCentavos: valor,
  });
  const manualLinha = (p: { posicaoManualId: string; chaveManual: string; valorAtualCentavos: number | null }) => ({
    key: chaveLinha("manual", p.posicaoManualId),
    rawId: p.posicaoManualId,
    origem: "manual" as const,
    rotulo: p.chaveManual,
    valorAtualCentavos: p.valorAtualCentavos,
  });

  const todasVinculadas: LinhaCategoria[] = [
    ...vinculos.vinculados.map((v) => ({
      ...csvLinha(v.chaveExport, v.valorAtualCentavos),
      alvoId: v.alvoId,
      nomeAlvo: v.nomeAlvo,
    })),
    ...posicoesManuais.vinculadas.map((p) => ({
      ...manualLinha(p),
      alvoId: p.alvoId ?? "",
      nomeAlvo: p.nomeAlvo ?? "",
    })),
  ];
  const todasFora: LinhaCategoria[] = [
    ...vinculos.foraDaCarteira.map((f) => csvLinha(f.chaveExport, f.valorAtualCentavos)),
    ...posicoesManuais.foraDaCarteira.map(manualLinha),
  ];
  const todasReserva: LinhaCategoria[] = [
    ...vinculos.reservaEmergencia.map((r) => csvLinha(r.chaveExport, r.valorAtualCentavos)),
    ...posicoesManuais.reservaEmergencia.map(manualLinha),
  ];
  const todosIgnorados = vinculos.ignorados;

  // ---- Busca + filtro de origem (apenas exibição) ----
  const buscaNormalizada = normalizarBusca(busca);
  const filtrando = buscaNormalizada !== "" || filtroOrigem !== "todos";
  const passaOrigem = (o: Origem) => filtroOrigem === "todos" || filtroOrigem === o;
  const passaBusca = (...textos: (string | null | undefined)[]) =>
    buscaNormalizada === "" ||
    textos.some((t) => t != null && normalizarBusca(t).includes(buscaNormalizada));
  const filtrarLinhas = (linhas: LinhaCategoria[]) =>
    linhas.filter(
      (l) => passaOrigem(l.origem) && passaBusca(l.rotulo, l.rawId, l.nomeAlvo),
    );

  const linhasVinculadas = filtrarLinhas(todasVinculadas);
  const linhasFora = filtrarLinhas(todasFora);
  const linhasReserva = filtrarLinhas(todasReserva);
  const linhasIgnorados = todosIgnorados.filter(
    (i) => passaOrigem("csv") && passaBusca(i.chaveExport, i.nomeAlvo),
  );

  const totalGeral =
    todasVinculadas.length + todasFora.length + todasReserva.length + todosIgnorados.length;
  const totalFiltrado =
    linhasVinculadas.length + linhasFora.length + linhasReserva.length + linhasIgnorados.length;

  const rotuloAba = (nome: string, filtrado: number, total: number) =>
    filtrando ? `${nome} (${filtrado} de ${total})` : `${nome} (${total})`;

  const { pendentes } = vinculos;
  const pendentesManuais = posicoesManuais.pendentes;
  const totalPendentes = pendentes.length + pendentesManuais.length;

  return (
    <div className="flex flex-col gap-6">
      <Cabecalho />

      {totalPendentes > 0 ? (
        <Card className="border-amber-400/60">
          <CardHeader>
            <CardTitle>Pendentes de vínculo ({totalPendentes})</CardTitle>
            <CardDescription>
              Enquanto houver pendências, a calculadora de aporte fica bloqueada — uma pendência
              distorceria os déficits silenciosamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {pendentes.map((pendente) => {
              const ref: RefLinha = {
                key: chaveLinha("csv", pendente.chaveExport),
                rawId: pendente.chaveExport,
                origem: "csv",
                rotulo: pendente.chaveExport,
              };
              return (
                <PendenteCard
                  key={ref.key}
                  item={ref}
                  valor={valorOuTraco(pendente.valorAtualCentavos)}
                  form={formsPendentes[ref.key] ?? formInicial(alvos)}
                  alvos={alvos}
                  salvando={salvandoChave === ref.key}
                  onChange={(patch) => atualizarFormPendente(ref.key, patch)}
                  onConfirmar={() => void resolverPendente(ref)}
                  onIgnorar={() => setIgnorarAlvo(ref)}
                />
              );
            })}

            {pendentesManuais.map((pendente) => {
              const ref: RefLinha = {
                key: chaveLinha("manual", pendente.posicaoManualId),
                rawId: pendente.posicaoManualId,
                origem: "manual",
                rotulo: pendente.chaveManual,
              };
              return (
                <PendenteCard
                  key={ref.key}
                  item={ref}
                  detalhe={`${pendente.descricao} (${pendente.instituicao})`}
                  valor={valorOuTraco(pendente.valorAtualCentavos)}
                  form={formsPendentes[ref.key] ?? formInicial(alvos)}
                  alvos={alvos}
                  salvando={salvandoChave === ref.key}
                  onChange={(patch) => atualizarFormPendente(ref.key, patch)}
                  onConfirmar={() => void resolverPendente(ref)}
                />
              );
            })}
          </CardContent>
        </Card>
      ) : (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p>
            <span className="font-medium">Tudo vinculado — calculadora liberada.</span>{" "}
            <span className="text-muted-foreground">
              Nenhum ativo pendente de vínculo. A calculadora de aporte está liberada.
            </span>
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-full sm:w-72"
            type="search"
            placeholder="Buscar por ativo, chave ou alvo…"
            aria-label="Buscar ativos"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <Select
            aria-label="Filtrar por origem"
            value={filtroOrigem}
            onChange={(e) => setFiltroOrigem(e.target.value as FiltroOrigem)}
          >
            <option value="todos">Todos</option>
            <option value="csv">CSV</option>
            <option value="manual">Manual</option>
          </Select>
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {filtrando
              ? `${totalFiltrado} de ${totalGeral} ativos`
              : `${totalGeral} ativos resolvidos`}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">Ignorar</span> (só ativos do CSV): {AVISO_IGNORAR} Pede
          confirmação. As demais ações podem ser desfeitas a qualquer momento.
        </p>
      </div>

      <Tabs defaultValue="vinculados">
        <TabsList className="group-data-horizontal/tabs:h-auto flex-wrap">
          <TabsTrigger value="vinculados" className="h-7 flex-none px-3">
            {rotuloAba("Vinculados", linhasVinculadas.length, todasVinculadas.length)}
          </TabsTrigger>
          <TabsTrigger value="fora" className="h-7 flex-none px-3">
            {rotuloAba("Fora da carteira", linhasFora.length, todasFora.length)}
          </TabsTrigger>
          <TabsTrigger value="reserva" className="h-7 flex-none px-3">
            {rotuloAba("Reserva de emergência", linhasReserva.length, todasReserva.length)}
          </TabsTrigger>
          <TabsTrigger value="ignorados" className="h-7 flex-none px-3">
            {rotuloAba("Ignorados", linhasIgnorados.length, todosIgnorados.length)}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vinculados" keepMounted className="flex flex-col gap-3 pt-3">
          <p className="text-sm text-muted-foreground">
            Ativos já vinculados a um alvo. Revise ou corrija o vínculo se necessário: escolha
            outro alvo e clique em Salvar.
          </p>
          <TabelaCategoria
            variante="vinculados"
            linhas={linhasVinculadas}
            filtrando={filtrando && todasVinculadas.length > 0}
            mensagemVazio="Nenhum ativo vinculado ainda."
            alvos={alvos}
            salvandoChave={salvandoChave}
            onAcao={(ref, acao) => void handleAcaoLinha(ref, acao)}
            onPedirIgnorar={setIgnorarAlvo}
            onLimparFiltro={limparFiltro}
          />
        </TabsContent>

        <TabsContent value="fora" keepMounted className="flex flex-col gap-3 pt-3">
          <p className="text-sm text-muted-foreground">
            Ativos legados reconhecidos mas que não participam dos cálculos nem recebem aporte.
          </p>
          <TabelaCategoria
            variante="fora"
            linhas={linhasFora}
            filtrando={filtrando && todasFora.length > 0}
            mensagemVazio="Nenhum ativo marcado como fora da carteira."
            alvos={alvos}
            salvandoChave={salvandoChave}
            onAcao={(ref, acao) => void handleAcaoLinha(ref, acao)}
            onPedirIgnorar={setIgnorarAlvo}
            onLimparFiltro={limparFiltro}
          />
        </TabsContent>

        <TabsContent value="reserva" keepMounted className="flex flex-col gap-3 pt-3">
          <p className="text-sm text-muted-foreground">
            Ativos reconhecidos do export, mas isolados tanto da carteira alvo quanto do grupo
            &quot;Fora da carteira&quot; — não entram nos déficits, na alocação nem no aporte.
          </p>
          <TabelaCategoria
            variante="reserva"
            linhas={linhasReserva}
            filtrando={filtrando && todasReserva.length > 0}
            mensagemVazio="Nenhum ativo marcado como reserva de emergência."
            alvos={alvos}
            salvandoChave={salvandoChave}
            onAcao={(ref, acao) => void handleAcaoLinha(ref, acao)}
            onPedirIgnorar={setIgnorarAlvo}
            onLimparFiltro={limparFiltro}
          />
        </TabsContent>

        <TabsContent value="ignorados" keepMounted className="flex flex-col gap-3 pt-3">
          <p className="text-sm text-muted-foreground">
            Ativos lidos do export mas substituídos por uma posição manual — o valor abaixo é só
            referência do CSV, não usado no cálculo (o motor usa a posição manual).
          </p>
          <TabelaIgnorados
            linhas={linhasIgnorados}
            filtrando={filtrando && todosIgnorados.length > 0}
            onLimparFiltro={limparFiltro}
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={ignorarAlvo !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setIgnorarAlvo(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ignorar ativo?</DialogTitle>
            <DialogDescription>
              {ignorarAlvo && <>&quot;{ignorarAlvo.rotulo}&quot;: </>}
              {AVISO_IGNORAR}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={() => void confirmarIgnorar()}>Confirmar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cabecalho() {
  return (
    <div>
      <h1 className="text-2xl font-heading font-semibold tracking-tight">Vínculo de ativos</h1>
      <p className="text-sm text-muted-foreground">
        Cada ativo do export ou posição manual precisa apontar para um alvo da carteira, ou ser
        marcado como fora da carteira ou reserva de emergência, antes de calcular o aporte.
      </p>
    </div>
  );
}
