import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants, Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EmptyStateAcao = {
  rotulo: string;
  href?: string;
  onClick?: () => void;
};

export function EmptyState({
  titulo,
  descricao,
  acao,
  icone,
  className,
}: {
  titulo: string;
  descricao?: string;
  acao?: EmptyStateAcao;
  icone?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center",
        className,
      )}
    >
      {icone && (
        <div aria-hidden className="text-muted-foreground">
          {icone}
        </div>
      )}
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {descricao && (
        <p className="max-w-md text-sm text-muted-foreground">{descricao}</p>
      )}
      {acao &&
        (acao.href ? (
          <Link href={acao.href} className={cn(buttonVariants(), "mt-2")}>
            {acao.rotulo}
          </Link>
        ) : (
          <Button type="button" className="mt-2" onClick={acao.onClick}>
            {acao.rotulo}
          </Button>
        ))}
    </div>
  );
}
