/**
 * tests/services/aporte-status-simulacao.test.ts — feature 004 (T012, T013,
 * T035): pendências da calculadora via conjunto único, `porCategoria` no
 * cálculo, simulações salvas (salvar/listar/obter/excluir/restaurar), lista
 * de compras e a garantia de que simular nunca toca dividendos, troco,
 * incrementos nem posições.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let svc: typeof import("@/services/aporte-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("aporte-status-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  svc = await import("@/services/aporte-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

async function alvo(nome: string, bps: number, tag: string | null = null, fechado = false) {
  return prisma.alvo.create({
    data: {
      nome,
      percentual_alvo_bps: bps,
      tag,
      vigencia_inicio: new Date("2026-01-01"),
      vigencia_fim: fechado ? new Date("2026-06-01") : null,
    },
  });
}

/** Cenário base: 2 alvos de ações (categorias equivalentes) + 1 de caixa, tudo vinculado. */
async function cenarioBase() {
  const acoesBr = await alvo("Ações BR", 4000, "A-Ações");
  const acoesUs = await alvo("Ações US", 3000, "a-ações");
  const caixa = await alvo("Caixa", 3000, "Caixa");
  const sessao = await criarSessao(prisma, { posicoes: [["PETR4", 500_000], ["IVVB11", 300_000], ["SELIC", 200_000]] });
  await prisma.ativo_mapeado.createMany({
    data: [
      { chave_export: "PETR4", alvo_id: acoesBr.id },
      { chave_export: "IVVB11", alvo_id: acoesUs.id },
      { chave_export: "SELIC", alvo_id: caixa.id },
    ],
  });
  return { acoesBr, acoesUs, caixa, sessao };
}

describe("pendências da calculadora = conjunto único (T012)", () => {
  it("chave sem mapeamento, vínculo a alvo encerrado e manual pendente bloqueiam; ignorado/fora/reserva não", async () => {
    const ok = await alvo("Ok", 10000);
    const fechado = await alvo("Velho", 0, null, true);
    await criarSessao(prisma, { posicoes: [["SEM-MAP", 1], ["ZUMBI", 1], ["IGN", 1], ["FORA", 1], ["RES", 1], ["OK", 1]] });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "ZUMBI", alvo_id: fechado.id },
        { chave_export: "IGN", ignorar_no_import: true },
        { chave_export: "FORA", fora_da_carteira: true },
        { chave_export: "RES", reserva_emergencia: true },
        { chave_export: "OK", alvo_id: ok.id },
      ],
    });
    await prisma.posicao_manual.create({ data: { chave_manual: "M-PEND", instituicao: "B", descricao: "m" } });

    expect((await svc.listarPendencias()).sort()).toEqual(["M-PEND", "SEM-MAP", "ZUMBI"]);
    const prep = await svc.prepararCalculadora();
    expect(prep.bloqueada).toBe(true);
    expect(prep.pendencias).toHaveLength(3);
    await expect(
      svc.calcular({ valorCentavos: 1000, incluirDividendos: false, incluirTroco: false, aporteMinimoCentavos: 0 }),
    ).rejects.toThrow(/bloqueada: 3 ativo/);
  });

  it("pendência manual bloqueia mesmo sem sessão vigente", async () => {
    await prisma.posicao_manual.create({ data: { chave_manual: "M-PEND", instituicao: "B", descricao: "m" } });
    expect(await svc.listarPendencias()).toEqual(["M-PEND"]);
  });
});

describe("calcular — porAlvo e porCategoria (T035)", () => {
  it("agrega por categoria canônica (A-Ações = a-ações); soma dos aportes = total alocado e bps fecham", async () => {
    const { acoesBr, acoesUs, caixa } = await cenarioBase();
    const r = await svc.calcular({
      valorCentavos: 100_000,
      incluirDividendos: false,
      incluirTroco: false,
      aporteMinimoCentavos: 0,
    });

    expect(r.porAlvo.map((a) => a.alvoId).sort()).toEqual([acoesBr.id, acoesUs.id, caixa.id].sort());
    const totalAporte = r.sugestao.reduce((acc, l) => acc + l.valor_centavos, 0);
    expect(r.porAlvo.reduce((acc, a) => acc + a.aporteCentavos, 0)).toBe(totalAporte);

    const cats = r.porCategoria;
    expect(cats.map((c) => c.categoria).sort()).toEqual(["A-Ações", "Caixa"]);
    expect(cats.reduce((acc, c) => acc + c.aporteCentavos, 0)).toBe(totalAporte);
    const acoes = cats.find((c) => c.categoria === "A-Ações")!;
    expect(acoes.percentualAntesBps).toBe(
      r.porAlvo.filter((a) => a.alvoId !== caixa.id).reduce((acc, a) => acc + a.percentualAntesBps, 0),
    );
  });

  it("alvo sem tag cai em 'Sem categoria', sempre por último", async () => {
    const a = await alvo("Com tag", 5000, "Zeta");
    const b = await alvo("Sem tag", 5000, null);
    await criarSessao(prisma, { posicoes: [["A", 100_000], ["B", 100_000]] });
    await prisma.ativo_mapeado.createMany({
      data: [{ chave_export: "A", alvo_id: a.id }, { chave_export: "B", alvo_id: b.id }],
    });
    const r = await svc.calcular({ valorCentavos: 50_000, incluirDividendos: false, incluirTroco: false, aporteMinimoCentavos: 0 });
    expect(r.porCategoria.map((c) => c.categoria)).toEqual(["Zeta", "Sem categoria"]);
  });
});

describe("simulações salvas (T035)", () => {
  async function simular() {
    const base = await cenarioBase();
    const r = await svc.calcular({ valorCentavos: 100_000, incluirDividendos: false, incluirTroco: false, aporteMinimoCentavos: 0 });
    const parametros = {
      valorAporteCentavos: 100_000,
      aporteMinimoCentavos: 0,
      incluirDividendos: false,
      dividendosCentavos: 0,
      incluirTroco: false,
      trocoCentavos: 0,
      ajustes: [],
    };
    const resultado = { linhas: r.sugestao, porAlvo: r.porAlvo, porCategoria: r.porCategoria, trocoCentavos: r.resultado.trocoCentavos };
    return { ...base, r, parametros, resultado };
  }

  it("salva, lista, reabre os números gravados (sem recalcular) e informa sessaoAindaVigente", async () => {
    const { sessao, parametros, resultado } = await simular();
    const { id } = await svc.salvarSimulacao({ nome: "  Plano A  ", sessaoImportId: sessao.id, parametros, resultado });

    const lista = await svc.listarSimulacoes();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id, nome: "Plano A", valorTotalCentavos: 100_000, mesReferencia: "2026-12", sessaoAindaVigente: true });

    const aberta = await svc.obterSimulacao(id);
    expect(aberta?.resultado).toEqual(resultado);
    expect(aberta?.parametros).toEqual(parametros);

    await prisma.sessao_import.update({ where: { id: sessao.id }, data: { status: "SUBSTITUIDO" } });
    expect((await svc.obterSimulacao(id))?.sessaoAindaVigente).toBe(false);
    expect(await svc.obterSimulacao("nao-existe")).toBeNull();
  });

  it("valida o nome (1–80 após trim) e inteiros em centavos", async () => {
    const { sessao, parametros, resultado } = await simular();
    const base = { sessaoImportId: sessao.id, parametros, resultado };
    await expect(svc.salvarSimulacao({ ...base, nome: "   " })).rejects.toThrow(/entre 1 e 80/);
    await expect(svc.salvarSimulacao({ ...base, nome: "x".repeat(81) })).rejects.toThrow(/entre 1 e 80/);
    await expect(svc.salvarSimulacao({ ...base, nome: "x".repeat(80) })).resolves.toBeDefined();
    await expect(
      svc.salvarSimulacao({ ...base, nome: "ok", parametros: { ...parametros, valorAporteCentavos: 10.5 } }),
    ).rejects.toThrow(/inteiro/);
    await expect(
      svc.salvarSimulacao({ ...base, nome: "ok", sessaoImportId: "inexistente" }),
    ).rejects.toThrow(/sessão/);
  });

  it("excluir devolve snapshot completo e restaurar recria com o mesmo id e data; restaurar duas vezes falha", async () => {
    const { sessao, parametros, resultado } = await simular();
    const { id } = await svc.salvarSimulacao({ nome: "Plano B", sessaoImportId: sessao.id, parametros, resultado });
    const original = await prisma.simulacao_aporte.findUniqueOrThrow({ where: { id } });

    const { snapshot } = await svc.excluirSimulacao(id);
    expect(await svc.listarSimulacoes()).toEqual([]);
    expect(snapshot).toMatchObject({ id, nome: "Plano B", sessaoImportId: sessao.id, valorTotalCentavos: 100_000 });

    await svc.restaurarSimulacao(snapshot);
    const restaurada = await prisma.simulacao_aporte.findUniqueOrThrow({ where: { id } });
    expect(restaurada).toEqual(original);
    await expect(svc.restaurarSimulacao(snapshot)).rejects.toThrow(/já existe/);
    await expect(svc.excluirSimulacao("nao-existe")).rejects.toThrow(/não encontrada/);
  });

  it("a sessão com simulação nunca é apagada (FK Restrict) — simulação não altera a imutabilidade das sessões", async () => {
    const { sessao, parametros, resultado } = await simular();
    await svc.salvarSimulacao({ nome: "P", sessaoImportId: sessao.id, parametros, resultado });
    await expect(prisma.sessao_import.delete({ where: { id: sessao.id } })).rejects.toThrow();
  });

  it("salvar/excluir/restaurar simulação NÃO toca dividendos, troco, incrementos, aportes nem posições", async () => {
    const { sessao, parametros, resultado } = await simular();
    await prisma.dividendo.create({
      data: { chave_export: "PETR4", mes_referencia: "2026-12", valor_centavos: 1234 },
    });
    await prisma.config.upsert({
      where: { chave: "troco_centavos" },
      create: { chave: "troco_centavos", valor: "777" },
      update: { valor: "777" },
    });
    const foto = async () => ({
      dividendos: await prisma.dividendo.findMany(),
      aportes: await prisma.aporte.count(),
      incrementos: await prisma.incremento_valor_investido_pendente.count(),
      posicoes: await prisma.posicao.findMany({ orderBy: { chave_export: "asc" } }),
      config: await prisma.config.findMany({ orderBy: { chave: "asc" } }),
    });
    const antes = await foto();
    const { id } = await svc.salvarSimulacao({ nome: "Z", sessaoImportId: sessao.id, parametros, resultado });
    const { snapshot } = await svc.excluirSimulacao(id);
    await svc.restaurarSimulacao(snapshot);
    expect(await foto()).toEqual(antes);
  });
});

describe("gerarListaCompras (T035)", () => {
  it("usa os ativos VINCULADOS de cada alvo (CSV + manuais); vários = candidatos; soma do CSV = total", async () => {
    const { acoesBr, caixa, sessao } = await cenarioBase();
    // 2º ativo no alvo Ações BR e uma manual no Caixa (+ uma manual fora da carteira que NÃO entra).
    await prisma.posicao.create({
      data: {
        sessao_import_id: sessao.id,
        chave_export: "VALE3",
        instituicao: "Itaú",
        quantidade: "1",
        patrimonio_hoje_centavos: 10,
        tipo_grupo: "ACOES",
      },
    });
    await prisma.ativo_mapeado.create({ data: { chave_export: "VALE3", alvo_id: acoesBr.id } });
    await prisma.posicao_manual.createMany({
      data: [
        { chave_manual: "CDB-X", instituicao: "B", descricao: "c", alvo_id: caixa.id },
        { chave_manual: "CDB-FORA", instituicao: "B", descricao: "f", fora_da_carteira: true },
      ],
    });

    const lista = await svc.gerarListaCompras([
      { alvo_id: acoesBr.id, nome_alvo: "Ações BR", valor_centavos: 60_000, origem: "DEFICIT", cotas: 2, preco_centavos: 30_000 },
      { alvo_id: caixa.id, nome_alvo: "Caixa", valor_centavos: 40_000, origem: "DEFICIT" },
    ]);

    expect(lista.lista.totalCentavos).toBe(100_000);
    expect(lista.lista.linhas[0].ativos).toEqual(["PETR4", "VALE3"]); // candidatos, em ordem
    expect(lista.lista.linhas[1].ativos).toEqual(["CDB-X", "SELIC"]);
    expect(lista.texto).toContain("PETR4");
    expect(lista.csv.startsWith("\uFEFF")).toBe(true);
    expect(lista.csv).toContain("Total;;1.000,00;");
  });
});
