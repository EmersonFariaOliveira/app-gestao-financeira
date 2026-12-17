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
 * `src/services/posicao-manual-service.ts`) e exibe o resultado. O status
 * único de cada ativo, as sugestões e os snapshots de "Desfazer" vêm do
 * serviço. Não há totais em R$ por categoria: só contagem de linhas.
 *
 * Unificação (feature 002-posicoes-manuais-ajustes): posições manuais passam
 * pela MESMA máquina de estados pendente → vinculado/fora-da-carteira/
 * reserva-de-emergência que os ativos do CSV, misturadas nas MESMAS seções,
 * com a marcação "Manual". `chaveExport` e `posicaoManualId` nunca colidem
 * por construção, mas o estado por linha é chaveado com prefixo
 * (`csv:`/`manual:`) para deixar essa distinção explícita.
 *
 * Posições manuais NÃO têm "ignorar" (exclusivo de `ativo_mapeado`/CSV) nem
 * "Encerrar" (exclusivo da tela /posicoes-manuais).
 *
 * Feature 004: sugestão assistida, filtro por estado (seções empilhadas),
 * ações em lote e "Desfazer" (toast de 8 s). Busca (sem acento/caixa) e filtro
 * de origem apenas filtram a exibição.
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
  confirmarSugestoes,
  desfazerIgnorar,
  listarAlvosParaDropdown,
  listarVinculos,
  marcarEmLote,
  restaurarEstadoVinculo,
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
  BarraAcoesEmLote,
  DialogConfirmarLote,
  ROTULO_ESTADO_LOTE,
  type EstadoLote,
} from "@/components/vinculos/acoes-em-lote";
import { valorOuTraco } from "@/components/vinculos/celulas";
import { FiltrosVinculos, useFiltrosVinculos } from "@/components/vinculos/filtros-vinculos";
import { ForaDoImportLista } from "@/components/vinculos/fora-do-import";
import { PendenteCard } from "@/components/vinculos/pendente-card";
import { SugestaoVinculoBox } from "@/components/vinculos/sugestao-vinculo";
import { TabelaCategoria } from "@/components/vinculos/tabela-categoria";
import { TabelaIgnorados } from "@/components/vinculos/tabela-ignorados";
import {
  chaveLinha,
  DESCRICAO_DESFAZER_NOVO_ALVO,
  DURACAO_TOAST_DESFAZER_MS,
  formInicial,
  type AcaoVinculo,
  type FormPendente,
  type LinhaCategoria,
  type Origem,
  type RefLinha,
} from "@/components/vinculos/tipos";
import { parseDecimalParaCentavos } from "@/core/money";
import { normalizarBusca } from "@/lib/busca";
import type {
  ListarVinculosOutput,
  SnapshotEstadoVinculo,
  VincularAtivoInput,
} from "@/services/mapeamento-service";
import type {
  ListarPosicoesManuaisParaVinculoOutput,
  VincularPosicaoManualInput,
} from "@/services/posicao-manual-service";

type Fase = "carregando" | "erro" | "pronto";

export default function VinculosPage() {
  const [fase, setFase] = useState<Fase>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [vinculos, setVinculos] = useState<ListarVinculosOutput | null>(null);
  const [posicoesManuais, setPosicoesManuais] =
    useState<ListarPosicoesManuaisParaVinculoOutput | null>(null);
  const [alvos, setAlvos] = useState<AlvoParaDropdown[]>([]);

  const [formsPendentes, setFormsPendentes] = useState<Record<string, FormPendente>>({});
  const [salvandoChave, setSalvandoChave] = useState<string | null>(null);

  // Filtros (estado + busca + origem) persistidos; seleção para ações em lote.
  const filtros = useFiltrosVinculos();
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteEstado, setLoteEstado] = useState<EstadoLote | null>(null);
  const [processandoLote, setProcessandoLote] = useState(false);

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

  function limparFiltro() {
    filtros.setBusca("");
    filtros.setOrigem("todos");
  }

  function atualizarFormPendente(key: string, patch: Partial<FormPendente>) {
    setFormsPendentes((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? formInicial(alvos)), ...patch },
    }));
  }

  /** Toast de sucesso com "Desfazer" (8 s) que restaura o snapshot do serviço. */
  function toastComDesfazer(
    mensagem: string,
    snapshot: SnapshotEstadoVinculo[] | undefined,
    descricao?: string,
  ) {
    if (!snapshot || snapshot.length === 0) {
      toast.success(mensagem);
      return;
    }
    toast.success(mensagem, {
      description: descricao,
      duration: DURACAO_TOAST_DESFAZER_MS,
      action: {
        label: "Desfazer",
        onClick: () => {
          void (async () => {
            const resp = await restaurarEstadoVinculo(snapshot);
            if (!resp.ok) {
              toast.error(resp.erro);
            } else {
              toast.success("Alteração desfeita.");
            }
            await carregar();
          })();
        },
      },
    });
  }

  async function handleConfirmarSugestoes(chaves: string[]) {
    if (chaves.length === 0) return;
    setSalvandoChave(chaves.length === 1 ? chaveLinha("csv", chaves[0]) : "sugestoes");
    try {
      const resp = await confirmarSugestoes(chaves);
      if (!resp.ok) {
        toast.error(resp.erro);
        return;
      }
      const { aplicadas, ignoradas, snapshot } = resp.data;
      if (ignoradas.length > 0) {
        toast.warning(
          `${ignoradas.length} sugestão(ões) não aplicada(s): ${ignoradas
            .map((i) => `${i.chave} (${i.motivo})`)
            .join("; ")}`,
        );
      }
      if (aplicadas.length > 0) {
        toastComDesfazer(
          aplicadas.length === 1
            ? `"${aplicadas[0].chave}" vinculado a ${aplicadas[0].alvoNome}.`
            : `${aplicadas.length} sugestões confirmadas.`,
          snapshot,
        );
      }
      await carregar();
    } finally {
      setSalvandoChave(null);
    }
  }

  function handleTrocarSugestao(key: string, alvoId: string) {
    atualizarFormPendente(key, { modo: "existente", alvoId });
    document.getElementById(`alvo-${key}`)?.focus();
  }

  async function handleDesfazerIgnorar(chaveExport: string) {
    const key = chaveLinha("csv", chaveExport);
    setSalvandoChave(key);
    try {
      const resp = await desfazerIgnorar(chaveExport);
      if (!resp.ok) {
        toast.error(resp.erro);
        return;
      }
      toastComDesfazer(`"${chaveExport}" voltou a pendente de vínculo.`, resp.data.snapshot);
      await carregar();
    } finally {
      setSalvandoChave(null);
    }
  }

  function alternarSelecao(key: string, marcado: boolean) {
    setSelecionados((prev) => {
      const novo = new Set(prev);
      if (marcado) novo.add(key);
      else novo.delete(key);
      return novo;
    });
  }

  /** Executa uma ação sobre uma linha (CSV ou manual), com toast "Desfazer", e recarrega. */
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
          toastComDesfazer(
            resp.data.posicaoManualPendente
              ? `"${ref.rotulo}" marcado como ignorado — cadastre a posição manual correspondente.`
              : `"${ref.rotulo}" marcado como ignorado.`,
            resp.data.snapshot,
          );
        } else {
          toastComDesfazer(
            `"${ref.rotulo}" vinculado com sucesso.`,
            resp.data.snapshot,
            "novoAlvo" in input ? DESCRICAO_DESFAZER_NOVO_ALVO : undefined,
          );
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
        toastComDesfazer(
          `"${ref.rotulo}" vinculado com sucesso.`,
          resp.data.snapshot,
          "novoAlvo" in input ? DESCRICAO_DESFAZER_NOVO_ALVO : undefined,
        );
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
  const { ignorados, statusPorChave, sugestoes } = vinculos;
  const csvLinha = (chaveExport: string, valor: number | null) => ({
    key: chaveLinha("csv", chaveExport),
    rawId: chaveExport,
    origem: "csv" as const,
    rotulo: chaveExport,
    valorAtualCentavos: valor,
    rotuloStatus: statusPorChave[chaveExport]?.rotuloStatus,
  });
  const manualLinha = (p: {
    posicaoManualId: string;
    chaveManual: string;
    valorAtualCentavos: number | null;
    rotuloStatus?: string;
  }) => ({
    key: chaveLinha("manual", p.posicaoManualId),
    rawId: p.posicaoManualId,
    origem: "manual" as const,
    rotulo: p.chaveManual,
    valorAtualCentavos: p.valorAtualCentavos,
    rotuloStatus: p.rotuloStatus,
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

  // ---- Busca (normalizada) + filtro de origem (apenas exibição) ----
  const buscaNormalizada = normalizarBusca(filtros.busca);
  const filtrando = buscaNormalizada !== "" || filtros.origem !== "todos";
  const passaOrigem = (o: Origem) => filtros.origem === "todos" || filtros.origem === o;
  const passaBusca = (...textos: (string | null | undefined)[]) =>
    buscaNormalizada === "" ||
    textos.some((t) => t != null && normalizarBusca(t).includes(buscaNormalizada));
  const filtrarLinhas = (linhas: LinhaCategoria[]) =>
    linhas.filter((l) => passaOrigem(l.origem) && passaBusca(l.rotulo, l.rawId, l.nomeAlvo));

  const linhasVinculadas = filtrarLinhas(todasVinculadas);
  const linhasFora = filtrarLinhas(todasFora);
  const linhasReserva = filtrarLinhas(todasReserva);
  const linhasIgnorados = ignorados.filter(
    (i) => passaOrigem("csv") && passaBusca(i.chaveExport, i.nomeAlvo),
  );
  const pendentes = vinculos.pendentes.filter(
    (p) => passaOrigem("csv") && passaBusca(p.chaveExport),
  );
  const pendentesManuais = posicoesManuais.pendentes.filter(
    (p) => passaOrigem("manual") && passaBusca(p.chaveManual, p.descricao, p.instituicao),
  );
  // Fora do import vigente: NÃO contam como pendência (não entram em
  // totalPendentes nem no filtro "pendentes"); aparecem em "todos" ou no
  // filtro próprio.
  const todosForaImport = vinculos.pendentesForaDoImport ?? [];
  const pendentesForaDoImport = todosForaImport.filter(
    (p) => passaOrigem("csv") && passaBusca(p.chaveExport),
  );

  const totalPendentes = vinculos.pendentes.length + posicoesManuais.pendentes.length;
  const totalPendentesVisiveis = pendentes.length + pendentesManuais.length;
  const totalGeral =
    totalPendentes +
    todasVinculadas.length +
    todasFora.length +
    todasReserva.length +
    ignorados.length +
    todosForaImport.length;
  const totalFiltrado =
    totalPendentesVisiveis +
    linhasVinculadas.length +
    linhasFora.length +
    linhasReserva.length +
    linhasIgnorados.length +
    pendentesForaDoImport.length;
  const resumo = filtrando ? `${totalFiltrado} de ${totalGeral} ativos` : `${totalGeral} ativos`;

  const mostra = (estado: string) => filtros.estado === "todos" || filtros.estado === estado;
  const contagem = (visiveis: number, total: number) =>
    total === 0 ? "" : filtrando ? `(${visiveis} de ${total})` : `(${total})`;

  const chavesComSugestao = pendentes
    .map((p) => p.chaveExport)
    .filter((c) => sugestoes[c] !== undefined);

  // Registro de TODAS as linhas selecionáveis (chave de seleção → chave/origem para o serviço).
  const registroLinhas = new Map<
    string,
    { chave: string; origem: "CSV" | "MANUAL"; rotulo: string }
  >();
  for (const p of vinculos.pendentes)
    registroLinhas.set(chaveLinha("csv", p.chaveExport), {
      chave: p.chaveExport,
      origem: "CSV",
      rotulo: p.chaveExport,
    });
  for (const p of posicoesManuais.pendentes)
    registroLinhas.set(chaveLinha("manual", p.posicaoManualId), {
      chave: p.chaveManual,
      origem: "MANUAL",
      rotulo: p.chaveManual,
    });
  for (const l of [...todasVinculadas, ...todasFora, ...todasReserva])
    registroLinhas.set(l.key, {
      chave: l.rotulo,
      origem: l.origem === "csv" ? "CSV" : "MANUAL",
      rotulo: l.rotulo,
    });
  const rotulosLote = [...selecionados]
    .map((k) => registroLinhas.get(k)?.rotulo)
    .filter((r): r is string => !!r);

  async function handleConfirmarLote() {
    if (!loteEstado) return;
    const chaves = [...selecionados]
      .map((k) => registroLinhas.get(k))
      .filter((r): r is { chave: string; origem: "CSV" | "MANUAL"; rotulo: string } => !!r)
      .map((r) => ({ chave: r.chave, origem: r.origem }));
    setProcessandoLote(true);
    try {
      const resp = await marcarEmLote({ chaves, estado: loteEstado });
      if (!resp.ok) {
        toast.error(resp.erro);
        return;
      }
      toastComDesfazer(
        `${resp.data.afetados} ativo(s) marcado(s) como ${ROTULO_ESTADO_LOTE[loteEstado].toLowerCase()}.`,
        resp.data.snapshot,
      );
      setSelecionados(new Set());
      setLoteEstado(null);
      await carregar();
    } finally {
      setProcessandoLote(false);
    }
  }

  const propsTabela = {
    alvos,
    salvandoChave,
    onAcao: (ref: RefLinha, acao: AcaoVinculo) => void handleAcaoLinha(ref, acao),
    onIgnorar: (ref: RefLinha) => void executar(ref, { tipo: "ignorar" }),
    selecionados,
    onSelecionar: alternarSelecao,
    onLimparFiltro: limparFiltro,
  };

  return (
    <div className="flex flex-col gap-6">
      <Cabecalho />

      <FiltrosVinculos
        estado={filtros.estado}
        onEstado={filtros.setEstado}
        busca={filtros.busca}
        onBusca={filtros.setBusca}
        origem={filtros.origem}
        onOrigem={filtros.setOrigem}
        resumo={resumo}
      />

      <BarraAcoesEmLote
        quantidade={selecionados.size}
        onEscolher={setLoteEstado}
        onLimpar={() => setSelecionados(new Set())}
      />
      <DialogConfirmarLote
        estado={loteEstado}
        rotulos={rotulosLote}
        processando={processandoLote}
        onConfirmar={() => void handleConfirmarLote()}
        onCancelar={() => setLoteEstado(null)}
      />

      {mostra("pendentes") &&
        (totalPendentes > 0 ? (
          <Card className="border-amber-400/60">
            <CardHeader>
              <CardTitle>Pendentes de vínculo ({totalPendentes})</CardTitle>
              <CardDescription>
                Enquanto houver pendências, a calculadora de aporte fica bloqueada — uma
                pendência distorceria os déficits silenciosamente.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {chavesComSugestao.length > 0 && (
                <div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={salvandoChave !== null}
                    onClick={() => void handleConfirmarSugestoes(chavesComSugestao)}
                  >
                    Confirmar todas as sugestões ({chavesComSugestao.length})
                  </Button>
                </div>
              )}
              {totalPendentesVisiveis === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nenhum pendente corresponde à busca.
                </p>
              )}
              {pendentes.map((pendente) => {
                const ref: RefLinha = {
                  key: chaveLinha("csv", pendente.chaveExport),
                  rawId: pendente.chaveExport,
                  origem: "csv",
                  rotulo: pendente.chaveExport,
                };
                const sugestao = sugestoes[pendente.chaveExport];
                return (
                  <PendenteCard
                    key={ref.key}
                    item={ref}
                    valor={valorOuTraco(pendente.valorAtualCentavos)}
                    rotuloStatus={statusPorChave[pendente.chaveExport]?.rotuloStatus}
                    selecao={{
                      marcado: selecionados.has(ref.key),
                      onChange: (m) => alternarSelecao(ref.key, m),
                    }}
                    form={formsPendentes[ref.key] ?? formInicial(alvos)}
                    alvos={alvos}
                    salvando={salvandoChave === ref.key}
                    onChange={(patch) => atualizarFormPendente(ref.key, patch)}
                    onConfirmar={() => void resolverPendente(ref)}
                    onIgnorar={() => void executar(ref, { tipo: "ignorar" })}
                  >
                    {sugestao && (
                      <SugestaoVinculoBox
                        sugestao={sugestao}
                        desabilitado={salvandoChave !== null}
                        onConfirmar={() => void handleConfirmarSugestoes([pendente.chaveExport])}
                        onTrocar={() => handleTrocarSugestao(ref.key, sugestao.alvoId)}
                      />
                    )}
                  </PendenteCard>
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
                    rotuloStatus={pendente.rotuloStatus}
                    selecao={{
                      marcado: selecionados.has(ref.key),
                      onChange: (m) => alternarSelecao(ref.key, m),
                    }}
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
        ))}

      {mostra("vinculados") && (
        <Card>
          <CardHeader>
            <CardTitle>
              Vinculados {contagem(linhasVinculadas.length, todasVinculadas.length)}
            </CardTitle>
            <CardDescription>
              Ativos já vinculados a um alvo. Revise ou corrija o vínculo se necessário: escolha
              outro alvo e clique em Salvar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaCategoria
              {...propsTabela}
              variante="vinculados"
              linhas={linhasVinculadas}
              filtrando={filtrando && todasVinculadas.length > 0}
              mensagemVazio="Nenhum ativo vinculado ainda."
            />
          </CardContent>
        </Card>
      )}

      {mostra("fora") && (
        <Card>
          <CardHeader>
            <CardTitle>
              Fora da carteira alvo {contagem(linhasFora.length, todasFora.length)}
            </CardTitle>
            <CardDescription>
              Ativos legados reconhecidos mas que não participam dos cálculos nem recebem aporte.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaCategoria
              {...propsTabela}
              variante="fora"
              linhas={linhasFora}
              filtrando={filtrando && todasFora.length > 0}
              mensagemVazio="Nenhum ativo marcado como fora da carteira."
            />
          </CardContent>
        </Card>
      )}

      {mostra("reserva") && (
        <Card>
          <CardHeader>
            <CardTitle>
              Reserva de emergência {contagem(linhasReserva.length, todasReserva.length)}
            </CardTitle>
            <CardDescription>
              Ativos reconhecidos do export, mas isolados tanto da carteira alvo quanto do grupo
              &quot;Fora da carteira alvo&quot; — não entram nos déficits, na alocação nem no
              aporte.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaCategoria
              {...propsTabela}
              variante="reserva"
              linhas={linhasReserva}
              filtrando={filtrando && todasReserva.length > 0}
              mensagemVazio="Nenhum ativo marcado como reserva de emergência."
            />
          </CardContent>
        </Card>
      )}

      {mostra("foraImport") && todosForaImport.length > 0 && (
        <Card data-testid="secao-fora-do-import">
          <CardHeader>
            <CardTitle>
              Sem vínculo, fora do import vigente{" "}
              {contagem(pendentesForaDoImport.length, todosForaImport.length)}
            </CardTitle>
            <CardDescription>
              Estes ativos não têm vínculo, mas não estão no import atual — por isso não contam
              como pendência nem bloqueiam a calculadora. Você pode vinculá-los ou classificá-los
              agora, se quiser.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {pendentesForaDoImport.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum ativo corresponde à busca.</p>
            ) : (
              <ForaDoImportLista
                linhas={pendentesForaDoImport}
                alvos={alvos}
                statusPorChave={statusPorChave}
                salvandoChave={salvandoChave}
                onAcao={(ref, acao) => void handleAcaoLinha(ref, acao)}
              />
            )}
          </CardContent>
        </Card>
      )}

      {mostra("ignorados") && (
        <Card>
          <CardHeader>
            <CardTitle>Ignorados {contagem(linhasIgnorados.length, ignorados.length)}</CardTitle>
            <CardDescription>
              Ativos lidos do export mas substituídos por uma posição manual — o valor abaixo é só
              referência do CSV, não usado no cálculo (o motor usa a posição manual).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaIgnorados
              linhas={linhasIgnorados}
              filtrando={filtrando && ignorados.length > 0}
              statusPorChave={statusPorChave}
              salvandoChave={salvandoChave}
              onDesfazer={(chave) => void handleDesfazerIgnorar(chave)}
              onLimparFiltro={limparFiltro}
            />
          </CardContent>
        </Card>
      )}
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
