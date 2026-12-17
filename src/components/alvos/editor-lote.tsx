"use client";

import { useMemo, useState } from "react";

import type { ActionResult } from "@/app/actions/alvos";
import { DiffVigenciaView } from "@/components/alvos/diff-vigencia";
import { bpsParaTextoEditavel, parsePercentualParaBps } from "@/components/alvos/percentual";
import { Button } from "@/components/ui/button";
import { CategoriaSelect, type CategoriaOpcao } from "@/components/ui/categoria-select";
import { Input } from "@/components/ui/input";
import { formatBps } from "@/core/money";
import { validarEdicaoLote } from "@/core/vigencia/diff";
import type { ListarAlvosOutput, LinhaLoteInput, PrevisaoEdicaoLote } from "@/services/alvo-service";

type AlvoBase = { id: string; nome: string; percentualAlvoBps: number; tag: string | null };

interface LinhaEstado {
  chave: number;
  origemAlvoId: string | null;
  nome: string;
  percentualTexto: string;
  tag: string | null;
}

export interface EditorLoteProps {
  /** Vigência aberta (pré-preenche as linhas com origemAlvoId = id). */
  alvos: AlvoBase[];
  categorias: CategoriaOpcao[];
  previsualizar: (linhas: LinhaLoteInput[]) => Promise<ActionResult<PrevisaoEdicaoLote>>;
  abrir: (input: {
    nome?: string;
    descricao?: string;
    linhas: LinhaLoteInput[];
  }) => Promise<ActionResult<ListarAlvosOutput>>;
  onConcluido: (dados: ListarAlvosOutput) => void;
  onCancelar: () => void;
}

function bpsOuNaN(texto: string): number {
  try {
    return parsePercentualParaBps(texto);
  } catch {
    return Number.NaN;
  }
}

/** Editor em lote da carteira de referência ("A carteira de referência mudou"). */
export function EditorLote({
  alvos,
  categorias,
  previsualizar,
  abrir,
  onConcluido,
  onCancelar,
}: EditorLoteProps) {
  const [proxChave, setProxChave] = useState(alvos.length);
  const [linhas, setLinhas] = useState<LinhaEstado[]>(() =>
    alvos.map((a, i) => ({
      chave: i,
      origemAlvoId: a.id,
      nome: a.nome,
      percentualTexto: bpsParaTextoEditavel(a.percentualAlvoBps),
      tag: a.tag,
    })),
  );
  const [previa, setPrevia] = useState<PrevisaoEdicaoLote | null>(null);
  const [nomeVigencia, setNomeVigencia] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const linhasLote: LinhaLoteInput[] = useMemo(
    () =>
      linhas.map((l) => ({
        origemAlvoId: l.origemAlvoId,
        nome: l.nome,
        percentualBps: bpsOuNaN(l.percentualTexto),
        tag: l.tag,
      })),
    [linhas],
  );
  const validacao = useMemo(() => validarEdicaoLote(linhasLote), [linhasLote]);

  function atualizar(chave: number, parcial: Partial<LinhaEstado>) {
    setPrevia(null);
    setLinhas((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...parcial } : l)));
  }

  function adicionar() {
    setPrevia(null);
    setLinhas((atual) => [
      ...atual,
      { chave: proxChave, origemAlvoId: null, nome: "", percentualTexto: "", tag: null },
    ]);
    setProxChave((c) => c + 1);
  }

  function remover(chave: number) {
    setPrevia(null);
    setLinhas((atual) => atual.filter((l) => l.chave !== chave));
  }

  const somaTexto = formatBps(validacao.somaBps);
  const motivoIndisponivel = validacao.ok
    ? null
    : (validacao.erros.find((e) => e.indice === undefined)?.mensagem ??
      validacao.erros[0]?.mensagem ??
      "Corrija os campos.");

  async function pedirConfirmacao() {
    setErro(null);
    setOcupado(true);
    try {
      const resp = await previsualizar(linhasLote);
      if (!resp.ok) {
        setErro(resp.erro);
        return;
      }
      if (!resp.data.validacao.ok) {
        setErro(resp.data.validacao.erros.map((e) => e.mensagem).join(" "));
        return;
      }
      setPrevia(resp.data);
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    setErro(null);
    setOcupado(true);
    try {
      const resp = await abrir({
        nome: nomeVigencia.trim() || undefined,
        descricao: descricao.trim() || undefined,
        linhas: linhasLote,
      });
      if (!resp.ok) {
        setErro(resp.erro);
        return;
      }
      onConcluido(resp.data);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="editor-lote">
      <div
        role="status"
        aria-live="polite"
        data-testid="soma-lote"
        className={
          validacao.ok
            ? "sticky top-0 z-10 rounded-md border bg-background p-3 font-semibold text-emerald-600 dark:text-emerald-400"
            : "sticky top-0 z-10 rounded-md border bg-background p-3 font-semibold text-destructive"
        }
      >
        Soma: {somaTexto}
        {validacao.faltamBps > 1 && ` — faltam ${formatBps(validacao.faltamBps)} p.p.`}
        {validacao.faltamBps < -1 && ` — sobram ${formatBps(-validacao.faltamBps)} p.p.`}
        {validacao.ok && " — OK"}
      </div>

      <ul className="flex flex-col gap-3">
        {linhas.map((l, i) => {
          const erroLinha = validacao.erros.find((e) => e.indice === i);
          return (
            <li
              key={l.chave}
              className="grid grid-cols-1 gap-2 rounded-md border p-3 md:grid-cols-[1fr_8rem_14rem_auto] md:items-start"
            >
              <Input
                aria-label={`Nome do alvo ${i + 1}`}
                placeholder="Nome"
                value={l.nome}
                onChange={(e) => atualizar(l.chave, { nome: e.target.value })}
              />
              <Input
                aria-label={`Percentual do alvo ${i + 1} (%)`}
                inputMode="decimal"
                placeholder="0,00"
                value={l.percentualTexto}
                onChange={(e) => atualizar(l.chave, { percentualTexto: e.target.value })}
              />
              <CategoriaSelect
                categorias={categorias}
                valor={l.tag}
                rotulo={`Categoria do alvo ${i + 1}`}
                onChange={(v) => atualizar(l.chave, { tag: v })}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Remover linha ${i + 1}`}
                onClick={() => remover(l.chave)}
              >
                Remover
              </Button>
              {erroLinha && (
                <p role="alert" className="text-sm text-destructive md:col-span-4">
                  {erroLinha.mensagem}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div>
        <Button type="button" variant="outline" onClick={adicionar}>
          Adicionar linha
        </Button>
      </div>

      {previa && (
        <div className="flex flex-col gap-3 rounded-md border p-3">
          <h3 className="font-semibold">Confirme as mudanças</h3>
          <DiffVigenciaView diff={previa.diff} qtdFicamPendentes={previa.qtdFicamPendentes} />
          <label className="flex flex-col gap-1 text-sm">
            Nome da vigência (opcional)
            <Input value={nomeVigencia} onChange={(e) => setNomeVigencia(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Descrição (opcional)
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </label>
        </div>
      )}

      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          Cancelar
        </Button>
        {previa ? (
          <Button type="button" onClick={() => void confirmar()} disabled={ocupado}>
            {ocupado ? "Abrindo…" : "Abrir nova vigência"}
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => void pedirConfirmacao()}
            disabled={ocupado || !validacao.ok}
          >
            Revisar e confirmar
          </Button>
        )}
        {motivoIndisponivel && !previa && (
          <span data-testid="motivo-bloqueio" className="text-sm text-muted-foreground">
            Indisponível: {motivoIndisponivel}
          </span>
        )}
      </div>
    </div>
  );
}
