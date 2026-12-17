"use client";

/**
 * Simulações salvas (FR-033): lista, reabre mostrando os números GRAVADOS
 * (nunca recalcula), exclui com confirmação e toast "Desfazer" (8 s).
 * Simulação nunca registra aporte.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  excluirSimulacao,
  listarSimulacoes,
  obterSimulacao,
  restaurarSimulacao,
} from "@/app/actions/aporte";
import {
  SimulacaoTabelas,
  type LinhaPorAlvo,
} from "@/components/aporte/simulacao-tabelas";
import { CompararSimulacoes } from "@/components/aporte/comparar-simulacoes";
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
import { EmptyState } from "@/components/ui/empty-state";
import { formatCentavosParaReais } from "@/core/money";
import type { SimulacaoCompleta, SimulacaoResumo } from "@/services/aporte-service";

function formatarData(d: Date | string): string {
  return new Date(d).toLocaleDateString("pt-BR");
}

export function SimulacoesSalvas({ refreshKey }: { refreshKey: number }) {
  const [itens, setItens] = useState<SimulacaoResumo[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<SimulacaoCompleta | null>(null);
  const [excluindo, setExcluindo] = useState<SimulacaoResumo | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [comparacao, setComparacao] = useState<[SimulacaoCompleta, SimulacaoCompleta] | null>(
    null,
  );

  function alternarMarca(id: string) {
    setMarcadas((atual) =>
      atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id].slice(-2),
    );
  }

  async function comparar() {
    const [ra, rb] = await Promise.all(marcadas.map((id) => obterSimulacao(id)));
    if (!ra?.ok || !rb?.ok) {
      toast.error((!ra?.ok ? ra?.erro : rb?.ok === false ? rb.erro : undefined) ?? "Erro ao comparar.");
      return;
    }
    setComparacao([ra.data, rb.data]);
  }

  const carregar = useCallback(async () => {
    const resp = await listarSimulacoes();
    if (!resp.ok) {
      setErro(resp.erro);
      return;
    }
    setErro(null);
    setItens(resp.data);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar, refreshKey]);

  async function reabrir(id: string) {
    const resp = await obterSimulacao(id);
    if (!resp.ok) {
      toast.error(resp.erro);
      return;
    }
    setAberta(resp.data);
  }

  async function confirmarExclusao(s: SimulacaoResumo) {
    setExcluindo(null);
    const resp = await excluirSimulacao(s.id);
    if (!resp.ok) {
      toast.error(resp.erro);
      return;
    }
    const snapshot = resp.data.snapshot;
    toast.success(`Simulação "${s.nome}" excluída.`, {
      duration: 8000,
      action: {
        label: "Desfazer",
        onClick: () => {
          void (async () => {
            const r = await restaurarSimulacao(snapshot);
            if (!r.ok) {
              toast.error(r.erro);
              return;
            }
            toast.success("Exclusão desfeita.");
            await carregar();
          })();
        },
      },
    });
    await carregar();
  }

  const nomes: Record<string, string> = {
    ...Object.fromEntries((aberta?.resultado.linhas ?? []).map((l) => [l.alvo_id, l.nome_alvo])),
    ...((aberta?.resultado as { nomesPorAlvoId?: Record<string, string> } | undefined)
      ?.nomesPorAlvoId ?? {}),
  };
  const linhasAlvo: LinhaPorAlvo[] = (aberta?.resultado.porAlvo ?? []).map((l) => ({
    ...l,
    nome: nomes[l.alvoId] ?? l.alvoId,
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Simulações salvas</CardTitle>
        <CardDescription>
          Guardam os números exibidos na hora de salvar — reabrir não recalcula. Nenhuma
          simulação registra aporte.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {erro && <p className="text-sm text-destructive">{erro}</p>}
        {itens.length === 0 ? (
          <EmptyState
            titulo="Nenhuma simulação salva"
            descricao="Calcule um aporte e use “Salvar simulação” para comparar cenários depois."
          />
        ) : (
          <ul className="flex flex-col divide-y">
            {itens.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  aria-label={`Selecionar ${s.nome} para comparar`}
                  checked={marcadas.includes(s.id)}
                  onChange={() => alternarMarca(s.id)}
                />
                <div className="flex-1">
                  <p className="font-medium">{s.nome}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatarData(s.criadoEm)} · mês {s.mesReferencia} ·{" "}
                    {formatCentavosParaReais(s.valorTotalCentavos)}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => void reabrir(s.id)}>
                  Reabrir
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setExcluindo(s)}>
                  Excluir
                </Button>
              </li>
            ))}
          </ul>
        )}
        {itens.length >= 2 && (
          <div className="mt-3 flex items-center gap-3 text-sm">
            <Button
              size="sm"
              variant="outline"
              disabled={marcadas.length !== 2}
              onClick={() => void comparar()}
            >
              Comparar selecionadas
            </Button>
            <span className="text-xs text-muted-foreground">
              Marque duas simulações para compará-las lado a lado.
            </span>
          </div>
        )}
      </CardContent>

      <Dialog open={comparacao !== null} onOpenChange={(o) => !o && setComparacao(null)}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Comparar simulações</DialogTitle>
            <DialogDescription>
              Números gravados, sem recálculo. Diferença = B − A.
            </DialogDescription>
          </DialogHeader>
          {comparacao && <CompararSimulacoes a={comparacao[0]} b={comparacao[1]} />}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={aberta !== null} onOpenChange={(o) => !o && setAberta(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{aberta?.nome}</DialogTitle>
            <DialogDescription>
              {aberta
                ? `Total ${formatCentavosParaReais(aberta.valorTotalCentavos)} · mês ${aberta.mesReferencia} · salva em ${formatarData(aberta.criadoEm)}. Números gravados, sem recálculo.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {aberta && !aberta.sessaoAindaVigente && (
            <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-sm">
              Aviso: a sessão de import usada nesta simulação não é mais a vigente — os
              números podem não refletir a carteira atual.
            </p>
          )}
          {aberta && (
            <SimulacaoTabelas
              porAlvo={linhasAlvo}
              porCategoria={aberta.resultado.porCategoria}
            />
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={excluindo !== null} onOpenChange={(o) => !o && setExcluindo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir simulação?</DialogTitle>
            <DialogDescription>
              {excluindo
                ? `A simulação "${excluindo.nome}" será removida da lista. Não afeta aportes registrados nem posições. Você poderá desfazer por alguns segundos.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button
              variant="destructive"
              onClick={() => excluindo && void confirmarExclusao(excluindo)}
            >
              Confirmar exclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
