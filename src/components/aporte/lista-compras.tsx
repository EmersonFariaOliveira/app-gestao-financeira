"use client";

/**
 * Exportar lista de compras (FR-034): gera texto/CSV via action (o formato
 * vem do núcleo, não daqui), copia para a área de transferência e baixa o CSV.
 */
import { useState } from "react";
import { toast } from "sonner";

import { gerarListaCompras } from "@/app/actions/aporte";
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
import type { GerarListaComprasOutput, LinhaAporte } from "@/services/aporte-service";

function dataLocalAAAAMMDD(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}

export function ListaComprasBotao({ linhas }: { linhas: LinhaAporte[] }) {
  const [aberto, setAberto] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [saida, setSaida] = useState<GerarListaComprasOutput | null>(null);

  async function abrir() {
    setGerando(true);
    try {
      const resp = await gerarListaCompras(linhas);
      if (!resp.ok) {
        toast.error(resp.erro);
        return;
      }
      setSaida(resp.data);
      setAberto(true);
    } finally {
      setGerando(false);
    }
  }

  async function copiar() {
    if (!saida) return;
    try {
      await navigator.clipboard.writeText(saida.texto);
      toast.success("Lista copiada.");
    } catch {
      toast.error("Não foi possível copiar — selecione o texto e copie manualmente.");
    }
  }

  function baixarCsv() {
    if (!saida) return;
    const blob = new Blob([saida.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lista-compras-${dataLocalAAAAMMDD()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Button
        variant="outline"
        disabled={gerando || linhas.length === 0}
        onClick={() => void abrir()}
      >
        {gerando ? "Gerando…" : "Exportar lista de compras"}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lista de compras</DialogTitle>
            <DialogDescription>
              Alvos com mais de um ativo listam os candidatos — a escolha é sua.
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">
            {saida?.texto}
          </pre>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
            <Button variant="outline" onClick={() => void copiar()}>
              Copiar texto
            </Button>
            <Button onClick={baixarCsv}>Baixar CSV</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
