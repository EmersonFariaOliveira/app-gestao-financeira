// @vitest-environment jsdom
/**
 * tests/app/aporte-page.test.tsx — cobre a coluna "% alvo" adicionada à
 * tabela de fila de prioridade da Calculadora de aporte
 * (`src/app/aporte/page.tsx`), ao lado de "% atual": o `percentualAlvoBps`
 * de `CalcularOutput.percentuaisAlvoPorAlvoId` (src/services/aporte-service.ts)
 * precisa chegar formatado (`formatBps`) na célula certa da linha certa, e a
 * coluna precisa ser ordenável como as demais (mesmo padrão de
 * `use-sortable-rows`).
 *
 * `@/app/actions/aporte` é MOCKADO (mesma regra de camadas de
 * tests/app/rendimento-page.test.tsx — "UI não acessa banco nem calcula",
 * CLAUDE.md): este arquivo só garante que a apresentação reage certo a um
 * `CalcularOutput` já pronto, nunca exercitando o motor de verdade.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalcularOutput, PrepararCalculadoraOutput } from "@/services/aporte-service";

const prepararCalculadoraMock = vi.fn();
const calcularMock = vi.fn();
const registrarAporteMock = vi.fn();

vi.mock("@/app/actions/aporte", () => ({
  prepararCalculadora: prepararCalculadoraMock,
  calcular: calcularMock,
  registrarAporte: registrarAporteMock,
}));

const { default: AportePage } = await import("@/app/aporte/page");

const PREP_BASE: PrepararCalculadoraOutput = {
  bloqueada: false,
  pendencias: [],
  dividendosDisponiveisCentavos: 0,
  trocoAnteriorCentavos: 0,
  aporteMinimoCentavos: 10_000,
};

// alvoAbaixo bem abaixo do alvo (80%, déficit positivo, recebe fatia).
// alvoAcima já acima do alvo (20%, déficit negativo, fica na fila sem fatia)
// — mesmo cenário de tests/services/aporte-service.test.ts
// ("nomesPorAlvoId — mapa completo de nomes"), reaproveitado aqui para
// exercitar percentuaisAlvoPorAlvoId na mesma dualidade.
const RESULTADO_BASE: CalcularOutput = {
  resultado: {
    patrimonioBaseCentavos: 1_000_000,
    fila: [
      { alvoId: "alvo-abaixo", valorAtualCentavos: 100_000, percentualAtualBps: 1000, deficitCentavos: 700_000 },
      { alvoId: "alvo-acima", valorAtualCentavos: 900_000, percentualAtualBps: 9000, deficitCentavos: -700_000 },
    ],
    divisao: [{ alvoId: "alvo-abaixo", valorCentavos: 50_000, origem: "DEFICIT" }],
    trocoCentavos: 0,
    simulacaoDepois: [],
  },
  sessaoImportId: "sessao-1",
  valorTotalCentavos: 50_000,
  valorDividendosCentavos: 0,
  dividendosIncluidosIds: [],
  trocoAnteriorIncluidoCentavos: 0,
  sugestao: [
    { alvo_id: "alvo-abaixo", nome_alvo: "Pós-fixado", valor_centavos: 50_000, origem: "DEFICIT" },
  ],
  nomesPorAlvoId: { "alvo-abaixo": "Pós-fixado", "alvo-acima": "WRLD11" },
  percentuaisAlvoPorAlvoId: { "alvo-abaixo": 8000, "alvo-acima": 2000 },
};

beforeEach(() => {
  vi.clearAllMocks();
  prepararCalculadoraMock.mockResolvedValue({ ok: true, data: PREP_BASE });
  calcularMock.mockResolvedValue({ ok: true, data: RESULTADO_BASE });
});

afterEach(() => {
  cleanup();
});

async function renderCalculada() {
  render(<AportePage />);
  await screen.findByText("Aporte do mês");
  fireEvent.change(screen.getByLabelText("Valor do aporte do mês (R$)"), {
    target: { value: "500,00" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Calcular" }));
  await screen.findByText("Fila de prioridade e divisão sugerida");
}

function linhaDaTabela(nomeAlvo: string): HTMLElement {
  const celulaNome = screen.getByText(nomeAlvo).closest("tr");
  if (!celulaNome) throw new Error(`Linha da tabela não encontrada para "${nomeAlvo}"`);
  return celulaNome;
}

describe("AportePage — coluna '% alvo' na fila de prioridade", () => {
  it("renderiza o cabeçalho '% alvo' logo após '% atual'", async () => {
    await renderCalculada();

    const cabecalhos = screen.getAllByRole("columnheader").map((c) => c.textContent);
    const indicePercentualAtual = cabecalhos.indexOf("% atual");
    expect(indicePercentualAtual).toBeGreaterThanOrEqual(0);
    expect(cabecalhos[indicePercentualAtual + 1]).toBe("% alvo");
  });

  it("mostra o percentual-alvo formatado (bps) na linha de cada alvo, inclusive um sem fatia na divisão (déficit <= 0)", async () => {
    await renderCalculada();

    // alvo-abaixo: 8000 bps = 80,00% — recebe fatia (aparece em sugestao/divisao).
    const linhaAbaixo = linhaDaTabela("Pós-fixado");
    expect(within(linhaAbaixo).getByText("80,00%")).toBeTruthy();

    // alvo-acima: 2000 bps = 20,00% — fica só na fila (déficit negativo), sem
    // fatia em divisao, mas ainda assim resolve nome e % alvo corretamente
    // (mesma garantia de nomesPorAlvoId, agora extendida a percentuaisAlvoPorAlvoId).
    const linhaAcima = linhaDaTabela("WRLD11");
    expect(within(linhaAcima).getByText("20,00%")).toBeTruthy();
  });

  it("a coluna '% alvo' é ordenável: clicar no cabeçalho reordena a fila por percentual-alvo crescente", async () => {
    await renderCalculada();

    // SortableTableHead renderiza um <button> clicável dentro do <th> — o
    // handler de ordenação está no botão, não no <th> (columnheader) em si.
    // Existem dois "% alvo" (fila e simulação): escopo na tabela de fila.
    const tabelaFilaCab = screen.getAllByRole("table")[0];
    const botaoPercentualAlvo = within(tabelaFilaCab).getByRole("button", { name: /% alvo/i });
    fireEvent.click(botaoPercentualAlvo);

    // Escopo na tabela de fila (a primeira da página) — a segunda tabela
    // ("Como fica a carteira") tem seu próprio cabeçalho e entraria na
    // contagem de "row" se a busca não fosse restrita a esta tabela.
    const tabelaFila = screen.getAllByRole("table")[0];
    const linhas = within(tabelaFila).getAllByRole("row").slice(1); // pula o cabeçalho
    const primeiraLinhaTexto = within(linhas[0]).getAllByRole("cell")[0].textContent;
    // Ordem asc por percentualAlvoBps: WRLD11 (20%) antes de Pós-fixado (80%).
    expect(primeiraLinhaTexto).toContain("WRLD11");
  });
});

// Simulação com linhas (percentuais distintos da fila para não haver células ambíguas).
const RESULTADO_COM_SIMULACAO: CalcularOutput = {
  ...RESULTADO_BASE,
  resultado: {
    ...RESULTADO_BASE.resultado,
    simulacaoDepois: [
      { alvoId: "alvo-abaixo", percentualAntesBps: 1000, percentualDepoisBps: 1500, deficitDepoisCentavos: 650_000 },
      { alvoId: "alvo-acima", percentualAntesBps: 9000, percentualDepoisBps: 8500, deficitDepoisCentavos: -650_000 },
    ],
  },
};

function tabelaSimulacao(): HTMLElement {
  const tabela = screen
    .getAllByRole("table")
    .find((t) => within(t).queryByRole("columnheader", { name: /% depois/ }));
  if (!tabela) throw new Error("Tabela de simulação não encontrada");
  return tabela;
}

describe("AportePage — coluna '% alvo' na tabela de simulação", () => {
  beforeEach(() => {
    calcularMock.mockResolvedValue({ ok: true, data: RESULTADO_COM_SIMULACAO });
  });

  it("renderiza o cabeçalho '% alvo' depois de '% depois'", async () => {
    await renderCalculada();

    const cabecalhos = within(tabelaSimulacao())
      .getAllByRole("columnheader")
      .map((c) => c.textContent);
    expect(cabecalhos.slice(0, 4)).toEqual(["Alvo", "% antes", "% depois", "% alvo"]);
  });

  it("mostra o % alvo formatado em cada linha da simulação", async () => {
    await renderCalculada();

    const linhas = within(tabelaSimulacao()).getAllByRole("row").slice(1);
    const celulas = (nome: string) => {
      const l = linhas.find((r) => within(r).queryByText(nome));
      if (!l) throw new Error(`Linha ${nome} ausente`);
      return within(l).getAllByRole("cell").map((c) => c.textContent);
    };
    const abaixo = celulas("Pós-fixado");
    expect(abaixo.slice(0, 4)).toEqual(["Pós-fixado", "10,00%", "15,00%", "80,00%"]);
    const acima = celulas("WRLD11");
    expect(acima.slice(0, 4)).toEqual(["WRLD11", "90,00%", "85,00%", "20,00%"]);
  });

  it("ordena a simulação pelo % alvo (asc e depois desc)", async () => {
    await renderCalculada();

    const primeiraCelula = () =>
      within(within(tabelaSimulacao()).getAllByRole("row")[1]).getAllByRole("cell")[0].textContent;

    const botao = within(tabelaSimulacao()).getByRole("button", { name: /% alvo/i });
    fireEvent.click(botao);
    expect(primeiraCelula()).toBe("WRLD11"); // 20% antes de 80%

    fireEvent.click(botao);
    expect(primeiraCelula()).toBe("Pós-fixado");
  });
});
