import { describe, expect, it } from "vitest";
import { normalizarNome, sugerirVinculos } from "@/core/vinculo/sugestao";

describe("normalizarNome", () => {
  it("minúsculas, sem acento, sem pontuação, espaços colapsados", () => {
    expect(normalizarNome("  Ações   (BR) – FIIs! ")).toBe("acoes br fiis");
    expect(normalizarNome("Tesouro IPCA+ 2035")).toBe("tesouro ipca 2035");
    expect(normalizarNome("")).toBe("");
  });
});

const ALVOS = [
  { id: "a-fii", nome: "FIIs" },
  { id: "a-exterior", nome: "Ações Exterior" },
  { id: "a-ipca", nome: "Tesouro IPCA" },
  { id: "a-itau", nome: "Itaú" },
];

describe("sugerirVinculos — regra 1: nome igual ao de um alvo", () => {
  it("igualdade sem distinção de caixa/acento", () => {
    const r = sugerirVinculos([{ chave: "ACOES EXTERIOR" }], ALVOS, []);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      chave: "ACOES EXTERIOR",
      alvoId: "a-exterior",
      alvoNome: "Ações Exterior",
      motivo: "NOME_IGUAL_ALVO",
      score: 1000,
    });
  });

  it("nome igual vence qualquer outra regra", () => {
    const r = sugerirVinculos(
      [{ chave: "fiis" }],
      ALVOS,
      [{ chave: "FIIS Outros", alvoId: "a-exterior" }],
    );
    expect(r[0]).toMatchObject({ alvoId: "a-fii", motivo: "NOME_IGUAL_ALVO" });
  });
});

describe("sugerirVinculos — regra 2: parecido com alvo", () => {
  it("token-set Jaccard ≥ 0,5", () => {
    const r = sugerirVinculos([{ chave: "Tesouro IPCA 2045" }], ALVOS, []);
    expect(r[0]).toMatchObject({ alvoId: "a-ipca", motivo: "PARECIDO_ALVO" });
    expect(r[0].score).toBeGreaterThanOrEqual(700);
    expect(r[0].score).toBeLessThan(1000);
  });

  it("um nome contém o outro (≥ 4 caracteres)", () => {
    const r = sugerirVinculos([{ chave: "Itaú Unibanco Holding" }], ALVOS, []);
    expect(r[0]).toMatchObject({ alvoId: "a-itau", motivo: "PARECIDO_ALVO" });
  });

  it("contenção com menos de 4 caracteres não conta", () => {
    const r = sugerirVinculos([{ chave: "FII Logística Brasil Hoje" }], [{ id: "x", nome: "FII" }], []);
    expect(r).toEqual([]);
  });

  it("sem semelhança → sem sugestão (só pendentes com sugestão aparecem)", () => {
    expect(sugerirVinculos([{ chave: "Bitcoin" }], ALVOS, [])).toEqual([]);
  });
});

describe("sugerirVinculos — regra 3: parecido com ativo já vinculado", () => {
  it("prefixo de ticker de 4 letras (ITSA3 ~ ITSA4)", () => {
    const r = sugerirVinculos([{ chave: "ITSA3" }], ALVOS, [{ chave: "ITSA4", alvoId: "a-itau" }]);
    expect(r[0]).toMatchObject({
      chave: "ITSA3",
      alvoId: "a-itau",
      motivo: "PARECIDO_ATIVO",
      referencia: "ITSA4",
    });
    expect(r[0].score).toBeGreaterThanOrEqual(400);
    expect(r[0].score).toBeLessThan(700);
  });

  it("ticker de prefixo diferente não casa", () => {
    expect(sugerirVinculos([{ chave: "PETR4" }], ALVOS, [{ chave: "ITSA4", alvoId: "a-itau" }])).toEqual([]);
  });

  it("ignora tokens numéricos (ano/série) ao comparar ativos", () => {
    const r = sugerirVinculos(
      [{ chave: "Tesouro Selic 2031" }],
      ALVOS,
      [{ chave: "Tesouro Selic 2029", alvoId: "a-ipca" }],
    );
    expect(r[0]).toMatchObject({ alvoId: "a-ipca", motivo: "PARECIDO_ATIVO", referencia: "Tesouro Selic 2029" });
  });

  it("nunca sugere alvo que não está na lista de abertos (vinculado a alvo fechado é ignorado)", () => {
    const r = sugerirVinculos([{ chave: "ITSA3" }], ALVOS, [{ chave: "ITSA4", alvoId: "alvo-fechado" }]);
    expect(r).toEqual([]);
  });

  it("parecido com ativo referencia o mais parecido; empate → ordem alfabética", () => {
    const r = sugerirVinculos(
      [{ chave: "WRLD11" }],
      ALVOS,
      [
        { chave: "WRLD13", alvoId: "a-exterior" },
        { chave: "WRLD12", alvoId: "a-exterior" },
      ],
    );
    expect(r[0].referencia).toBe("WRLD12");
  });
});

describe("sugerirVinculos — principal e alternativas", () => {
  it("principal pelo maior score; até 3 alternativas em ordem de score", () => {
    const alvos = [
      { id: "1", nome: "Tesouro IPCA" },
      { id: "2", nome: "Tesouro Selic" },
      { id: "3", nome: "Tesouro Prefixado" },
      { id: "4", nome: "Tesouro Renda" },
      { id: "5", nome: "Tesouro Educa" },
    ];
    const r = sugerirVinculos([{ chave: "Tesouro IPCA" }], alvos, []);
    expect(r[0]).toMatchObject({ alvoId: "1", motivo: "NOME_IGUAL_ALVO" });
    expect(r[0].alternativas.length).toBeLessThanOrEqual(3);
    expect(r[0].alternativas.every((a) => a.alvoId !== "1")).toBe(true);
    const scores = r[0].alternativas.map((a) => a.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it("empate de score → ordem alfabética do nome do alvo", () => {
    const alvos = [
      { id: "z", nome: "Tesouro Zeta" },
      { id: "a", nome: "Tesouro Alfa" },
    ];
    const r = sugerirVinculos([{ chave: "Tesouro" }], alvos, []);
    expect(r[0].alvoId).toBe("a");
    expect(r[0].alternativas.map((x) => x.alvoId)).toEqual(["z"]);
  });

  it("um alvo aparece uma única vez (sem repetir como alternativa)", () => {
    const r = sugerirVinculos(
      [{ chave: "ITSA3" }],
      [{ id: "a-itau", nome: "ITSA" }],
      [
        { chave: "ITSA4", alvoId: "a-itau" },
        { chave: "ITSA11", alvoId: "a-itau" },
      ],
    );
    expect(r).toHaveLength(1);
    expect(r[0].alternativas).toEqual([]);
  });

  it("score é inteiro de 0 a 1000", () => {
    const r = sugerirVinculos(
      [{ chave: "Tesouro IPCA 2045" }, { chave: "ITSA3" }],
      ALVOS,
      [{ chave: "ITSA4", alvoId: "a-itau" }],
    );
    for (const s of r) {
      expect(Number.isInteger(s.score)).toBe(true);
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(1000);
    }
  });
});

describe("sugerirVinculos — determinismo e bordas", () => {
  it("mesma entrada → mesma saída", () => {
    const entrada = [{ chave: "Tesouro IPCA 2045" }, { chave: "ITSA3" }, { chave: "Bitcoin" }];
    const vinc = [{ chave: "ITSA4", alvoId: "a-itau" }];
    expect(sugerirVinculos(entrada, ALVOS, vinc)).toEqual(sugerirVinculos(entrada, [...ALVOS], [...vinc]));
  });

  it("mantém a ordem dos pendentes e omite os sem sugestão", () => {
    const r = sugerirVinculos([{ chave: "Bitcoin" }, { chave: "fiis" }, { chave: "ITSA3" }], ALVOS, [
      { chave: "ITSA4", alvoId: "a-itau" },
    ]);
    expect(r.map((s) => s.chave)).toEqual(["fiis", "ITSA3"]);
  });

  it("chave vazia/pontuação pura e sem alvos → vazio", () => {
    expect(sugerirVinculos([{ chave: "--" }], ALVOS, [])).toEqual([]);
    expect(sugerirVinculos([{ chave: "FIIs" }], [], [])).toEqual([]);
  });
});
