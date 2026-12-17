/**
 * tests/services/mapeamento-status-unico.test.ts — feature 004 (T010, T013,
 * T032): status único e sugestão em listarVinculos, exclusão mútua total dos
 * flags (inclusive ignorar_no_import), desfazerIgnorar, confirmarSugestoes,
 * marcarEmLote e restaurarEstadoVinculo, contra SQLite temporário.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let svc: typeof import("@/services/mapeamento-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("mapeamento-status-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  svc = await import("@/services/mapeamento-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

async function alvo(nome: string, bps = 5000, fechado = false) {
  return prisma.alvo.create({
    data: {
      nome,
      percentual_alvo_bps: bps,
      vigencia_inicio: new Date("2026-01-01"),
      vigencia_fim: fechado ? new Date("2026-06-01") : null,
    },
  });
}

async function flags(chave: string) {
  const r = await prisma.ativo_mapeado.findUniqueOrThrow({ where: { chave_export: chave } });
  return {
    alvo_id: r.alvo_id,
    fora: r.fora_da_carteira,
    reserva: r.reserva_emergencia,
    ignorar: r.ignorar_no_import,
  };
}

describe("listarVinculos — status único e sugestão", () => {
  it("cada linha de cada balde tem status e rótulo; chave da sessão sem mapeamento é pendente SEM_MAPEAMENTO", async () => {
    const a = await alvo("Ações");
    await criarSessao(prisma, { posicoes: [["NOVO", 10], ["V", 20], ["F", 30], ["R", 40], ["I", 50]] });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "V", alvo_id: a.id },
        { chave_export: "F", fora_da_carteira: true },
        { chave_export: "R", reserva_emergencia: true },
        { chave_export: "I", ignorar_no_import: true },
      ],
    });
    const v = await svc.listarVinculos();
    expect(v.pendentes.map((p) => p.chaveExport)).toEqual(["NOVO"]);
    expect(v.statusPorChave["NOVO"]).toEqual({
      status: "PENDENTE",
      rotuloStatus: "Pendente de vínculo",
      motivo: "SEM_MAPEAMENTO",
    });
    expect(v.statusPorChave["V"].status).toBe("VINCULADO");
    expect(v.statusPorChave["F"].rotuloStatus).toBe("Fora da carteira");
    expect(v.statusPorChave["R"].rotuloStatus).toBe("Reserva de emergência");
    expect(v.statusPorChave["I"].status).toBe("IGNORADO");
  });

  it("vínculo a alvo encerrado vira pendente ALVO_ENCERRADO (não 'vinculado')", async () => {
    const fechado = await alvo("Velho", 0, true);
    await criarSessao(prisma, { posicoes: [["ZUMBI", 10]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "ZUMBI", alvo_id: fechado.id } });
    const v = await svc.listarVinculos();
    expect(v.vinculados).toEqual([]);
    expect(v.pendentes.map((p) => p.chaveExport)).toEqual(["ZUMBI"]);
    expect(v.statusPorChave["ZUMBI"].motivo).toBe("ALVO_ENCERRADO");
  });

  it("pendente fora da sessão vigente não aparece (mesmo escopo do painel)", async () => {
    await criarSessao(prisma, { posicoes: [["A", 10]] });
    await prisma.ativo_mapeado.createMany({ data: [{ chave_export: "A" }, { chave_export: "ANTIGA" }] });
    const v = await svc.listarVinculos();
    expect(v.pendentes.map((p) => p.chaveExport)).toEqual(["A"]);
    expect(v.pendentesForaDoImport.map((p) => p.chaveExport)).toEqual(["ANTIGA"]);
    expect(v.statusPorChave["ANTIGA"]?.status).toBe("PENDENTE");
    expect(await svc.contarPendencias()).toBe(1);
  });

  it("sugere por pendente (nome igual ao alvo; parecido com ativo vinculado) e não sugere alvo encerrado", async () => {
    const itau = await alvo("Itaúsa");
    await alvo("Antigo Itaúsa", 0, true);
    await criarSessao(prisma, { posicoes: [["ITSA4", 10], ["ITSA3", 10], ["Sem Parecido XYZ", 10]] });
    await prisma.ativo_mapeado.createMany({
      data: [{ chave_export: "ITSA4", alvo_id: itau.id }, { chave_export: "ITSA3" }, { chave_export: "Sem Parecido XYZ" }],
    });
    const v = await svc.listarVinculos();
    expect(v.sugestoes["ITSA3"]).toMatchObject({ alvoId: itau.id, motivo: "PARECIDO_ATIVO", referencia: "ITSA4" });
    expect(v.sugestoes["Sem Parecido XYZ"]).toBeUndefined();
    // A sugestão nunca é aplicada: continua pendente.
    expect(v.pendentes.map((p) => p.chaveExport).sort()).toEqual(["ITSA3", "Sem Parecido XYZ"]);
  });
});

describe("exclusão mútua total dos flags (data-model regra 1)", () => {
  it("vincular a alvo existente, novo alvo, fora e reserva zeram ignorar_no_import", async () => {
    const a = await alvo("Ações");
    await prisma.ativo_mapeado.create({ data: { chave_export: "X", ignorar_no_import: true } });

    await svc.vincularAtivo({ chaveExport: "X", alvoId: a.id });
    expect(await flags("X")).toEqual({ alvo_id: a.id, fora: false, reserva: false, ignorar: false });

    await svc.vincularAtivo({ chaveExport: "X", ignorarNoImport: true });
    expect(await flags("X")).toEqual({ alvo_id: null, fora: false, reserva: false, ignorar: true });
    await svc.vincularAtivo({ chaveExport: "X", foraDaCarteira: true });
    expect(await flags("X")).toEqual({ alvo_id: null, fora: true, reserva: false, ignorar: false });

    await svc.vincularAtivo({ chaveExport: "X", ignorarNoImport: true });
    await svc.vincularAtivo({ chaveExport: "X", reservaEmergencia: true });
    expect(await flags("X")).toEqual({ alvo_id: null, fora: false, reserva: true, ignorar: false });

    await svc.vincularAtivo({ chaveExport: "X", ignorarNoImport: true });
    const r = await svc.vincularAtivo({ chaveExport: "X", novoAlvo: { nome: "Novo", percentualBps: 100 } });
    expect(await flags("X")).toEqual({ alvo_id: r.alvoId, fora: false, reserva: false, ignorar: false });
  });

  it("ignorar zera alvo, fora e reserva", async () => {
    const a = await alvo("Ações");
    await svc.vincularAtivo({ chaveExport: "Y", alvoId: a.id });
    await svc.vincularAtivo({ chaveExport: "Y", ignorarNoImport: true });
    expect(await flags("Y")).toEqual({ alvo_id: null, fora: false, reserva: false, ignorar: true });
  });
});

describe("desfazerIgnorar", () => {
  it("volta o ativo ignorado para pendente (todos os flags zerados)", async () => {
    await criarSessao(prisma, { posicoes: [["Z", 10]] });
    await svc.vincularAtivo({ chaveExport: "Z", ignorarNoImport: true });
    const r = await svc.desfazerIgnorar("Z");
    expect(r.ignorarNoImport).toBe(false);
    expect(await flags("Z")).toEqual({ alvo_id: null, fora: false, reserva: false, ignorar: false });
    expect((await svc.listarVinculos()).pendentes.map((p) => p.chaveExport)).toEqual(["Z"]);
  });

  it("erro claro quando a chave não existe ou não está ignorada", async () => {
    await expect(svc.desfazerIgnorar("NAO-EXISTE")).rejects.toThrow(/não encontrado/);
    await prisma.ativo_mapeado.create({ data: { chave_export: "P" } });
    await expect(svc.desfazerIgnorar("P")).rejects.toThrow(/não está ignorado/);
  });
});

describe("confirmarSugestoes", () => {
  it("aplica só a sugestão principal dos pendentes com candidato e informa os ignorados", async () => {
    const itau = await alvo("Itaúsa");
    await criarSessao(prisma, { posicoes: [["ITSA4", 10], ["ITSA3", 10], ["OUTRO", 10]] });
    await prisma.ativo_mapeado.createMany({
      data: [{ chave_export: "ITSA4", alvo_id: itau.id }, { chave_export: "ITSA3" }, { chave_export: "OUTRO" }],
    });
    const r = await svc.confirmarSugestoes(["ITSA3", "OUTRO", "ITSA4"]);
    expect(r.aplicadas).toEqual([{ chave: "ITSA3", alvoId: itau.id, alvoNome: "Itaúsa" }]);
    expect(r.ignoradas.map((i) => i.chave).sort()).toEqual(["ITSA4", "OUTRO"]);
    expect((await flags("ITSA3")).alvo_id).toBe(itau.id);
    expect((await flags("OUTRO")).alvo_id).toBeNull();
    expect(r.snapshot).toHaveLength(1);
  });
});

describe("marcarEmLote + restaurarEstadoVinculo", () => {
  it("marca CSV e manuais como fora/reserva zerando alvo e ignorar; devolve snapshot do estado anterior", async () => {
    const a = await alvo("Ações");
    await prisma.ativo_mapeado.createMany({
      data: [{ chave_export: "C1", alvo_id: a.id }, { chave_export: "C2", ignorar_no_import: true }],
    });
    const m = await prisma.posicao_manual.create({
      data: { chave_manual: "M1", instituicao: "B", descricao: "m", alvo_id: a.id },
    });

    const r = await svc.marcarEmLote({
      chaves: [
        { chave: "C1", origem: "CSV" },
        { chave: "C2", origem: "CSV" },
        { chave: "C3-NOVA", origem: "CSV" },
        { chave: "M1", origem: "MANUAL" },
        { chave: "C1", origem: "CSV" }, // duplicada: processada uma vez
      ],
      estado: "RESERVA",
    });
    expect(r.afetados).toBe(4);
    expect(await flags("C1")).toEqual({ alvo_id: null, fora: false, reserva: true, ignorar: false });
    expect(await flags("C2")).toEqual({ alvo_id: null, fora: false, reserva: true, ignorar: false });
    expect(await flags("C3-NOVA")).toEqual({ alvo_id: null, fora: false, reserva: true, ignorar: false });
    const manual = await prisma.posicao_manual.findUniqueOrThrow({ where: { id: m.id } });
    expect([manual.alvo_id, manual.reserva_emergencia, manual.fora_da_carteira]).toEqual([null, true, false]);

    const c1 = r.snapshot.find((s) => s.chave === "C1")!;
    expect(c1.antes.alvoId).toBe(a.id);
    expect(c1.depois.reservaEmergencia).toBe(true);
    expect(r.snapshot.find((s) => s.chave === "C3-NOVA")!.existia).toBe(false);

    // Desfazer: volta tudo (CSV novo volta a pendente, sem apagar o registro).
    const rest = await svc.restaurarEstadoVinculo(r.snapshot);
    expect(rest.restaurados).toBe(4);
    expect(await flags("C1")).toEqual({ alvo_id: a.id, fora: false, reserva: false, ignorar: false });
    expect(await flags("C2")).toEqual({ alvo_id: null, fora: false, reserva: false, ignorar: true });
    expect(await flags("C3-NOVA")).toEqual({ alvo_id: null, fora: false, reserva: false, ignorar: false });
    const manualDepois = await prisma.posicao_manual.findUniqueOrThrow({ where: { id: m.id } });
    expect([manualDepois.alvo_id, manualDepois.reserva_emergencia]).toEqual([a.id, false]);
  });

  it("restaurar falha com erro claro, sem escrever nada, se o estado atual mudou desde a ação", async () => {
    const a = await alvo("Ações");
    await prisma.ativo_mapeado.createMany({ data: [{ chave_export: "C1", alvo_id: a.id }, { chave_export: "C2" }] });
    const r = await svc.marcarEmLote({
      chaves: [{ chave: "C1", origem: "CSV" }, { chave: "C2", origem: "CSV" }],
      estado: "FORA_DA_CARTEIRA",
    });
    // O usuário mudou C2 depois.
    await svc.vincularAtivo({ chaveExport: "C2", alvoId: a.id });

    await expect(svc.restaurarEstadoVinculo(r.snapshot)).rejects.toThrow(/mudou desde a ação/);
    // C1 NÃO foi restaurado (transação inteira).
    expect(await flags("C1")).toEqual({ alvo_id: null, fora: true, reserva: false, ignorar: false });
  });

  it("marcarEmLote falha sem escrever nada se uma manual não existe; estado inválido é recusado", async () => {
    await prisma.ativo_mapeado.create({ data: { chave_export: "C1" } });
    await expect(
      svc.marcarEmLote({
        chaves: [{ chave: "C1", origem: "CSV" }, { chave: "FANTASMA", origem: "MANUAL" }],
        estado: "FORA_DA_CARTEIRA",
      }),
    ).rejects.toThrow(/não encontrada/);
    expect((await flags("C1")).fora).toBe(false);
    await expect(
      svc.marcarEmLote({ chaves: [], estado: "OUTRO" as unknown as "RESERVA" }),
    ).rejects.toThrow(/estado inválido/);
  });
});
