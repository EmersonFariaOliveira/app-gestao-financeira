/**
 * tests/services/painel-service.test.ts — feature 004 (T007, T018, T022, T025):
 * conjunto único de pendências, avisos de consistência, checklist, badges e
 * bloco "Atenção agora" de src/services/painel-service.ts, contra SQLite
 * temporário.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let painel: typeof import("@/services/painel-service");
let dashboard: typeof import("@/services/dashboard-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("painel-service-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  painel = await import("@/services/painel-service");
  dashboard = await import("@/services/dashboard-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

const HOJE = new Date(2026, 11, 17); // 17/12/2026 (horário local)

async function criarAlvo(nome: string, bps: number, extra: { tag?: string; fechado?: boolean } = {}) {
  return prisma.alvo.create({
    data: {
      nome,
      percentual_alvo_bps: bps,
      tag: extra.tag ?? null,
      vigencia_inicio: new Date(2026, 11, 1),
      vigencia_fim: extra.fechado ? new Date(2026, 11, 5) : null,
    },
  });
}

describe("painel-service — conjunto único de pendências (T006/T007)", () => {
  it("sem sessão vigente: sessao null, nenhum item de CSV, mas manual pendente conta", async () => {
    await prisma.posicao_manual.create({
      data: { chave_manual: "CDB-X", instituicao: "Banco", descricao: "CDB X" },
    });
    const itens = await painel.carregarStatusItens();
    expect(itens.sessao).toBeNull();
    expect(itens.itens.map((i) => i.chave)).toEqual(["CDB-X"]);
    expect(itens.pendencias).toEqual([{ chave: "CDB-X", origem: "MANUAL", motivo: "SEM_ALVO" }]);
  });

  it("escopa as pendências à sessão vigente mais recente e inclui manuais ativas; cada estado vira o status correto", async () => {
    const alvo = await criarAlvo("Ações", 10000);
    const fechado = await criarAlvo("Antigo", 0, { fechado: true });
    // Sessão antiga SUBSTITUIDA: a chave dela NÃO pode contar.
    await criarSessao(prisma, { mes: "2026-11", data: "2026-11-10", status: "SUBSTITUIDO", posicoes: [["SO-NA-ANTIGA", 100]] });
    const sessao = await criarSessao(prisma, {
      posicoes: [
        ["SEM-MAPEAMENTO", 100],
        ["VINC", 200],
        ["FORA", 300],
        ["RES", 400],
        ["IGN", 500],
        ["ZUMBI", 600],
      ],
    });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "VINC", alvo_id: alvo.id },
        { chave_export: "FORA", fora_da_carteira: true },
        { chave_export: "RES", reserva_emergencia: true },
        { chave_export: "IGN", ignorar_no_import: true },
        { chave_export: "ZUMBI", alvo_id: fechado.id },
        { chave_export: "SO-NA-ANTIGA" }, // pendente, mas fora da sessão vigente
      ],
    });
    const manualPend = await prisma.posicao_manual.create({
      data: { chave_manual: "M-PEND", instituicao: "B", descricao: "pendente" },
    });
    const manualVinc = await prisma.posicao_manual.create({
      data: { chave_manual: "M-VINC", instituicao: "B", descricao: "vinc", alvo_id: alvo.id },
    });
    await prisma.posicao_manual.create({
      data: { chave_manual: "M-ZUMBI", instituicao: "B", descricao: "alvo fechado", alvo_id: fechado.id },
    });
    await prisma.posicao_manual.create({
      data: { chave_manual: "M-ENCERRADA", instituicao: "B", descricao: "enc", ativo: false },
    });
    await prisma.posicao_manual_valor.create({
      data: {
        posicao_manual_id: manualVinc.id,
        sessao_import_id: sessao.id,
        valor_investido_centavos: 1,
        valor_atual_centavos: 700,
      },
    });
    await prisma.posicao_manual_valor.create({
      data: {
        posicao_manual_id: manualPend.id,
        sessao_import_id: sessao.id,
        valor_investido_centavos: 1,
        valor_atual_centavos: 50,
      },
    });

    const carregado = await painel.carregarStatusItens();
    const porChave = Object.fromEntries(carregado.itens.map((i) => [i.chave, i]));

    expect(carregado.sessao?.mesRef).toBe("2026-12");
    expect(porChave["SO-NA-ANTIGA"]).toBeUndefined();
    expect(porChave["M-ENCERRADA"]).toBeUndefined();
    expect(porChave["SEM-MAPEAMENTO"].status).toMatchObject({ status: "PENDENTE", motivo: "SEM_MAPEAMENTO" });
    expect(porChave["VINC"].status.status).toBe("VINCULADO");
    expect(porChave["FORA"].status.status).toBe("FORA_DA_CARTEIRA");
    expect(porChave["RES"].status.status).toBe("RESERVA");
    expect(porChave["IGN"].status.status).toBe("IGNORADO");
    expect(porChave["ZUMBI"].status).toMatchObject({ status: "PENDENTE", motivo: "ALVO_ENCERRADO" });
    expect(porChave["M-VINC"].status.status).toBe("VINCULADO");
    expect(porChave["M-VINC"].valorCentavos).toBe(700);
    expect(porChave["M-ZUMBI"].status).toMatchObject({ status: "PENDENTE", motivo: "ALVO_ENCERRADO" });
    expect(porChave["M-ZUMBI"].valorCentavos).toBeNull();

    expect(carregado.pendencias.map((p) => `${p.origem}:${p.chave}`).sort()).toEqual([
      "CSV:SEM-MAPEAMENTO",
      "CSV:ZUMBI",
      "MANUAL:M-PEND",
      "MANUAL:M-ZUMBI",
    ]);
  });

  it("o mesmo conjunto alimenta dashboard, badges e calculadora", async () => {
    await criarAlvo("Ações", 10000);
    await criarSessao(prisma, { posicoes: [["A", 100], ["B", 200]] });
    await prisma.posicao_manual.create({ data: { chave_manual: "M", instituicao: "B", descricao: "m" } });

    const [p, d, b] = await Promise.all([painel.carregarPainel(HOJE), dashboard.dadosDashboard(), painel.carregarBadges()]);
    expect(p.pendencias).toHaveLength(3);
    expect(d.qtdPendencias).toBe(3);
    expect(b.vinculos).toBe(3);
    expect(p.badges.vinculos).toBe(3);
  });
});

describe("painel-service — avisos de consistência e base de cálculo (T018)", () => {
  it("manual ativa e vinculada sem snapshot na sessão vigente gera MANUAL_SEM_VALOR e fica fora do cálculo", async () => {
    const alvo = await criarAlvo("Renda fixa", 10000);
    await criarSessao(prisma, { posicoes: [["A", 1000]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "A", alvo_id: alvo.id } });
    await prisma.posicao_manual.create({
      data: { chave_manual: "CDB", instituicao: "B", descricao: "cdb", alvo_id: alvo.id },
    });

    const p = await painel.carregarPainel(HOJE);
    const aviso = p.avisos.find((a) => a.tipo === "MANUAL_SEM_VALOR");
    expect(aviso?.itens).toEqual([{ chave: "CDB", rotulo: "CDB" }]);
    expect(aviso?.destino).toBe("/posicoes-manuais");
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(1000);
    expect(p.badges.posicoesManuais).toBe(1);
  });

  it("cenário do bug: manual apontando para alvo encerrado => VALOR_ALVO_ENCERRADO e pendência", async () => {
    const alvo = await criarAlvo("Atual", 10000);
    const fechado = await criarAlvo("Encerrado", 0, { fechado: true });
    const sessao = await criarSessao(prisma, { posicoes: [["A", 1000]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "A", alvo_id: alvo.id } });
    const m = await prisma.posicao_manual.create({
      data: { chave_manual: "CDB", instituicao: "B", descricao: "cdb", alvo_id: fechado.id },
    });
    await prisma.posicao_manual_valor.create({
      data: { posicao_manual_id: m.id, sessao_import_id: sessao.id, valor_investido_centavos: 1, valor_atual_centavos: 4000 },
    });

    const p = await painel.carregarPainel(HOJE);
    const aviso = p.avisos.find((a) => a.tipo === "VALOR_ALVO_ENCERRADO");
    expect(aviso).toBeDefined();
    expect(aviso?.diferencaCentavos).toBe(4000);
    expect(p.pendencias.map((x) => x.chave)).toContain("CDB");
    // O valor do manual pendente NÃO entra na carteira alvo.
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(1000);
  });

  it("base de cálculo = patrimonioNaCarteira do dashboard; categorias equivalentes (caixa/acento) somam o total e não geram SOMA_CATEGORIAS", async () => {
    const a1 = await criarAlvo("Ações BR", 6000, { tag: "A-Ações" });
    const a2 = await criarAlvo("Ações US", 4000, { tag: "a-ações " });
    await criarSessao(prisma, { posicoes: [["X", 600], ["Y", 400], ["F", 999]] });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "X", alvo_id: a1.id },
        { chave_export: "Y", alvo_id: a2.id },
        { chave_export: "F", fora_da_carteira: true },
      ],
    });

    const [p, d] = await Promise.all([painel.carregarPainel(HOJE), dashboard.dadosDashboard()]);
    if (d.vazio) throw new Error("não deveria ser vazio");
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(d.patrimonioNaCarteiraCentavos);
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(1000);
    expect(p.baseCalculo.descricao).toContain("R$");
    expect(p.avisos.find((a) => a.tipo === "SOMA_CATEGORIAS")).toBeUndefined();
    expect(p.avisos.filter((a) => a.severidade === "BLOQUEANTE")).toEqual([]);
  });

  it("alvos que não somam 100% geram SOMA_ALVOS bloqueante e badge de alvos = 1", async () => {
    await criarAlvo("Único", 9000);
    await criarSessao(prisma, { posicoes: [] });
    const p = await painel.carregarPainel(HOJE);
    const aviso = p.avisos.find((a) => a.tipo === "SOMA_ALVOS");
    expect(aviso).toMatchObject({ severidade: "BLOQUEANTE", diferencaBps: -1000, destino: "/alvos" });
    expect(p.badges.alvos).toBe(1);
    expect((await painel.carregarBadges()).alvos).toBe(1);
  });

  it("sem sessão vigente: só avisos de soma de alvos/estado conflitante", async () => {
    await criarAlvo("Único", 9000);
    const p = await painel.carregarPainel(HOJE);
    expect(p.sessao).toBeNull();
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(0);
    expect(p.avisos.map((a) => a.tipo)).toEqual(["SOMA_ALVOS"]);
    expect(p.atencao).toEqual({ foraDaBanda: [], maioresFaltas: [] });
  });
});

describe("painel-service — checklist e badges (T022)", () => {
  it("monta o checklist com o mês de referência vigente, a vigência dos alvos e o último aporte DO MÊS", async () => {
    const alvo = await criarAlvo("Único", 10000);
    const sessaoNov = await criarSessao(prisma, { mes: "2026-11", data: "2026-11-10", status: "SUBSTITUIDO", posicoes: [["A", 100]] });
    const sessaoDez = await criarSessao(prisma, { mes: "2026-12", data: "2026-12-10", posicoes: [["A", 100]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "A", alvo_id: alvo.id } });

    // Aporte de novembro (sessão de outro mês): não conclui o passo APORTE de dezembro.
    await prisma.aporte.create({
      data: {
        sessao_import_id: sessaoNov.id,
        valor_total_centavos: 100,
        valor_dividendos_centavos: 0,
        sugestao: "[]",
        executado: "[]",
        troco_centavos: 0,
      },
    });
    let p = await painel.carregarPainel(HOJE);
    expect(p.checklist.passos.map((s) => [s.id, s.concluido])).toEqual([
      ["IMPORT", true],
      ["VINCULOS", true],
      ["ALVOS", true],
      ["APORTE", false],
    ]);
    expect(p.checklist.proximoPasso).toBe("APORTE");
    expect(p.checklist.passos[2].referencia).toBe("desde 01/12/2026");

    // Aporte do mês vigente conclui tudo.
    const criado = await prisma.aporte.create({
      data: {
        sessao_import_id: sessaoDez.id,
        valor_total_centavos: 100,
        valor_dividendos_centavos: 0,
        sugestao: "[]",
        executado: "[]",
        troco_centavos: 0,
      },
    });
    p = await painel.carregarPainel(HOJE);
    expect(p.checklist.tudoConcluido).toBe(true);
    expect(p.checklist.passos[3].referencia).toContain("registrado em");
    expect(criado.id).toBeTruthy();
  });

  it("import de 2 meses atrás deixa IMPORT como próximo passo; sem sessão = 'nenhum import'", async () => {
    await criarAlvo("Único", 10000);
    let p = await painel.carregarPainel(HOJE);
    expect(p.checklist.passos[0]).toMatchObject({ concluido: false, referencia: "nenhum import", proximo: true });

    await criarSessao(prisma, { mes: "2026-10", data: "2026-10-10", posicoes: [] });
    p = await painel.carregarPainel(HOJE);
    expect(p.checklist.proximoPasso).toBe("IMPORT");
    expect(p.checklist.passos[0].referencia).toBe("último import: outubro/2026");
  });

  it("badges: vinculos = pendências; posicoesManuais = manuais sem valor na sessão", async () => {
    const alvo = await criarAlvo("Único", 10000);
    await criarSessao(prisma, { posicoes: [["A", 100], ["B", 100]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "A", alvo_id: alvo.id } });
    await prisma.posicao_manual.create({
      data: { chave_manual: "M", instituicao: "B", descricao: "m", alvo_id: alvo.id },
    });
    expect(await painel.carregarBadges()).toEqual({ vinculos: 1, posicoesManuais: 1, alvos: 0 });
  });
});

describe("painel-service — atenção agora (T025)", () => {
  it("lista só os alvos fora da banda e as 3 maiores faltas em R$", async () => {
    // Banda padrão 150 bps. Base = 10_000_00 (R$ 10.000,00).
    const a = await criarAlvo("A", 2500);
    const b = await criarAlvo("B", 2500);
    const c = await criarAlvo("C", 2500);
    const d = await criarAlvo("D", 2500);
    await criarSessao(prisma, { posicoes: [["pa", 400_000], ["pb", 300_000], ["pc", 200_000], ["pd", 100_000]] });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "pa", alvo_id: a.id },
        { chave_export: "pb", alvo_id: b.id },
        { chave_export: "pc", alvo_id: c.id },
        { chave_export: "pd", alvo_id: d.id },
      ],
    });
    // Atuais: A 40%, B 30%, C 20%, D 10%; alvo 25% cada. Desvios: +15, +5, -5, -15 pp.
    const p = await painel.carregarPainel(HOJE);
    expect(p.atencao.foraDaBanda.map((x) => x.nomeAlvo)).toEqual(["A", "D", "B", "C"]);
    // Faltas: D = 25% de 1.000.000 - 100.000 = 150.000; C = 50.000; demais <= 0.
    expect(p.atencao.maioresFaltas.map((x) => [x.nomeAlvo, x.faltaCentavos])).toEqual([
      ["D", 150_000],
      ["C", 50_000],
    ]);
  });

  it("alvos dentro da banda não aparecem; limita a 3 faltas", async () => {
    const { setConfig } = await import("@/services/config-service");
    await setConfig("banda_tolerancia_bps", 1000);
    const ids: string[] = [];
    for (const n of ["A", "B", "C", "D", "E"]) ids.push((await criarAlvo(n, 2000)).id);
    // A 23% (acima); B..E 19,25% (abaixo, dentro da banda de 10 p.p.).
    await criarSessao(prisma, {
      posicoes: ids.map((_, i) => [`p${i}`, i === 0 ? 230_000 : 192_500] as [string, number]),
    });
    await prisma.ativo_mapeado.createMany({ data: ids.map((id, i) => ({ chave_export: `p${i}`, alvo_id: id })) });
    const p = await painel.carregarPainel(HOJE);
    expect(p.atencao.foraDaBanda).toEqual([]);
    expect(p.atencao.maioresFaltas.length).toBe(3);
  });
});
