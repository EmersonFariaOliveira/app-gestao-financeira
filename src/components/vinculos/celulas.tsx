import { formatBps, formatCentavosParaReais } from "@/core/money";
import type { AlvoParaDropdown } from "@/app/actions/vinculos";

/** Badge para marcar visualmente uma linha como posição manual (não ativo do CSV). */
export function BadgeManual() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-md border border-sky-400/60 bg-sky-400/10 px-1.5 py-0.5 text-xs font-medium text-sky-700 dark:text-sky-300">
      Manual
    </span>
  );
}

/** Rótulo do status único vindo do serviço (nunca derivado aqui). */
export function BadgeStatus({ rotulo }: { rotulo: string | undefined }) {
  if (!rotulo) return null;
  return (
    <span
      data-testid="status-ativo"
      className="inline-flex shrink-0 items-center rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
    >
      {rotulo}
    </span>
  );
}

/** Checkbox nativo de seleção para ações em lote. */
export function CheckboxSelecao({
  rotulo,
  marcado,
  onChange,
}: {
  rotulo: string;
  marcado: boolean;
  onChange: (marcado: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={`Selecionar ${rotulo}`}
      className="size-4 align-middle"
      checked={marcado}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** Nome do ativo com até 2 linhas (nome completo no title), badge de origem e status único. */
export function RotuloAtivo({
  rotulo,
  manual,
  rotuloStatus,
}: {
  rotulo: string;
  manual: boolean;
  rotuloStatus?: string;
}) {
  return (
    <div className="flex flex-wrap items-start gap-1.5">
      <span className="line-clamp-2 break-words" title={rotulo}>
        {rotulo}
      </span>
      {manual && <BadgeManual />}
      <BadgeStatus rotulo={rotuloStatus} />
    </div>
  );
}

/** Valor em R$ (centavos inteiros) alinhado à direita; "—" se nulo. */
export function valorOuTraco(centavos: number | null): string {
  return centavos !== null ? formatCentavosParaReais(centavos) : "—";
}

/** Opções "nome (xx,xx%)" de alvos para um `<Select>`. */
export function OpcoesAlvo({ alvos }: { alvos: AlvoParaDropdown[] }) {
  return (
    <>
      {alvos.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nome} ({formatBps(a.percentualAlvoBps)})
        </option>
      ))}
    </>
  );
}
