"use client";

/**
 * Filtros da tela de vínculos (feature 004, FR-028): estado + busca por texto,
 * persistidos em localStorage via `usePreferenciaLocal`. Apenas filtra a
 * exibição — o estado de cada ativo vem do serviço.
 */
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { usePreferenciaLocal } from "@/hooks/use-preferencia-local";

export type FiltroEstado = "todos" | "pendentes" | "vinculados" | "fora" | "reserva" | "ignorados" | "foraImport";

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
  return { estado, setEstado, busca, setBusca };
}

export function FiltrosVinculos({
  estado,
  onEstado,
  busca,
  onBusca,
}: {
  estado: FiltroEstado;
  onEstado: (e: FiltroEstado) => void;
  busca: string;
  onBusca: (b: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field className="w-auto">
        <FieldLabel htmlFor="filtro-estado">Filtrar por estado</FieldLabel>
        <select
          id="filtro-estado"
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          value={estado}
          onChange={(e) => onEstado(e.target.value as FiltroEstado)}
        >
          {OPCOES_FILTRO.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      </Field>
      <Field className="w-auto">
        <FieldLabel htmlFor="filtro-busca">Buscar ativo</FieldLabel>
        <Input
          id="filtro-busca"
          className="w-56"
          type="search"
          placeholder="Nome ou alvo…"
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
        />
      </Field>
    </div>
  );
}
