/**
 * src/components/vinculos/tipos.ts — tipos e helpers compartilhados pela tela
 * /vinculos (só apresentação; nenhuma regra de negócio).
 */
import type { AlvoParaDropdown } from "@/app/actions/vinculos";

export type Origem = "csv" | "manual";
export type ModoResolucao = "existente" | "novo" | "fora" | "reserva";

// Mesmo texto usado na nota de ajuda, no diálogo de confirmação e nos title.
export const AVISO_IGNORAR =
  'Este valor deixa de ser lido do export em imports futuros. Cadastre a posição manual correspondente em seguida, na tela "Posições manuais".';

/** Prefixo de chave de estado por linha, para separar os dois espaços de identidade (CSV vs. posição manual). */
export function chaveLinha(origem: Origem, rawId: string): string {
  return origem === "csv" ? `csv:${rawId}` : `manual:${rawId}`;
}

/** Identifica uma linha (CSV ou posição manual) para as ações. */
export interface RefLinha {
  key: string;
  rawId: string;
  origem: Origem;
  rotulo: string;
}

/** Ação de um clique/confirmação sobre uma linha. */
export type AcaoVinculo =
  | { tipo: "alvo"; alvoId: string }
  | { tipo: "novo"; nome: string; percentualBps: number }
  | { tipo: "fora" }
  | { tipo: "reserva" }
  | { tipo: "ignorar" };

export interface FormPendente {
  modo: ModoResolucao;
  alvoId: string;
  novoNome: string;
  novoPercentualTexto: string;
}

export function formInicial(alvos: AlvoParaDropdown[]): FormPendente {
  return {
    modo: alvos.length > 0 ? "existente" : "novo",
    alvoId: alvos[0]?.id ?? "",
    novoNome: "",
    novoPercentualTexto: "",
  };
}

/** Linha unificada CSV + posição manual das categorias resolvidas. */
export interface LinhaCategoria extends RefLinha {
  valorAtualCentavos: number | null;
  /** Só em Vinculados. */
  alvoId?: string;
  nomeAlvo?: string;
}
