"use client";

import { useId, useState } from "react";
import { HelpCircle } from "lucide-react";

import { cn } from "@/lib/utils";

export const TEXTO_AJUDA = {
  banda:
    "Faixa de tolerância em torno do percentual alvo. Dentro dela o ativo é considerado em dia.",
  desvio:
    "Diferença entre o percentual atual e o percentual alvo do ativo ou categoria.",
  pendente:
    "Ativo importado que ainda não foi vinculado a um alvo. Enquanto houver pendências, o cálculo do aporte fica bloqueado.",
  baseCalculo:
    "Valor sobre o qual os percentuais são calculados: a carteira atual mais o aporte simulado.",
} as const;

/**
 * Ícone de ajuda focável por teclado. Mostra `texto` em hover e foco;
 * Esc fecha. O texto é ligado ao botão via aria-describedby.
 */
export function Ajuda({
  texto,
  rotulo = "Ajuda",
  className,
}: {
  texto: string;
  rotulo?: string;
  className?: string;
}) {
  const id = useId();
  const [hover, setHover] = useState(false);
  const [foco, setFoco] = useState(false);
  const [fechado, setFechado] = useState(false);
  const aberto = (hover || foco) && !fechado;

  return (
    <span
      className={cn("relative inline-flex align-middle", className)}
      onMouseEnter={() => {
        setHover(true);
        setFechado(false);
      }}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        aria-label={rotulo}
        aria-describedby={aberto ? id : undefined}
        onFocus={() => {
          setFoco(true);
          setFechado(false);
        }}
        onBlur={() => setFoco(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setFechado(true);
        }}
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <HelpCircle className="size-4" aria-hidden />
      </button>
      {aberto && (
        <span
          role="tooltip"
          id={id}
          className="absolute left-1/2 top-full z-50 mt-1 w-56 -translate-x-1/2 rounded-md border border-border bg-popover p-2 text-xs font-normal text-popover-foreground shadow-md"
        >
          {texto}
        </span>
      )}
    </span>
  );
}
