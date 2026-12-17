"use client";

/**
 * Tabelas antes/depois da simulação (feature 004, US7): por alvo e por
 * categoria. Só exibe números já calculados pelo motor (porAlvo/porCategoria)
 * — nenhuma conta aqui além de formatação (centavos → R$, bps → %).
 */
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBps, formatCentavosParaReais } from "@/core/money";
import { useSortableRows } from "@/hooks/use-sortable-rows";

export interface LinhaPorAlvo {
  alvoId: string;
  nome: string;
  percentualAntesBps: number;
  aporteCentavos: number;
  percentualDepoisBps: number;
  /** % alvo vigente (bps); só existe no cálculo ao vivo. */
  percentualAlvoBps?: number;
  /** Só existe no cálculo ao vivo (não é gravado na simulação salva). */
  deficitDepoisCentavos?: number;
}

export interface LinhaPorCategoria {
  categoria: string;
  percentualAntesBps: number;
  aporteCentavos: number;
  percentualDepoisBps: number;
}

export function SimulacaoTabelas({
  porAlvo,
  porCategoria,
}: {
  porAlvo: LinhaPorAlvo[];
  porCategoria: LinhaPorCategoria[];
}) {
  const alvos = useSortableRows(porAlvo, {
    nome: (l) => l.nome,
    percentualAntesBps: (l) => l.percentualAntesBps,
    aporteCentavos: (l) => l.aporteCentavos,
    percentualDepoisBps: (l) => l.percentualDepoisBps,
    percentualAlvoBps: (l) => l.percentualAlvoBps ?? 0,
    deficitDepoisCentavos: (l) => l.deficitDepoisCentavos ?? 0,
  });
  const categorias = useSortableRows(porCategoria, {
    categoria: (l) => l.categoria,
    percentualAntesBps: (l) => l.percentualAntesBps,
    aporteCentavos: (l) => l.aporteCentavos,
    percentualDepoisBps: (l) => l.percentualDepoisBps,
  });
  const mostrarAlvo = porAlvo.some((l) => l.percentualAlvoBps !== undefined);
  const mostrarDeficit = porAlvo.some((l) => l.deficitDepoisCentavos !== undefined);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Por alvo</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                sortDirection={alvos.sortDirectionFor("nome")}
                onSort={() => alvos.toggleSort("nome")}
              >
                Alvo
              </SortableTableHead>
              <SortableTableHead
                sortDirection={alvos.sortDirectionFor("percentualAntesBps")}
                onSort={() => alvos.toggleSort("percentualAntesBps")}
              >
                % antes
              </SortableTableHead>
              <SortableTableHead
                sortDirection={alvos.sortDirectionFor("aporteCentavos")}
                onSort={() => alvos.toggleSort("aporteCentavos")}
              >
                Aporte
              </SortableTableHead>
              <SortableTableHead
                sortDirection={alvos.sortDirectionFor("percentualDepoisBps")}
                onSort={() => alvos.toggleSort("percentualDepoisBps")}
              >
                % depois
              </SortableTableHead>
              {mostrarAlvo && (
                <SortableTableHead
                  sortDirection={alvos.sortDirectionFor("percentualAlvoBps")}
                  onSort={() => alvos.toggleSort("percentualAlvoBps")}
                >
                  % alvo
                </SortableTableHead>
              )}
              {mostrarDeficit && (
                <SortableTableHead
                  sortDirection={alvos.sortDirectionFor("deficitDepoisCentavos")}
                  onSort={() => alvos.toggleSort("deficitDepoisCentavos")}
                >
                  Déficit depois
                </SortableTableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {alvos.sortedRows.map((l) => (
              <TableRow key={l.alvoId}>
                <TableCell>{l.nome}</TableCell>
                <TableCell>{formatBps(l.percentualAntesBps)}</TableCell>
                <TableCell>{formatCentavosParaReais(l.aporteCentavos)}</TableCell>
                <TableCell>{formatBps(l.percentualDepoisBps)}</TableCell>
                {mostrarAlvo && (
                  <TableCell>
                    {l.percentualAlvoBps !== undefined ? formatBps(l.percentualAlvoBps) : "—"}
                  </TableCell>
                )}
                {mostrarDeficit && (
                  <TableCell>
                    {l.deficitDepoisCentavos !== undefined
                      ? formatCentavosParaReais(l.deficitDepoisCentavos)
                      : "—"}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Por categoria</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                sortDirection={categorias.sortDirectionFor("categoria")}
                onSort={() => categorias.toggleSort("categoria")}
              >
                Categoria
              </SortableTableHead>
              <SortableTableHead
                sortDirection={categorias.sortDirectionFor("percentualAntesBps")}
                onSort={() => categorias.toggleSort("percentualAntesBps")}
              >
                % atual
              </SortableTableHead>
              <SortableTableHead
                sortDirection={categorias.sortDirectionFor("aporteCentavos")}
                onSort={() => categorias.toggleSort("aporteCentavos")}
              >
                Aporte
              </SortableTableHead>
              <SortableTableHead
                sortDirection={categorias.sortDirectionFor("percentualDepoisBps")}
                onSort={() => categorias.toggleSort("percentualDepoisBps")}
              >
                % depois
              </SortableTableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categorias.sortedRows.map((l) => (
              <TableRow key={l.categoria}>
                <TableCell>{l.categoria}</TableCell>
                <TableCell>{formatBps(l.percentualAntesBps)}</TableCell>
                <TableCell>{formatCentavosParaReais(l.aporteCentavos)}</TableCell>
                <TableCell>{formatBps(l.percentualDepoisBps)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
