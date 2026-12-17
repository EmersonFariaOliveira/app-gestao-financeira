"use client";

/**
 * Sugestão de vínculo (feature 004, R8/FR-027) exibida num ativo pendente.
 * Só apresenta o que o serviço calculou (`SugestaoVinculo`) — nunca decide
 * nem aplica sozinha: o usuário confirma ou troca.
 */
import { Button } from "@/components/ui/button";
import type { SugestaoVinculo } from "@/core/vinculo/sugestao";

export function textoMotivoSugestao(s: Pick<SugestaoVinculo, "motivo" | "referencia">): string {
  switch (s.motivo) {
    case "NOME_IGUAL_ALVO":
      return "nome igual ao do alvo";
    case "PARECIDO_ALVO":
      return "nome parecido com o do alvo";
    case "PARECIDO_ATIVO":
      return s.referencia
        ? `parecido com o ativo já vinculado "${s.referencia}"`
        : "parecido com um ativo já vinculado";
  }
}

export function SugestaoVinculoBox({
  sugestao,
  desabilitado,
  onConfirmar,
  onTrocar,
}: {
  sugestao: SugestaoVinculo;
  desabilitado?: boolean;
  onConfirmar: () => void;
  onTrocar: () => void;
}) {
  return (
    <div
      data-testid="sugestao-vinculo"
      className="flex flex-wrap items-center gap-2 rounded-md border border-sky-400/50 bg-sky-400/5 px-2 py-1.5 text-sm"
    >
      <span>
        Sugestão: <strong>{sugestao.alvoNome}</strong>{" "}
        <span className="text-muted-foreground">({textoMotivoSugestao(sugestao)})</span>
      </span>
      <Button size="sm" disabled={desabilitado} onClick={onConfirmar}>
        Confirmar sugestão
      </Button>
      <Button size="sm" variant="outline" disabled={desabilitado} onClick={onTrocar}>
        Trocar
      </Button>
    </div>
  );
}
