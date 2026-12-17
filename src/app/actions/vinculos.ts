"use server";

/**
 * src/app/actions/vinculos.ts — Server actions do Vínculo de ativos (tela
 * 6.3, contracts/server-actions.md "vinculos.ts").
 *
 * Regra de camadas (CLAUDE.md / eslint.config.mjs): esta é a ÚNICA borda
 * entre a UI (src/app/**) e a camada de serviços. Aqui NÃO existe lógica de
 * negócio — apenas checagem de shape do input vindo do formulário e
 * tradução de exceções do serviço em `{ ok: false, erro }` amigável. Toda a
 * regra de vínculo/pendência/exclusão-mútua vive em
 * `src/services/mapeamento-service.ts` — nunca duplicada aqui.
 *
 * Formato de retorno padrão (contracts/server-actions.md):
 * `{ ok: true, data } | { ok: false, erro: string, detalhes?: unknown }`.
 *
 * `listarAlvosParaDropdown`: fina camada sobre `listarAlvos` de
 * `src/app/actions/alvos.ts` (tela 6.4, já existente) — reaproveitada aqui
 * em vez de chamar `alvo-service` diretamente, para não duplicar a borda de
 * leitura de alvos. Apenas reduz o shape (que já traz `vigenciaInicio`,
 * `qtdAtivosMapeados` etc.) ao mínimo necessário para popular o dropdown de
 * "vincular a alvo existente" da tela 6.3.
 */
import { revalidatePath } from "next/cache";

import {
  confirmarSugestoes as confirmarSugestoesService,
  desfazerIgnorar as desfazerIgnorarService,
  marcarEmLote as marcarEmLoteService,
  restaurarEstadoVinculo as restaurarEstadoVinculoService,
  listarVinculos as listarVinculosService,
  vincularAtivo as vincularAtivoService,
  type ConfirmarSugestoesOutput,
  type IgnoradoRow,
  type ListarVinculosOutput,
  type MarcarEmLoteInput,
  type MarcarEmLoteOutput,
  type SnapshotEstadoVinculo,
  type VinculoAtualizado,
  type VincularAtivoInput,
} from "@/services/mapeamento-service";

export type { IgnoradoRow };
import { listarAlvos as listarAlvosAction } from "@/app/actions/alvos";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; erro: string; detalhes?: unknown };

/** Mudança de vínculo afeta status/totais de várias telas: revalida a própria, o painel e o layout (feature 004). */
function revalidarTelas(): void {
  revalidatePath("/vinculos");
  revalidatePath("/posicoes-manuais");
  revalidatePath("/");
  revalidatePath("/", "layout");
}

/** Mensagens de erro do serviço já são amigáveis (pt-BR) — apenas evita vazar stack trace de exceções não previstas. */
function mensagemDeErro(erro: unknown): string {
  if (erro instanceof Error) return erro.message;
  return "Erro inesperado ao processar a solicitação.";
}

export async function listarVinculos(): Promise<ActionResult<ListarVinculosOutput>> {
  try {
    const data = await listarVinculosService();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** Opção simplificada de alvo vigente, para popular o dropdown de vínculo (tela 6.3). */
export interface AlvoParaDropdown {
  id: string;
  nome: string;
  percentualAlvoBps: number;
}

export async function listarAlvosParaDropdown(): Promise<ActionResult<AlvoParaDropdown[]>> {
  const resp = await listarAlvosAction();
  if (!resp.ok) return resp;
  return {
    ok: true,
    data: resp.data.alvos.map((a) => ({
      id: a.id,
      nome: a.nome,
      percentualAlvoBps: a.percentualAlvoBps,
    })),
  };
}

/**
 * Input aceito do formulário — mesmo shape de `VincularAtivoInput`
 * (contracts/server-actions.md), com checagem mínima antes de delegar.
 */
export async function vincularAtivo(
  input: VincularAtivoInput,
): Promise<ActionResult<VinculoAtualizado>> {
  if (!input || typeof input.chaveExport !== "string" || !input.chaveExport.trim()) {
    return { ok: false, erro: "chaveExport é obrigatória." };
  }

  if ("novoAlvo" in input) {
    if (!input.novoAlvo || typeof input.novoAlvo.nome !== "string" || !input.novoAlvo.nome.trim()) {
      return { ok: false, erro: "Informe o nome do novo alvo." };
    }
    if (
      !Number.isInteger(input.novoAlvo.percentualBps) ||
      !(input.novoAlvo.percentualBps > 0)
    ) {
      return { ok: false, erro: "Percentual do novo alvo deve ser um inteiro positivo (bps)." };
    }
  } else if ("alvoId" in input) {
    if (typeof input.alvoId !== "string" || !input.alvoId.trim()) {
      return { ok: false, erro: "alvoId é obrigatório para vincular a um alvo existente." };
    }
  } else if ("foraDaCarteira" in input) {
    if (input.foraDaCarteira !== true) {
      return {
        ok: false,
        erro: "Input inválido: informe alvoId, novoAlvo, foraDaCarteira, reservaEmergencia ou ignorarNoImport.",
      };
    }
  } else if ("ignorarNoImport" in input) {
    if (input.ignorarNoImport !== true) {
      return {
        ok: false,
        erro: "Input inválido: informe alvoId, novoAlvo, foraDaCarteira, reservaEmergencia ou ignorarNoImport.",
      };
    }
  } else if (!("reservaEmergencia" in input) || input.reservaEmergencia !== true) {
    return {
      ok: false,
      erro: "Input inválido: informe alvoId, novoAlvo, foraDaCarteira, reservaEmergencia ou ignorarNoImport.",
    };
  }

  try {
    const data = await vincularAtivoService(input);
    revalidarTelas();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** "Desfazer ignorar" (FR-024): devolve o ativo ignorado a pendente. */
export async function desfazerIgnorar(
  chaveExport: string,
): Promise<ActionResult<VinculoAtualizado>> {
  if (typeof chaveExport !== "string" || !chaveExport.trim()) {
    return { ok: false, erro: "chaveExport é obrigatória." };
  }
  try {
    const data = await desfazerIgnorarService(chaveExport);
    revalidarTelas();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** Confirma a sugestão principal das chaves informadas (FR-027). */
export async function confirmarSugestoes(
  chaves: string[],
): Promise<ActionResult<ConfirmarSugestoesOutput>> {
  if (!Array.isArray(chaves) || chaves.length === 0) {
    return { ok: false, erro: "Selecione ao menos um ativo com sugestão." };
  }
  try {
    const data = await confirmarSugestoesService(chaves);
    revalidarTelas();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** Marca vários ativos (CSV/manual) como fora da carteira ou reserva, numa transação (FR-028). */
export async function marcarEmLote(
  input: MarcarEmLoteInput,
): Promise<ActionResult<MarcarEmLoteOutput>> {
  if (!input || !Array.isArray(input.chaves) || input.chaves.length === 0) {
    return { ok: false, erro: "Selecione ao menos um ativo." };
  }
  try {
    const data = await marcarEmLoteService(input);
    revalidarTelas();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** Desfaz uma mudança de estado a partir do snapshot; falha com erro claro se o estado mudou. */
export async function restaurarEstadoVinculo(
  snapshot: SnapshotEstadoVinculo[],
): Promise<ActionResult<{ restaurados: number }>> {
  if (!Array.isArray(snapshot) || snapshot.length === 0) {
    return { ok: false, erro: "Nada a desfazer." };
  }
  try {
    const data = await restaurarEstadoVinculoService(snapshot);
    revalidarTelas();
    return { ok: true, data };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}
