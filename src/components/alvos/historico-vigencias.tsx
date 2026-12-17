"use client";

import { useState } from "react";

import type { ActionResult } from "@/app/actions/alvos";
import { DiffVigenciaView } from "@/components/alvos/diff-vigencia";
import { Button } from "@/components/ui/button";
import type { DiffVigencia } from "@/core/vigencia/diff";
import type { VigenciaResumoDto } from "@/services/alvo-service";

const fmtData = (d: Date | string) =>
  new Date(d).toLocaleDateString("pt-BR", { timeZone: "UTC" });
const iso = (d: Date | string) => new Date(d).toISOString();

export function HistoricoVigencias({
  vigencias,
  comparar,
  desfazer,
}: {
  vigencias: VigenciaResumoDto[];
  comparar: (inicioA: string, inicioB: string) => Promise<ActionResult<DiffVigencia>>;
  desfazer: () => Promise<{ ok: boolean; erro?: string }>;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [diff, setDiff] = useState<DiffVigencia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function executarComparacao() {
    setErro(null);
    setDiff(null);
    const resp = await comparar(a, b);
    if (resp.ok) setDiff(resp.data);
    else setErro(resp.erro);
  }

  async function executarDesfazer() {
    setOcupado(true);
    setErro(null);
    try {
      const r = await desfazer();
      if (!r.ok) setErro(r.erro ?? "Não foi possível desfazer.");
      else setConfirmando(false);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2" aria-label="Vigências">
        {vigencias.map((v) => (
          <li
            key={iso(v.inicio)}
            className="flex flex-col gap-2 rounded-md border p-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="text-sm">
              <p className="font-medium">
                {v.nome ?? "Sem nome"} {v.fim === null && <span className="text-emerald-600">(atual)</span>}
              </p>
              <p className="text-muted-foreground">
                {fmtData(v.inicio)} → {v.fim ? fmtData(v.fim) : "em aberto"} · {v.qtdAlvos} alvo(s)
              </p>
              {v.descricao && <p className="text-muted-foreground">{v.descricao}</p>}
            </div>
            {v.fim === null && (
              <div className="flex flex-col items-start gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!v.desfazivel || ocupado}
                  onClick={() => setConfirmando(true)}
                >
                  Desfazer abertura
                </Button>
                {!v.desfazivel && v.motivoNaoDesfazivel && (
                  <span className="text-xs text-muted-foreground" data-testid="motivo-desfazer">
                    {v.motivoNaoDesfazivel}
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {confirmando && (
        <div role="alertdialog" aria-label="Confirmar desfazer" className="flex flex-col gap-2 rounded-md border border-destructive p-3 text-sm">
          <p>
            Desfazer a abertura da vigência atual reabre a anterior e restaura os vínculos. Confirmar?
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmando(false)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={() => void executarDesfazer()} disabled={ocupado}>
              Confirmar desfazer
            </Button>
          </div>
        </div>
      )}

      {vigencias.length >= 2 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Comparar vigências</h3>
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label className="flex flex-col gap-1">
              Vigência A
              <select className="rounded-md border bg-background p-2" value={a} onChange={(e) => setA(e.target.value)}>
                <option value="">Selecione</option>
                {vigencias.map((v) => (
                  <option key={iso(v.inicio)} value={iso(v.inicio)}>
                    {v.nome ?? "Sem nome"} — {fmtData(v.inicio)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Vigência B
              <select className="rounded-md border bg-background p-2" value={b} onChange={(e) => setB(e.target.value)}>
                <option value="">Selecione</option>
                {vigencias.map((v) => (
                  <option key={iso(v.inicio)} value={iso(v.inicio)}>
                    {v.nome ?? "Sem nome"} — {fmtData(v.inicio)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" variant="outline" disabled={!a || !b || a === b} onClick={() => void executarComparacao()}>
              Comparar
            </Button>
          </div>
          {diff && <DiffVigenciaView diff={diff} />}
        </div>
      )}

      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
