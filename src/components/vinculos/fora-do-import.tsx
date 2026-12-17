"use client";

/**
 * Seção "Sem vínculo, fora do import vigente" (feature 004): ativos sem
 * vínculo que não estão no import atual — não contam como pendência nem
 * bloqueiam a calculadora, mas podem ser vinculados/classificados. Estado
 * local: só o rascunho do select de alvo por linha.
 */
import { useState } from "react";

import type { AlvoParaDropdown } from "@/app/actions/vinculos";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

import { BadgeStatus, OpcoesAlvo, valorOuTraco } from "./celulas";
import { chaveLinha, type AcaoVinculo, type RefLinha } from "./tipos";

interface LinhaForaImport {
  chaveExport: string;
  valorAtualCentavos: number | null;
}

export function ForaDoImportLista({
  linhas,
  alvos,
  statusPorChave,
  salvandoChave,
  onAcao,
}: {
  linhas: LinhaForaImport[];
  alvos: AlvoParaDropdown[];
  statusPorChave: Record<string, { rotuloStatus: string }>;
  salvandoChave: string | null;
  onAcao: (ref: RefLinha, acao: AcaoVinculo) => void;
}) {
  const [rascunho, setRascunho] = useState<Record<string, string>>({});

  return (
    <div className="flex flex-col gap-2">
      {linhas.map((p) => {
        const key = chaveLinha("csv", p.chaveExport);
        const salvando = salvandoChave === key;
        const ref: RefLinha = { key, rawId: p.chaveExport, origem: "csv", rotulo: p.chaveExport };
        const alvoId = rascunho[key] ?? alvos[0]?.id ?? "";
        return (
          <div
            key={key}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
          >
            <span className="flex items-center gap-1.5 font-medium">
              {p.chaveExport}
              <BadgeStatus rotulo={statusPorChave[p.chaveExport]?.rotuloStatus} />
            </span>
            <span className="text-sm text-muted-foreground">{valorOuTraco(p.valorAtualCentavos)}</span>
            <Select
              aria-label={`Alvo para ${p.chaveExport}`}
              value={alvoId}
              onChange={(e) => setRascunho((prev) => ({ ...prev, [key]: e.target.value }))}
            >
              {alvos.length === 0 && <option value="">Nenhum alvo cadastrado</option>}
              <OpcoesAlvo alvos={alvos} />
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={salvando || alvoId === ""}
              onClick={() => onAcao(ref, { tipo: "alvo", alvoId })}
            >
              Vincular
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={salvando}
              onClick={() => onAcao(ref, { tipo: "fora" })}
            >
              Marcar fora da carteira
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={salvando}
              onClick={() => onAcao(ref, { tipo: "reserva" })}
            >
              Marcar reserva de emergência
            </Button>
          </div>
        );
      })}
    </div>
  );
}
