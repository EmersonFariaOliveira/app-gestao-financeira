// @vitest-environment jsdom
/**
 * tests/components/rendimento-celulas.test.tsx — células de apresentação do
 * rendimento: null = "sem histórico" (nunca 0) e cor sempre acompanhada de
 * ícone/sinal (nunca só cor).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { BadgeTendencia, CelulaRendimento, CelulaValor, PctTexto } from "@/components/rendimento/celulas";

afterEach(cleanup);

describe("celulas de rendimento", () => {
  it("CelulaValor null mostra 'sem histórico' e nunca R$ 0,00", () => {
    const { container } = render(<CelulaValor centavos={null} />);
    expect(container.textContent).toBe("sem histórico");
    expect(container.textContent).not.toContain("0,00");
  });

  it("CelulaRendimento com centavos null ignora o pct e mostra 'sem histórico'", () => {
    const { container } = render(<CelulaRendimento centavos={null} pct={5} />);
    expect(container.textContent).toBe("sem histórico");
  });

  it("CelulaRendimento com pct null mostra só o valor, sem percentual nem seta", () => {
    const { container } = render(<CelulaRendimento centavos={1000} pct={null} />);
    expect(container.textContent).not.toMatch(/[▲▼%]/);
    expect(container.textContent).toContain("10,00");
  });

  it("PctTexto: ganho tem ▲, perda tem ▼ e sinal -, zero tem —", () => {
    const ganho = render(<PctTexto pct={5} />).container.textContent!;
    expect(ganho).toContain("▲");
    cleanup();
    const perda = render(<PctTexto pct={-5} />).container.textContent!;
    expect(perda).toContain("▼");
    expect(perda).toMatch(/[-−]/);
    cleanup();
    const zero = render(<PctTexto pct={0} />).container.textContent!;
    expect(zero).toContain("—");
  });

  it("BadgeTendencia: ícone SVG presente para ganho, perda e zero (cor nunca é a única pista)", () => {
    for (const pct of [3, -3, 0]) {
      const { container } = render(<BadgeTendencia pct={pct} />);
      expect(container.querySelector("svg")).not.toBeNull();
      cleanup();
    }
  });
});
