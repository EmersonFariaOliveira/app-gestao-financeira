// @vitest-environment jsdom
/**
 * tests/app/rendimento-page.test.tsx — cobre as interações novas introduzidas
 * pelo redesenho de UX de `src/app/rendimento/page.tsx` (tela "Análise de
 * rendimento"): expandir/recolher uma linha de tag, o botão "Expandir
 * tudo"/"Recolher tudo", a ordenação por coluna das tabelas planas, e o
 * isolamento entre os buckets "Ativos fora da carteira alvo" e "Pendentes de
 * vínculo" (nunca somados, nunca misturados — FR-007/FR-009/FR-017).
 *
 * Nenhuma regra de cálculo é exercitada aqui: `src/services/rendimento-service.ts`
 * é MOCKADO por trás de `@/app/actions/rendimento` (mesma regra de camadas do
 * resto da suíte — "UI não acessa banco nem calcula", CLAUDE.md). Este
 * arquivo só garante que a apresentação reage certo a um `RendimentoOutput`
 * já pronto.
 *
 * Ambiente jsdom (docblock acima) só para este arquivo — o resto da suíte
 * roda em "node" (ver vitest.config.ts, mesmo padrão de
 * tests/hooks/use-sortable-rows.test.ts). `dados.serie` é mantida com menos
 * de 2 pontos de propósito, para nunca acionar o Recharts (que depende de
 * ResizeObserver/layout, ausente em jsdom) — o gráfico em si é
 * responsabilidade de `grafico-evolucao.tsx`, fora de escopo aqui.
 *
 * Sem `@testing-library/jest-dom` no projeto (não é dependência instalada) —
 * asserções usam Chai puro (`getBy*`/`queryBy*` já lançam/retornam null
 * sozinhos, então não precisamos de `toBeInTheDocument`). Cleanup do DOM
 * entre testes é manual (`afterEach(cleanup)`) porque `vitest.config.ts` não
 * habilita `test.globals`, então o auto-registro de cleanup do
 * `@testing-library/react` não é acionado.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  RendimentoAtivoForaDaCarteira,
  RendimentoPeriodo,
  RendimentoPorAlvo,
  RendimentoPorTag,
} from "@/services/rendimento-service";

const dadosRendimentoMock = vi.fn();

vi.mock("@/app/actions/rendimento", () => ({
  dadosRendimento: dadosRendimentoMock,
}));

const { default: RendimentoPage } = await import("@/app/rendimento/page");

function periodo(rendimentoCentavos: number | null, rendimentoPct: number | null): RendimentoPeriodo {
  return {
    sessaoInicioId: "sessao-inicio",
    sessaoFimId: "sessao-fim",
    rendimentoCentavos,
    rendimentoPct,
    pontoInicio: {
      rendimentoCentavos: null,
      rendimentoPct: null,
      valorAtualCentavos: 0,
      valorInvestidoCentavos: null,
    },
    pontoFim: {
      rendimentoCentavos,
      rendimentoPct,
      valorAtualCentavos: 0,
      valorInvestidoCentavos: null,
    },
  };
}

/**
 * Variante de `periodo()` que também controla `pontoInicio.valorInvestidoCentavos`
 * e `pontoFim.valorAtualCentavos` — usada pelos testes das colunas "Valor
 * investido"/"Valor atual" (que `periodo()` sempre zera/nula de propósito, já
 * que os outros testes deste arquivo não olham para essas colunas).
 */
function periodoComValores({
  rendimentoCentavos,
  rendimentoPct,
  valorInvestidoCentavos,
  valorAtualCentavos,
}: {
  rendimentoCentavos: number | null;
  rendimentoPct: number | null;
  valorInvestidoCentavos: number | null;
  valorAtualCentavos: number;
}): RendimentoPeriodo {
  return {
    sessaoInicioId: "sessao-inicio",
    sessaoFimId: "sessao-fim",
    rendimentoCentavos,
    rendimentoPct,
    pontoInicio: {
      rendimentoCentavos: null,
      rendimentoPct: null,
      valorAtualCentavos: 0,
      valorInvestidoCentavos: null,
    },
    pontoFim: {
      rendimentoCentavos,
      rendimentoPct,
      valorAtualCentavos,
      valorInvestidoCentavos,
    },
  };
}

const PORTAG: RendimentoPorTag[] = [
  { tag: "A-AÇÕES", rendimento: periodo(30_00, 3) },
  { tag: "F-FIIS", rendimento: periodo(-10_00, -1) },
];

const PORALVO: RendimentoPorAlvo[] = [
  { alvoId: "alvo-acoes-1", nomeAlvo: "Ação 1", tag: "A-AÇÕES", rendimento: periodo(30_00, 3) },
  { alvoId: "alvo-sem-tag", nomeAlvo: "Alvo sem tag", tag: null, rendimento: periodo(5_00, 1) },
];

const FORA_DA_CARTEIRA: RendimentoAtivoForaDaCarteira[] = [
  { chaveExport: "FORA-MENOR", rendimento: periodo(10_00, 2) },
  { chaveExport: "FORA-MAIOR", rendimento: periodo(90_00, 9) },
];

const PENDENTES: RendimentoAtivoForaDaCarteira[] = [
  { chaveExport: "PEND-1", rendimento: periodo(-5_00, -1) },
];

const RESERVA_ITENS: RendimentoAtivoForaDaCarteira[] = [
  { chaveExport: "RESERVA-CDB", rendimento: periodo(2_00, 1) },
  { chaveExport: "RESERVA-TESOURO", rendimento: periodo(8_00, 4) },
];

// Dados dedicados ao teste de ordenação "tags + alvos aninhados juntos":
// valores escolhidos de propósito para que a ordem "de serviço" (como
// recebida, sem nenhuma coluna clicada) seja DIFERENTE da ordem por
// rendimento em R$/percentual — só assim um teste consegue distinguir "não
// reordenou" de "reordenou certo".
const PORTAG_ORDENACAO: RendimentoPorTag[] = [
  { tag: "A-AÇÕES", rendimento: periodo(50_00, 5) },
  { tag: "F-FIIS", rendimento: periodo(10_00, 1) },
];

const PORALVO_ORDENACAO: RendimentoPorAlvo[] = [
  { alvoId: "a1", nomeAlvo: "A1", tag: "A-AÇÕES", rendimento: periodo(5_00, 1) },
  { alvoId: "a2", nomeAlvo: "A2", tag: "A-AÇÕES", rendimento: periodo(40_00, 4) },
  { alvoId: "f1", nomeAlvo: "F1", tag: "F-FIIS", rendimento: periodo(10_00, 1) },
];

const DADOS_BASE = {
  vazio: false,
  periodo: { tipo: "3M" as const, sessaoInicioId: "sessao-inicio", sessaoFimId: "sessao-fim" },
  consolidado: periodo(20_00, 2),
  reservaEmergencia: periodo(1_00, 1),
  reservaEmergenciaItens: [] as RendimentoAtivoForaDaCarteira[],
  porTag: PORTAG,
  porAlvo: PORALVO,
  foraDaCarteira: FORA_DA_CARTEIRA,
  pendentes: PENDENTES,
  foraDaCarteiraTotal: periodo(100_00, 11),
  pendentesTotal: periodo(-5_00, -1),
  carteiraAlvoTotal: periodo(35_00, 4),
  // Menos de 2 pontos = card "escolha um período mais amplo", nunca renderiza o Recharts.
  serie: [],
  periodosDisponiveis: [],
  semPeriodoAnteriorParaComparacao: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  dadosRendimentoMock.mockResolvedValue({ ok: true, data: DADOS_BASE });
});

afterEach(() => {
  cleanup();
});

async function renderPagina() {
  render(<RendimentoPage />);
  await screen.findByText("Rendimento por tag e por alvo");
}

/**
 * As abas usam `keepMounted`: painéis inativos continuam no DOM, mas ficam
 * `hidden` (fora da árvore de acessibilidade — `getByRole` não os enxerga).
 * Clicar a aba antes de consultar por papel é o comportamento real do usuário.
 */
const ABA_CARTEIRA_ALVO = "Carteira alvo";
const ABA_OUTROS = "Reserva, fora e pendentes";
function abrirAba(nome: string) {
  const aba = screen.getByRole("tab", { name: nome });
  fireEvent.mouseDown(aba);
  fireEvent.click(aba);
  expect(aba.getAttribute("aria-selected")).toBe("true");
}

describe("RendimentoPage — seção 'por tag e por alvo'", () => {
  it("por padrão carrega tudo expandido: os alvos de cada tag já estão visíveis sem clicar em nada", async () => {
    await renderPagina();

    expect(screen.getByText("Ação 1")).toBeTruthy();
    expect(screen.getByText("Alvo sem tag")).toBeTruthy();
  });

  it("clicar na linha de uma tag recolhe só aquela tag (aria-expanded muda, alvo some) — as outras continuam expandidas", async () => {
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    const botaoTagAcoes = screen.getByRole("button", { name: /A-AÇÕES/i });
    expect(botaoTagAcoes.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(botaoTagAcoes);

    expect(botaoTagAcoes.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Ação 1")).toBeNull();
    // O grupo "Sem tag" não é afetado pelo recolhimento de A-AÇÕES.
    expect(screen.getByText("Alvo sem tag")).toBeTruthy();

    // Clicar de novo expande de volta.
    fireEvent.click(botaoTagAcoes);
    expect(botaoTagAcoes.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Ação 1")).toBeTruthy();
  });

  it("'Recolher tudo' recolhe todos os grupos (tags + 'Sem tag') e vira 'Expandir tudo'; clicar de novo expande tudo", async () => {
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    const botaoRecolherTudo = screen.getByRole("button", { name: "Recolher tudo" });
    fireEvent.click(botaoRecolherTudo);

    expect(screen.queryByText("Ação 1")).toBeNull();
    expect(screen.queryByText("Alvo sem tag")).toBeNull();
    expect(
      screen.getByRole("button", { name: /A-AÇÕES/i }).getAttribute("aria-expanded"),
    ).toBe("false");

    const botaoExpandirTudo = screen.getByRole("button", { name: "Expandir tudo" });
    fireEvent.click(botaoExpandirTudo);

    expect(screen.getByText("Ação 1")).toBeTruthy();
    expect(screen.getByText("Alvo sem tag")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recolher tudo" })).toBeTruthy();
  });
});

describe("RendimentoPage — 'Ativos fora da carteira alvo' e 'Pendentes de vínculo' (isolamento e ordenação)", () => {
  it("os dois buckets aparecem em tabelas SEPARADAS, cada um só com seus próprios itens — nunca somados nem misturados", async () => {
    await renderPagina();

    const tabelaForaDaCarteira = within(screen.getByText("FORA-MAIOR").closest("table")!);
    expect(tabelaForaDaCarteira.getByText("FORA-MENOR")).toBeTruthy();
    expect(tabelaForaDaCarteira.queryByText("PEND-1")).toBeNull();

    const tabelaPendentes = within(screen.getByText("PEND-1").closest("table")!);
    expect(tabelaPendentes.queryByText("FORA-MAIOR")).toBeNull();
    expect(tabelaPendentes.queryByText("FORA-MENOR")).toBeNull();
  });

  it("ordem inicial de 'Ativos fora da carteira alvo' é por rendimento em R$ decrescente (maior ganho primeiro)", async () => {
    await renderPagina();
    abrirAba(ABA_OUTROS);

    const tabela = screen.getByText("FORA-MAIOR").closest("table")!;
    const linhas = within(tabela).getAllByRole("row").slice(1); // pula o cabeçalho
    expect(within(linhas[0]).getByText("FORA-MAIOR")).toBeTruthy();
    expect(within(linhas[1]).getByText("FORA-MENOR")).toBeTruthy();
  });

  it("cabeçalho 'Rendimento no período' tem ajuda com a nota sobre ativos comprados/vendidos no meio do período", async () => {
    await renderPagina();
    abrirAba(ABA_OUTROS);

    const tabela = screen.getByText("FORA-MAIOR").closest("table")!;
    fireEvent.click(within(tabela).getByRole("button", { name: "Ajuda sobre Rendimento no período" }));
    expect(within(tabela).getByRole("tooltip").textContent).toContain(
      "Ativos comprados ou vendidos no meio ficam de fora",
    );
  });

  it("clicar no cabeçalho 'Rendimento no período' inverte a ordem (ascendente: menor ganho primeiro)", async () => {
    await renderPagina();
    abrirAba(ABA_OUTROS);

    const tabela = screen.getByText("FORA-MAIOR").closest("table")!;
    const cabecalho = within(tabela).getByText("Rendimento no período");
    fireEvent.click(cabecalho);

    const linhasAsc = within(tabela).getAllByRole("row").slice(1);
    expect(within(linhasAsc[0]).getByText("FORA-MENOR")).toBeTruthy();
    expect(within(linhasAsc[1]).getByText("FORA-MAIOR")).toBeTruthy();

    // Segundo clique na mesma coluna volta a descendente (maior ganho primeiro).
    fireEvent.click(cabecalho);
    const linhasDesc = within(tabela).getAllByRole("row").slice(1);
    expect(within(linhasDesc[0]).getByText("FORA-MAIOR")).toBeTruthy();
  });
});

describe("RendimentoPage — 'Reserva de emergência' (tabela sempre visível, mesmo padrão das demais seções)", () => {
  it("com itens: a tabela já aparece sem precisar clicar em nada", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, reservaEmergenciaItens: RESERVA_ITENS },
    });
    await renderPagina();

    expect(screen.getByText("RESERVA-CDB")).toBeTruthy();
    expect(screen.getByText("RESERVA-TESOURO")).toBeTruthy();
  });

  it("sem itens (reservaEmergenciaItens: []): mostra mensagem de vazio sem quebrar", async () => {
    // DADOS_BASE já tem reservaEmergenciaItens: [] — cobre o caso default.
    await renderPagina();

    expect(screen.getByText("Nenhum ativo marcado como reserva de emergência.")).toBeTruthy();
  });
});

describe("RendimentoPage — ordenação da tabela de tags reordena os alvos aninhados junto", () => {
  async function renderComDadosDeOrdenacao() {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, porTag: PORTAG_ORDENACAO, porAlvo: PORALVO_ORDENACAO },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");
    abrirAba(ABA_CARTEIRA_ALVO);
  }

  function tabelaDeTags(): HTMLElement {
    // A tabela de tags é a única com a coluna "Tag / alvo" — as outras
    // tabelas planas ("fora da carteira"/"pendentes") usam "Ativo".
    return screen.getByText("Tag / alvo").closest("table")!;
  }

  function linhasDaTabelaTags() {
    return within(tabelaDeTags()).getAllByRole("row");
  }

  it("por padrão (nenhuma coluna clicada): tags na ordem recebida, mas os alvos dentro de cada tag já vêm ordenados por rendimento em R$ decrescente", async () => {
    await renderComDadosDeOrdenacao();

    const linhas = linhasDaTabelaTags().slice(1); // pula cabeçalho
    const textos = linhas.map((l) => l.textContent ?? "");

    const idxTagAcoes = textos.findIndex((t) => t.includes("A-AÇÕES"));
    const idxTagFiis = textos.findIndex((t) => t.includes("F-FIIS"));
    const idxA1 = textos.findIndex((t) => t.includes("A1"));
    const idxA2 = textos.findIndex((t) => t.includes("A2"));

    // Ordem de serviço preservada no nível de tag (nenhuma coluna ativa ainda).
    expect(idxTagAcoes).toBeLessThan(idxTagFiis);
    // Dentro de A-AÇÕES, os alvos já vêm por rendimento decrescente por
    // padrão (A2 = R$ 40 antes de A1 = R$ 5), independente do estado de
    // ordenação da tabela pai.
    expect(idxA2).toBeLessThan(idxA1);
  });

  it("clicar em 'Rendimento no período' reordena as tags E os alvos dentro do grupo expandido pelo mesmo critério (ascendente); clicar de novo volta a descendente", async () => {
    await renderComDadosDeOrdenacao();

    const cabecalho = within(tabelaDeTags()).getByText("Rendimento no período");
    fireEvent.click(cabecalho);

    let textos = linhasDaTabelaTags()
      .slice(1)
      .map((l) => l.textContent ?? "");
    let idxTagAcoes = textos.findIndex((t) => t.includes("A-AÇÕES"));
    let idxTagFiis = textos.findIndex((t) => t.includes("F-FIIS"));
    let idxA1 = textos.findIndex((t) => t.includes("A1"));
    let idxA2 = textos.findIndex((t) => t.includes("A2"));

    // Ascendente: F-FIIS (R$ 10) antes de A-AÇÕES (R$ 50) no nível de tag;
    // dentro de A-AÇÕES, A1 (R$ 5) antes de A2 (R$ 40) — MESMO critério e
    // MESMA direção aplicados aos dois níveis.
    expect(idxTagFiis).toBeLessThan(idxTagAcoes);
    expect(idxA1).toBeLessThan(idxA2);

    // Segundo clique: volta a descendente nos dois níveis.
    fireEvent.click(cabecalho);

    textos = linhasDaTabelaTags()
      .slice(1)
      .map((l) => l.textContent ?? "");
    idxTagAcoes = textos.findIndex((t) => t.includes("A-AÇÕES"));
    idxTagFiis = textos.findIndex((t) => t.includes("F-FIIS"));
    idxA1 = textos.findIndex((t) => t.includes("A1"));
    idxA2 = textos.findIndex((t) => t.includes("A2"));

    expect(idxTagAcoes).toBeLessThan(idxTagFiis);
    expect(idxA2).toBeLessThan(idxA1);
  });

});

/**
 * `BarraResumoBucket` (faixa de resumo full-width dentro do `CardContent`,
 * entre a descrição e a tabela/conteúdo seguinte) do card cujo título é o
 * informado — usada por TODOS os cards de resumo da tela, incluindo o
 * consolidado do topo (que não tem mais nada no `CardAction`, mesmo padrão
 * dos outros 4 buckets).
 */
function barraResumoDaSecao(titulo: string): HTMLElement {
  const card = screen.getByText(titulo).closest('[data-slot="card"]');
  if (!card) throw new Error(`Card da seção "${titulo}" não encontrado`);
  const barra = (card as HTMLElement).querySelector('[data-slot="barra-resumo-bucket"]');
  if (!barra) throw new Error(`BarraResumoBucket da seção "${titulo}" não encontrado`);
  return barra as HTMLElement;
}

describe("RendimentoPage — BarraResumoBucket de cada seção usa o campo agregado certo (não confunde bucket)", () => {
  // DADOS_BASE já usa um valor DISTINTO por bucket de propósito (1_00,
  // 35_00, 100_00, -5_00) — só assim um teste pega, por exemplo, o cabeçalho
  // de "fora da carteira" mostrando por engano `pendentesTotal`. Cada
  // cabeçalho agora tem DOIS selos ("Rendimento total" + "No período"), e
  // `periodo()` iguala `pontoFim.rendimentoCentavos` ao valor do período —
  // por isso o valor pode aparecer duas vezes no mesmo `CardAction`
  // (`getAllByText` em vez de `getByText`).
  it("'Reserva de emergência' mostra o total de dados.reservaEmergencia (R$ 1,00)", async () => {
    await renderPagina();
    const barra = barraResumoDaSecao("Reserva de emergência");
    expect(within(barra).getAllByText("R$ 1,00").length).toBeGreaterThan(0);
  });

  it("'Rendimento por tag e por alvo' mostra o total de dados.carteiraAlvoTotal (R$ 35,00)", async () => {
    await renderPagina();
    const barra = barraResumoDaSecao("Rendimento por tag e por alvo");
    expect(within(barra).getAllByText("R$ 35,00").length).toBeGreaterThan(0);
  });

  it("'Ativos fora da carteira alvo' mostra o total de dados.foraDaCarteiraTotal (R$ 100,00)", async () => {
    await renderPagina();
    const barra = barraResumoDaSecao("Ativos fora da carteira alvo");
    expect(within(barra).getAllByText("R$ 100,00").length).toBeGreaterThan(0);
  });

  it("'Pendentes de vínculo' mostra o total de dados.pendentesTotal (-R$ 5,00)", async () => {
    await renderPagina();
    const barra = barraResumoDaSecao("Pendentes de vínculo");
    expect(within(barra).getAllByText("-R$ 5,00").length).toBeGreaterThan(0);
  });
});

describe("RendimentoPage — KPIs da 'Visão geral' (substituem o card 'Rendimento do patrimônio total')", () => {
  // Rendimento acumulado (pontoFim) DIFERENTE do rendimento do período —
  // os dois KPIs não podem coincidir por acaso.
  function consolidadoDistinto(): RendimentoPeriodo {
    const c = periodoComValores({
      rendimentoCentavos: 20_00,
      rendimentoPct: 2,
      valorInvestidoCentavos: 1_000_00,
      valorAtualCentavos: 12_345_67,
    });
    c.pontoFim.rendimentoCentavos = 999_00;
    c.pontoFim.rendimentoPct = 99;
    return c;
  }

  function kpi(titulo: string): HTMLElement {
    const el = Array.from(document.querySelectorAll('[data-slot="kpi"]')).find((k) =>
      (k.textContent ?? "").toUpperCase().startsWith(titulo.toUpperCase()),
    );
    if (!el) throw new Error(`KPI "${titulo}" não encontrado`);
    return el as HTMLElement;
  }

  async function renderComConsolidado(extra: Record<string, unknown> = {}) {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, consolidado: consolidadoDistinto(), ...extra },
    });
    await renderPagina();
  }

  it("mostra os 4 KPIs com patrimônio atual, valor investido, rendimento acumulado (pontoFim) e rendimento no período — valores distintos", async () => {
    await renderComConsolidado();

    expect(within(kpi("Patrimônio atual")).getByText("R$ 12.345,67")).toBeTruthy();
    expect(within(kpi("Valor investido")).getByText("R$ 1.000,00")).toBeTruthy();
    const acumulado = kpi("Rendimento acumulado");
    expect(within(acumulado).getByText("R$ 999,00")).toBeTruthy();
    expect(within(acumulado).getByText(/99,00%/)).toBeTruthy();
    const noPeriodo = kpi("Rendimento no período");
    expect(within(noPeriodo).getByText("R$ 20,00")).toBeTruthy();
    expect(within(noPeriodo).getByText(/2,00%/)).toBeTruthy();
  });

  it("valorInvestidoCentavos null no consolidado: KPI 'Valor investido' mostra 'sem histórico' (nunca R$ 0,00)", async () => {
    const c = consolidadoDistinto();
    c.pontoFim.valorInvestidoCentavos = null;
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, consolidado: c } });
    await renderPagina();

    const k = kpi("Valor investido");
    expect(within(k).getByText("sem histórico")).toBeTruthy();
    expect(within(k).queryByText("R$ 0,00")).toBeNull();
  });

  it("rendimento null (acumulado e período): ambos os KPIs mostram 'sem histórico', nunca 0", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, consolidado: periodo(null, null) } });
    await renderPagina();

    for (const titulo of ["Rendimento acumulado", "Rendimento no período"]) {
      expect(within(kpi(titulo)).getByText("sem histórico")).toBeTruthy();
      expect(within(kpi(titulo)).queryByText("R$ 0,00")).toBeNull();
    }
  });

  it("subtítulos usam o mês curto das sessões resolvidas (jul/26 → set/26) quando periodosDisponiveis as contém", async () => {
    await renderComConsolidado({
      periodosDisponiveis: [
        { sessaoImportId: "sessao-inicio", mesReferencia: "2026-07" },
        { sessaoImportId: "sessao-fim", mesReferencia: "2026-09" },
      ],
    });

    expect(within(kpi("Patrimônio atual")).getByText("em set/26")).toBeTruthy();
    expect(within(kpi("Rendimento acumulado")).getByText("até set/26")).toBeTruthy();
    expect(within(kpi("Rendimento no período")).getByText("jul/26 → set/26")).toBeTruthy();
  });

  it("semPeriodoAnteriorParaComparacao: true mostra a nota explicativa; false não a mostra", async () => {
    await renderComConsolidado({ semPeriodoAnteriorParaComparacao: true });
    expect(screen.getByText(/ainda não há período anterior para comparação/)).toBeTruthy();
    cleanup();

    await renderComConsolidado({ semPeriodoAnteriorParaComparacao: false });
    expect(screen.queryByText(/ainda não há período anterior para comparação/)).toBeNull();
  });

  it("o antigo card 'Rendimento do patrimônio total' não existe mais", async () => {
    await renderPagina();
    expect(screen.queryByText("Rendimento do patrimônio total")).toBeNull();
  });
});

describe("RendimentoPage — colunas 'Valor investido'/'Valor atual'", () => {
  const ITEM_COM_HISTORICO: RendimentoAtivoForaDaCarteira = {
    chaveExport: "VAL-COM-HISTORICO",
    rendimento: periodoComValores({
      rendimentoCentavos: 10_000_00,
      rendimentoPct: 20,
      valorInvestidoCentavos: 50_000_00,
      valorAtualCentavos: 60_000_00,
    }),
  };

  const ITEM_SEM_HISTORICO: RendimentoAtivoForaDaCarteira = {
    chaveExport: "VAL-SEM-HISTORICO",
    rendimento: periodoComValores({
      rendimentoCentavos: 1_00,
      rendimentoPct: 1,
      valorInvestidoCentavos: null,
      valorAtualCentavos: 123_45,
    }),
  };

  async function renderComItensDeValor() {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, foraDaCarteira: [ITEM_COM_HISTORICO, ITEM_SEM_HISTORICO] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");
  }

  it("mostra 'Valor investido' e 'Valor atual' com os valores certos de pontoInicio/pontoFim", async () => {
    await renderComItensDeValor();

    const linha = screen.getByText("VAL-COM-HISTORICO").closest("tr")!;
    expect(within(linha).getByText("R$ 50.000,00")).toBeTruthy();
    expect(within(linha).getByText("R$ 60.000,00")).toBeTruthy();
  });

  it("valorInvestidoCentavos: null mostra 'sem histórico' na coluna 'Valor investido' em vez de um número", async () => {
    await renderComItensDeValor();

    const linha = screen.getByText("VAL-SEM-HISTORICO").closest("tr")!;
    expect(within(linha).getByText("sem histórico")).toBeTruthy();
    // A coluna "Valor atual" continua mostrando o número normalmente — só
    // "Valor investido" fica nulo neste fixture.
    expect(within(linha).getByText("R$ 123,45")).toBeTruthy();
  });
});

describe("RendimentoPage — coluna 'Rendimento total' (pontoFim.rendimentoCentavos, acumulado, independente do período)", () => {
  // Rendimento total (acumulado, pontoFim.rendimentoCentavos) DIFERENTE do
  // rendimento no período (delta pontoInicio -> pontoFim) — cenário real que
  // motivou a mudança: um ativo já tinha ganho acumulado antes do início do
  // período selecionado, então os dois números não podem ser iguais.
  const ITEM_TOTAL_DIFERENTE_DO_PERIODO: RendimentoAtivoForaDaCarteira = {
    chaveExport: "TOTAL-DIFERENTE",
    rendimento: periodoComValores({
      rendimentoCentavos: 20_00, // rendimento NO PERÍODO (delta início->fim)
      rendimentoPct: 2,
      valorInvestidoCentavos: 100_00,
      valorAtualCentavos: 150_00,
    }),
  };
  // `periodoComValores` sempre iguala `pontoFim.rendimentoCentavos` ao
  // rendimento do período recebido — sobrescrevemos aqui para simular o
  // caso real (rendimento acumulado maior que o delta do período).
  ITEM_TOTAL_DIFERENTE_DO_PERIODO.rendimento.pontoFim.rendimentoCentavos = 999_00;

  const ITEM_TOTAL_NULO: RendimentoAtivoForaDaCarteira = {
    chaveExport: "TOTAL-NULO",
    rendimento: periodoComValores({
      rendimentoCentavos: 5_00,
      rendimentoPct: 1,
      valorInvestidoCentavos: 10_00,
      valorAtualCentavos: 15_00,
    }),
  };
  ITEM_TOTAL_NULO.rendimento.pontoFim.rendimentoCentavos = null;

  it("tabela reutilizada (fora da carteira/pendentes/reserva de emergência): 'Rendimento total' mostra pontoFim.rendimentoCentavos, diferente de 'Rendimento no período'", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, foraDaCarteira: [ITEM_TOTAL_DIFERENTE_DO_PERIODO] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linha = screen.getByText("TOTAL-DIFERENTE").closest("tr")!;
    // Rendimento total (acumulado) = R$ 999,00.
    expect(within(linha).getByText("R$ 999,00")).toBeTruthy();
    // Rendimento no período (delta) = R$ 20,00 — número diferente, mesma linha.
    expect(within(linha).getByText("R$ 20,00")).toBeTruthy();
  });

  it("tabela reutilizada: pontoFim.rendimentoCentavos null mostra 'sem histórico' na coluna 'Rendimento total', mesmo com 'Rendimento no período' preenchido", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, foraDaCarteira: [ITEM_TOTAL_NULO] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linha = screen.getByText("TOTAL-NULO").closest("tr")!;
    expect(within(linha).getByText("sem histórico")).toBeTruthy();
    // "Rendimento no período" continua mostrando o número normalmente.
    expect(within(linha).getByText("R$ 5,00")).toBeTruthy();
  });

  it("tabela 'por tag e por alvo': linha de tag mostra 'Rendimento total' (pontoFim.rendimentoCentavos) diferente de 'Rendimento no período', e a coluna aparece mesmo sem interação (sempre visível)", async () => {
    const PORTAG_TOTAL: RendimentoPorTag[] = [
      { tag: "A-AÇÕES", rendimento: periodoComValores({
        rendimentoCentavos: 30_00,
        rendimentoPct: 3,
        valorInvestidoCentavos: 100_00,
        valorAtualCentavos: 130_00,
      }) },
    ];
    PORTAG_TOTAL[0].rendimento.pontoFim.rendimentoCentavos = 777_00;

    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, porTag: PORTAG_TOTAL, porAlvo: [] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    abrirAba(ABA_CARTEIRA_ALVO);
    const linhaTag = screen.getByRole("button", { name: /A-AÇÕES/i }).closest("tr")!;
    expect(within(linhaTag).getByText("R$ 777,00")).toBeTruthy();
    expect(within(linhaTag).getByText("R$ 30,00")).toBeTruthy();
  });

  it("tabela 'por tag e por alvo': sub-linha de alvo mostra 'Rendimento total' (pontoFim.rendimentoCentavos) do alvo, independente do período selecionado", async () => {
    const PORALVO_TOTAL: RendimentoPorAlvo[] = [
      {
        alvoId: "alvo-total",
        nomeAlvo: "Alvo Total",
        tag: "A-AÇÕES",
        rendimento: periodoComValores({
          rendimentoCentavos: 15_00,
          rendimentoPct: 1,
          valorInvestidoCentavos: 500_00,
          valorAtualCentavos: 515_00,
        }),
      },
    ];
    PORALVO_TOTAL[0].rendimento.pontoFim.rendimentoCentavos = 300_00;

    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: {
        ...DADOS_BASE,
        porTag: [{ tag: "A-AÇÕES", rendimento: periodo(50_00, 5) }],
        porAlvo: PORALVO_TOTAL,
      },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linhaAlvo = screen.getByText("Alvo Total").closest("tr")!;
    expect(within(linhaAlvo).getByText("R$ 300,00")).toBeTruthy();
    expect(within(linhaAlvo).getByText("R$ 15,00")).toBeTruthy();
  });

  it("linha de alvo com ativo novo só na sessão fim: mostra valor atual/investido/rendimento total reais E 'sem histórico' no rendimento do período", async () => {
    const alvoNovo: RendimentoPorAlvo = {
      alvoId: "alvo-novo",
      nomeAlvo: "Alvo Novo",
      tag: "A-AÇÕES",
      rendimento: periodoComValores({
        rendimentoCentavos: null, // período: sem chave nas duas pontas
        rendimentoPct: null,
        valorInvestidoCentavos: 400_00,
        valorAtualCentavos: 432_00,
      }),
    };
    alvoNovo.rendimento.pontoFim.rendimentoCentavos = 32_00; // acumulado real
    alvoNovo.rendimento.pontoFim.rendimentoPct = 8;

    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, porTag: [{ tag: "A-AÇÕES", rendimento: periodo(50_00, 5) }], porAlvo: [alvoNovo] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linha = screen.getByText("Alvo Novo").closest("tr")!;
    expect(within(linha).getByText("R$ 432,00")).toBeTruthy(); // valor atual
    expect(within(linha).getByText("R$ 400,00")).toBeTruthy(); // valor investido
    expect(within(linha).getByText("R$ 32,00")).toBeTruthy(); // rendimento total
    expect(within(linha).getAllByText("sem histórico")).toHaveLength(1); // só o período
    expect(within(linha).queryByText("R$ 0,00")).toBeNull();
  });
});

describe("RendimentoPage — 'Reserva de emergência' não tem mais o toggle 'Ver ativos' (substituído pela tabela sempre visível)", () => {
  it("não existe nenhum botão 'Ver ativos' na tela, mesmo com itens na reserva", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, reservaEmergenciaItens: RESERVA_ITENS },
    });
    await renderPagina();

    expect(screen.queryByRole("button", { name: /ver ativos/i })).toBeNull();
  });
});

describe("RendimentoPage — BarraResumoBucket: colapso da mensagem 'sem histórico suficiente' quando os DOIS grupos são null", () => {
  it("bucket totalmente vazio (Pendentes de vínculo com totalCentavos E periodoCentavos null): a mensagem aparece exatamente UMA vez na barra, não duas", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, pendentesTotal: periodo(null, null) },
    });
    await renderPagina();

    const barra = barraResumoDaSecao("Pendentes de vínculo");
    expect(within(barra).getAllByText("sem histórico suficiente")).toHaveLength(1);
    // Os rótulos individuais de cada grupo não aparecem — a mensagem colapsada os substitui.
    expect(within(barra).queryByText(/rendimento total/i)).toBeNull();
    expect(within(barra).queryByText(/no período selecionado/i)).toBeNull();
  });

  it("apenas um dos dois é null (periodoCentavos null, totalCentavos preenchido): cada grupo mantém comportamento individual — sem a mensagem colapsada, só o grupo 'No período selecionado' mostra 'sem histórico'", async () => {
    const totalMisto = periodo(50_00, 5);
    totalMisto.rendimentoCentavos = null;
    totalMisto.rendimentoPct = null;
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, pendentesTotal: totalMisto },
    });
    await renderPagina();

    const barra = barraResumoDaSecao("Pendentes de vínculo");
    // Grupo "Rendimento total" (pontoFim) preenchido normalmente.
    expect(within(barra).getByText(/ — rendimento total$/)).toBeTruthy();
    expect(within(barra).getByText("R$ 50,00")).toBeTruthy();
    // Grupo "No período selecionado" individualmente mostra sua própria nota — sem duplicar/colapsar a barra inteira.
    expect(within(barra).getByText(/ — no período selecionado$/)).toBeTruthy();
    expect(within(barra).getByText("sem histórico")).toBeTruthy();
    expect(within(barra).queryByText("sem histórico suficiente")).toBeNull();
  });

  it("cenário normal (nenhum dos dois é null): os dois grupos aparecem com seus próprios valores, sem a mensagem 'sem histórico suficiente'", async () => {
    await renderPagina();

    const barra = barraResumoDaSecao("Pendentes de vínculo");
    expect(within(barra).queryByText("sem histórico suficiente")).toBeNull();
    expect(within(barra).getByText(/ — rendimento total$/)).toBeTruthy();
    expect(within(barra).getByText(/ — no período selecionado$/)).toBeTruthy();
    // DADOS_BASE.pendentesTotal = periodo(-5_00, -1) — mesmo valor usado nos dois grupos (pontoFim == período).
    expect(within(barra).getAllByText("-R$ 5,00").length).toBeGreaterThan(0);
  });
});

describe("RendimentoPage — coluna 'Rendimento total': percentual (pontoFim.rendimentoPct) exibido ao lado do valor, independente do percentual do período", () => {
  // pontoFim.rendimentoPct (45%) DIFERENTE de rendimentoPct do período (2%) —
  // só assim o teste comprova que os dois badges de percentual são
  // independentes (mesmo padrão de "cenário real" já usado para os centavos).
  function itemComPctDiferente(chaveExport: string): RendimentoAtivoForaDaCarteira {
    const rendimento = periodoComValores({
      rendimentoCentavos: 20_00,
      rendimentoPct: 2,
      valorInvestidoCentavos: 100_00,
      valorAtualCentavos: 150_00,
    });
    rendimento.pontoFim.rendimentoCentavos = 999_00;
    rendimento.pontoFim.rendimentoPct = 45;
    return { chaveExport, rendimento };
  }

  it("tabela reutilizada (fora da carteira/pendentes/reserva de emergência): 'Rendimento total' mostra o percentual de pontoFim (45,00%), diferente do percentual de 'Rendimento no período' (2,00%)", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, foraDaCarteira: [itemComPctDiferente("PCT-DIFERENTE")] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linha = screen.getByText("PCT-DIFERENTE").closest("tr")!;
    expect(within(linha).getByText("R$ 999,00")).toBeTruthy();
    expect(within(linha).getByText("45,00%")).toBeTruthy();
    expect(within(linha).getByText("R$ 20,00")).toBeTruthy();
    expect(within(linha).getByText("2,00%")).toBeTruthy();
  });

  it("tabela 'por tag e por alvo': linha de tag mostra o percentual de 'Rendimento total' (pontoFim.rendimentoPct) ao lado do valor, diferente do percentual de 'Rendimento no período'", async () => {
    const rendimentoTag = periodoComValores({
      rendimentoCentavos: 20_00,
      rendimentoPct: 2,
      valorInvestidoCentavos: 100_00,
      valorAtualCentavos: 150_00,
    });
    rendimentoTag.pontoFim.rendimentoCentavos = 999_00;
    rendimentoTag.pontoFim.rendimentoPct = 45;

    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, porTag: [{ tag: "A-AÇÕES", rendimento: rendimentoTag }], porAlvo: [] },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    abrirAba(ABA_CARTEIRA_ALVO);
    const linhaTag = screen.getByRole("button", { name: /A-AÇÕES/i }).closest("tr")!;
    expect(within(linhaTag).getByText("R$ 999,00")).toBeTruthy();
    expect(within(linhaTag).getByText("45,00%")).toBeTruthy();
    expect(within(linhaTag).getByText("R$ 20,00")).toBeTruthy();
    expect(within(linhaTag).getByText("2,00%")).toBeTruthy();
  });

  it("tabela 'por tag e por alvo': sub-linha de alvo mostra o percentual de 'Rendimento total' (pontoFim.rendimentoPct) do alvo, independente do percentual do período selecionado", async () => {
    const rendimentoAlvo = periodoComValores({
      rendimentoCentavos: 20_00,
      rendimentoPct: 2,
      valorInvestidoCentavos: 100_00,
      valorAtualCentavos: 150_00,
    });
    rendimentoAlvo.pontoFim.rendimentoCentavos = 999_00;
    rendimentoAlvo.pontoFim.rendimentoPct = 45;

    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: {
        ...DADOS_BASE,
        porTag: [{ tag: "A-AÇÕES", rendimento: periodo(50_00, 5) }],
        porAlvo: [{ alvoId: "alvo-pct", nomeAlvo: "Alvo Pct", tag: "A-AÇÕES", rendimento: rendimentoAlvo }],
      },
    });
    render(<RendimentoPage />);
    await screen.findByText("Rendimento por tag e por alvo");

    const linhaAlvo = screen.getByText("Alvo Pct").closest("tr")!;
    expect(within(linhaAlvo).getByText("R$ 999,00")).toBeTruthy();
    expect(within(linhaAlvo).getByText("45,00%")).toBeTruthy();
    expect(within(linhaAlvo).getByText("R$ 20,00")).toBeTruthy();
    expect(within(linhaAlvo).getByText("2,00%")).toBeTruthy();
  });
});

describe("RendimentoPage — rótulos de resumo (label acima do valor R$+%): mesma BarraResumoBucket nos 4 buckets", () => {
  // DADOS_BASE já traz `semPeriodoAnteriorParaComparacao: false`. Todos os 5
  // cards de resumo da tela (consolidado + os 4 buckets) usam a MESMA
  // `BarraResumoBucket` dentro do `CardContent` — nenhum tem nada no
  // `CardAction`.
  it("nenhum dos 3 cards de bucket com tabela tem nada no CardAction — os selos vivem todos na BarraResumoBucket", async () => {
    await renderPagina();

    for (const titulo of ["Reserva de emergência", "Ativos fora da carteira alvo", "Pendentes de vínculo"]) {
      const card = screen.getByText(titulo).closest('[data-slot="card"]') as HTMLElement;
      expect(card.querySelector('[data-slot="card-action"]')).toBeNull();
    }
  });

  it("a BarraResumoBucket dos 4 buckets mostra os dois rótulos 'Rendimento total' e 'No período selecionado'", async () => {
    await renderPagina();

    for (const titulo of [
      "Reserva de emergência",
      "Rendimento por tag e por alvo",
      "Ativos fora da carteira alvo",
      "Pendentes de vínculo",
    ]) {
      const barra = barraResumoDaSecao(titulo);
      expect(within(barra).getByText(/ — rendimento total$/)).toBeTruthy();
      expect(within(barra).getByText(/ — no período selecionado$/)).toBeTruthy();
    }
  });
});

describe("RendimentoPage — larguras de coluna consistentes entre 'por tag e por alvo' (LinhaGrupoTag) e as tabelas reutilizadas (TabelaRendimentoPorAtivo)", () => {
  // A primeira coluna de `LinhaGrupoTag` ("Tag / alvo") carrega um ícone de
  // expandir + rótulo/bolinha de cor que a coluna "Ativo" das tabelas planas
  // não tem — sem uma largura fixa e IDÊNTICA nas duas tabelas, essa
  // decoração extra empurraria as colunas numéricas mais para a direita só
  // na tabela de tags, desalinhando "Valor investido"/"Valor atual"/
  // "Rendimento total"/"Rendimento no período" entre os cards da página.
  // Este teste não valida pixels — só que a MESMA classe utilitária de
  // largura (`className` do `TableHead`) é aplicada nos dois lugares, o que
  // já garante a largura computada idêntica (Tailwind = mesma classe = mesmo
  // CSS).
  it("cabeçalhos das colunas numéricas têm a MESMA className na tabela de tags e na tabela reutilizada (Pendentes de vínculo)", async () => {
    await renderPagina();

    const tabelaTags = screen.getByText("Tag / alvo").closest("table")!;
    const tabelaPendentes = screen.getByText("PEND-1").closest("table")!;

    // `SortableTableHead` (rótulo/"Rendimento no período") envolve o texto
    // num `<button>` interno — sempre subimos até o `<th>` real para pegar a
    // className de largura, nunca a do texto/botão clicável.
    const colunasTags = {
      rotulo: within(tabelaTags).getByText("Tag / alvo").closest("th")!,
      valorInvestido: within(tabelaTags).getByText("Valor investido").closest("th")!,
      valorAtual: within(tabelaTags).getByText("Valor atual").closest("th")!,
      rendimentoTotal: within(tabelaTags).getByText("Rendimento total").closest("th")!,
      rendimentoPeriodo: within(tabelaTags).getByText("Rendimento no período").closest("th")!,
    };
    const colunasPendentes = {
      rotulo: within(tabelaPendentes).getByText("Ativo").closest("th")!,
      valorInvestido: within(tabelaPendentes).getByText("Valor investido").closest("th")!,
      valorAtual: within(tabelaPendentes).getByText("Valor atual").closest("th")!,
      rendimentoTotal: within(tabelaPendentes).getByText("Rendimento total").closest("th")!,
      rendimentoPeriodo: within(tabelaPendentes).getByText("Rendimento no período").closest("th")!,
    };

    for (const chave of Object.keys(colunasTags) as Array<keyof typeof colunasTags>) {
      expect(colunasPendentes[chave].className).toBe(colunasTags[chave].className);
    }
  });

  it("a sub-linha de alvo (indentada, dentro de uma tag expandida) usa a MESMA className de largura da primeira coluna que a linha de tag e a coluna 'Ativo' das tabelas reutilizadas", async () => {
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    const tabelaTags = screen.getByText("Tag / alvo").closest("table")!;
    const linhaTag = within(tabelaTags).getByRole("button", { name: /A-AÇÕES/i }).closest("td")!;
    // Sub-linha de alvo: célula de rótulo (texto puro, sem botão) do primeiro alvo visível.
    const linhaAlvo = screen.getByText("Ação 1").closest("td")!;

    const tabelaPendentes = screen.getByText("PEND-1").closest("table")!;
    const colunaAtivo = within(tabelaPendentes).getByText("Ativo").closest("th")!;

    // Todas as três compartilham a mesma classe base de largura
    // (`COL_ROTULO` = "w-64 min-w-48"; o mínimo menor para telas estreitas é
    // mudança intencional do redesenho). Cada uma pode ter classes extras
    // próprias (padding, indentação), então checamos as de largura.
    for (const celula of [linhaTag, linhaAlvo, colunaAtivo]) {
      expect(celula.className).toContain("w-64");
      expect(celula.className).toContain("min-w-48");
    }
  });
});

const SESSOES = [
  { sessaoImportId: "s1", mesReferencia: "2026-05" },
  { sessaoImportId: "s2", mesReferencia: "2026-06" },
  { sessaoImportId: "s3", mesReferencia: "2026-07" },
];

function dadosComSessoes(extra: Record<string, unknown> = {}) {
  return {
    ...DADOS_BASE,
    periodo: { tipo: "3M" as const, sessaoInicioId: "s1", sessaoFimId: "s3" },
    periodosDisponiveis: SESSOES,
    serie: [{}, {}, {}],
    ...extra,
  };
}

describe("RendimentoPage — barra de período: intervalo resolvido", () => {
  it("mostra 'mai/26 → jul/26 · 3 sessões' a partir de periodo + periodosDisponiveis + serie", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();

    const seletor = document.querySelector('[data-slot="seletor-periodo"]') as HTMLElement;
    expect(seletor.textContent).toContain("mai/26 → jul/26 · 3 sessões");
  });

  it("início e fim na mesma sessão: mostra só o mês (sem seta) e '1 sessão'", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: dadosComSessoes({
        periodo: { tipo: "1M", sessaoInicioId: "s3", sessaoFimId: "s3" },
        serie: [{}],
      }),
    });
    await renderPagina();

    const seletor = document.querySelector('[data-slot="seletor-periodo"]') as HTMLElement;
    expect(seletor.textContent).toContain("jul/26 · 1 sessão");
    expect(seletor.textContent).not.toContain("→");
    expect(seletor.textContent).not.toContain("1 sessões");
  });

  it("sessaoInicioId/sessaoFimId null: 'sem sessões no intervalo'", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: dadosComSessoes({ periodo: { tipo: "3M", sessaoInicioId: null, sessaoFimId: null } }),
    });
    await renderPagina();

    expect(screen.getByText("sem sessões no intervalo")).toBeTruthy();
  });

  it("clicar num preset chama dadosRendimento com o tipo e marca o botão como pressionado", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();

    expect(screen.getByRole("button", { name: "3 meses" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "6 meses" }));

    await vi.waitFor(() => expect(dadosRendimentoMock).toHaveBeenLastCalledWith({ tipo: "6M" }));
    expect(screen.getByRole("button", { name: "6 meses" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("RendimentoPage — período Personalizado", () => {
  async function abrirPersonalizado() {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();
    fireEvent.click(screen.getByRole("button", { name: "Personalizado" }));
  }

  it("Aplicar fica desabilitado até escolher início E fim; só então dispara CUSTOMIZADO", async () => {
    await abrirPersonalizado();
    const aplicar = screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement;
    expect(aplicar.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s1" } });
    expect(aplicar.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Sessão de fim"), { target: { value: "s2" } });
    expect(aplicar.disabled).toBe(false);

    fireEvent.click(aplicar);
    await vi.waitFor(() =>
      expect(dadosRendimentoMock).toHaveBeenLastCalledWith({
        tipo: "CUSTOMIZADO",
        sessaoInicioId: "s1",
        sessaoFimId: "s2",
      }),
    );
  });

  it("só escolher início/fim não dispara nenhuma busca (nunca envia CUSTOMIZADO incompleto)", async () => {
    await abrirPersonalizado();
    const chamadasAntes = dadosRendimentoMock.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s1" } });
    expect(dadosRendimentoMock.mock.calls.length).toBe(chamadasAntes);
  });

  it("opções de fim só incluem sessões >= início escolhido", async () => {
    await abrirPersonalizado();
    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s2" } });

    const fim = screen.getByLabelText("Sessão de fim");
    const rotulos = Array.from(fim.querySelectorAll("option")).map((o) => o.textContent);
    expect(rotulos).toEqual(["Selecione…", "jun/26", "jul/26"]);
  });

  it("trocar o início para depois do fim já escolhido descarta o fim e desabilita Aplicar", async () => {
    await abrirPersonalizado();
    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s1" } });
    fireEvent.change(screen.getByLabelText("Sessão de fim"), { target: { value: "s2" } });
    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s3" } });

    expect((screen.getByLabelText("Sessão de fim") as HTMLSelectElement).value).toBe("");
    expect((screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("RendimentoPage — aba 'Reserva, fora e pendentes'", () => {
  it("pendentes vazio colapsa em linha única (sem tabela, sem barra de resumo) com a mensagem de vazio", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, pendentes: [], pendentesTotal: periodo(null, null) },
    });
    await renderPagina();
    abrirAba(ABA_OUTROS);

    const msg = screen.getByText("Nenhum ativo pendente de vínculo.");
    const card = msg.closest('[data-slot="card"]') as HTMLElement;
    expect(card.querySelector("table")).toBeNull();
    expect(card.querySelector('[data-slot="barra-resumo-bucket"]')).toBeNull();
    expect(within(card).getByText("Pendentes de vínculo")).toBeTruthy();
  });

  it("fora da carteira vazio: idem, linha única com a mensagem de vazio", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: { ...DADOS_BASE, foraDaCarteira: [], foraDaCarteiraTotal: periodo(null, null) },
    });
    await renderPagina();
    abrirAba(ABA_OUTROS);

    const card = screen.getByText("Nenhum ativo fora da carteira alvo.").closest('[data-slot="card"]') as HTMLElement;
    expect(card.querySelector("table")).toBeNull();
  });

  it("os painéis ficam montados (keepMounted) mas só o ativo entra na árvore de acessibilidade", async () => {
    await renderPagina();

    expect(screen.getByRole("tab", { name: "Visão geral" }).getAttribute("aria-selected")).toBe("true");
    // Painel inativo continua no DOM (achável por texto) mas fora do role-tree.
    expect(screen.getByText("PEND-1")).toBeTruthy();
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    abrirAba(ABA_OUTROS);
    expect(screen.getAllByRole("table").length).toBeGreaterThan(0);
  });

  it("estado do accordion sobrevive à troca de aba", async () => {
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);
    fireEvent.click(screen.getByRole("button", { name: /A-AÇÕES/i }));

    abrirAba(ABA_OUTROS);
    abrirAba(ABA_CARTEIRA_ALVO);
    expect(screen.getByRole("button", { name: /A-AÇÕES/i }).getAttribute("aria-expanded")).toBe("false");
  });
});

describe("RendimentoPage — carregamento ao trocar de período", () => {
  it("mantém o conteúdo anterior com aria-busy=true e sem 'Carregando…' até a nova resposta chegar", async () => {
    dadosRendimentoMock.mockResolvedValueOnce({ ok: true, data: dadosComSessoes() });
    await renderPagina();

    let resolver!: (v: unknown) => void;
    dadosRendimentoMock.mockImplementationOnce(() => new Promise((r) => (resolver = r)));
    fireEvent.click(screen.getByRole("button", { name: "6 meses" }));

    const conteudo = screen.getByText("Rendimento por tag e por alvo").closest("[aria-busy]") as HTMLElement;
    await vi.waitFor(() => expect(conteudo.getAttribute("aria-busy")).toBe("true"));
    expect(screen.getByText("Rendimento por tag e por alvo")).toBeTruthy();
    expect(screen.queryByText("Carregando rendimento…")).toBeNull();
    expect(screen.getByText(/atualizando/)).toBeTruthy();

    resolver({
      ok: true,
      data: dadosComSessoes({ periodo: { tipo: "6M", sessaoInicioId: "s2", sessaoFimId: "s3" }, serie: [{}, {}] }),
    });
    await vi.waitFor(() => expect(conteudo.getAttribute("aria-busy")).toBe("false"));
    expect(screen.queryByText(/atualizando/)).toBeNull();
    const seletor = document.querySelector('[data-slot="seletor-periodo"]') as HTMLElement;
    expect(seletor.textContent).toContain("jun/26 → jul/26 · 2 sessões");
  });

  it("primeiro carregamento (sem dados) mostra 'Carregando rendimento…'", async () => {
    dadosRendimentoMock.mockImplementation(() => new Promise(() => {}));
    render(<RendimentoPage />);
    expect(screen.getByText("Carregando rendimento…")).toBeTruthy();
  });

  it("erro do serviço mostra o card de erro com a mensagem", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: false, erro: "falha XYZ" });
    render(<RendimentoPage />);
    expect(await screen.findByText("Não foi possível carregar o rendimento")).toBeTruthy();
    expect(screen.getByText("falha XYZ")).toBeTruthy();
  });
});

describe("RendimentoPage — FR-010/FR-020 e ajuda acessível", () => {
  it("nenhuma ocorrência de 'rentabilidade' no texto renderizado (nem em aria-label/title), com todos os tooltips de ajuda abertos", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: dadosComSessoes({ reservaEmergenciaItens: RESERVA_ITENS }),
    });
    await renderPagina();
    for (const aba of [ABA_CARTEIRA_ALVO, ABA_OUTROS, "Visão geral"]) abrirAba(aba);
    for (const b of screen.getAllByRole("button", { name: /^Ajuda sobre/ })) fireEvent.click(b);

    expect(document.body.textContent?.toLowerCase()).not.toContain("rentabilidade");
    const atributos = Array.from(document.querySelectorAll("[aria-label],[title]")).map(
      (e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""}`,
    );
    expect(atributos.join(" ").toLowerCase()).not.toContain("rentabilidade");
  });

  it("valores null aparecem como 'sem histórico', nunca como R$ 0,00", async () => {
    dadosRendimentoMock.mockResolvedValue({
      ok: true,
      data: {
        ...DADOS_BASE,
        consolidado: periodo(null, null),
        porTag: [{ tag: "A-AÇÕES", rendimento: periodo(null, null) }],
        porAlvo: [],
        foraDaCarteira: [{ chaveExport: "NULO-1", rendimento: periodo(null, null) }],
      },
    });
    await renderPagina();

    expect(screen.getAllByText("sem histórico").length).toBeGreaterThan(0);
    const linha = screen.getByText("NULO-1").closest("tr")!;
    expect(within(linha).getAllByText("sem histórico").length).toBeGreaterThan(0);
  });

  it("Ajuda: botão com aria-label 'Ajuda sobre ...', aria-expanded alterna, tooltip aparece e Esc fecha", async () => {
    await renderPagina();
    const botao = screen.getByRole("button", { name: "Ajuda sobre Rendimento acumulado" });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.click(botao);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const tip = screen.getByRole("tooltip");
    expect(botao.getAttribute("aria-describedby")).toBe(tip.id);

    fireEvent.keyDown(botao, { key: "Escape" });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("gráficos expõem role='img' com aria-label descritivo (Recharts não renderiza em jsdom)", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();

    // hidden: painéis inativos (keepMounted) ficam fora da árvore de acessibilidade.
    const labels = screen.getAllByRole("img", { hidden: true }).map((e) => e.getAttribute("aria-label") ?? "");
    expect(labels.some((l) => /cada grupo/i.test(l))).toBe(true);
    expect(labels.some((l) => /cada alvo/i.test(l))).toBe(true);
  });
});

describe("RendimentoPage — ranking por alvo: 'Ver todos'", () => {
  function alvos(n: number): RendimentoPorAlvo[] {
    return Array.from({ length: n }, (_, i) => ({
      alvoId: `r${i}`,
      nomeAlvo: `R${i}`,
      tag: "A-AÇÕES",
      rendimento: periodo((i - 5) * 1_00, i - 5),
    }));
  }

  it("com mais de 10 alvos: legenda dos extremos e botão 'Ver todos (N)' que alterna para 'Ver só extremos'", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, porAlvo: alvos(12) } });
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    expect(screen.getByText(/5 maiores ganhos e 5 piores/)).toBeTruthy();
    const ver = screen.getByRole("button", { name: "Ver todos (12)" });
    expect(ver.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(ver);
    expect(screen.getByRole("button", { name: "Ver só extremos" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/5 maiores ganhos e 5 piores/)).toBeNull();
  });

  it("com até 10 alvos: não há botão 'Ver todos'", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, porAlvo: alvos(10) } });
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    expect(screen.queryByRole("button", { name: /Ver todos/ })).toBeNull();
  });
});

describe("RendimentoPage — ranking por alvo: rodapé de alvos sem histórico omitidos", () => {
  function alvosComNulos(validos: number, nulos: number): RendimentoPorAlvo[] {
    return [
      ...Array.from({ length: validos }, (_, i) => ({
        alvoId: `v${i}`,
        nomeAlvo: `V${i}`,
        tag: "A-AÇÕES",
        rendimento: periodo((i + 1) * 1_00, 1),
      })),
      ...Array.from({ length: nulos }, (_, i) => ({
        alvoId: `n${i}`,
        nomeAlvo: `N${i}`,
        tag: "A-AÇÕES",
        rendimento: periodo(null, null),
      })),
    ];
  }

  it("1 alvo sem histórico: rodapé no singular; some em 'Ver todos'", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, porAlvo: alvosComNulos(11, 1) } });
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    expect(screen.getByText(/1 alvo sem histórico no período\s+\(não exibido\)\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (12)" }));
    expect(screen.queryByText(/sem histórico no período/)).toBeNull();
  });

  it("vários alvos sem histórico: rodapé no plural", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, porAlvo: alvosComNulos(11, 3) } });
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    expect(screen.getByText(/3 alvos sem histórico no período\s+\(não exibidos\)\./)).toBeTruthy();
  });

  it("sem alvos nulos: nenhum rodapé", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: { ...DADOS_BASE, porAlvo: alvosComNulos(12, 0) } });
    await renderPagina();
    abrirAba(ABA_CARTEIRA_ALVO);

    expect(screen.queryByText(/sem histórico no período/)).toBeNull();
  });
});

describe("RendimentoPage — painel Personalizado colapsa após Aplicar", () => {
  async function aplicarCustom() {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();
    fireEvent.click(screen.getByRole("button", { name: "Personalizado" }));
    fireEvent.change(screen.getByLabelText("Sessão de início"), { target: { value: "s1" } });
    fireEvent.change(screen.getByLabelText("Sessão de fim"), { target: { value: "s2" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await vi.waitFor(() =>
      expect(dadosRendimentoMock).toHaveBeenLastCalledWith({
        tipo: "CUSTOMIZADO",
        sessaoInicioId: "s1",
        sessaoFimId: "s2",
      }),
    );
  }

  it("após Aplicar: painel some, Personalizado segue pressionado e o intervalo continua visível", async () => {
    await aplicarCustom();

    expect(screen.queryByLabelText("Sessão de início")).toBeNull();
    expect(screen.queryByRole("button", { name: "Aplicar" })).toBeNull();
    const botao = screen.getByRole("button", { name: "Personalizado" });
    expect(botao.getAttribute("aria-pressed")).toBe("true");
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    const seletor = document.querySelector('[data-slot="seletor-periodo"]') as HTMLElement;
    expect(seletor.textContent).toMatch(/\d+ sessões?/);
  });

  it("clicar em Personalizado reabre e fecha o painel", async () => {
    await aplicarCustom();
    const botao = screen.getByRole("button", { name: "Personalizado" });

    fireEvent.click(botao);
    expect(screen.getByLabelText("Sessão de início")).toBeTruthy();
    expect(botao.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(botao);
    expect(screen.queryByLabelText("Sessão de início")).toBeNull();
    expect(botao.getAttribute("aria-pressed")).toBe("true");
  });

  it("escolher um preset depois fecha o painel e solta o aria-pressed de Personalizado", async () => {
    dadosRendimentoMock.mockResolvedValue({ ok: true, data: dadosComSessoes() });
    await renderPagina();
    fireEvent.click(screen.getByRole("button", { name: "Personalizado" }));
    fireEvent.click(screen.getByRole("button", { name: "6 meses" }));

    expect(screen.queryByLabelText("Sessão de início")).toBeNull();
    expect(screen.getByRole("button", { name: "Personalizado" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "6 meses" }).getAttribute("aria-pressed")).toBe("true");
  });
});
