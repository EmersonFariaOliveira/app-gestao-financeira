import { describe, expect, it } from "vitest";
import { normalizarBasico } from "@/core/texto/normalizar";

describe("normalizarBasico", () => {
  it("remove acentos, caixa e espaços nas pontas", () => {
    expect(normalizarBasico("  AÇÕES  ")).toBe("acoes");
  });

  it("colapsa espaços internos (inclui tabs e quebras)", () => {
    expect(normalizarBasico("Renda \t  Fixa\nBR")).toBe("renda fixa br");
  });

  it("preserva pontuação", () => {
    expect(normalizarBasico("Ações (BR)")).toBe("acoes (br)");
  });

  it("string vazia continua vazia", () => {
    expect(normalizarBasico("   ")).toBe("");
  });
});
