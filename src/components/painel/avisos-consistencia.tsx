"use client";

import Link from "next/link";
import { AlertTriangle, Info } from "lucide-react";

import { formatCentavosParaReais } from "@/core/money";
import type { AvisoConsistencia } from "@/core/consistencia/checagens";
import { formatPp } from "@/components/painel/formato";

/** Lista de avisos de consistência (feature 004, US2): título, detalhe, diferença, severidade e link "Corrigir". */
export function AvisosConsistencia({ avisos }: { avisos: AvisoConsistencia[] }) {
  if (avisos.length === 0) return null;
  return (
    <section aria-label="Avisos de consistência" className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {avisos.map((a) => {
          const bloqueante = a.severidade === "BLOQUEANTE";
          const Icone = bloqueante ? AlertTriangle : Info;
          return (
            <li
              key={`${a.tipo}-${a.destino}`}
              data-severidade={a.severidade}
              className={
                bloqueante
                  ? "flex flex-wrap items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
                  : "flex flex-wrap items-start gap-3 rounded-lg border border-border bg-muted/40 p-3"
              }
            >
              <Icone
                className={bloqueante ? "mt-0.5 size-4 text-destructive" : "mt-0.5 size-4 text-muted-foreground"}
                aria-hidden
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">
                  {a.titulo}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {bloqueante ? "Bloqueante" : "Informativo"}
                  </span>
                </span>
                <span className="text-sm text-muted-foreground">{a.detalhe}</span>
                {a.diferencaCentavos !== undefined && (
                  <span className="text-xs">Diferença: {formatCentavosParaReais(a.diferencaCentavos)}</span>
                )}
                {a.diferencaBps !== undefined && (
                  <span className="text-xs">Diferença: {formatPp(a.diferencaBps)}</span>
                )}
              </div>
              <Link href={a.destino} className="text-sm underline">
                Corrigir
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
