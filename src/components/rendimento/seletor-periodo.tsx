"use client";

/**
 * src/components/rendimento/seletor-periodo.tsx — barra de período (sticky)
 * da tela 6.10. Presets fazem fetch imediato (via `onChange`); o modo
 * "Personalizado" só dispara no "Aplicar" com as duas sessões escolhidas
 * (nunca envia um `PeriodoInput` incompleto). O intervalo resolvido é só
 * lookup de `periodo.sessaoInicioId/FimId` em `periodosDisponiveis` — nenhuma
 * regra de período é recalculada aqui.
 */
import { useState } from "react";

import type { PeriodoInput } from "@/app/actions/rendimento";
import type { PeriodoAnalise, PeriodoDisponivel } from "@/services/rendimento-service";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { formatMesCurto } from "@/components/rendimento/formatadores";
import { cn } from "@/lib/utils";

type PresetPeriodo = "1M" | "3M" | "6M" | "12M" | "DESDE_INICIO";

const PRESETS: Array<{ tipo: PresetPeriodo; label: string }> = [
  { tipo: "1M", label: "Último mês" },
  { tipo: "3M", label: "3 meses" },
  { tipo: "6M", label: "6 meses" },
  { tipo: "12M", label: "12 meses" },
  { tipo: "DESDE_INICIO", label: "Desde o início" },
];

export function SeletorPeriodo({
  periodoSelecionado,
  onChange,
  periodo,
  periodosDisponiveis,
  quantidadeSessoes,
  carregando,
}: {
  periodoSelecionado: PeriodoInput;
  onChange: (p: PeriodoInput) => void;
  /** Período resolvido devolvido pelo serviço (null antes do 1º carregamento). */
  periodo: PeriodoAnalise | null;
  periodosDisponiveis: PeriodoDisponivel[];
  /** Nº de sessões do período (`serie.length`, dado pronto). */
  quantidadeSessoes: number | null;
  carregando: boolean;
}) {
  const [modoCustomizado, setModoCustomizado] = useState(false);
  // Painel de datas colapsa após "Aplicar"; "Personalizado" continua ativo e o intervalo segue visível.
  const [painelAberto, setPainelAberto] = useState(false);
  const [inicioCustom, setInicioCustom] = useState("");
  const [fimCustom, setFimCustom] = useState("");

  const mesDe = (id: string | null): string | null =>
    id ? (periodosDisponiveis.find((p) => p.sessaoImportId === id)?.mesReferencia ?? null) : null;

  const mesInicio = mesDe(periodo?.sessaoInicioId ?? null);
  const mesFim = mesDe(periodo?.sessaoFimId ?? null);

  let intervalo = "—";
  if (periodo) {
    if (!periodo.sessaoInicioId || !periodo.sessaoFimId) intervalo = "sem sessões no intervalo";
    else if (mesInicio && mesFim) {
      intervalo = mesInicio === mesFim ? formatMesCurto(mesInicio) : `${formatMesCurto(mesInicio)} → ${formatMesCurto(mesFim)}`;
      if (quantidadeSessoes !== null) {
        intervalo += ` · ${quantidadeSessoes} ${quantidadeSessoes === 1 ? "sessão" : "sessões"}`;
      }
    }
  }

  // Sinaliza (sem recalcular) quando o início resolvido é a 1ª sessão do
  // histórico: presets mais longos resolvem para o mesmo intervalo.
  const presetAtivo = !modoCustomizado && periodoSelecionado.tipo !== "CUSTOMIZADO" ? periodoSelecionado.tipo : null;
  const inicioEhPrimeira =
    periodosDisponiveis.length > 1 && periodo?.sessaoInicioId === periodosDisponiveis[0]?.sessaoImportId;
  const avisoHistorico =
    presetAtivo && presetAtivo !== "DESDE_INICIO" && inicioEhPrimeira
      ? `O início coincide com a primeira sessão do histórico (${formatMesCurto(periodosDisponiveis[0].mesReferencia)}); presets mais longos resultam no mesmo intervalo.`
      : null;

  const indiceInicio = periodosDisponiveis.findIndex((p) => p.sessaoImportId === inicioCustom);
  const opcoesFim = indiceInicio >= 0 ? periodosDisponiveis.slice(indiceInicio) : periodosDisponiveis;

  return (
    <div
      data-slot="seletor-periodo"
      className="sticky top-14 z-[5] -mx-1 flex flex-col gap-3 rounded-lg border border-border bg-background/95 px-3 py-3 shadow-sm backdrop-blur"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-sm font-medium">Período de análise</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Período de análise">
          {PRESETS.map((preset) => {
            const ativo = !modoCustomizado && periodoSelecionado.tipo === preset.tipo;
            return (
              <Button
                key={preset.tipo}
                size="sm"
                variant={ativo ? "default" : "outline"}
                aria-pressed={ativo}
                onClick={() => {
                  setModoCustomizado(false);
                  setPainelAberto(false);
                  onChange({ tipo: preset.tipo });
                }}
              >
                {preset.label}
              </Button>
            );
          })}
          <Button
            size="sm"
            variant={modoCustomizado ? "default" : "outline"}
            aria-pressed={modoCustomizado}
            aria-expanded={painelAberto}
            onClick={() => {
              setModoCustomizado(true);
              setPainelAberto((aberto) => (modoCustomizado ? !aberto : true));
            }}
          >
            Personalizado
          </Button>
        </div>
        <span
          className={cn("ml-auto text-sm tabular-nums text-muted-foreground", carregando && "animate-pulse")}
          aria-live="polite"
        >
          <span className="text-foreground">{intervalo}</span>
          {carregando && " · atualizando…"}
        </span>
      </div>

      {avisoHistorico && <p className="text-xs text-muted-foreground">{avisoHistorico}</p>}

      {modoCustomizado && painelAberto && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-end sm:gap-4">
          <div className="flex flex-1 flex-col gap-1">
            <label className="text-xs text-muted-foreground" htmlFor="sessao-inicio-custom">
              Sessão de início
            </label>
            <Select
              id="sessao-inicio-custom"
              className="w-full"
              value={inicioCustom}
              onChange={(e) => {
                const novo = e.target.value;
                setInicioCustom(novo);
                // Fim só pode ser >= início: descarta um fim que ficou anterior.
                const idxNovo = periodosDisponiveis.findIndex((p) => p.sessaoImportId === novo);
                const idxFim = periodosDisponiveis.findIndex((p) => p.sessaoImportId === fimCustom);
                if (idxNovo >= 0 && idxFim >= 0 && idxFim < idxNovo) setFimCustom("");
              }}
            >
              <option value="">Selecione…</option>
              {periodosDisponiveis.map((p) => (
                <option key={p.sessaoImportId} value={p.sessaoImportId}>
                  {formatMesCurto(p.mesReferencia)}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-1 flex-col gap-1">
            <label className="text-xs text-muted-foreground" htmlFor="sessao-fim-custom">
              Sessão de fim
            </label>
            <Select
              id="sessao-fim-custom"
              className="w-full"
              value={fimCustom}
              onChange={(e) => setFimCustom(e.target.value)}
            >
              <option value="">Selecione…</option>
              {opcoesFim.map((p) => (
                <option key={p.sessaoImportId} value={p.sessaoImportId}>
                  {formatMesCurto(p.mesReferencia)}
                </option>
              ))}
            </Select>
          </div>

          <Button
            disabled={!inicioCustom || !fimCustom}
            onClick={() => {
              onChange({ tipo: "CUSTOMIZADO", sessaoInicioId: inicioCustom, sessaoFimId: fimCustom });
              setPainelAberto(false);
            }}
          >
            Aplicar
          </Button>
        </div>
      )}
    </div>
  );
}
