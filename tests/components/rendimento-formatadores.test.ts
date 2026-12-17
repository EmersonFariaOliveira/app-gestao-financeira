/**
 * tests/components/rendimento-formatadores.test.ts — formatadores de exibição
 * da tela de rendimento (src/components/rendimento/formatadores.ts). Só
 * apresentação; centavos inteiros na entrada, nunca float.
 */
import { describe, expect, it } from "vitest";
import {
  formatCentavosParaReais,
  formatMesCurto,
  formatPercentual,
  formatReaisAbreviado,
  formatReaisAbreviadoComSinal,
  iconeTendencia,
} from "@/components/rendimento/formatadores";

describe("formatPercentual", () => {
  it("duas casas, vírgula decimal, sinal só no negativo", () => {
    expect(formatPercentual(12.5)).toBe("12,50%");
    expect(formatPercentual(0)).toBe("0,00%");
    expect(formatPercentual(-3.456)).toBe("-3,46%");
    expect(formatPercentual(99)).toBe("99,00%");
  });
});

describe("formatMesCurto", () => {
  it("'2026-07' vira 'jul/26' e cobre os 12 meses", () => {
    expect(formatMesCurto("2026-07")).toBe("jul/26");
    expect(formatMesCurto("2025-01")).toBe("jan/25");
    expect(formatMesCurto("2027-12")).toBe("dez/27");
  });

  it("formato inválido é devolvido como veio (nunca quebra)", () => {
    expect(formatMesCurto("2026-13")).toBe("2026-13");
    expect(formatMesCurto("2026-00")).toBe("2026-00");
    expect(formatMesCurto("jul/26")).toBe("jul/26");
    expect(formatMesCurto("")).toBe("");
  });
});

describe("formatReaisAbreviado (centavos inteiros)", () => {
  it("abaixo de mil: reais inteiros", () => {
    expect(formatReaisAbreviado(0)).toBe("R$ 0");
    expect(formatReaisAbreviado(85_000)).toBe("R$ 850");
  });

  it("milhares: 'mil' com no máximo 1 casa até 100 mil, 0 casas a partir daí", () => {
    expect(formatReaisAbreviado(140_000)).toBe("R$ 1,4 mil");
    expect(formatReaisAbreviado(100_000)).toBe("R$ 1 mil");
    expect(formatReaisAbreviado(28_000_000)).toBe("R$ 280 mil");
  });

  it("milhões: 'mi'", () => {
    expect(formatReaisAbreviado(210_000_000)).toBe("R$ 2,1 mi");
    expect(formatReaisAbreviado(100_000_000)).toBe("R$ 1 mi");
  });

  it("negativo leva '-' antes do R$", () => {
    expect(formatReaisAbreviado(-30_000)).toBe("-R$ 300");
    expect(formatReaisAbreviado(-140_000)).toBe("-R$ 1,4 mil");
  });

  it("com sinal: '+' só no positivo; zero e negativo sem '+'", () => {
    expect(formatReaisAbreviadoComSinal(140_000)).toBe("+R$ 1,4 mil");
    expect(formatReaisAbreviadoComSinal(-30_000)).toBe("-R$ 300");
    expect(formatReaisAbreviadoComSinal(0)).toBe("R$ 0");
  });
});

describe("iconeTendencia", () => {
  it("nunca depende só de cor: ▲ ganho, ▼ perda, — zero", () => {
    expect(iconeTendencia(1)).toBe("▲");
    expect(iconeTendencia(-1)).toBe("▼");
    expect(iconeTendencia(0)).toBe("—");
  });
});

describe("formatCentavosParaReais (reexportado)", () => {
  it("formata centavos inteiros em pt-BR", () => {
    expect(formatCentavosParaReais(12_345_67)).toBe("R$ 12.345,67");
    expect(formatCentavosParaReais(-5_00)).toBe("-R$ 5,00");
  });
});
