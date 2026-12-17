"use client";

/**
 * src/hooks/use-sortable-rows.ts — ordenação client-side genérica para as
 * tabelas do app (usada junto com `SortableTableHead`,
 * src/components/ui/table.tsx).
 *
 * Regra de camada (CLAUDE.md): os dados já chegam prontos das server
 * actions/services — este hook só reordena o array em memória para
 * exibição, nunca recalcula nem reconsulta nada. Colunas de moeda
 * (centavos) e percentual (bps) devem ter um accessor que devolve o
 * inteiro bruto (nunca convertido para float); a formatação
 * (`formatCentavosParaReais`/`formatBps`) continua sendo só de exibição.
 */
import { useMemo, useState } from "react";

export type SortDirection = "asc" | "desc";

/** Um accessor por coluna ordenável: devolve o valor bruto usado na comparação (string, número, ou timestamp em ms para datas). */
export type SortAccessors<T, K extends string> = Record<
  K,
  (row: T) => string | number
>;

export interface UseSortableRowsResult<T, K extends string> {
  /** Linhas ordenadas (ou as originais, na ordem recebida, enquanto nenhuma coluna estiver ativa). */
  sortedRows: T[];
  sortKey: K | null;
  direction: SortDirection;
  /** Clique no cabeçalho: primeira vez ordena asc; clique de novo na mesma coluna alterna asc/desc; clique em outra coluna reinicia em asc. */
  toggleSort: (key: K) => void;
  /** Direção ativa para uma coluna específica, ou `undefined` se ela não é a coluna ordenada no momento — usado para `aria-sort`/ícone do `SortableTableHead`. */
  sortDirectionFor: (key: K) => SortDirection | undefined;
}

/** Critério secundário de uma coluna: accessor + direção FIXA (não acompanha a inversão da coluna primária). */
export interface SortTiebreaker<T> {
  accessor: (row: T) => string | number;
  direction: SortDirection;
}

/** Desempates opcionais por coluna, aplicados em ordem antes do desempate por índice original. */
export type SortTiebreakers<T, K extends string> = Partial<
  Record<K, SortTiebreaker<T>[]>
>;

/** Comparação única: número vs. número por subtração; demais por `localeCompare` pt-BR numérico. */
function compararValores(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR", {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Núcleo puro da ordenação — extraído de `useSortableRows` para ser
 * reutilizável fora de um componente React que já tem seu próprio estado de
 * `sortKey`/`direction` (ex.: sub-linhas de alvo dentro de um grupo de tag em
 * `src/app/rendimento/page.tsx`, que precisam ordenar pelo MESMO critério já
 * ativo na tabela pai em vez de manter um estado de ordenação próprio e
 * dessincronizado). `sortKey: null` devolve `rows` na ordem recebida, sem
 * cópia — mesmo comportamento "sem coluna ativa" do hook.
 *
 * `tiebreakers` (opcional) define critérios secundários por coluna, com
 * direção própria e fixa; valem só quando a coluna é a ativa.
 */
export function ordenarLinhas<T, K extends string>(
  rows: T[],
  accessors: SortAccessors<T, K>,
  sortKey: K | null,
  direction: SortDirection,
  tiebreakers?: SortTiebreakers<T, K>,
): T[] {
  if (!sortKey) return rows;
  const accessor = accessors[sortKey];
  const secundarios = tiebreakers?.[sortKey] ?? [];
  const decorado = rows.map((row, indiceOriginal) => ({
    row,
    valor: accessor(row),
    indiceOriginal,
  }));
  decorado.sort((a, b) => {
    let cmp = compararValores(a.valor, b.valor);
    if (direction === "desc") cmp = -cmp;
    for (const sec of secundarios) {
      if (cmp !== 0) break;
      const c = compararValores(sec.accessor(a.row), sec.accessor(b.row));
      cmp = sec.direction === "desc" ? -c : c;
    }
    // desempate por indiceOriginal sempre crescente (nunca invertido) para ordenação estável de verdade
    return cmp === 0 ? a.indiceOriginal - b.indiceOriginal : cmp;
  });
  return decorado.map((d) => d.row);
}

export function useSortableRows<T, K extends string>(
  rows: T[],
  accessors: SortAccessors<T, K>,
  tiebreakers?: SortTiebreakers<T, K>,
): UseSortableRowsResult<T, K> {
  const [sortKey, setSortKey] = useState<K | null>(null);
  const [direction, setDirection] = useState<SortDirection>("asc");

  const sortedRows = useMemo(() => {
    return ordenarLinhas(rows, accessors, sortKey, direction, tiebreakers);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `accessors`/`tiebreakers` são recriados a cada render nos call sites; incluí-lo forçaria reordenação desnecessária a cada render sem mudar o resultado.
  }, [rows, sortKey, direction]);

  function toggleSort(key: K) {
    if (sortKey !== key) {
      setSortKey(key);
      setDirection("asc");
      return;
    }
    setDirection((d) => (d === "asc" ? "desc" : "asc"));
  }

  function sortDirectionFor(key: K): SortDirection | undefined {
    return sortKey === key ? direction : undefined;
  }

  return { sortedRows, sortKey, direction, toggleSort, sortDirectionFor };
}
