import { describe, expect, it } from "vitest";
import { diffVigencias, validarEdicaoLote } from "@/core/vigencia/diff";

describe("validarEdicaoLote", () => {
  it("soma 100% sem erros → ok", () => {
    const r = validarEdicaoLote([
      { nome: "Ações", percentualBps: 6000, tag: "RV" },
      { nome: "Tesouro", percentualBps: 4000 },
    ]);
    expect(r).toEqual({ ok: true, somaBps: 10000, faltamBps: 0, erros: [] });
  });

  it("soma abaixo: faltam positivo e bloqueia", () => {
    const r = validarEdicaoLote([
      { nome: "A", percentualBps: 6000 },
      { nome: "B", percentualBps: 3500 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.somaBps).toBe(9500);
    expect(r.faltamBps).toBe(500);
    expect(r.erros.some((e) => e.indice === undefined && e.mensagem.includes("100%"))).toBe(true);
  });

  it("soma acima: faltam negativo (sobram)", () => {
    const r = validarEdicaoLote([
      { nome: "A", percentualBps: 6000 },
      { nome: "B", percentualBps: 4500 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.faltamBps).toBe(-500);
  });

  it("tolerância padrão de 1 bps", () => {
    const l = (b: number) => [
      { nome: "A", percentualBps: 5000 },
      { nome: "B", percentualBps: b },
    ];
    expect(validarEdicaoLote(l(5001)).ok).toBe(true);
    expect(validarEdicaoLote(l(4999)).ok).toBe(true);
    expect(validarEdicaoLote(l(5002)).ok).toBe(false);
  });

  it("tolerância customizada", () => {
    const linhas = [
      { nome: "A", percentualBps: 5000 },
      { nome: "B", percentualBps: 4950 },
    ];
    expect(validarEdicaoLote(linhas).ok).toBe(false);
    expect(validarEdicaoLote(linhas, 50).ok).toBe(true);
  });

  it("nome vazio (ou só espaços) → erro com índice", () => {
    const r = validarEdicaoLote([
      { nome: "A", percentualBps: 5000 },
      { nome: "   ", percentualBps: 5000 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.erros).toEqual([{ indice: 1, mensagem: expect.stringContaining("nome") }]);
  });

  it("nome duplicado (normalizado) → erro na ocorrência repetida", () => {
    const r = validarEdicaoLote([
      { nome: "Renda Fixa", percentualBps: 5000 },
      { nome: "  renda   FIXA ", percentualBps: 5000 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.erros).toEqual([{ indice: 1, mensagem: expect.stringContaining("duplicado") }]);
  });

  it("nomes que diferem só por acento são duplicados", () => {
    const r = validarEdicaoLote([
      { nome: "Acoes", percentualBps: 5000 },
      { nome: "Ações", percentualBps: 5000 },
    ]);
    expect(r.erros.map((e) => e.indice)).toEqual([1]);
  });

  it("percentual negativo, > 10000 ou não inteiro → erro com índice", () => {
    const r = validarEdicaoLote([
      { nome: "A", percentualBps: -100 },
      { nome: "B", percentualBps: 10100 },
      { nome: "C", percentualBps: 10.5 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.erros.filter((e) => e.indice !== undefined).map((e) => e.indice)).toEqual([0, 1, 2]);
  });

  it("percentual 0 é permitido", () => {
    expect(
      validarEdicaoLote([
        { nome: "A", percentualBps: 10000 },
        { nome: "B", percentualBps: 0 },
      ]).ok,
    ).toBe(true);
  });

  it("lista vazia → erro, soma 0", () => {
    const r = validarEdicaoLote([]);
    expect(r.ok).toBe(false);
    expect(r.somaBps).toBe(0);
    expect(r.faltamBps).toBe(10000);
    expect(r.erros.length).toBeGreaterThan(0);
  });
});

describe("diffVigencias", () => {
  const anterior = [
    { id: "a1", nome: "Ações BR", percentualBps: 4000, tag: "RV" },
    { id: "a2", nome: "FIIs", percentualBps: 3000, tag: "RV" },
    { id: "a3", nome: "Tesouro", percentualBps: 3000, tag: "RF" },
  ];

  it("nada muda → tudo inalterado", () => {
    const nova = anterior.map((a) => ({ origemAlvoId: a.id, nome: a.nome, percentualBps: a.percentualBps, tag: a.tag }));
    expect(diffVigencias(anterior, nova, {})).toEqual({ entraram: [], sairam: [], mudaram: [], inalterados: 3 });
  });

  it("mudança de percentual e categoria casa por origemAlvoId", () => {
    const nova = [
      { origemAlvoId: "a1", nome: "Ações BR", percentualBps: 5000, tag: "RV" },
      { origemAlvoId: "a2", nome: "FIIs", percentualBps: 2000, tag: "Imobiliário" },
      { origemAlvoId: "a3", nome: "Tesouro", percentualBps: 3000, tag: "RF" },
    ];
    const d = diffVigencias(anterior, nova, {});
    expect(d.inalterados).toBe(1);
    expect(d.mudaram).toEqual([
      { alvoIdAnterior: "a1", nome: "Ações BR", deBps: 4000, paraBps: 5000, deTag: "RV", paraTag: "RV" },
      { alvoIdAnterior: "a2", nome: "FIIs", deBps: 3000, paraBps: 2000, deTag: "RV", paraTag: "Imobiliário" },
    ]);
  });

  it("renomeação preserva o vínculo pela linhagem e informa renomeadoDe", () => {
    const nova = [
      { origemAlvoId: "a1", nome: "Ações Brasil", percentualBps: 4000, tag: "RV" },
      { origemAlvoId: "a2", nome: "FIIs", percentualBps: 3000, tag: "RV" },
      { origemAlvoId: "a3", nome: "Tesouro", percentualBps: 3000, tag: "RF" },
    ];
    const d = diffVigencias(anterior, nova, {});
    expect(d.sairam).toEqual([]);
    expect(d.entraram).toEqual([]);
    expect(d.mudaram).toEqual([
      {
        alvoIdAnterior: "a1",
        nome: "Ações Brasil",
        deBps: 4000,
        paraBps: 4000,
        deTag: "RV",
        paraTag: "RV",
        renomeadoDe: "Ações BR",
      },
    ]);
  });

  it("alvo removido sai com quantidade de vínculos; alvo novo entra", () => {
    const nova = [
      { origemAlvoId: "a1", nome: "Ações BR", percentualBps: 5000, tag: "RV" },
      { origemAlvoId: "a3", nome: "Tesouro", percentualBps: 3000, tag: "RF" },
      { origemAlvoId: null, nome: "Exterior", percentualBps: 2000, tag: null },
    ];
    const d = diffVigencias(anterior, nova, { a2: 4, a1: 2 });
    expect(d.sairam).toEqual([{ alvoId: "a2", nome: "FIIs", percentualBps: 3000, qtdVinculos: 4 }]);
    expect(d.entraram).toEqual([{ nome: "Exterior", percentualBps: 2000, tag: null }]);
    expect(d.mudaram.map((m) => m.alvoIdAnterior)).toEqual(["a1"]);
    expect(d.inalterados).toBe(1);
  });

  it("qtdVinculos ausente do mapa vira 0", () => {
    const d = diffVigencias(anterior, [], {});
    expect(d.sairam.map((s) => s.qtdVinculos)).toEqual([0, 0, 0]);
  });

  it("legado: sem origemAlvoId casa por nome normalizado", () => {
    const nova = [
      { origemAlvoId: null, nome: "  ACOES br ", percentualBps: 4000, tag: "RV" },
      { origemAlvoId: null, nome: "fiis", percentualBps: 3500, tag: "RV" },
    ];
    const d = diffVigencias(anterior, nova, {});
    expect(d.entraram).toEqual([]);
    // "ACOES br" ≡ "Ações BR"; tag e percentual iguais; nome difere só pela grafia → renomeado.
    expect(d.mudaram.map((m) => [m.alvoIdAnterior, m.paraBps])).toEqual([
      ["a1", 4000],
      ["a2", 3500],
    ]);
    expect(d.sairam.map((s) => s.alvoId)).toEqual(["a3"]);
  });

  it("origemAlvoId desconhecido não casa por nome (entra como novo)", () => {
    const nova = [{ origemAlvoId: "zzz", nome: "Tesouro", percentualBps: 3000, tag: "RF" }];
    const d = diffVigencias(anterior, nova, {});
    expect(d.entraram).toHaveLength(1);
    expect(d.sairam.map((s) => s.alvoId)).toEqual(["a1", "a2", "a3"]);
  });

  it("duas linhas com a mesma origemAlvoId: a primeira casa, a segunda entra", () => {
    const nova = [
      { origemAlvoId: "a1", nome: "Ações BR", percentualBps: 4000, tag: "RV" },
      { origemAlvoId: "a1", nome: "Ações BR 2", percentualBps: 1000, tag: "RV" },
    ];
    const d = diffVigencias(anterior, nova, {});
    expect(d.entraram.map((e) => e.nome)).toEqual(["Ações BR 2"]);
    expect(d.inalterados).toBe(1);
  });

  it("tag vazia e null são equivalentes", () => {
    const d = diffVigencias(
      [{ id: "a1", nome: "X", percentualBps: 10000, tag: null }],
      [{ origemAlvoId: "a1", nome: "X", percentualBps: 10000, tag: "  " as unknown as null }],
      {},
    );
    expect(d.inalterados).toBe(1);
  });

  it("é determinístico", () => {
    const nova = [{ origemAlvoId: "a1", nome: "N", percentualBps: 1, tag: null }];
    expect(diffVigencias(anterior, nova, {})).toEqual(diffVigencias(anterior, structuredClone(nova), {}));
  });
});
