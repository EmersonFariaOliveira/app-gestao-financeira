"use client";

/** Tabela somente leitura dos ativos ignorados (substituídos por posição manual). */
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCentavosParaReais } from "@/core/money";
import { useSortableRows } from "@/hooks/use-sortable-rows";
import type { IgnoradoRow } from "@/services/mapeamento-service";

import { RotuloAtivo } from "./celulas";
import { chaveLinha } from "./tipos";

interface TabelaIgnoradosProps {
  linhas: IgnoradoRow[];
  filtrando: boolean;
  /** Rótulo do status único por chave (vem do serviço). */
  statusPorChave?: Record<string, { rotuloStatus: string }>;
  /** Chave de linha em salvamento (`csv:<chave>`), para desabilitar o botão. */
  salvandoChave?: string | null;
  /** Volta o ativo para pendente de vínculo. */
  onDesfazer: (chaveExport: string) => void;
  /** Zera busca e filtro de origem (botão do estado vazio por filtro). */
  onLimparFiltro?: () => void;
}

export function TabelaIgnorados({
  linhas,
  filtrando,
  statusPorChave,
  salvandoChave,
  onDesfazer,
  onLimparFiltro,
}: TabelaIgnoradosProps) {
  const ordenados = useSortableRows(linhas, {
    chaveExport: (i) => i.chaveExport,
    valorAtualCentavos: (i) => i.valorAtualCentavos,
    nomeAlvo: (i) => i.nomeAlvo ?? "",
  });

  if (linhas.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          {filtrando ? "Nenhum ativo corresponde à busca." : "Nenhum ativo marcado como ignorado."}
        </p>
        {filtrando && onLimparFiltro && (
          <Button size="sm" variant="outline" onClick={onLimparFiltro}>
            Limpar busca e filtro
          </Button>
        )}
      </div>
    );
  }

  return (
    <Table className="table-fixed min-w-[64rem]">
      <colgroup>
        <col />
        <col className="w-48" />
        <col className="w-64" />
        <col className="w-64" />
        <col className="w-40" />
      </colgroup>
      <TableHeader>
        <TableRow>
          <SortableTableHead
            sortDirection={ordenados.sortDirectionFor("chaveExport")}
            onSort={() => ordenados.toggleSort("chaveExport")}
          >
            Chave do export
          </SortableTableHead>
          <SortableTableHead
            className="text-right"
            title="Valor no CSV (não usado no cálculo)"
            sortDirection={ordenados.sortDirectionFor("valorAtualCentavos")}
            onSort={() => ordenados.toggleSort("valorAtualCentavos")}
          >
            Valor no CSV
          </SortableTableHead>
          <SortableTableHead
            sortDirection={ordenados.sortDirectionFor("nomeAlvo")}
            onSort={() => ordenados.toggleSort("nomeAlvo")}
          >
            Alvo
          </SortableTableHead>
          <TableHead>Posição manual</TableHead>
          <TableHead>Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ordenados.sortedRows.map((i) => (
          <TableRow key={i.chaveExport}>
            <TableCell className="max-w-64 whitespace-normal">
              <RotuloAtivo
                rotulo={i.chaveExport}
                manual={false}
                rotuloStatus={statusPorChave?.[i.chaveExport]?.rotuloStatus}
              />
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCentavosParaReais(i.valorAtualCentavos)}
            </TableCell>
            <TableCell>
              {i.nomeAlvo ?? (
                <span className="text-sm text-muted-foreground">Sem posição manual ainda</span>
              )}
            </TableCell>
            <TableCell>
              {i.posicaoManualPendente ? (
                <Button
                  size="sm"
                  variant="outline"
                  render={
                    <Link
                      href={`/posicoes-manuais?alvoId=${encodeURIComponent(i.alvoId ?? "")}&descricaoSugerida=${encodeURIComponent(i.chaveExport)}`}
                    />
                  }
                >
                  + Cadastrar posição manual
                </Button>
              ) : (
                <span className="text-sm text-muted-foreground">Já cadastrada</span>
              )}
            </TableCell>
            <TableCell>
              <Button
                size="sm"
                variant="outline"
                disabled={salvandoChave === chaveLinha("csv", i.chaveExport)}
                title="Volta o ativo para pendente de vínculo; ele passa a ser lido do export novamente."
                onClick={() => onDesfazer(i.chaveExport)}
              >
                Desfazer ignorar
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
