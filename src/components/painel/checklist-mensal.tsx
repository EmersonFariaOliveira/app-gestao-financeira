"use client";

import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ResultadoChecklist } from "@/core/checklist/checklist-mensal";
import { usePreferenciaLocal } from "@/hooks/use-preferencia-local";

/** Checklist mensal (feature 004, US3). Recolhido numa linha quando tudo concluído (expansível, preferência local). */
const MESES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "2026-11" -> "novembro/2026" (formatação de exibição; null se inválido). */
function formatarMesRef(mesRef: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(mesRef ?? "");
  if (!m) return null;
  const nome = MESES_PT[Number(m[2]) - 1];
  return nome ? `${nome}/${m[1]}` : null;
}

export function ChecklistMensal({
  checklist,
  mesRef,
}: {
  checklist: ResultadoChecklist;
  /** Mês de referência vigente "YYYY-MM" (painel.sessao.mesRef). */
  mesRef?: string | null;
}) {
  const mesFormatado = formatarMesRef(mesRef);
  const [expandido, setExpandido] = usePreferenciaLocal<boolean>("checklist-expandido", false);

  if (checklist.tudoConcluido && !expandido) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
        <span className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
          {mesFormatado ? `Mês de ${mesFormatado} concluído` : "Mês concluído"}
        </span>
        <Button variant="ghost" size="sm" onClick={() => setExpandido(true)} aria-expanded={false}>
          Expandir
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Checklist do mês</CardTitle>
        <CardDescription>Siga os passos na ordem; o próximo passo está destacado.</CardDescription>
        {checklist.tudoConcluido && (
          <div>
            <Button variant="ghost" size="sm" onClick={() => setExpandido(false)} aria-expanded>
              Recolher
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-2">
          {checklist.passos.map((p) => {
            const Icone = p.concluido ? CheckCircle2 : Circle;
            return (
              <li
                key={p.id}
                data-passo={p.id}
                data-proximo={p.proximo ? "true" : "false"}
                aria-current={p.proximo ? "step" : undefined}
                className={
                  p.proximo
                    ? "flex flex-wrap items-center gap-3 rounded-lg border-2 border-primary bg-primary/5 p-3"
                    : "flex flex-wrap items-center gap-3 rounded-lg border border-border p-3"
                }
              >
                <Icone
                  className={p.concluido ? "size-5 text-emerald-600" : "size-5 text-muted-foreground"}
                  aria-hidden
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">
                    {p.titulo}
                    <span className="sr-only">{p.concluido ? " (concluído)" : " (pendente)"}</span>
                    {p.proximo && (
                      <span className="ml-2 rounded bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                        Próximo passo
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">{p.referencia}</span>
                  {p.avisos.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
                      {p.avisos.map((a) => (
                        <li key={`${a.tipo}-${a.destino}`}>{a.titulo}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <Link href={p.destino} className="text-sm underline">
                  {p.concluido ? "Revisar" : "Ir"}
                  <span className="sr-only"> {p.titulo}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
