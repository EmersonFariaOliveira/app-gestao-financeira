"use client";

/**
 * src/components/rendimento/tabelas.tsx — tabelas ordenáveis da tela 6.10:
 * `TabelaRendimentoPorAtivo` (reserva/fora da carteira/pendentes) e
 * `TabelaTagsEAlvos` (accordion tag -> alvos). Só apresentação: ordenar é
 * exibição; nenhum agregado é calculado (grupo "Sem tag" não tem agregado).
 */
import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import type {
  RendimentoAtivoForaDaCarteira,
  RendimentoPeriodo,
  RendimentoPorAlvo,
  RendimentoPorTag,
} from "@/services/rendimento-service";
import { Button } from "@/components/ui/button";
import { CardAction } from "@/components/ui/card";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TagBadge } from "@/components/ui/tag-badge";
import { Ajuda } from "@/components/rendimento/ajuda";
import { CelulaRendimento, CelulaValorAbsoluto } from "@/components/rendimento/celulas";
import { ordenarLinhas, useSortableRows } from "@/hooks/use-sortable-rows";
import type { SortDirection } from "@/hooks/use-sortable-rows";
import { cn } from "@/lib/utils";

// Larguras idênticas entre as duas tabelas (colunas numéricas alinhadas de um
// card para o outro). Investido/atual somem em telas estreitas.
const COL_ROTULO = "w-64 min-w-48";
const COL_VALOR_ABSOLUTO = "hidden w-32 min-w-28 md:table-cell";
const COL_RENDIMENTO = "w-56 min-w-40";

/** Ajuda do cabeçalho "Rendimento no período" (mesma nota nas duas tabelas). */
function AjudaRendimentoNoPeriodo() {
  return (
    <Ajuda rotulo="Rendimento no período" ancora="container">
      Considera só os ativos presentes no início e no fim do período. Ativos comprados ou vendidos no meio ficam de
      fora — por isso este valor pode não bater com a diferença entre o rendimento total no fim e no início.
    </Ajuda>
  );
}

function Traco() {
  return <span className="text-muted-foreground">—</span>;
}

/** Ordem padrão: rendimento R$ desc, nulos ("sem histórico") por último — nunca omitidos. */
const valorOrdenacao = (p: RendimentoPeriodo) => p.rendimentoCentavos ?? Number.NEGATIVE_INFINITY;

export function TabelaRendimentoPorAtivo({ itens }: { itens: RendimentoAtivoForaDaCarteira[] }) {
  const itensNaOrdemPadrao = useMemo(
    () => [...itens].sort((a, b) => valorOrdenacao(b.rendimento) - valorOrdenacao(a.rendimento)),
    [itens],
  );

  const ordenados = useSortableRows(itensNaOrdemPadrao, {
    ativo: (i) => i.chaveExport,
    rendimentoCentavos: (i) => valorOrdenacao(i.rendimento),
  });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <SortableTableHead
            className={COL_ROTULO}
            sortDirection={ordenados.sortDirectionFor("ativo")}
            onSort={() => ordenados.toggleSort("ativo")}
          >
            Ativo
          </SortableTableHead>
          <TableHead className={cn(COL_VALOR_ABSOLUTO, "text-right")}>Valor investido</TableHead>
          <TableHead className={cn(COL_VALOR_ABSOLUTO, "text-right")}>Valor atual</TableHead>
          <TableHead className={cn(COL_RENDIMENTO, "text-right")}>Rendimento total</TableHead>
          <SortableTableHead
            className={cn(COL_RENDIMENTO, "text-right")}
            sortDirection={ordenados.sortDirectionFor("rendimentoCentavos")}
            onSort={() => ordenados.toggleSort("rendimentoCentavos")}
            ajuda={<AjudaRendimentoNoPeriodo />}
          >
            Rendimento no período
          </SortableTableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ordenados.sortedRows.map((item) => (
          <TableRow key={item.chaveExport}>
            <TableCell className={cn(COL_ROTULO, "max-w-64 truncate font-medium")} title={item.chaveExport}>
              {item.chaveExport}
            </TableCell>
            <TableCell className={cn(COL_VALOR_ABSOLUTO, "text-right text-muted-foreground")}>
              <CelulaValorAbsoluto
                centavos={item.rendimento.pontoFim.valorInvestidoCentavos}
                className="text-muted-foreground"
              />
            </TableCell>
            <TableCell className={cn(COL_VALOR_ABSOLUTO, "text-right")}>
              <CelulaValorAbsoluto
                centavos={item.rendimento.pontoFim.valorAtualCentavos}
                className="text-muted-foreground"
              />
            </TableCell>
            <TableCell className={cn(COL_RENDIMENTO, "text-right")}>
              <CelulaRendimento
                centavos={item.rendimento.pontoFim.rendimentoCentavos}
                pct={item.rendimento.pontoFim.rendimentoPct}
              />
            </TableCell>
            <TableCell className={cn(COL_RENDIMENTO, "text-right")}>
              <CelulaRendimento
                centavos={item.rendimento.rendimentoCentavos}
                pct={item.rendimento.rendimentoPct}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const CHAVE_SEM_TAG = "__sem_tag__";

const ACCESSORS_RENDIMENTO_ALVO = {
  rendimentoCentavos: (a: RendimentoPorAlvo) => valorOrdenacao(a.rendimento),
};

/** Botão "Recolher tudo"/"Expandir tudo" + a tabela accordion, com estado compartilhado via `useAccordionTags`. */
export function useAccordionTags(porTag: RendimentoPorTag[], porAlvo: RendimentoPorAlvo[]) {
  const alvosSemTag = porAlvo.filter((a) => a.tag === null);
  // Conjunto de grupos RECOLHIDOS (vazio = tudo expandido no 1º load).
  const [colapsados, setColapsados] = useState<Set<string>>(new Set());

  const alternar = (chave: string) =>
    setColapsados((prev) => {
      const proximo = new Set(prev);
      if (proximo.has(chave)) proximo.delete(chave);
      else proximo.add(chave);
      return proximo;
    });

  const todasAsChaves = [...porTag.map((t) => t.tag), ...(alvosSemTag.length > 0 ? [CHAVE_SEM_TAG] : [])];
  const tudoRecolhido = todasAsChaves.length > 0 && todasAsChaves.every((c) => colapsados.has(c));

  return {
    alvosSemTag,
    colapsados,
    alternar,
    tudoRecolhido,
    alternarTudo: () => setColapsados(tudoRecolhido ? new Set() : new Set(todasAsChaves)),
  };
}

export function BotaoRecolherTudo({ tudoRecolhido, onClick }: { tudoRecolhido: boolean; onClick: () => void }) {
  return (
    <CardAction>
      <Button variant="outline" size="sm" onClick={onClick}>
        {tudoRecolhido ? "Expandir tudo" : "Recolher tudo"}
      </Button>
    </CardAction>
  );
}

export function TabelaTagsEAlvos({
  porTag,
  porAlvo,
  accordion,
}: {
  porTag: RendimentoPorTag[];
  porAlvo: RendimentoPorAlvo[];
  accordion: ReturnType<typeof useAccordionTags>;
}) {
  const { alvosSemTag, colapsados, alternar } = accordion;
  const grupos = useSortableRows(porTag, { rendimentoCentavos: (t) => valorOrdenacao(t.rendimento) });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className={COL_ROTULO}>Tag / alvo</TableHead>
          <TableHead className={cn(COL_VALOR_ABSOLUTO, "text-right")}>Valor investido</TableHead>
          <TableHead className={cn(COL_VALOR_ABSOLUTO, "text-right")}>Valor atual</TableHead>
          <TableHead className={cn(COL_RENDIMENTO, "text-right")}>Rendimento total</TableHead>
          <SortableTableHead
            className={cn(COL_RENDIMENTO, "text-right")}
            sortDirection={grupos.sortDirectionFor("rendimentoCentavos")}
            onSort={() => grupos.toggleSort("rendimentoCentavos")}
            ajuda={<AjudaRendimentoNoPeriodo />}
          >
            Rendimento no período
          </SortableTableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {grupos.sortedRows.map((t) => (
          <LinhaGrupoTag
            key={t.tag}
            expandido={!colapsados.has(t.tag)}
            onToggle={() => alternar(t.tag)}
            rendimento={t.rendimento}
            rotulo={<TagBadge tag={t.tag} />}
            alvos={porAlvo.filter((a) => a.tag === t.tag)}
            sortKey={grupos.sortKey}
            sortDirection={grupos.direction}
          />
        ))}
        {alvosSemTag.length > 0 && (
          <LinhaGrupoTag
            expandido={!colapsados.has(CHAVE_SEM_TAG)}
            onToggle={() => alternar(CHAVE_SEM_TAG)}
            rendimento={null}
            rotulo={<span className="text-sm font-semibold text-foreground">Sem tag</span>}
            alvos={alvosSemTag}
            sortKey={grupos.sortKey}
            sortDirection={grupos.direction}
          />
        )}
      </TableBody>
    </Table>
  );
}

/**
 * Linha de grupo (tag, ou "Sem tag") + alvos quando expandido. `rendimento:
 * null` = grupo sem agregado (só "Sem tag"): colunas mostram "—". O mesmo
 * critério de ordenação dos grupos é reaplicado aos alvos via `ordenarLinhas`.
 */
function LinhaGrupoTag({
  expandido,
  onToggle,
  rendimento,
  rotulo,
  alvos,
  sortKey,
  sortDirection,
}: {
  expandido: boolean;
  onToggle: () => void;
  rendimento: RendimentoPeriodo | null;
  rotulo: React.ReactNode;
  alvos: RendimentoPorAlvo[];
  sortKey: "rendimentoCentavos" | null;
  sortDirection: SortDirection;
}) {
  const alvosOrdenados = ordenarLinhas(
    alvos,
    ACCESSORS_RENDIMENTO_ALVO,
    sortKey ?? "rendimentoCentavos",
    sortKey === null ? "desc" : sortDirection,
  );

  return (
    <>
      <TableRow className="border-t-2 border-border bg-muted/40 hover:bg-muted/50">
        <TableCell className={cn(COL_ROTULO, "py-3")}>
          <button
            type="button"
            aria-expanded={expandido}
            onClick={onToggle}
            className="inline-flex items-center gap-2 rounded-sm text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ChevronRight
              className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expandido && "rotate-90")}
              aria-hidden
            />
            {rotulo}
          </button>
        </TableCell>
        <TableCell className={cn(COL_VALOR_ABSOLUTO, "py-3 text-right")}>
          {rendimento ? (
            <CelulaValorAbsoluto centavos={rendimento.pontoFim.valorInvestidoCentavos} className="font-semibold" />
          ) : (
            <Traco />
          )}
        </TableCell>
        <TableCell className={cn(COL_VALOR_ABSOLUTO, "py-3 text-right")}>
          {rendimento ? (
            <CelulaValorAbsoluto centavos={rendimento.pontoFim.valorAtualCentavos} className="font-semibold" />
          ) : (
            <Traco />
          )}
        </TableCell>
        <TableCell className={cn(COL_RENDIMENTO, "py-3 text-right")}>
          {rendimento ? (
            <CelulaRendimento
              centavos={rendimento.pontoFim.rendimentoCentavos}
              pct={rendimento.pontoFim.rendimentoPct}
              className="font-semibold"
            />
          ) : (
            <Traco />
          )}
        </TableCell>
        <TableCell className={cn(COL_RENDIMENTO, "py-3 text-right")}>
          {rendimento ? (
            <CelulaRendimento
              centavos={rendimento.rendimentoCentavos}
              pct={rendimento.rendimentoPct}
              className="font-semibold"
            />
          ) : (
            <Traco />
          )}
        </TableCell>
      </TableRow>

      {expandido && alvos.length === 0 && (
        <TableRow className="bg-muted/20">
          <TableCell colSpan={5} className="pl-9 text-xs text-muted-foreground">
            Nenhum alvo com dado disponível nesta tag.
          </TableCell>
        </TableRow>
      )}

      {expandido &&
        alvosOrdenados.map((alvo) => (
          <TableRow key={alvo.alvoId} className="bg-muted/20">
            <TableCell className={cn(COL_ROTULO, "pl-9 text-sm font-medium text-foreground")}>
              {alvo.nomeAlvo}
            </TableCell>
            <TableCell className={cn(COL_VALOR_ABSOLUTO, "text-right")}>
              <CelulaValorAbsoluto
                centavos={alvo.rendimento.pontoFim.valorInvestidoCentavos}
                className="text-sm text-muted-foreground"
              />
            </TableCell>
            <TableCell className={cn(COL_VALOR_ABSOLUTO, "text-right")}>
              <CelulaValorAbsoluto
                centavos={alvo.rendimento.pontoFim.valorAtualCentavos}
                className="text-sm text-muted-foreground"
              />
            </TableCell>
            <TableCell className={cn(COL_RENDIMENTO, "text-right")}>
              <CelulaRendimento
                centavos={alvo.rendimento.pontoFim.rendimentoCentavos}
                pct={alvo.rendimento.pontoFim.rendimentoPct}
                className="text-sm"
              />
            </TableCell>
            <TableCell className={cn(COL_RENDIMENTO, "text-right")}>
              <CelulaRendimento
                centavos={alvo.rendimento.rendimentoCentavos}
                pct={alvo.rendimento.rendimentoPct}
                className="text-sm"
              />
            </TableCell>
          </TableRow>
        ))}
    </>
  );
}
