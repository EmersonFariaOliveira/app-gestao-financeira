import { describe, expect, it } from "vitest";
import { normalizarBusca } from "@/lib/busca";

describe("normalizarBusca", () => {
  it("remove acentos e cedilha", () => {
    expect(normalizarBusca("Ação Imobiliária")).toBe("acao imobiliaria");
  });
  it("converte para minúsculas", () => {
    expect(normalizarBusca("FIIs ABC")).toBe("fiis abc");
  });
  it("apara espaços nas pontas e preserva os internos", () => {
    expect(normalizarBusca("  a  b \t")).toBe("a  b");
  });
  it("string vazia ou só espaços vira vazia", () => {
    expect(normalizarBusca("")).toBe("");
    expect(normalizarBusca("   ")).toBe("");
  });
});
