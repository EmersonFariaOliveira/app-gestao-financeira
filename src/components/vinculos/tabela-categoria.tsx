"use client";

/**
 * Tabela das categorias resolvidas (Vinculados / Fora da carteira / Reserva
 * de emergência). Uma ação primária (Salvar/Vincular) ao lado do select de
 * alvo; as demais ações são botões compactos secundários. Estado local: só o
 * rascunho do select por linha (`rascunho`), nada de negócio.
 */
import { useState } from "react";

import type { AlvoParaDropdown } from "@/app/actions/vinculos";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSortableRows } from "@/hooks/use-sortable-rows";
import { cn } from "@/lib/utils";

import { CheckboxSelecao, OpcoesAlvo, RotuloAtivo, valorOuTraco } from "./celulas";
import {
  AVISO_IGNORAR,
  rotuloIgnorar,
  type AcaoVinculo,
  type LinhaCategoria,
  type RefLinha,
} from "./tipos";

export type VarianteCategoria = "vinculados" | "fora" | "reserva";

interface TabelaCategoriaProps {
  variante: VarianteCategoria;
  linhas: LinhaCategoria[];
  /** Mensagem do estado vazio quando não há linhas por causa da busca/filtro. */
  filtrando: boolean;
  mensagemVazio: string;
  alvos: AlvoParaDropdown[];
  salvandoChave: string | null;
  onAcao: (ref: RefLinha, acao: AcaoVinculo) => void;
  onIgnorar: (ref: RefLinha) => void;
  /** Seleção para ações em lote (chaves de linha). */
  selecionados: Set<string>;
  onSelecionar: (key: string, marcado: boolean) => void;
  /** Zera busca e filtro de origem (botão do estado vazio por filtro). */
  onLimparFiltro?: () => void;
}

export function TabelaCategoria({
  variante,
  linhas,
  filtrando,
  mensagemVazio,
  alvos,
  salvandoChave,
  onAcao,
  onIgnorar,
  selecionados,
  onSelecionar,
  onLimparFiltro,
}: TabelaCategoriaProps) {
  const [rascunho, setRascunho] = useState<Record<string, string>>({});

  const ordenadas = useSortableRows(linhas, {
    rotulo: (l) => l.rotulo,
    valorAtualCentavos: (l) => l.valorAtualCentavos ?? -1,
    nomeAlvo: (l) => l.nomeAlvo ?? "",
  });

  if (linhas.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          {filtrando ? "Nenhum ativo corresponde à busca." : mensagemVazio}
        </p>
        {filtrando && onLimparFiltro && (
          <Button size="sm" variant="outline" onClick={onLimparFiltro}>
            Limpar busca e filtro
          </Button>
        )}
      </div>
    );
  }

  const ehVinculados = variante === "vinculados";

  return (
    <Table className="table-fixed min-w-[64rem]">
      <colgroup>
        <col className="w-8" />
        <col />
        <col className="w-36" />
        <col className="w-[27rem]" />
        <col className="w-72" />
      </colgroup>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Selecionar</span>
          </TableHead>
          <SortableTableHead
            sortDirection={ordenadas.sortDirectionFor("rotulo")}
            onSort={() => ordenadas.toggleSort("rotulo")}
          >
            Ativo
          </SortableTableHead>
          <SortableTableHead
            className="text-right"
            sortDirection={ordenadas.sortDirectionFor("valorAtualCentavos")}
            onSort={() => ordenadas.toggleSort("valorAtualCentavos")}
          >
            Valor atual
          </SortableTableHead>
          {ehVinculados ? (
            <SortableTableHead
              sortDirection={ordenadas.sortDirectionFor("nomeAlvo")}
              onSort={() => ordenadas.toggleSort("nomeAlvo")}
            >
              Alvo
            </SortableTableHead>
          ) : (
            <TableHead>Vincular a</TableHead>
          )}
          <TableHead>Outras ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ordenadas.sortedRows.map((l) => {
          const salvando = salvandoChave === l.key;
          const atual = l.alvoId ?? "";
          const selecionado = rascunho[l.key] ?? atual;
          const alterado = ehVinculados && selecionado !== atual;
          const podeConfirmar = selecionado !== "" && (ehVinculados ? alterado : true);
          const ref: RefLinha = {
            key: l.key,
            rawId: l.rawId,
            origem: l.origem,
            rotulo: l.rotulo,
          };
          return (
            <TableRow key={l.key} className={cn(alterado && "bg-muted/60")}>
              <TableCell>
                <CheckboxSelecao
                  rotulo={l.rotulo}
                  marcado={selecionados.has(l.key)}
                  onChange={(m) => onSelecionar(l.key, m)}
                />
              </TableCell>
              <TableCell className="max-w-64 whitespace-normal">
                <RotuloAtivo
                  rotulo={l.rotulo}
                  manual={l.origem === "manual"}
                  rotuloStatus={l.rotuloStatus}
                />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {valorOuTraco(l.valorAtualCentavos)}
              </TableCell>
              <TableCell>
                <div className="flex flex-nowrap items-center gap-1.5">
                  <Select
                    className="w-56 shrink-0"
                    aria-label={`${ehVinculados ? "Alvo de" : "Vincular a alvo:"} ${l.rotulo}`}
                    value={selecionado}
                    disabled={alvos.length === 0}
                    onChange={(e) =>
                      setRascunho((prev) => ({ ...prev, [l.key]: e.target.value }))
                    }
                  >
                    {(!ehVinculados || atual === "") && (
                      <option value="">
                        {alvos.length === 0 ? "Nenhum alvo cadastrado" : "Selecione um alvo…"}
                      </option>
                    )}
                    <OpcoesAlvo alvos={alvos} />
                  </Select>
                  <span className="inline-flex w-24 shrink-0">
                    {(!ehVinculados || alterado) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        disabled={salvando || !podeConfirmar}
                        onClick={() => onAcao(ref, { tipo: "alvo", alvoId: selecionado })}
                      >
                        {salvando ? "Salvando…" : ehVinculados ? "Salvar" : "Vincular"}
                      </Button>
                    )}
                  </span>
                  <span className="w-16 shrink-0 text-xs text-muted-foreground">
                    {alterado && "alterado"}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1">
                  {variante !== "fora" && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={salvando}
                      title="Remove o ativo dos alvos: não entra nos déficits nem recebe aporte."
                      aria-label={`Marcar ${l.rotulo} como fora da carteira`}
                      onClick={() => onAcao(ref, { tipo: "fora" })}
                    >
                      Fora da carteira
                    </Button>
                  )}
                  {variante !== "reserva" && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={salvando}
                      title="Isola o ativo como reserva de emergência: fora de déficits, alocação e aporte."
                      aria-label={`Marcar ${l.rotulo} como reserva de emergência`}
                      onClick={() => onAcao(ref, { tipo: "reserva" })}
                    >
                      Reserva
                    </Button>
                  )}
                  {variante !== "reserva" && l.origem === "csv" && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={salvando}
                      title={AVISO_IGNORAR}
                      aria-label={rotuloIgnorar(l.rotulo)}
                      onClick={() => onIgnorar(ref)}
                    >
                      Ignorar
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
