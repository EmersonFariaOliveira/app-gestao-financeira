/**
 * tests/services/posicao-manual-status-unico.test.ts — feature 004 (T009,
 * T010, T013): status único nas listagens de posições manuais (ordem
 * FORA antes de RESERVA, fim do "Pendente" indevido) e exclusão mútua dos
 * flags nas mudanças de estado.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let svc: typeof import("@/services/posicao-manual-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("posicao-manual-status-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  svc = await import("@/services/posicao-manual-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

async function alvo(nome: string, fechado = false) {
  return prisma.alvo.create({
    data: {
      nome,
      percentual_alvo_bps: 5000,
      vigencia_inicio: new Date("2026-01-01"),
      vigencia_fim: fechado ? new Date("2026-06-01") : null,
    },
  });
}

describe("listagens com status único", () => {
  it("listarPosicoesManuaisAtivas expõe status/rótulo: fora e reserva não aparecem como 'Pendente'", async () => {
    const a = await alvo("RF");
    const fechado = await alvo("Velho", true);
    await prisma.posicao_manual.createMany({
      data: [
        { chave_manual: "M-VINC", instituicao: "B", descricao: "v", alvo_id: a.id },
        { chave_manual: "M-FORA", instituicao: "B", descricao: "f", fora_da_carteira: true },
        { chave_manual: "M-RES", instituicao: "B", descricao: "r", reserva_emergencia: true },
        { chave_manual: "M-PEND", instituicao: "B", descricao: "p" },
        { chave_manual: "M-ZUMBI", instituicao: "B", descricao: "z", alvo_id: fechado.id },
      ],
    });
    const lista = await svc.listarPosicoesManuaisAtivas();
    const por = Object.fromEntries(lista.map((p) => [p.chaveManual, p]));
    expect(por["M-VINC"].status).toBe("VINCULADO");
    expect(por["M-FORA"]).toMatchObject({ status: "FORA_DA_CARTEIRA", rotuloStatus: "Fora da carteira" });
    expect(por["M-RES"]).toMatchObject({ status: "RESERVA", rotuloStatus: "Reserva de emergência" });
    expect(por["M-PEND"]).toMatchObject({ status: "PENDENTE", rotuloStatus: "Pendente de vínculo" });
    expect(por["M-ZUMBI"]).toMatchObject({ status: "PENDENTE", motivoStatus: "ALVO_ENCERRADO" });
  });

  it("com fora E reserva ligados (conflito) a ordem única decide: FORA vence (antes era RESERVA)", async () => {
    await prisma.posicao_manual.create({
      data: { chave_manual: "M-CONF", instituicao: "B", descricao: "c", fora_da_carteira: true, reserva_emergencia: true },
    });
    const lista = await svc.listarPosicoesManuaisParaVinculo();
    expect(lista.foraDaCarteira.map((p) => p.chaveManual)).toEqual(["M-CONF"]);
    expect(lista.reservaEmergencia).toEqual([]);
    expect(lista.foraDaCarteira[0].status).toBe("FORA_DA_CARTEIRA");
  });

  it("listarPosicoesManuaisParaVinculo: vínculo a alvo encerrado cai em pendentes", async () => {
    const fechado = await alvo("Velho", true);
    await prisma.posicao_manual.create({
      data: { chave_manual: "M-Z", instituicao: "B", descricao: "z", alvo_id: fechado.id },
    });
    const lista = await svc.listarPosicoesManuaisParaVinculo();
    expect(lista.vinculadas).toEqual([]);
    expect(lista.pendentes[0]).toMatchObject({ chaveManual: "M-Z", status: "PENDENTE", motivo: "ALVO_ENCERRADO" });
  });
});

describe("mudança de estado zera os demais flags", () => {
  it("alvo -> fora -> reserva -> alvo: sempre exatamente um estado", async () => {
    const a = await alvo("RF");
    const m = await prisma.posicao_manual.create({
      data: { chave_manual: "M", instituicao: "B", descricao: "m" },
    });
    const ler = async () => {
      const r = await prisma.posicao_manual.findUniqueOrThrow({ where: { id: m.id } });
      return [r.alvo_id, r.fora_da_carteira, r.reserva_emergencia];
    };

    await svc.vincularPosicaoManual({ posicaoManualId: m.id, alvoId: a.id });
    expect(await ler()).toEqual([a.id, false, false]);
    await svc.vincularPosicaoManual({ posicaoManualId: m.id, foraDaCarteira: true });
    expect(await ler()).toEqual([null, true, false]);
    await svc.vincularPosicaoManual({ posicaoManualId: m.id, reservaEmergencia: true });
    expect(await ler()).toEqual([null, false, true]);
    await svc.vincularPosicaoManual({ posicaoManualId: m.id, alvoId: a.id });
    expect(await ler()).toEqual([a.id, false, false]);
  });

  it("não permite mudar o estado de posição manual encerrada", async () => {
    const m = await prisma.posicao_manual.create({
      data: { chave_manual: "ENC", instituicao: "B", descricao: "m", ativo: false },
    });
    await expect(svc.vincularPosicaoManual({ posicaoManualId: m.id, foraDaCarteira: true })).rejects.toThrow(/encerrada/);
  });

  it("snapshot de posição manual criada em sessão vigente continua válido no painel (valor da sessão)", async () => {
    const a = await alvo("RF");
    await criarSessao(prisma, { posicoes: [] });
    const criada = await svc.criarPosicaoManual({
      chaveManual: "CDB",
      instituicao: "B",
      descricao: "cdb",
      alvoId: a.id,
      valorInvestidoCentavos: 100,
      valorAtualCentavos: 150,
    });
    const lista = await svc.listarPosicoesManuaisAtivas();
    expect(lista.find((p) => p.id === criada.id)).toMatchObject({ status: "VINCULADO", valorAtualCentavos: 150 });
  });
});
