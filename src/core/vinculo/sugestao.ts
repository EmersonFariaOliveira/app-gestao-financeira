/**
 * src/core/vinculo/sugestao.ts — sugestão de vínculo para ativos pendentes
 * (feature 004, FR-026/FR-027; research.md R8). Lógica pura, determinística,
 * sem dados externos. A sugestão NUNCA é aplicada aqui: só é proposta.
 *
 * Regras (em ordem de força; `score` inteiro 0–1000 com faixas disjuntas,
 * então ordenar por score equivale a ordenar pela regra):
 *  1. NOME_IGUAL_ALVO  — nome normalizado igual ao de um alvo      → 1000
 *  2. PARECIDO_ALVO    — Jaccard de tokens ≥ 0,5, ou um nome contém
 *                        o outro (≥ 4 caracteres)                   → 700–999
 *  3. PARECIDO_ATIVO   — mesma métrica contra ativo JÁ vinculado
 *                        (tokens só-dígitos removidos) ou mesmo
 *                        prefixo de ticker de 4 letras (ITSA3/ITSA4)
 *                        → alvo desse ativo                         → 400–699
 * Cada alvo aparece no máximo uma vez por pendente (com sua melhor regra).
 * Candidatos ordenados por score desc, depois nome do alvo (código de
 * caractere) e id; o primeiro é o principal e até 3 viram alternativas.
 * Alvos que não estão em `alvos` (fechados/inativos) nunca são sugeridos,
 * inclusive via ativo vinculado a eles.
 */
import { normalizarBasico } from "@/core/texto/normalizar";

export type MotivoSugestao = "NOME_IGUAL_ALVO" | "PARECIDO_ALVO" | "PARECIDO_ATIVO";

export interface AlternativaSugestao {
  alvoId: string;
  alvoNome: string;
  motivo: MotivoSugestao;
  score: number;
}

export interface SugestaoVinculo {
  chave: string;
  alvoId: string;
  alvoNome: string;
  motivo: MotivoSugestao;
  /** Ativo vinculado parecido (só em PARECIDO_ATIVO). */
  referencia?: string;
  score: number;
  alternativas: AlternativaSugestao[];
}

/** Minúsculas, sem acentos, sem pontuação, espaços colapsados. */
export function normalizarNome(s: string): string {
  return normalizarBasico(s)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const MAX_ALTERNATIVAS = 3;
const MIN_CONTENCAO = 4;
const REGEX_TICKER = /^[a-z]{4}\d{1,2}$/;

function tokens(normalizado: string): string[] {
  return normalizado === "" ? [] : [...new Set(normalizado.split(" "))];
}

/** Similaridade 0–1000 (inteira) entre dois nomes já normalizados; 0 = não parecido. */
function similaridade(a: string, b: string): number {
  if (a === "" || b === "") return 0;
  const ta = tokens(a);
  const tb = tokens(b);
  const setB = new Set(tb);
  const inter = ta.filter((t) => setB.has(t)).length;
  const uniao = new Set([...ta, ...tb]).size;
  const jaccard1000 = uniao === 0 ? 0 : Math.floor((inter * 1000) / uniao);
  const jaccardOk = inter * 2 >= uniao; // ≥ 0,5

  const [curto, longo] = a.length <= b.length ? [a, b] : [b, a];
  const contem = curto.length >= MIN_CONTENCAO && longo.includes(curto);
  const contencao1000 = contem ? 500 + Math.floor((500 * curto.length) / longo.length) : 0;

  if (!jaccardOk && !contem) return 0;
  return Math.max(jaccardOk ? jaccard1000 : 0, contencao1000);
}

function semNumericos(normalizado: string): string {
  return tokens(normalizado)
    .filter((t) => !/^\d+$/.test(t))
    .join(" ");
}

/** Similaridade entre ativos (sem tokens numéricos) ou prefixo de ticker; 0–1000. */
function similaridadeAtivos(pendenteNorm: string, vinculadoNorm: string): number {
  const sim = similaridade(semNumericos(pendenteNorm), semNumericos(vinculadoNorm));
  const mesmoPrefixoTicker =
    REGEX_TICKER.test(pendenteNorm) &&
    REGEX_TICKER.test(vinculadoNorm) &&
    pendenteNorm.slice(0, 4) === vinculadoNorm.slice(0, 4);
  return Math.max(sim, mesmoPrefixoTicker ? 700 : 0);
}

function compararCodigo(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

interface Candidato extends AlternativaSugestao {
  referencia?: string;
}

export function sugerirVinculos(
  pendentes: { chave: string }[],
  alvos: { id: string; nome: string }[],
  vinculados: { chave: string; alvoId: string }[],
): SugestaoVinculo[] {
  const alvosNorm = alvos.map((a) => ({ ...a, norm: normalizarNome(a.nome) }));
  const alvoPorId = new Map(alvos.map((a) => [a.id, a]));
  const vinculadosNorm = vinculados
    .filter((v) => alvoPorId.has(v.alvoId))
    .map((v) => ({ ...v, norm: normalizarNome(v.chave) }));

  const resultado: SugestaoVinculo[] = [];

  for (const pendente of pendentes) {
    const norm = normalizarNome(pendente.chave);
    if (norm === "") continue;

    const melhorPorAlvo = new Map<string, Candidato>();
    const oferecer = (c: Candidato) => {
      const atual = melhorPorAlvo.get(c.alvoId);
      if (
        !atual ||
        c.score > atual.score ||
        (c.score === atual.score && compararCodigo(c.referencia ?? "", atual.referencia ?? "") < 0)
      ) {
        melhorPorAlvo.set(c.alvoId, c);
      }
    };

    for (const alvo of alvosNorm) {
      if (alvo.norm === "") continue;
      if (alvo.norm === norm) {
        oferecer({ alvoId: alvo.id, alvoNome: alvo.nome, motivo: "NOME_IGUAL_ALVO", score: 1000 });
        continue;
      }
      const sim = similaridade(norm, alvo.norm);
      if (sim > 0) {
        oferecer({
          alvoId: alvo.id,
          alvoNome: alvo.nome,
          motivo: "PARECIDO_ALVO",
          score: 700 + Math.floor((299 * sim) / 1000),
        });
      }
    }

    for (const v of vinculadosNorm) {
      const sim = similaridadeAtivos(norm, v.norm);
      if (sim > 0) {
        const alvo = alvoPorId.get(v.alvoId)!;
        oferecer({
          alvoId: alvo.id,
          alvoNome: alvo.nome,
          motivo: "PARECIDO_ATIVO",
          score: 400 + Math.floor((299 * sim) / 1000),
          referencia: v.chave,
        });
      }
    }

    const candidatos = [...melhorPorAlvo.values()].sort(
      (a, b) => b.score - a.score || compararCodigo(a.alvoNome, b.alvoNome) || compararCodigo(a.alvoId, b.alvoId),
    );
    if (candidatos.length === 0) continue;

    const [principal, ...resto] = candidatos;
    resultado.push({
      chave: pendente.chave,
      alvoId: principal.alvoId,
      alvoNome: principal.alvoNome,
      motivo: principal.motivo,
      ...(principal.referencia !== undefined ? { referencia: principal.referencia } : {}),
      score: principal.score,
      alternativas: resto.slice(0, MAX_ALTERNATIVAS).map((c) => ({
        alvoId: c.alvoId,
        alvoNome: c.alvoNome,
        motivo: c.motivo,
        score: c.score,
      })),
    });
  }

  return resultado;
}
