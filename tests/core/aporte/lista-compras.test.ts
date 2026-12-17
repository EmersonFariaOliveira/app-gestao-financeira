import { describe, expect, it } from "vitest";
import {
  listaComprasParaCsv,
  listaComprasParaTexto,
  montarListaCompras,
  type LinhaAporteCompras,
} from "@/core/aporte/lista-compras";

const linhas: LinhaAporteCompras[] = [
  { alvo_id: "a1", nome_alvo: "Exterior", valor_centavos: 123456, cotas: 12, preco_centavos: 10288 },
  { alvo_id: "a2", nome_alvo: "FIIs", valor_centavos: 50000 },
  { alvo_id: "a3", nome_alvo: "Zerado", valor_centavos: 0 },
  { alvo_id: "a4", nome_alvo: "Tesouro", valor_centavos: 33 },
];

const ativos = {
  a1: ["WRLD11"],
  a2: ["HGLG11", "KNRI11"],
  a4: [],
};

describe("montarListaCompras", () => {
  it("omite linhas com valor 0 e soma o total em centavos exatos", () => {
    const lista = montarListaCompras(linhas, ativos);
    expect(lista.linhas.map((l) => l.alvoNome)).toEqual(["Exterior", "FIIs", "Tesouro"]);
    expect(lista.totalCentavos).toBe(123456 + 50000 + 33);
    expect(lista.linhas.reduce((a, l) => a + l.valorCentavos, 0)).toBe(lista.totalCentavos);
  });

  it("um ativo = ativo definido; vários = candidatos; nenhum = lista vazia", () => {
    const lista = montarListaCompras(linhas, ativos);
    expect(lista.linhas[0].ativos).toEqual(["WRLD11"]);
    expect(lista.linhas[1].ativos).toEqual(["HGLG11", "KNRI11"]);
    expect(lista.linhas[2].ativos).toEqual([]);
  });

  it("propaga cotas e preço unitário só quando há arredondamento por lote", () => {
    const lista = montarListaCompras(linhas, ativos);
    expect(lista.linhas[0]).toMatchObject({ cotas: 12, precoUnitarioCentavos: 10288 });
    expect("cotas" in lista.linhas[1]).toBe(false);
    expect("precoUnitarioCentavos" in lista.linhas[1]).toBe(false);
  });

  it("não muta as entradas", () => {
    const cp = structuredClone({ linhas, ativos });
    montarListaCompras(linhas, ativos);
    expect({ linhas, ativos }).toEqual(cp);
  });

  it("lista vazia → total 0", () => {
    expect(montarListaCompras([], {})).toEqual({ linhas: [], totalCentavos: 0 });
  });
});

describe("listaComprasParaTexto", () => {
  it("formata ativo único com cotas, candidatos e alvo sem ativo, mais total", () => {
    const texto = listaComprasParaTexto(montarListaCompras(linhas, ativos));
    expect(texto.split("\n")).toEqual([
      "WRLD11 — R$ 1.234,56 (12 cotas)",
      "FIIs (HGLG11 ou KNRI11) — R$ 500,00",
      "Tesouro — R$ 0,33",
      "Total — R$ 1.734,89",
    ]);
  });

  it("singular para 1 cota", () => {
    const lista = montarListaCompras(
      [{ alvo_id: "a", nome_alvo: "X", valor_centavos: 1000, cotas: 1, preco_centavos: 1000 }],
      { a: ["ABCD3"] },
    );
    expect(listaComprasParaTexto(lista).split("\n")[0]).toBe("ABCD3 — R$ 10,00 (1 cota)");
  });

  it("lista vazia → só o total", () => {
    expect(listaComprasParaTexto(montarListaCompras([], {}))).toBe("Total — R$ 0,00");
  });
});

describe("listaComprasParaCsv", () => {
  const csv = listaComprasParaCsv(montarListaCompras(linhas, ativos));

  it("começa com BOM UTF-8 e o cabeçalho", () => {
    expect(csv.startsWith("\uFEFFAlvo;Ativo;Valor (R$);Cotas\r\n")).toBe(true);
  });

  it("valores em pt-BR, ativos candidatos separados por ' / ', cotas vazias quando ausentes, linha de total", () => {
    const corpo = csv.slice(1).split("\r\n");
    expect(corpo).toEqual([
      "Alvo;Ativo;Valor (R$);Cotas",
      "Exterior;WRLD11;1.234,56;12",
      "FIIs;HGLG11 / KNRI11;500,00;",
      "Tesouro;;0,33;",
      "Total;;1.734,89;",
    ]);
  });

  it("escapa campos com ; aspas ou quebra de linha", () => {
    const lista = montarListaCompras(
      [{ alvo_id: "a", nome_alvo: 'Renda; "Fixa"', valor_centavos: 100 }],
      { a: ["X"] },
    );
    expect(listaComprasParaCsv(lista).split("\r\n")[1]).toBe('"Renda; ""Fixa""";X;1,00;');
  });

  it("soma das linhas do CSV bate com o total (centavos exatos)", () => {
    const lista = montarListaCompras(linhas, ativos);
    expect(lista.linhas.reduce((a, l) => a + l.valorCentavos, 0)).toBe(lista.totalCentavos);
  });
});
