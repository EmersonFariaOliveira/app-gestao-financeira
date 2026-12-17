"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCentavosParaReais } from "@/core/money";
import { formatPp } from "@/components/painel/formato";
import type { Atencao } from "@/services/painel-service";

/** "O que merece atenção agora" (US4): clique filtra a tabela de alocação por alvo (estado no cliente). */
export function AtencaoAgora({
  atencao,
  filtroAlvoId,
  onFiltrar,
  onLimpar,
}: {
  atencao: Atencao;
  filtroAlvoId: string | null;
  onFiltrar: (alvoId: string) => void;
  onLimpar: () => void;
}) {
  const vazio = atencao.foraDaBanda.length === 0 && atencao.maioresFaltas.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>O que merece atenção agora</CardTitle>
        <CardDescription>Clique em um alvo para filtrar a tabela de alocação.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {vazio && <p className="text-sm text-muted-foreground">Nada fora da banda e nenhuma falta relevante.</p>}
        {atencao.foraDaBanda.length > 0 && (
          <div>
            <h3 className="mb-1 text-sm font-medium">Fora da banda</h3>
            <ul className="flex flex-wrap gap-2">
              {atencao.foraDaBanda.map((a) => (
                <li key={a.alvoId}>
                  <Button
                    variant={filtroAlvoId === a.alvoId ? "default" : "outline"}
                    size="sm"
                    aria-pressed={filtroAlvoId === a.alvoId}
                    onClick={() => onFiltrar(a.alvoId)}
                  >
                    {a.nomeAlvo} ({formatPp(a.desvioBps)})
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {atencao.maioresFaltas.length > 0 && (
          <div>
            <h3 className="mb-1 text-sm font-medium">Maiores faltas</h3>
            <ul className="flex flex-wrap gap-2">
              {atencao.maioresFaltas.map((a) => (
                <li key={a.alvoId}>
                  <Button
                    variant={filtroAlvoId === a.alvoId ? "default" : "outline"}
                    size="sm"
                    aria-pressed={filtroAlvoId === a.alvoId}
                    onClick={() => onFiltrar(a.alvoId)}
                  >
                    {a.nomeAlvo}: falta {formatCentavosParaReais(a.faltaCentavos)}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {filtroAlvoId !== null && (
          <div>
            <Button variant="ghost" size="sm" onClick={onLimpar}>
              Limpar filtro
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
