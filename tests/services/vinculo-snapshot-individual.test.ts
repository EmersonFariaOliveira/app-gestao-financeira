/**
 * tests/services/vinculo-snapshot-individual.test.ts — feature 004 (T047,
 * FR-039a): toda mudança INDIVIDUAL de vínculo (CSV e manual) devolve
 * `snapshot` compatível com `restaurarEstadoVinculo`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let map: typeof import("@/services/mapeamento-service");
let man: typeof import("@/services/posicao-manual-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("vinculo-snapshot-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  map = await import("@/services/mapeamento-service");
  man = await import("@/services/posicao-manual-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

const mkAlvo = (nome: string) =>
  prisma.alvo.create({
    data: { nome, percentual_alvo_bps: 5000, vigencia_inicio: new Date("2026-01-01"), vigencia_fim: null },
  });

async function csv(chave: string) {
  const r = await prisma.ativo_mapeado.findUniqueOrThrow({ where: { chave_export: chave } });
  return [r.alvo_id, r.fora_da_carteira, r.reserva_emergencia, r.ignorar_no_import];
}
async function manual(id: string) {
  const r = await prisma.posicao_manual.findUniqueOrThrow({ where: { id } });
  return [r.alvo_id, r.fora_da_carteira, r.reserva_emergencia];
}

describe("vincularAtivo (CSV) — snapshot", () => {
  it.each([
    ["alvo existente", (a: string) => ({ chaveExport: "C", alvoId: a })],
    ["fora", () => ({ chaveExport: "C", foraDaCarteira: true as const })],
    ["reserva", () => ({ chaveExport: "C", reservaEmergencia: true as const })],
    ["ignorar", () => ({ chaveExport: "C", ignorarNoImport: true as const })],
  ])("%s: aplicar -> restaurar volta ao estado anterior; falha se mudou", async (_n, mk) => {
    const a = await mkAlvo("A");
    const b = await mkAlvo("B");
    await prisma.ativo_mapeado.create({ data: { chave_export: "C", alvo_id: b.id } });
    const antes = await csv("C");

    const r = await map.vincularAtivo(mk(a.id));
    expect(r.snapshot).toHaveLength(1);
    expect(r.snapshot![0]).toMatchObject({ origem: "CSV", chave: "C", existia: true });
    const depois = await csv("C");
    expect(depois).not.toEqual(antes);

    await map.restaurarEstadoVinculo(r.snapshot!);
    expect(await csv("C")).toEqual(antes);

    // Reaplica e muda no meio-tempo: restauração falha e nada é escrito.
    const r2 = await map.vincularAtivo(mk(a.id));
    await map.vincularAtivo({ chaveExport: "C", alvoId: b.id });
    await expect(map.restaurarEstadoVinculo(r2.snapshot!)).rejects.toThrow(/mudou desde a ação/);
    expect(await csv("C")).toEqual([b.id, false, false, false]);
  });

  it("chave nova (sem ativo_mapeado): snapshot.existia=false e restaurar volta a pendente", async () => {
    const r = await map.vincularAtivo({ chaveExport: "NOVA", foraDaCarteira: true });
    expect(r.snapshot![0].existia).toBe(false);
    await map.restaurarEstadoVinculo(r.snapshot!);
    expect(await csv("NOVA")).toEqual([null, false, false, false]);
  });

  it("novo alvo: desfazer restaura o vínculo, mas o alvo criado permanece", async () => {
    const r = await map.vincularAtivo({ chaveExport: "C", novoAlvo: { nome: "Novo", percentualBps: 1000 } });
    expect(await csv("C")).toEqual([r.alvoId, false, false, false]);
    await map.restaurarEstadoVinculo(r.snapshot!);
    expect(await csv("C")).toEqual([null, false, false, false]);
    expect(await prisma.alvo.findUnique({ where: { id: r.alvoId! } })).not.toBeNull();

    const r2 = await map.vincularAtivo({ chaveExport: "C", novoAlvo: { nome: "Outro", percentualBps: 500 } });
    await map.vincularAtivo({ chaveExport: "C", reservaEmergencia: true });
    await expect(map.restaurarEstadoVinculo(r2.snapshot!)).rejects.toThrow(/mudou desde a ação/);
  });
});

describe("vincularPosicaoManual — snapshot", () => {
  async function novaManual(alvoId: string | null) {
    return prisma.posicao_manual.create({
      data: { chave_manual: "M1", instituicao: "B", descricao: "m", alvo_id: alvoId },
    });
  }

  it.each([
    ["alvo existente", (id: string, a: string) => ({ posicaoManualId: id, alvoId: a })],
    ["fora", (id: string) => ({ posicaoManualId: id, foraDaCarteira: true as const })],
    ["reserva", (id: string) => ({ posicaoManualId: id, reservaEmergencia: true as const })],
  ])("%s: aplicar -> restaurar volta ao anterior; falha se mudou", async (_n, mk) => {
    const a = await mkAlvo("A");
    const b = await mkAlvo("B");
    const m = await novaManual(b.id);
    const antes = await manual(m.id);

    const r = await man.vincularPosicaoManual(mk(m.id, a.id));
    expect(r.snapshot).toHaveLength(1);
    expect(r.snapshot[0]).toMatchObject({ origem: "MANUAL", chave: "M1", posicaoManualId: m.id });
    expect(await manual(m.id)).not.toEqual(antes);

    await map.restaurarEstadoVinculo(r.snapshot);
    expect(await manual(m.id)).toEqual(antes);

    const r2 = await man.vincularPosicaoManual(mk(m.id, a.id));
    await man.vincularPosicaoManual({ posicaoManualId: m.id, alvoId: b.id });
    await expect(map.restaurarEstadoVinculo(r2.snapshot)).rejects.toThrow(/mudou desde a ação/);
    expect(await manual(m.id)).toEqual([b.id, false, false]);
  });

  it("novo alvo: desfazer restaura o vínculo; o alvo criado permanece", async () => {
    const m = await novaManual(null);
    const r = await man.vincularPosicaoManual({
      posicaoManualId: m.id,
      novoAlvo: { nome: "Novo", percentualBps: 1000 },
    });
    expect(await manual(m.id)).toEqual([r.alvoId, false, false]);
    await map.restaurarEstadoVinculo(r.snapshot);
    expect(await manual(m.id)).toEqual([null, false, false]);
    expect(await prisma.alvo.findUnique({ where: { id: r.alvoId! } })).not.toBeNull();

    const r2 = await man.vincularPosicaoManual({
      posicaoManualId: m.id,
      novoAlvo: { nome: "Outro", percentualBps: 500 },
    });
    await man.vincularPosicaoManual({ posicaoManualId: m.id, foraDaCarteira: true });
    await expect(map.restaurarEstadoVinculo(r2.snapshot)).rejects.toThrow(/mudou desde a ação/);
  });
});
