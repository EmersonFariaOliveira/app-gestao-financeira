/**
 * tests/components/rendimento-graficos.test.ts — funções puras de seleção/montagem
 * dos gráficos B e C da tela de rendimento (apresentação; nada é recalculado).
 */
import { describe, expect, it } from "vitest";
import { selecionarBarrasAlvos } from "@/components/rendimento/grafico-alvos";
import { montarGruposRendimento } from "@/components/rendimento/grafico-grupos";
import type { RendimentoPeriodo, RendimentoPorAlvo } from "@/services/rendimento-service";

function periodo(centavos: number | null, pct: number | null = null): RendimentoPeriodo {
  const ponto = { rendimentoCentavos: centavos, rendimentoPct: pct, valorAtualCentavos: 0, valorInvestidoCentavos: null };
  return {
    sessaoInicioId: "i",
    sessaoFimId: "f",
    rendimentoCentavos: centavos,
    rendimentoPct: pct,
    pontoInicio: { ...ponto, rendimentoCentavos: null, rendimentoPct: null },
    pontoFim: ponto,
  };
}

function alvo(nome: string, centavos: number | null): RendimentoPorAlvo {
  return { alvoId: nome, nomeAlvo: nome, tag: "T", rendimento: periodo(centavos, centavos === null ? null : 1) };
}

/** n alvos (n par) com rendimentos 100, 200, ... n*100, embaralhados na entrada. */
function alvosCrescentes(n: number): RendimentoPorAlvo[] {
  const lista = Array.from({ length: n }, (_, i) => alvo(`A${i + 1}`, (i + 1) * 100));
  return [...lista.slice(n / 2), ...lista.slice(0, n / 2)];
}

describe("selecionarBarrasAlvos", () => {
  it("mais de 10 alvos sem verTodos: 5 maiores + 5 piores, ordenado do maior ao menor", () => {
    const r = selecionarBarrasAlvos(alvosCrescentes(12), false);
    expect(r.dados.map((d) => d.rotulo)).toEqual(["A12", "A11", "A10", "A9", "A8", "A5", "A4", "A3", "A2", "A1"]);
    expect(r.total).toBe(12);
    expect(r.semHistoricoOmitidos).toBe(0);
  });

  it("verTodos: devolve todos os alvos com valor, ordenados desc", () => {
    const r = selecionarBarrasAlvos(alvosCrescentes(12), true);
    expect(r.dados).toHaveLength(12);
    expect(r.dados[0].rotulo).toBe("A12");
    expect(r.dados[11].rotulo).toBe("A1");
  });

  it("até 10 alvos: mostra todos mesmo sem verTodos", () => {
    const r = selecionarBarrasAlvos(alvosCrescentes(10), false);
    expect(r.dados).toHaveLength(10);
    expect(r.total).toBe(10);
  });

  it("alvos sem histórico (null) são omitidos e contados; em verTodos entram no fim e a contagem zera", () => {
    const entrada = [...alvosCrescentes(12), alvo("N1", null), alvo("N2", null)];
    const r = selecionarBarrasAlvos(entrada, false);
    expect(r.dados.some((d) => d.valor === null)).toBe(false);
    expect(r.dados).toHaveLength(10);
    expect(r.semHistoricoOmitidos).toBe(2);
    expect(r.total).toBe(14);

    const todos = selecionarBarrasAlvos(entrada, true);
    expect(todos.dados).toHaveLength(14);
    expect(todos.dados.slice(-2).map((d) => d.rotulo)).toEqual(["N1", "N2"]);
    expect(todos.dados.slice(-2).every((d) => d.valor === null)).toBe(true);
    expect(todos.semHistoricoOmitidos).toBe(0);
  });

  it("nulos não contam para o limite de 10: 8 com valor + 3 nulos mostra os 8 e omite 3", () => {
    const entrada = [...alvosCrescentes(8), alvo("N1", null), alvo("N2", null), alvo("N3", null)];
    const r = selecionarBarrasAlvos(entrada, false);
    expect(r.dados).toHaveLength(8);
    expect(r.semHistoricoOmitidos).toBe(3);
  });

  it("preserva valor, pct e tag; entrada vazia devolve vazio", () => {
    const r = selecionarBarrasAlvos([alvo("X", -50)], false);
    expect(r.dados[0]).toEqual({ rotulo: "X", valor: -50, pct: 1, tag: "T" });
    expect(selecionarBarrasAlvos([], false)).toEqual({ dados: [], total: 0, semHistoricoOmitidos: 0 });
  });

  it("não muta a lista de entrada", () => {
    const entrada = alvosCrescentes(12);
    const copia = entrada.map((a) => a.nomeAlvo);
    selecionarBarrasAlvos(entrada, false);
    expect(entrada.map((a) => a.nomeAlvo)).toEqual(copia);
  });
});

describe("montarGruposRendimento", () => {
  it("devolve os 4 grupos na ordem de exibição usando os totais prontos (sem somar)", () => {
    const reserva = periodo(1_00, 1);
    const carteira = periodo(35_00, 3);
    const fora = periodo(100_00, 9);
    const pend = periodo(-5_00, -1);
    const grupos = montarGruposRendimento({
      reservaEmergencia: reserva,
      carteiraAlvoTotal: carteira,
      foraDaCarteiraTotal: fora,
      pendentesTotal: pend,
    });
    expect(grupos.map((g) => g.rotulo)).toEqual([
      "Reserva de emergência",
      "Carteira alvo",
      "Fora da carteira",
      "Pendentes de vínculo",
    ]);
    // Mesma referência: nada foi recalculado nem copiado.
    expect(grupos[0].periodo).toBe(reserva);
    expect(grupos[1].periodo).toBe(carteira);
    expect(grupos[2].periodo).toBe(fora);
    expect(grupos[3].periodo).toBe(pend);
  });

  it("preserva null (sem histórico) em vez de converter para 0", () => {
    const grupos = montarGruposRendimento({
      reservaEmergencia: periodo(null),
      carteiraAlvoTotal: periodo(10),
      foraDaCarteiraTotal: periodo(null),
      pendentesTotal: periodo(0, 0),
    });
    expect(grupos[0].periodo.rendimentoCentavos).toBeNull();
    expect(grupos[2].periodo.rendimentoCentavos).toBeNull();
    expect(grupos[3].periodo.rendimentoCentavos).toBe(0);
  });
});
