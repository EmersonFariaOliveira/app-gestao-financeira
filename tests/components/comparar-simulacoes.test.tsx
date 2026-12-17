// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CompararSimulacoes } from "@/components/aporte/comparar-simulacoes";
import type { SimulacaoCompleta } from "@/services/aporte-service";

afterEach(cleanup);

function sim(nome: string, vigente: boolean, alvos: [string, number][], cats = true) {
  return {
    id: nome,
    nome,
    criadoEm: new Date("2026-03-10T12:00:00Z"),
    sessaoImportId: "s",
    mesReferencia: "2026-03",
    valorTotalCentavos: 100000,
    sessaoAindaVigente: vigente,
    parametros: {},
    resultado: {
      linhas: [],
      trocoCentavos: 0,
      nomesPorAlvoId: { x: "Alvo X" },
      porAlvo: alvos.map(([alvoId, v]) => ({
        alvoId,
        percentualAntesBps: 0,
        aporteCentavos: v,
        percentualDepoisBps: 1000,
      })),
      porCategoria: cats
        ? [{ categoria: "Ações", percentualAntesBps: 0, aporteCentavos: alvos[0][1], percentualDepoisBps: 500 }]
        : [],
    },
  } as unknown as SimulacaoCompleta;
}

describe("CompararSimulacoes", () => {
  it("une alvos, calcula diferença B−A e usa fallback ao id", () => {
    render(
      <CompararSimulacoes
        a={sim("Plano A", true, [["x", 10000]])}
        b={sim("Plano B", true, [["x", 25000], ["y", 5000]])}
      />,
    );
    expect(screen.getByText(/A: Plano A/)).toBeTruthy();
    expect(screen.getByText(/B: Plano B/)).toBeTruthy();
    const linhaX = screen.getByText("Alvo X").closest("tr")!;
    expect(within(linhaX).getByText(/\+.*150,00/)).toBeTruthy();
    const linhaY = screen.getByText("y").closest("tr")!;
    expect(within(linhaY).getAllByText("—").length).toBe(2);
    expect(screen.getByText("Por categoria")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("avisa sessão não vigente e omite categoria se faltar em uma", () => {
    render(
      <CompararSimulacoes
        a={sim("Velha", false, [["x", 1]], false)}
        b={sim("Nova", true, [["x", 2]])}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Velha");
    expect(screen.queryByText("Por categoria")).toBeNull();
  });

  it("diferença negativa mostra '-' e zero não mostra sinal", () => {
    render(
      <CompararSimulacoes
        a={sim("A", true, [["x", 25000], ["z", 700]], false)}
        b={sim("B", true, [["x", 10000], ["z", 700]], false)}
      />,
    );
    const linhaX = screen.getByText("Alvo X").closest("tr")!;
    const celX = within(linhaX).getAllByRole("cell")[3].textContent!;
    expect(celX).toMatch(/^-.*150,00/);
    const linhaZ = screen.getByText("z").closest("tr")!;
    const celZ = within(linhaZ).getAllByRole("cell")[3].textContent!;
    expect(celZ).toMatch(/0,00/);
    expect(celZ).not.toMatch(/^[+-]/);
  });
});
