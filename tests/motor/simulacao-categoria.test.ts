import { describe, expect, it } from "vitest";
import { simularPorCategoria, type SimulacaoAlvo } from "@/core/motor/simulacao";

const alvo = (alvoId: string, antes: number, aporte: number, depois: number): SimulacaoAlvo => ({
  alvoId,
  percentualAntesBps: antes,
  aporteCentavos: aporte,
  percentualDepoisBps: depois,
});

describe("simularPorCategoria", () => {
  it("soma bps antes/depois e centavos do aporte dos alvos da mesma categoria", () => {
    const r = simularPorCategoria(
      [alvo("a", 3000, 10000, 3200), alvo("b", 2000, 5000, 2100), alvo("c", 5000, 0, 4700)],
      { a: "Renda Variável", b: "Renda Variável", c: "Renda Fixa" },
    );
    expect(r).toEqual([
      { categoria: "Renda Fixa", percentualAntesBps: 5000, aporteCentavos: 0, percentualDepoisBps: 4700 },
      { categoria: "Renda Variável", percentualAntesBps: 5000, aporteCentavos: 15000, percentualDepoisBps: 5300 },
    ]);
  });

  it("agrupa categorias equivalentes (caixa/acento/espaços) com o rótulo canônico mais usado", () => {
    const r = simularPorCategoria(
      [alvo("a", 1000, 100, 1010), alvo("b", 1000, 200, 1020), alvo("c", 1000, 300, 1030)],
      { a: "Ações", b: " acoes ", c: "Ações" },
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toEqual({
      categoria: "Ações",
      percentualAntesBps: 3000,
      aporteCentavos: 600,
      percentualDepoisBps: 3060,
    });
  });

  it('"Sem categoria" (null, vazio ou ausente) agrega e vem por último', () => {
    const r = simularPorCategoria(
      [alvo("a", 1000, 100, 1000), alvo("b", 1000, 200, 1000), alvo("c", 1000, 300, 1000), alvo("d", 1000, 0, 1000)],
      { a: null, b: "   ", c: "Zeta" /* d ausente */ },
    );
    expect(r.map((x) => x.categoria)).toEqual(["Zeta", "Sem categoria"]);
    expect(r[1]).toMatchObject({ percentualAntesBps: 3000, aporteCentavos: 300 });
  });

  it("categorias em ordem alfabética (sem acento/caixa), 'Sem categoria' sempre por último", () => {
    const r = simularPorCategoria(
      [alvo("a", 1, 1, 1), alvo("b", 1, 1, 1), alvo("c", 1, 1, 1), alvo("d", 1, 1, 1)],
      { a: "Renda Fixa", b: null, c: "Ações", d: "Exterior" },
    );
    expect(r.map((x) => x.categoria)).toEqual(["Ações", "Exterior", "Renda Fixa", "Sem categoria"]);
  });

  it("conserva totais: Σ aporte e Σ bps iguais aos dos alvos", () => {
    const alvos = [alvo("a", 3333, 1234, 3400), alvo("b", 3333, 4321, 3300), alvo("c", 3334, 1, 3300)];
    const r = simularPorCategoria(alvos, { a: "X", b: "x", c: null });
    const soma = (f: (v: { percentualAntesBps: number; aporteCentavos: number; percentualDepoisBps: number }) => number) =>
      r.reduce((acc, v) => acc + f(v), 0);
    expect(soma((v) => v.aporteCentavos)).toBe(1234 + 4321 + 1);
    expect(soma((v) => v.percentualAntesBps)).toBe(10000);
    expect(soma((v) => v.percentualDepoisBps)).toBe(10000);
  });

  it("lista vazia → vazio; não muta a entrada; determinístico", () => {
    expect(simularPorCategoria([], {})).toEqual([]);
    const alvos = [alvo("a", 1, 2, 3)];
    const copia = structuredClone(alvos);
    const mapa = { a: "Y" };
    expect(simularPorCategoria(alvos, mapa)).toEqual(simularPorCategoria(copia, { ...mapa }));
    expect(alvos).toEqual(copia);
  });
});
