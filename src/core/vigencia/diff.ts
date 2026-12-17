/**
 * src/core/vigencia/diff.ts — validação e diff da edição de alvos em lote
 * (feature 004, FR-021..FR-024; research.md R7; contracts/
 * core-vigencia-vinculo.md). Lógica pura, zero I/O, determinística.
 *
 * Decisões de borda (documentadas):
 * - `validarEdicaoLote`: `ok` exige zero erros E |faltamBps| ≤ tolerância;
 *   o erro de soma é um item sem `indice`. Nome duplicado marca a(s)
 *   ocorrência(s) POSTERIOR(ES) à primeira (comparação normalizada:
 *   sem acento/caixa/espaços extras). Percentual deve ser inteiro em
 *   [0, 10000].
 * - `diffVigencias`: 1º passo casa por `origemAlvoId` (primeira linha vence);
 *   2º passo casa por nome normalizado só as linhas com `origemAlvoId`
 *   null/ausente (legado) contra anteriores ainda não casados. `origemAlvoId`
 *   desconhecido NÃO cai no fallback por nome. Tag nula/vazia/só-espaços são
 *   equivalentes (null); fora isso compara-se o texto aparado.
 * - Nome diferente do anterior (texto aparado) conta como mudança com
 *   `renomeadoDe` = nome anterior.
 */
import { normalizarBasico } from "@/core/texto/normalizar";

export interface LinhaEdicaoLote {
  nome: string;
  percentualBps: number;
  tag?: string | null;
}

export interface ErroEdicaoLote {
  indice?: number;
  mensagem: string;
}

export interface ResultadoValidacaoLote {
  ok: boolean;
  somaBps: number;
  /** Positivo = faltam; negativo = sobram. */
  faltamBps: number;
  erros: ErroEdicaoLote[];
}

export interface AlvoAnterior {
  id: string;
  nome: string;
  percentualBps: number;
  tag: string | null;
}

export interface LinhaNovaVigencia {
  origemAlvoId: string | null;
  nome: string;
  percentualBps: number;
  tag: string | null;
}

export interface DiffVigencia {
  entraram: { nome: string; percentualBps: number; tag: string | null }[];
  sairam: { alvoId: string; nome: string; percentualBps: number; qtdVinculos: number }[];
  mudaram: {
    alvoIdAnterior: string;
    nome: string;
    deBps: number;
    paraBps: number;
    deTag: string | null;
    paraTag: string | null;
    renomeadoDe?: string;
  }[];
  inalterados: number;
}

const BPS_TOTAL = 10000;

export function validarEdicaoLote(linhas: LinhaEdicaoLote[], toleranciaBps = 1): ResultadoValidacaoLote {
  const erros: ErroEdicaoLote[] = [];
  const nomesVistos = new Set<string>();

  if (linhas.length === 0) {
    erros.push({ mensagem: "Informe ao menos um alvo." });
  }

  linhas.forEach((linha, indice) => {
    const chave = normalizarBasico(linha.nome);
    if (chave === "") {
      erros.push({ indice, mensagem: "O nome do alvo não pode ser vazio." });
    } else if (nomesVistos.has(chave)) {
      erros.push({ indice, mensagem: `Nome duplicado: "${linha.nome.trim()}".` });
    } else {
      nomesVistos.add(chave);
    }

    const p = linha.percentualBps;
    if (!Number.isInteger(p) || p < 0 || p > BPS_TOTAL) {
      erros.push({ indice, mensagem: "O percentual deve ser um número entre 0% e 100%." });
    }
  });

  const somaBps = linhas.reduce((acc, l) => acc + (Number.isFinite(l.percentualBps) ? l.percentualBps : 0), 0);
  const faltamBps = BPS_TOTAL - somaBps;
  const somaOk = Math.abs(faltamBps) <= toleranciaBps;
  if (!somaOk) {
    erros.push({ mensagem: "A soma dos percentuais deve ser 100%." });
  }

  return { ok: erros.length === 0, somaBps, faltamBps, erros };
}

function tagCanonica(tag: string | null | undefined): string | null {
  if (tag === null || tag === undefined) return null;
  const t = tag.trim();
  return t === "" ? null : t;
}

export function diffVigencias(
  anterior: AlvoAnterior[],
  nova: LinhaNovaVigencia[],
  qtdVinculosPorAlvo: Record<string, number>,
): DiffVigencia {
  const anteriorPorId = new Map(anterior.map((a) => [a.id, a]));
  const casadas = new Map<number, AlvoAnterior>(); // índice da linha nova → alvo anterior
  const anterioresUsados = new Set<string>();

  // 1º passo: por origemAlvoId.
  nova.forEach((linha, i) => {
    if (linha.origemAlvoId == null) return;
    const alvo = anteriorPorId.get(linha.origemAlvoId);
    if (alvo && !anterioresUsados.has(alvo.id)) {
      casadas.set(i, alvo);
      anterioresUsados.add(alvo.id);
    }
  });

  // 2º passo (legado): linhas sem origemAlvoId, por nome normalizado.
  nova.forEach((linha, i) => {
    if (linha.origemAlvoId != null) return;
    const chave = normalizarBasico(linha.nome);
    if (chave === "") return;
    const alvo = anterior.find((a) => !anterioresUsados.has(a.id) && normalizarBasico(a.nome) === chave);
    if (alvo) {
      casadas.set(i, alvo);
      anterioresUsados.add(alvo.id);
    }
  });

  const diff: DiffVigencia = { entraram: [], sairam: [], mudaram: [], inalterados: 0 };

  nova.forEach((linha, i) => {
    const alvo = casadas.get(i);
    if (!alvo) {
      diff.entraram.push({
        nome: linha.nome.trim(),
        percentualBps: linha.percentualBps,
        tag: tagCanonica(linha.tag),
      });
      return;
    }
    const nomeNovo = linha.nome.trim();
    const deTag = tagCanonica(alvo.tag);
    const paraTag = tagCanonica(linha.tag);
    const renomeado = nomeNovo !== alvo.nome.trim();
    if (!renomeado && linha.percentualBps === alvo.percentualBps && deTag === paraTag) {
      diff.inalterados += 1;
      return;
    }
    diff.mudaram.push({
      alvoIdAnterior: alvo.id,
      nome: nomeNovo,
      deBps: alvo.percentualBps,
      paraBps: linha.percentualBps,
      deTag,
      paraTag,
      ...(renomeado ? { renomeadoDe: alvo.nome } : {}),
    });
  });

  for (const alvo of anterior) {
    if (anterioresUsados.has(alvo.id)) continue;
    diff.sairam.push({
      alvoId: alvo.id,
      nome: alvo.nome,
      percentualBps: alvo.percentualBps,
      qtdVinculos: qtdVinculosPorAlvo[alvo.id] ?? 0,
    });
  }

  return diff;
}
