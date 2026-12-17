"use client";

/**
 * Barra de ações em lote (feature 004, FR-028): aparece com 1+ ativos
 * selecionados e abre um Dialog de confirmação listando exatamente quais
 * serão afetados e o novo estado, antes de chamar o serviço.
 */
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type EstadoLote = "FORA_DA_CARTEIRA" | "RESERVA";

export const ROTULO_ESTADO_LOTE: Record<EstadoLote, string> = {
  FORA_DA_CARTEIRA: "Fora da carteira",
  RESERVA: "Reserva de emergência",
};

export function BarraAcoesEmLote({
  quantidade,
  onEscolher,
  onLimpar,
}: {
  quantidade: number;
  onEscolher: (estado: EstadoLote) => void;
  onLimpar: () => void;
}) {
  if (quantidade === 0) return null;
  return (
    <div
      role="region"
      aria-label="Ações em lote"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"
    >
      <span>
        {quantidade} {quantidade === 1 ? "selecionado" : "selecionados"}
      </span>
      <Button size="sm" variant="outline" onClick={() => onEscolher("FORA_DA_CARTEIRA")}>
        Marcar fora da carteira
      </Button>
      <Button size="sm" variant="outline" onClick={() => onEscolher("RESERVA")}>
        Marcar reserva de emergência
      </Button>
      <Button size="sm" variant="ghost" onClick={onLimpar}>
        Limpar seleção
      </Button>
    </div>
  );
}

export function DialogConfirmarLote({
  estado,
  rotulos,
  processando,
  onConfirmar,
  onCancelar,
}: {
  estado: EstadoLote | null;
  rotulos: string[];
  processando: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <Dialog
      open={estado !== null}
      onOpenChange={(aberto) => {
        if (!aberto) onCancelar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Marcar {rotulos.length} {rotulos.length === 1 ? "ativo" : "ativos"} como{" "}
            {estado ? ROTULO_ESTADO_LOTE[estado].toLowerCase() : ""}?
          </DialogTitle>
          <DialogDescription>
            Eles deixam de participar dos déficits e do aporte, e perdem o alvo atual. Você pode
            desfazer logo após a confirmação.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm" data-testid="lista-afetados">
          {rotulos.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />} disabled={processando}>
            Cancelar
          </DialogClose>
          <Button onClick={onConfirmar} disabled={processando}>
            {processando ? "Aplicando…" : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
