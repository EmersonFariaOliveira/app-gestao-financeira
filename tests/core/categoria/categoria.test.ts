import { describe, expect, it } from "vitest";
import { chaveCategoria, rotuloCanonico } from "@/core/categoria/categoria";

describe("chaveCategoria", () => {
  it("trim, colapsa espaços, sem acento, minúsculas", () => {
    expect(chaveCategoria("  Renda   Fixa ")).toBe("renda fixa");
    expect(chaveCategoria("AÇÕES")).toBe("acoes");
    expect(chaveCategoria("Ações")).toBe(chaveCategoria(" acoes "));
  });

  it("não remove pontuação", () => {
    expect(chaveCategoria("Ações (BR)")).toBe("acoes (br)");
  });

  it("vazio continua vazio", () => {
    expect(chaveCategoria("   ")).toBe("");
  });
});

describe("rotuloCanonico", () => {
  it("escolhe o rótulo mais usado por chave", () => {
    const m = rotuloCanonico(["Ações", "acoes", "Ações", "ACOES", "Ações"]);
    expect(m.get("acoes")).toBe("Ações");
    expect(m.size).toBe(1);
  });

  it("empate: primeiro em ordem alfabética (código de caractere)", () => {
    const m = rotuloCanonico(["renda fixa", "Renda Fixa"]);
    expect(m.get("renda fixa")).toBe("Renda Fixa");
  });

  it("o rótulo canônico é colapsado/aparado, mas preserva caixa e acento", () => {
    const m = rotuloCanonico(["  Renda   Fixa  ", "Renda Fixa"]);
    expect(m.get("renda fixa")).toBe("Renda Fixa");
  });

  it("ignora tags vazias e é independente da ordem de entrada", () => {
    const a = rotuloCanonico(["", "  ", "Exterior", "exterior"]);
    const b = rotuloCanonico(["exterior", "Exterior", "  ", ""]);
    expect([...a.entries()]).toEqual([["exterior", "Exterior"]]);
    expect([...b.entries()]).toEqual([["exterior", "Exterior"]]);
  });

  it("lista vazia → mapa vazio", () => {
    expect(rotuloCanonico([]).size).toBe(0);
  });
});
