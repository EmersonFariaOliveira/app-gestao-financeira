/**
 * Correções da revisão do guardiao-spec (feature 004): painel/dashboard
 * (SOMA_CATEGORIAS sobre linhas exibidas, categoria canônica, ativos,
 * `dashboard` no painel), vínculos fora do import e validação de simulações.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let painel: typeof import("@/services/painel-service");
let dashboard: typeof import("@/services/dashboard-service");
let mapeamento: typeof import("@/services/mapeamento-service");
let aporte: typeof import("@/services/aporte-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("revisao-guardiao-004").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  painel = await import("@/services/painel-service");
  dashboard = await import("@/services/dashboard-service");
  mapeamento = await import("@/services/mapeamento-service");
  aporte = await import("@/services/aporte-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  removerDbTemp(tmpDir);
});

beforeEach(async () => {
  await limparTudo(prisma);
});

const HOJE = new Date(2026, 11, 17);

function novoAlvo(nome: string, bps: number, tag: string | null) {
  return prisma.alvo.create({
    data: { nome, percentual_alvo_bps: bps, tag, vigencia_inicio: new Date(2026, 11, 1) },
  });
}

describe("dashboard-service — categoria canônica e ativos", () => {
  it("agrupa 'Renda Fixa' e 'renda fixa ' num só grupo com rótulo canônico", async () => {
    const a = await novoAlvo("CDB", 5000, "Renda Fixa");
    const b = await novoAlvo("LCI", 5000, "renda fixa ");
    await criarSessao(prisma, { posicoes: [["P1", 1000], ["P2", 3000]] });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "P1", alvo_id: a.id },
        { chave_export: "P2", alvo_id: b.id },
      ],
    });
    const d = await dashboard.dadosDashboard();
    if (d.vazio) throw new Error("esperava dados");
    expect(d.alocacaoPorTag).toHaveLength(1);
    expect(d.alocacaoPorTag[0]).toMatchObject({ tag: "Renda Fixa", qtdAlvos: 2, valorAtualCentavos: 4000 });
  });

  it("alocacao[].ativos lista chaves CSV e manuais (chave + descrição) vinculados ao alvo", async () => {
    const a = await novoAlvo("Ações", 10000, null);
    await criarSessao(prisma, { posicoes: [["PETR4", 1000], ["PEND", 500]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "PETR4", alvo_id: a.id } });
    await prisma.posicao_manual.create({
      data: { chave_manual: "CDB-M", instituicao: "X", descricao: "CDB do banco", alvo_id: a.id },
    });
    const d = await dashboard.dadosDashboard();
    if (d.vazio) throw new Error("esperava dados");
    expect(d.alocacao[0].ativos.sort()).toEqual(["CDB do banco", "CDB-M", "PETR4"]);
  });
});

describe("painel-service — dashboard e SOMA_CATEGORIAS", () => {
  it("retorna o dashboard usado e não dispara SOMA_CATEGORIAS quando linhas somam a base", async () => {
    const a = await novoAlvo("Ações", 10000, "A");
    await criarSessao(prisma, { posicoes: [["P1", 1000]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "P1", alvo_id: a.id } });
    const p = await painel.carregarPainel(HOJE);
    expect(p.dashboard.vazio).toBe(false);
    expect(p.avisos.find((x) => x.tipo === "SOMA_CATEGORIAS")).toBeUndefined();
  });

  it("dispara SOMA_CATEGORIAS quando valor vinculado não aparece em nenhuma linha exibida", async () => {
    const a = await novoAlvo("Ações", 10000, "A");
    const sessao = await criarSessao(prisma, { posicoes: [["P1", 1000]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "P1", alvo_id: a.id } });
    const real = await painel.carregarStatusItens();
    // Leitura "defasada": item vinculado a um alvo que não existe na alocação exibida.
    const defasado = {
      ...real,
      sessao: real.sessao ?? { id: sessao.id, mesRef: "2026-12", dataExport: sessao.data_export },
      itens: [
        ...real.itens,
        {
          chave: "FANTASMA",
          rotulo: "FANTASMA",
          origem: "CSV" as const,
          status: { status: "VINCULADO" as const, conflito: false },
          valorCentavos: 700,
          alvoId: "alvo-sem-linha",
          alvoNome: null,
        },
      ],
    };
    const p = await painel.carregarPainel(HOJE, defasado);
    const aviso = p.avisos.find((x) => x.tipo === "SOMA_CATEGORIAS");
    expect(aviso?.diferencaCentavos).toBe(-700);
  });
});

describe("mapeamento-service.listarVinculos — pendentesForaDoImport", () => {
  it("pendente fora da sessão vigente fica visível no balde próprio e não conta como pendência", async () => {
    await criarSessao(prisma, { posicoes: [["NA-SESSAO", 100]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "ANTIGO" } });
    const v = await mapeamento.listarVinculos();
    expect(v.pendentes.map((x) => x.chaveExport)).toEqual(["NA-SESSAO"]);
    expect(v.pendentesForaDoImport.map((x) => x.chaveExport)).toEqual(["ANTIGO"]);
    expect(await mapeamento.contarPendencias()).toBe(1);
  });
});

describe("aporte-service.salvarSimulacao — valores inteiros", () => {
  const parametros = {
    valorAporteCentavos: 1000,
    aporteMinimoCentavos: 0,
    incluirDividendos: false,
    dividendosCentavos: 0,
    incluirTroco: false,
    trocoCentavos: 0,
    ajustes: [] as { alvoId: string; valorCentavos: number }[],
  };
  const resultado = {
    linhas: [],
    porAlvo: [],
    porCategoria: [],
    trocoCentavos: 0,
    nomesPorAlvoId: { x: "X" },
  };

  it("rejeita valores não inteiros ou negativos em resultado e ajustes; aceita nomesPorAlvoId", async () => {
    const s = await criarSessao(prisma);
    const base = { nome: "n", sessaoImportId: s.id, parametros, resultado };
    await expect(aporte.salvarSimulacao(base)).resolves.toBeDefined();
    await expect(
      aporte.salvarSimulacao({ ...base, resultado: { ...resultado, trocoCentavos: 1.5 } }),
    ).rejects.toThrow(/inteiro/);
    await expect(
      aporte.salvarSimulacao({
        ...base,
        resultado: { ...resultado, linhas: [{ alvo_id: "a", nome_alvo: "A", valor_centavos: 10.5, origem: "DEFICIT" as never }] },
      }),
    ).rejects.toThrow(/inteiro/);
    await expect(
      aporte.salvarSimulacao({
        ...base,
        resultado: {
          ...resultado,
          porAlvo: [{ alvoId: "a", percentualAntesBps: 0, aporteCentavos: -1, percentualDepoisBps: 0 }],
        },
      }),
    ).rejects.toThrow(/inteiro/);
    await expect(
      aporte.salvarSimulacao({
        ...base,
        parametros: { ...parametros, ajustes: [{ alvoId: "a", valorCentavos: 1.2 }] },
      }),
    ).rejects.toThrow(/ajustes/);
  });
});
