/**
 * tests/services/consistencia-sc.test.ts — feature 004 (SC-001, SC-002, SC-003,
 * SC-008): concordância entre painel, dashboard, vínculos, posições manuais e
 * calculadora sobre status e pendências (5 estados x CSV/manual); cenário do
 * bug histórico (manual -> alvo encerrado); lista de compras soma o total
 * sugerido vindo do `calcular` real. Contra SQLite temporário.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDbTemp, criarSessao, limparTudo, removerDbTemp } from "./helpers/db-temp";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let painel: typeof import("@/services/painel-service");
let dashboard: typeof import("@/services/dashboard-service");
let mapeamento: typeof import("@/services/mapeamento-service");
let manual: typeof import("@/services/posicao-manual-service");
let aporte: typeof import("@/services/aporte-service");

beforeAll(async () => {
  tmpDir = criarDbTemp("consistencia-sc-test").tmpDir;
  prisma = (await import("@/db/client")).prisma;
  painel = await import("@/services/painel-service");
  dashboard = await import("@/services/dashboard-service");
  mapeamento = await import("@/services/mapeamento-service");
  manual = await import("@/services/posicao-manual-service");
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

async function alvo(nome: string, bps: number, tag: string | null, fechado = false) {
  return prisma.alvo.create({
    data: {
      nome,
      percentual_alvo_bps: bps,
      tag,
      vigencia_inicio: new Date(2026, 11, 1),
      vigencia_fim: fechado ? new Date(2026, 11, 5) : null,
    },
  });
}

describe("SC-001/SC-002 — todas as telas concordam em status e pendências", () => {
  it("5 estados x CSV/manual: mesmo status em painel, vínculos e posições manuais; mesma contagem de pendências", async () => {
    const a = await alvo("Ações", 10000, "Ações");
    const sessao = await criarSessao(prisma, {
      posicoes: [["C-VINC", 100], ["C-FORA", 200], ["C-RES", 300], ["C-IGN", 400], ["C-PEND", 500]],
    });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "C-VINC", alvo_id: a.id },
        { chave_export: "C-FORA", fora_da_carteira: true },
        { chave_export: "C-RES", reserva_emergencia: true },
        { chave_export: "C-IGN", ignorar_no_import: true },
      ],
    });
    const mv = await prisma.posicao_manual.create({
      data: { chave_manual: "M-VINC", instituicao: "B", descricao: "v", alvo_id: a.id },
    });
    await prisma.posicao_manual.createMany({
      data: [
        { chave_manual: "M-FORA", instituicao: "B", descricao: "f", fora_da_carteira: true },
        { chave_manual: "M-RES", instituicao: "B", descricao: "r", reserva_emergencia: true },
        { chave_manual: "M-PEND", instituicao: "B", descricao: "p" },
      ],
    });
    await prisma.posicao_manual_valor.create({
      data: { posicao_manual_id: mv.id, sessao_import_id: sessao.id, valor_investido_centavos: 1, valor_atual_centavos: 50 },
    });

    const esperado: Record<string, string> = {
      "C-VINC": "VINCULADO",
      "C-FORA": "FORA_DA_CARTEIRA",
      "C-RES": "RESERVA",
      "C-IGN": "IGNORADO",
      "C-PEND": "PENDENTE",
      "M-VINC": "VINCULADO",
      "M-FORA": "FORA_DA_CARTEIRA",
      "M-RES": "RESERVA",
      "M-PEND": "PENDENTE",
    };

    const [carregado, p, d, vinc, manuais, pendCalc] = await Promise.all([
      painel.carregarStatusItens(),
      painel.carregarPainel(HOJE),
      dashboard.dadosDashboard(),
      mapeamento.listarVinculos(),
      manual.listarPosicoesManuaisAtivas(),
      aporte.listarPendencias(),
    ]);

    for (const i of carregado.itens) expect(i.status.status, i.chave).toBe(esperado[i.chave]);
    expect(carregado.itens).toHaveLength(Object.keys(esperado).length);
    for (const m of manuais) expect(m.status, m.chaveManual).toBe(esperado[m.chaveManual]);
    expect(manuais).toHaveLength(4);
    for (const [chave, st] of Object.entries(vinc.statusPorChave)) {
      expect(st.status, chave).toBe(esperado[chave]);
    }
    expect(Object.keys(vinc.statusPorChave).sort()).toEqual(Object.keys(esperado).filter((k) => k.startsWith("C-")).sort());

    // Pendências: C-PEND + M-PEND, idênticas em todos os consumidores.
    expect(pendCalc.sort()).toEqual(["C-PEND", "M-PEND"]);
    expect(carregado.pendencias).toHaveLength(2);
    expect(p.pendencias).toHaveLength(2);
    expect(d.qtdPendencias).toBe(2);
    expect(p.badges.vinculos).toBe(2);
    expect((await painel.carregarBadges()).vinculos).toBe(2);
  });
});

describe("SC-003 — bug histórico: posição manual apontando para alvo encerrado", () => {
  it("gera VALOR_ALVO_ENCERRADO com link; a divergência de categorias do bug original não ocorre mais (valor pendente fica fora de total E categorias)", async () => {
    const atual = await alvo("Atual", 10000, "RF");
    const fechado = await alvo("Encerrado", 0, "RF", true);
    const sessao = await criarSessao(prisma, { posicoes: [["A", 1000]] });
    await prisma.ativo_mapeado.create({ data: { chave_export: "A", alvo_id: atual.id } });
    const m = await prisma.posicao_manual.create({
      data: { chave_manual: "CDB", instituicao: "B", descricao: "cdb", alvo_id: fechado.id },
    });
    await prisma.posicao_manual_valor.create({
      data: { posicao_manual_id: m.id, sessao_import_id: sessao.id, valor_investido_centavos: 1, valor_atual_centavos: 4000 },
    });

    const p = await painel.carregarPainel(HOJE);
    const encerrado = p.avisos.filter((x) => x.tipo === "VALOR_ALVO_ENCERRADO");
    const somaCat = p.avisos.filter((x) => x.tipo === "SOMA_CATEGORIAS");
    expect(encerrado).toHaveLength(1);
    expect(encerrado[0].destino).toBeTruthy();
    // Total e categorias vêm do mesmo conjunto VINCULADO: o valor do manual
    // pendente não entra em nenhum dos dois, então não há divergência residual
    // (o par VALOR_ALVO_ENCERRADO + SOMA_CATEGORIAS com entradas divergentes
    // é coberto em tests/core/consistencia/checagens.test.ts).
    expect(somaCat).toHaveLength(0);
    expect(p.baseCalculo.totalNaCarteiraCentavos).toBe(1000);
  });
});

describe("SC-008 — lista de compras soma exatamente o total sugerido", () => {
  it("com a sugestão do calcular real, total da lista = Σ valores sugeridos = linhas somadas", async () => {
    const x = await alvo("Ações BR", 4000, "Ações");
    const y = await alvo("Ações US", 3000, "Ações");
    const z = await alvo("Caixa", 3000, "Caixa");
    await criarSessao(prisma, { posicoes: [["PETR4", 500_000], ["IVVB11", 300_000], ["SELIC", 200_000]] });
    // Fora de B3: sem arredondamento por lote, a sugestão não vira troco.
    await prisma.posicao.updateMany({ data: { tipo_grupo: "TESOURO" } });
    await prisma.ativo_mapeado.createMany({
      data: [
        { chave_export: "PETR4", alvo_id: x.id },
        { chave_export: "IVVB11", alvo_id: y.id },
        { chave_export: "SELIC", alvo_id: z.id },
      ],
    });
    const r = await aporte.calcular({
      valorCentavos: 123_457,
      incluirDividendos: false,
      incluirTroco: false,
      aporteMinimoCentavos: 0,
    });
    const totalSugerido = r.sugestao.reduce((acc, l) => acc + l.valor_centavos, 0);
    expect(totalSugerido).toBeGreaterThan(0);

    const lista = await aporte.gerarListaCompras(r.sugestao);
    expect(lista.lista.totalCentavos).toBe(totalSugerido);
    expect(lista.lista.linhas.reduce((acc, l) => acc + l.valorCentavos, 0)).toBe(totalSugerido);
  });
});
