/**
 * src/components/vinculos/tipos.ts — tipos e helpers compartilhados pela tela
 * /vinculos (só apresentação; nenhuma regra de negócio).
 */
import type { AlvoParaDropdown } from "@/app/actions/vinculos";

export type Origem = "csv" | "manual";
export type ModoResolucao = "existente" | "novo" | "fora" | "reserva";

/** FR-039: desfazer um vínculo "novo alvo" não remove o alvo criado. */
export const DESCRICAO_DESFAZER_NOVO_ALVO =
  "Desfazer restaura o vínculo; o alvo criado continua na carteira alvo e pode ser removido em Carteira alvo.";

/** Duração do toast com "Desfazer" (spec US8). */
export const DURACAO_TOAST_DESFAZER_MS = 8000;

/** Rótulo acessível/visível do botão Ignorar (ativo do CSV). */
export function rotuloIgnorar(rotulo: string): string {
  return `Ignorar (substituído por posição manual): ${rotulo}`;
}

// Mesmo texto usado na nota de ajuda e nos title do botão Ignorar.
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
  /** Rótulo do status único (vem do serviço). */
  rotuloStatus?: string;
  /** Só em Vinculados. */
  alvoId?: string;
  nomeAlvo?: string;
}
