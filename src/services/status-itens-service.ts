import { prisma } from "@/db/client";
import {
  conjuntoPendencias,
  derivarStatus,
  type MotivoPendencia,
  type OrigemAtivo,
  type ResultadoStatus,
} from "@/core/status/status-ativo";

// Leitura única e coerente dos itens (CSV da sessão vigente + posições
// manuais ativas) com o status da regra ÚNICA (feature 004, FR-001..FR-003,
// research.md R2/R3). Camada de LEITURA PURA: nenhuma escrita. É a base do
// `painel-service` (que reexporta `carregarStatusItens`), do
// `dashboard-service`, do `aporte-service` e de qualquer outro consumidor de
// pendências — assim todos enxergam o MESMO conjunto. Vive em arquivo próprio
// (e não dentro de `painel-service`) apenas para evitar import circular com o
// `dashboard-service`, que o painel também consome.
//
// Regras:
// - CSV: uma entrada por `chave_export` da sessão VIGENTE mais recente
//   (consolidada: mesma chave em instituições diferentes soma o patrimônio);
//   chave sem `ativo_mapeado` é PENDENTE/SEM_MAPEAMENTO.
// - Manual: toda `posicao_manual` ATIVA, independente de sessão (pendência
//   manual conta mesmo sem sessão vigente). `valorCentavos` = snapshot da
//   sessão vigente (`valor_atual_centavos`) ou `null` se não houver.
// - `alvoAberto` = alvo existe, `vigencia_fim = null` e `ativo = true`.

export interface ItemStatus {
  /** `chave_export` (CSV) ou `chave_manual` (MANUAL). */
  chave: string;
  /** Texto exibido em avisos (hoje igual à chave). */
  rotulo: string;
  origem: OrigemAtivo;
  status: ResultadoStatus;
  /** Valor da sessão vigente; `null` = manual sem snapshot na sessão vigente. */
  valorCentavos: number | null;
  alvoId: string | null;
  alvoNome: string | null;
  /** Só MANUAL. */
  posicaoManualId?: string;
  /** Só MANUAL. */
  descricao?: string;
}

export interface PendenciaItem {
  chave: string;
  origem: OrigemAtivo;
  motivo: MotivoPendencia;
}

export interface AlvoAberto {
  id: string;
  nome: string;
  percentualBps: number;
  tag: string | null;
  vigenciaInicio: Date;
}

export interface SessaoVigenteResumo {
  id: string;
  mesRef: string;
  dataExport: Date;
}

export interface StatusItensCarregados {
  sessao: SessaoVigenteResumo | null;
  itens: ItemStatus[];
  /** Conjunto único de pendências (CSV da sessão vigente + manuais ativas). */
  pendencias: PendenciaItem[];
  alvosAbertos: AlvoAberto[];
}

/**
 * Carrega, numa leitura coerente, a sessão vigente mais recente, os itens com
 * status e o conjunto de pendências. Nunca lança por ausência de dados.
 */
export async function carregarStatusItens(): Promise<StatusItensCarregados> {
  const sessaoDb = await prisma.sessao_import.findFirst({
    where: { status: "VIGENTE" },
    orderBy: [{ data_export: "desc" }, { criado_em: "desc" }],
  });

  const [alvosTodos, manuais] = await Promise.all([
    prisma.alvo.findMany({ orderBy: { criado_em: "asc" } }),
    prisma.posicao_manual.findMany({ where: { ativo: true }, orderBy: { chave_manual: "asc" } }),
  ]);
  const alvoPorId = new Map(alvosTodos.map((a) => [a.id, a]));
  const alvoEhAberto = (id: string | null): boolean => {
    if (id === null) return false;
    const alvo = alvoPorId.get(id);
    return alvo !== undefined && alvo.vigencia_fim === null && alvo.ativo;
  };

  const alvosAbertos: AlvoAberto[] = alvosTodos
    .filter((a) => a.vigencia_fim === null && a.ativo)
    .map((a) => ({
      id: a.id,
      nome: a.nome,
      percentualBps: a.percentual_alvo_bps,
      tag: a.tag,
      vigenciaInicio: a.vigencia_inicio,
    }));

  const itens: ItemStatus[] = [];

  if (sessaoDb) {
    const posicoes = await prisma.posicao.findMany({
      where: { sessao_import_id: sessaoDb.id },
      select: { chave_export: true, patrimonio_hoje_centavos: true },
    });
    const valorPorChave = new Map<string, number>();
    for (const p of posicoes) {
      valorPorChave.set(p.chave_export, (valorPorChave.get(p.chave_export) ?? 0) + p.patrimonio_hoje_centavos);
    }
    const chaves = [...valorPorChave.keys()];
    const mapeamentos =
      chaves.length > 0 ? await prisma.ativo_mapeado.findMany({ where: { chave_export: { in: chaves } } }) : [];
    const mapaPorChave = new Map(mapeamentos.map((m) => [m.chave_export, m]));

    for (const [chave, valorCentavos] of valorPorChave) {
      const m = mapaPorChave.get(chave);
      const alvoId = m?.alvo_id ?? null;
      itens.push({
        chave,
        rotulo: chave,
        origem: "CSV",
        status: derivarStatus({
          origem: "CSV",
          temMapeamento: m !== undefined,
          ignorar: m?.ignorar_no_import ?? false,
          fora: m?.fora_da_carteira ?? false,
          reserva: m?.reserva_emergencia ?? false,
          alvoId,
          alvoAberto: alvoEhAberto(alvoId),
        }),
        valorCentavos,
        alvoId,
        alvoNome: alvoId ? (alvoPorId.get(alvoId)?.nome ?? null) : null,
      });
    }
  }

  if (manuais.length > 0) {
    const snapshots = sessaoDb
      ? await prisma.posicao_manual_valor.findMany({
          where: { sessao_import_id: sessaoDb.id, posicao_manual_id: { in: manuais.map((p) => p.id) } },
        })
      : [];
    const snapshotPorId = new Map(snapshots.map((s) => [s.posicao_manual_id, s]));

    for (const p of manuais) {
      itens.push({
        chave: p.chave_manual,
        rotulo: p.chave_manual,
        origem: "MANUAL",
        status: derivarStatus({
          origem: "MANUAL",
          temMapeamento: true,
          ignorar: false,
          fora: p.fora_da_carteira,
          reserva: p.reserva_emergencia,
          alvoId: p.alvo_id,
          alvoAberto: alvoEhAberto(p.alvo_id),
        }),
        // FR-006/SC-004: sempre valor_atual_centavos.
        valorCentavos: snapshotPorId.get(p.id)?.valor_atual_centavos ?? null,
        alvoId: p.alvo_id,
        alvoNome: p.alvo_id ? (alvoPorId.get(p.alvo_id)?.nome ?? null) : null,
        posicaoManualId: p.id,
        descricao: p.descricao,
      });
    }
  }

  const pendencias = conjuntoPendencias(itens);

  return {
    sessao: sessaoDb ? { id: sessaoDb.id, mesRef: sessaoDb.mes_referencia, dataExport: sessaoDb.data_export } : null,
    itens,
    pendencias,
    alvosAbertos,
  };
}
