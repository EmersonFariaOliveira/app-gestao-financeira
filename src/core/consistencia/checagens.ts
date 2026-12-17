/**
 * src/core/consistencia/checagens.ts — checagens de consistência do painel
 * (feature 004, FR-007..FR-009; research.md R4; contracts/
 * core-status-consistencia.md). Lógica pura, zero I/O, determinística.
 *
 * Decisões de borda (documentadas):
 * - `destino` de VALOR_ALVO_ENCERRADO e ESTADO_CONFLITANTE: "/posicoes-manuais"
 *   se TODOS os itens são MANUAL, senão "/vinculos". SOMA_CATEGORIAS e
 *   ALVO_SEM_POSICAO apontam para "/vinculos"; SOMA_ALVOS para "/alvos";
 *   MANUAL_SEM_VALOR para "/posicoes-manuais".
 * - `diferencaCentavos` de SOMA_CATEGORIAS = Σ categorias − total
 *   (negativo = categorias somam menos que o total). Para
 *   VALOR_ALVO_ENCERRADO = soma dos valores dos itens afetados.
 * - `diferencaBps` de SOMA_ALVOS = Σ bps − 10000.
 * - ALVO_SEM_POSICAO é UM aviso agregado; `itens` = alvos sem posição
 *   (`chave` = id do alvo, `rotulo` = nome).
 */
import { formatCentavosParaReais } from "@/core/money";
import type { MotivoPendencia, OrigemAtivo, ResultadoStatus } from "@/core/status/status-ativo";

export type TipoAviso =
  | "SOMA_ALVOS"
  | "SOMA_CATEGORIAS"
  | "VALOR_ALVO_ENCERRADO"
  | "MANUAL_SEM_VALOR"
  | "ALVO_SEM_POSICAO"
  | "ESTADO_CONFLITANTE";

export type DestinoAviso = "/alvos" | "/vinculos" | "/posicoes-manuais" | "/import";

export interface AvisoConsistencia {
  tipo: TipoAviso;
  severidade: "BLOQUEANTE" | "INFORMATIVO";
  titulo: string;
  detalhe: string;
  diferencaCentavos?: number;
  diferencaBps?: number;
  itens: { chave: string; rotulo: string }[];
  destino: DestinoAviso;
}

export interface ItemConsistencia {
  chave: string;
  rotulo: string;
  origem: OrigemAtivo;
  status: ResultadoStatus;
  valorCentavos: number | null;
  alvoId: string | null;
}

export interface EntradaConsistencia {
  alvosAbertos: { id: string; nome: string; percentualBps: number; tag: string | null }[];
  /** Tolerância da soma dos alvos, em bps (padrão do app: 1). */
  toleranciaSomaBps: number;
  totalNaCarteiraCentavos: number;
  valorPorCategoriaCentavos: { categoria: string; valorCentavos: number }[];
  itens: ItemConsistencia[];
  /** Manuais ativas, não pendentes, sem snapshot na sessão vigente. */
  manuaisSemValorNaSessao: { chave: string; rotulo: string }[];
  haSessaoVigente: boolean;
}

/** Tipos de aviso "de alvo" (checklist ALVOS e badge da Carteira alvo). */
export const TIPOS_AVISO_DE_ALVO: readonly TipoAviso[] = [
  "SOMA_ALVOS",
  "SOMA_CATEGORIAS",
  "VALOR_ALVO_ENCERRADO",
  "ESTADO_CONFLITANTE",
];

const BPS_TOTAL = 10000;

/** "1,50 p.p." (valor absoluto). */
function formatPp(bps: number): string {
  const abs = Math.abs(bps);
  const inteiro = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${inteiro},${frac} p.p.`;
}

function formatPercentual(bps: number): string {
  const inteiro = Math.trunc(bps / 100);
  const frac = String(Math.abs(bps) % 100).padStart(2, "0");
  return `${inteiro},${frac}%`;
}

function destinoPorOrigem(itens: ItemConsistencia[]): DestinoAviso {
  return itens.length > 0 && itens.every((i) => i.origem === "MANUAL") ? "/posicoes-manuais" : "/vinculos";
}

function paraItensAviso(itens: { chave: string; rotulo: string }[]): { chave: string; rotulo: string }[] {
  return itens.map((i) => ({ chave: i.chave, rotulo: i.rotulo }));
}

export function verificarConsistencia(e: EntradaConsistencia): AvisoConsistencia[] {
  const avisos: AvisoConsistencia[] = [];

  // SOMA_ALVOS
  const somaBps = e.alvosAbertos.reduce((acc, a) => acc + a.percentualBps, 0);
  const diferencaBps = somaBps - BPS_TOTAL;
  if (Math.abs(diferencaBps) > e.toleranciaSomaBps) {
    const complemento =
      diferencaBps < 0
        ? `faltam ${formatPp(diferencaBps)} para 100%`
        : `sobram ${formatPp(diferencaBps)} acima de 100%`;
    avisos.push({
      tipo: "SOMA_ALVOS",
      severidade: "BLOQUEANTE",
      titulo: "Os alvos não somam 100%",
      detalhe: `Os alvos vigentes somam ${formatPercentual(somaBps)}; ${complemento}.`,
      diferencaBps,
      itens: [],
      destino: "/alvos",
    });
  }

  // SOMA_CATEGORIAS
  if (e.haSessaoVigente) {
    const somaCategorias = e.valorPorCategoriaCentavos.reduce((acc, c) => acc + c.valorCentavos, 0);
    if (somaCategorias !== e.totalNaCarteiraCentavos) {
      const diferencaCentavos = somaCategorias - e.totalNaCarteiraCentavos;
      avisos.push({
        tipo: "SOMA_CATEGORIAS",
        severidade: "BLOQUEANTE",
        titulo: "As categorias não somam o total da carteira alvo",
        detalhe:
          `As categorias somam ${formatCentavosParaReais(somaCategorias)} e o total na carteira alvo é ` +
          `${formatCentavosParaReais(e.totalNaCarteiraCentavos)} (diferença de ` +
          `${formatCentavosParaReais(Math.abs(diferencaCentavos))}).`,
        diferencaCentavos,
        itens: [],
        destino: "/vinculos",
      });
    }

    // VALOR_ALVO_ENCERRADO
    const encerrados = e.itens.filter(
      (i) => i.status.motivo === ("ALVO_ENCERRADO" satisfies MotivoPendencia) && (i.valorCentavos ?? 0) > 0,
    );
    if (encerrados.length > 0) {
      const soma = encerrados.reduce((acc, i) => acc + (i.valorCentavos ?? 0), 0);
      avisos.push({
        tipo: "VALOR_ALVO_ENCERRADO",
        severidade: "BLOQUEANTE",
        titulo: "Há valor atribuído a alvo encerrado",
        detalhe:
          `${encerrados.length} item(ns) somando ${formatCentavosParaReais(soma)} apontam para um alvo ` +
          `que não está mais na vigência atual. Vincule-os a um alvo vigente.`,
        diferencaCentavos: soma,
        itens: paraItensAviso(encerrados),
        destino: destinoPorOrigem(encerrados),
      });
    }

    // MANUAL_SEM_VALOR
    if (e.manuaisSemValorNaSessao.length > 0) {
      avisos.push({
        tipo: "MANUAL_SEM_VALOR",
        severidade: "BLOQUEANTE",
        titulo: "Posição manual sem valor na sessão vigente",
        detalhe:
          `${e.manuaisSemValorNaSessao.length} posição(ões) manual(is) ativa(s) não têm valor ` +
          `registrado na sessão de import vigente.`,
        itens: paraItensAviso(e.manuaisSemValorNaSessao),
        destino: "/posicoes-manuais",
      });
    }
  }

  // ESTADO_CONFLITANTE
  const conflitantes = e.itens.filter((i) => i.status.conflito);
  if (conflitantes.length > 0) {
    avisos.push({
      tipo: "ESTADO_CONFLITANTE",
      severidade: "BLOQUEANTE",
      titulo: "Ativo com estados conflitantes",
      detalhe:
        `${conflitantes.length} ativo(s) estão marcados com mais de um estado ao mesmo tempo ` +
        `(ex.: fora da carteira e reserva). Escolha um só estado.`,
      itens: paraItensAviso(conflitantes),
      destino: destinoPorOrigem(conflitantes),
    });
  }

  // ALVO_SEM_POSICAO
  if (e.haSessaoVigente) {
    const comPosicao = new Set(
      e.itens.filter((i) => i.status.status === "VINCULADO" && i.alvoId !== null).map((i) => i.alvoId as string),
    );
    const semPosicao = e.alvosAbertos.filter((a) => !comPosicao.has(a.id));
    if (semPosicao.length > 0) {
      avisos.push({
        tipo: "ALVO_SEM_POSICAO",
        severidade: "INFORMATIVO",
        titulo: "Alvo sem nenhum ativo vinculado",
        detalhe:
          `${semPosicao.length} alvo(s) da vigência atual não têm ativo nem posição manual vinculados.`,
        itens: semPosicao.map((a) => ({ chave: a.id, rotulo: a.nome })),
        destino: "/vinculos",
      });
    }
  }

  return ordenar(avisos);
}

const ORDEM_TIPOS: Record<TipoAviso, number> = {
  SOMA_ALVOS: 0,
  SOMA_CATEGORIAS: 1,
  VALOR_ALVO_ENCERRADO: 2,
  MANUAL_SEM_VALOR: 3,
  ESTADO_CONFLITANTE: 4,
  ALVO_SEM_POSICAO: 5,
};

/** Bloqueantes primeiro; depois, ordem fixa dos tipos. */
function ordenar(avisos: AvisoConsistencia[]): AvisoConsistencia[] {
  const peso = (a: AvisoConsistencia) => (a.severidade === "BLOQUEANTE" ? 0 : 1);
  return [...avisos].sort((a, b) => peso(a) - peso(b) || ORDEM_TIPOS[a.tipo] - ORDEM_TIPOS[b.tipo]);
}
