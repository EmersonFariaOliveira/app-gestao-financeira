"use client";

/**
 * Formulário de resolução de UM ativo pendente (CSV ou posição manual). A
 * validação e a chamada à action ficam na página (`onConfirmar`); aqui só
 * há apresentação. "Ignorar" só existe quando `onIgnorar` é passado (CSV).
 */
import type { ReactNode } from "react";

import type { AlvoParaDropdown } from "@/app/actions/vinculos";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

import { BadgeManual, BadgeStatus, CheckboxSelecao, OpcoesAlvo } from "./celulas";
import { AVISO_IGNORAR, rotuloIgnorar, type FormPendente, type ModoResolucao, type RefLinha } from "./tipos";

interface PendenteCardProps {
  item: RefLinha;
  /** Texto secundário após o rótulo (ex.: "descrição (instituição)"). */
  detalhe?: string;
  /** Valor já formatado em R$. */
  valor: string;
  form: FormPendente;
  alvos: AlvoParaDropdown[];
  salvando: boolean;
  onChange: (patch: Partial<FormPendente>) => void;
  onConfirmar: () => void;
  onIgnorar?: () => void;
  /** Rótulo do status único vindo do serviço. */
  rotuloStatus?: string;
  /** Seleção para ações em lote. */
  selecao?: { marcado: boolean; onChange: (marcado: boolean) => void };
  /** Conteúdo extra entre o cabeçalho e o formulário (ex.: sugestão de vínculo). */
  children?: ReactNode;
}

export function PendenteCard({
  item,
  detalhe,
  valor,
  form,
  alvos,
  salvando,
  onChange,
  onConfirmar,
  onIgnorar,
  rotuloStatus,
  selecao,
  children,
}: PendenteCardProps) {
  const { key } = item;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-amber-400/40 bg-amber-400/5 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-medium">
          {selecao && (
            <CheckboxSelecao
              rotulo={item.rotulo}
              marcado={selecao.marcado}
              onChange={selecao.onChange}
            />
          )}
          <span className="line-clamp-2 break-words" title={item.rotulo}>
            {item.rotulo}
          </span>
          {item.origem === "manual" && <BadgeManual />}
          <BadgeStatus rotulo={rotuloStatus} />
          {detalhe && (
            <span className="font-normal text-muted-foreground">— {detalhe}</span>
          )}
        </p>
        <span className="font-medium tabular-nums">{valor}</span>
      </div>

      {children}

      <div className="flex flex-wrap items-end gap-3">
        <Field className="w-auto">
          <FieldLabel htmlFor={`modo-${key}`}>Resolução</FieldLabel>
          <Select
            id={`modo-${key}`}
            value={form.modo}
            onChange={(e) => onChange({ modo: e.target.value as ModoResolucao })}
          >
            <option value="existente">Vincular a alvo existente</option>
            <option value="novo">Criar novo alvo</option>
            <option value="fora">Marcar fora da carteira</option>
            <option value="reserva">Marcar como reserva de emergência</option>
          </Select>
        </Field>

        {form.modo === "existente" && (
          <Field className="w-auto">
            <FieldLabel htmlFor={`alvo-${key}`}>Alvo</FieldLabel>
            <Select
              id={`alvo-${key}`}
              value={form.alvoId}
              onChange={(e) => onChange({ alvoId: e.target.value })}
            >
              {alvos.length === 0 && <option value="">Nenhum alvo cadastrado</option>}
              <OpcoesAlvo alvos={alvos} />
            </Select>
          </Field>
        )}

        {form.modo === "novo" && (
          <>
            <Field className="w-auto">
              <FieldLabel htmlFor={`nome-${key}`}>Nome do alvo</FieldLabel>
              <Input
                id={`nome-${key}`}
                className="w-40"
                value={form.novoNome}
                onChange={(e) => onChange({ novoNome: e.target.value })}
              />
            </Field>
            <Field className="w-auto">
              <FieldLabel htmlFor={`percentual-${key}`}>Percentual (%)</FieldLabel>
              <Input
                id={`percentual-${key}`}
                className="w-24"
                inputMode="decimal"
                placeholder="12,5"
                value={form.novoPercentualTexto}
                onChange={(e) => onChange({ novoPercentualTexto: e.target.value })}
              />
            </Field>
          </>
        )}

        <Button size="sm" disabled={salvando} onClick={onConfirmar}>
          {salvando ? "Salvando…" : "Confirmar"}
        </Button>
        {onIgnorar && (
          <Button
            size="sm"
            variant="ghost"
            disabled={salvando}
            title={AVISO_IGNORAR}
            aria-label={rotuloIgnorar(item.rotulo)}
            onClick={onIgnorar}
          >
            Ignorar
          </Button>
        )}
      </div>
    </div>
  );
}
