"use client";

/**
 * Filtros da tela de vínculos (feature 004, FR-028): estado + busca por texto,
 * persistidos em localStorage via `usePreferenciaLocal`; mais o filtro de
 * origem (CSV/Manual). Apenas filtra a exibição — o estado de cada ativo vem
 * do serviço.
 */
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { usePreferenciaLocal } from "@/hooks/use-preferencia-local";

import type { Origem } from "./tipos";

export type FiltroEstado = "todos" | "pendentes" | "vinculados" | "fora" | "reserva" | "ignorados" | "foraImport";
export type FiltroOrigem = "todos" | Origem;

export const OPCOES_FILTRO: { valor: FiltroEstado; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "pendentes", rotulo: "Pendentes" },
  { valor: "vinculados", rotulo: "Vinculados" },
  { valor: "fora", rotulo: "Fora da carteira" },
  { valor: "reserva", rotulo: "Reserva de emergência" },
  { valor: "ignorados", rotulo: "Ignorados" },
  { valor: "foraImport", rotulo: "Sem vínculo, fora do import" },
];

export function useFiltrosVinculos() {
  const [estado, setEstado] = usePreferenciaLocal<FiltroEstado>("vinculos:filtro-estado", "todos");
  const [busca, setBusca] = usePreferenciaLocal<string>("vinculos:busca", "");
  const [origem, setOrigem] = usePreferenciaLocal<FiltroOrigem>("vinculos:filtro-origem", "todos");
  return { estado, setEstado, busca, setBusca, origem, setOrigem };
}

export function FiltrosVinculos({
  estado,
  onEstado,
  busca,
  onBusca,
  origem,
  onOrigem,
  resumo,
}: {
  estado: FiltroEstado;
  onEstado: (e: FiltroEstado) => void;
  busca: string;
  onBusca: (b: string) => void;
  origem: FiltroOrigem;
  onOrigem: (o: FiltroOrigem) => void;
  /** Texto de contagem (ex.: "3 de 10 ativos"), lido por leitores de tela. */
  resumo?: string;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field className="w-auto">
        <FieldLabel htmlFor="filtro-estado">Filtrar por estado</FieldLabel>
        <Select
          id="filtro-estado"
          value={estado}
          onChange={(e) => onEstado(e.target.value as FiltroEstado)}
        >
          {OPCOES_FILTRO.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </Select>
      </Field>
      <Field className="w-auto">
        <FieldLabel htmlFor="filtro-origem">Filtrar por origem</FieldLabel>
        <Select
          id="filtro-origem"
          value={origem}
          onChange={(e) => onOrigem(e.target.value as FiltroOrigem)}
        >
          <option value="todos">Todas</option>
          <option value="csv">CSV</option>
          <option value="manual">Manual</option>
        </Select>
      </Field>
      <Field className="w-auto">
        <FieldLabel htmlFor="filtro-busca">Buscar ativos</FieldLabel>
        <Input
          id="filtro-busca"
          className="w-64"
          type="search"
          placeholder="Ativo, chave ou alvo…"
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
        />
      </Field>
      {resumo && (
        <span className="pb-1.5 text-sm text-muted-foreground" aria-live="polite">
          {resumo}
        </span>
      )}
    </div>
  );
}
