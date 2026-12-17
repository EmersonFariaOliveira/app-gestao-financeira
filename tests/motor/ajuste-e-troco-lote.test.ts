/**
 * tests/motor/ajuste-e-troco-lote.test.ts — regras 6/7 (docs/app-gestao-aportes.md
 * seção 5): AJUSTE_USUARIO não passa pelo arredondamento por lote e a sobra de
 * lote nunca vai para alvo com ajuste. Invariante: Σ divisao + troco = aporte.
 */
import { describe, expect, it } from "vitest";
import { calcularAporte } from "@/core/motor";
import type { AlvoVigente, EntradaMotor, PosicaoConsolidada } from "@/core/motor/types";

function pos(alvoId: string, valorCentavos: number, tipoGrupo = "ACOES"): PosicaoConsolidada {
  return { chaveExport: alvoId, alvoId, foraDaCarteira: false, valorCentavos, tipoGrupo } as PosicaoConsolidada;
}

function soma(r: ReturnType<typeof calcularAporte>): number {
  return r.divisao.reduce((a, l) => a + l.valorCentavos, 0) + r.trocoCentavos;
}

/** 4 alvos de 25%; A,B,N com 100.000 e C com 0 => só C tem déficit positivo. */
function cenarioReal(extra: Partial<EntradaMotor> = {}): EntradaMotor {
  const alvos: AlvoVigente[] = [
    { alvoId: "A", nome: "A", percentualBps: 2500, rendaFixa: false },
    { alvoId: "B", nome: "B", percentualBps: 2500, rendaFixa: false },
    { alvoId: "N", nome: "NUCL11", percentualBps: 2500, rendaFixa: false },
    { alvoId: "C", nome: "C", percentualBps: 2500, rendaFixa: false },
  ];
  return {
    alvos,
    posicoes: [pos("A", 100_000), pos("B", 100_000), pos("N", 100_000), pos("C", 0)],
    valorAporteCentavos: 1_404_962,
    aporteMinimoCentavos: 10_000,
    ajustesUsuario: [
      { alvoId: "A", valorCentavos: 1_349_511 },
      { alvoId: "B", valorCentavos: 0 },
      { alvoId: "N", valorCentavos: 53_035 },
    ],
    cotacoes: [{ alvoId: "N", precoCentavos: 6_002 }],
    ...extra,
  };
}

describe("AJUSTE_USUARIO não passa pelo arredondamento por lote", () => {
  it("caso real: NUCL11 mantém 53.035 sem cotas/preço e o restante 2.416 segue a distribuição original", () => {
    const r = calcularAporte(cenarioReal());
    const n = r.divisao.find((l) => l.alvoId === "N");
    expect(n).toEqual({ alvoId: "N", valorCentavos: 53_035, origem: "AJUSTE_USUARIO" });
    expect(n?.cotas).toBeUndefined();
    expect(n?.precoCentavos).toBeUndefined();
    // Comportamento original (regra 5): o restante abaixo do mínimo vai ao topo da fila.
    expect(r.divisao.find((l) => l.alvoId === "C")).toMatchObject({ valorCentavos: 2_416, origem: "DEFICIT" });
    expect(r.trocoCentavos).toBe(0);
    expect(soma(r)).toBe(1_404_962);
  });

  it("linha calculada (não ajustada) ainda é arredondada por lote", () => {
    const aporte = 1_349_511 + 53_035 + 30_000;
    const r = calcularAporte({
      ...cenarioReal({ valorAporteCentavos: aporte }),
      cotacoes: [
        { alvoId: "N", precoCentavos: 6_002 },
        { alvoId: "C", precoCentavos: 7_000 },
      ],
    });
    const c = r.divisao.find((l) => l.alvoId === "C");
    expect(c).toMatchObject({ valorCentavos: 28_000, cotas: 4, precoCentavos: 7_000 });
    // sem alvo de renda fixa: sobra de lote (2.000) vai para troco
    expect(r.trocoCentavos).toBe(2_000);
    expect(soma(r)).toBe(aporte);
  });
});

describe("destino da sobra de lote (regra 7)", () => {
  function cenarioRf(
    ajustes: EntradaMotor["ajustesUsuario"],
    aporteMin: number,
    aporte = 40_000,
  ): EntradaMotor {
    return {
      alvos: [
        { alvoId: "lote", nome: "PRIO3", percentualBps: 6000, rendaFixa: false },
        { alvoId: "rf", nome: "Pos", percentualBps: 4000, rendaFixa: true },
      ],
      posicoes: [pos("lote", 200_000), pos("rf", 200_000, "TESOURO_DIRETO")],
      valorAporteCentavos: aporte,
      aporteMinimoCentavos: aporteMin,
      ajustesUsuario: ajustes,
      cotacoes: [{ alvoId: "lote", precoCentavos: 3_000 }],
    };
  }

  it("sobra < mínimo e destino sem linha => troco, sem criar linha", () => {
    const r = calcularAporte(cenarioRf(undefined, 5_000));
    expect(r.divisao.find((l) => l.alvoId === "rf")).toBeUndefined();
    expect(r.trocoCentavos).toBe(1_000);
    expect(soma(r)).toBe(40_000);
  });

  it("sobra >= mínimo cria linha TRANSBORDO no alvo de renda fixa", () => {
    const r = calcularAporte(cenarioRf(undefined, 1_000));
    expect(r.divisao.find((l) => l.alvoId === "rf")).toEqual({
      alvoId: "rf",
      valorCentavos: 1_000,
      origem: "TRANSBORDO",
    });
    expect(r.trocoCentavos).toBe(0);
  });

  it("renda fixa com ajuste do usuário (inclusive zerado) não recebe a sobra => troco", () => {
    for (const valor of [0, 5_000]) {
      const r = calcularAporte(
        cenarioRf([{ alvoId: "rf", valorCentavos: valor }], 100, 40_000 + valor),
      );
      const rf = r.divisao.find((l) => l.alvoId === "rf");
      expect(rf?.valorCentavos ?? 0).toBe(valor);
      expect(r.trocoCentavos).toBe(1_000);
      expect(soma(r)).toBe(40_000 + valor);
    }
  });

  it("destino que já tem linha recebe a sobra somada, mesmo abaixo do mínimo", () => {
    const base = cenarioRf(undefined, 5_000, 60_000);
    base.posicoes = [pos("lote", 200_000), pos("rf", 100_000, "TESOURO_DIRETO")];
    const r = calcularAporte(base);
    expect(r.divisao.find((l) => l.alvoId === "rf")).toBeDefined();
    expect(r.trocoCentavos).toBe(0);
    expect(soma(r)).toBe(60_000);
  });
});

describe("invariante Σ divisao + troco = valorAporte", () => {
  it("vale para combinações de ajustes e mínimos", () => {
    for (const aporte of [500, 2_416, 12_000, 150_000, 1_404_962]) {
      for (const min of [0, 100, 10_000]) {
        for (const aj of [
          undefined,
          [
            { alvoId: "A", valorCentavos: 400 },
            { alvoId: "B", valorCentavos: 0 },
          ],
        ]) {
          const r = calcularAporte(
            cenarioReal({ valorAporteCentavos: aporte, aporteMinimoCentavos: min, ajustesUsuario: aj }),
          );
          expect(soma(r)).toBe(aporte);
        }
      }
    }
  });
});
