"use client";

/**
 * src/components/rendimento/ajuda.tsx — ícone de ajuda acessível. Botão com
 * aria-label (não só `title`), abre ao clicar/focar/passar o mouse e fecha
 * com Esc ou ao sair do foco. Carrega o texto longo que antes ficava na
 * descrição dos cards.
 */
import { useId, useState } from "react";
import { CircleHelp } from "lucide-react";

import { cn } from "@/lib/utils";

export function Ajuda({
  rotulo,
  children,
  className,
  ancora = "icone",
}: {
  /** Nome do assunto, usado no aria-label ("Ajuda sobre <rotulo>"). */
  rotulo: string;
  children: React.ReactNode;
  className?: string;
  /**
   * "icone" (padrão): o popover nasce no ícone. "container": ancora no
   * ancestral `relative` mais próximo (ex.: o card), ocupando só a largura
   * dele — nunca cobre cards vizinhos nem sai da viewport.
   */
  ancora?: "icone" | "container";
}) {
  const id = useId();
  const [fixado, setFixado] = useState(false);
  const [hover, setHover] = useState(false);
  const aberto = fixado || hover;

  return (
    <span
      className={cn("inline-flex align-middle", ancora === "icone" && "relative", className)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFixado(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setFixado(false);
          setHover(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={`Ajuda sobre ${rotulo}`}
        aria-expanded={aberto}
        aria-describedby={aberto ? id : undefined}
        onClick={() => setFixado((v) => !v)}
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <CircleHelp className="size-4" aria-hidden />
      </button>
      {aberto && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "absolute top-full z-30 mt-1 rounded-md border border-border bg-popover p-3 text-xs font-normal tracking-normal normal-case leading-relaxed whitespace-normal text-popover-foreground shadow-md",
            ancora === "container"
              ? "inset-x-0"
              : "left-0 w-64 max-w-[min(16rem,calc(100vw-2rem))]",
          )}
        >
          {children}
        </span>
      )}
    </span>
  );
}
