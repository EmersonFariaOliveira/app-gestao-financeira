// @vitest-environment jsdom
/**
 * Feature 004 (US1/US6/US8) — telas de Vínculos e Posições manuais exibem o
 * status único vindo do serviço (nunca derivado na UI). Camada de ações
 * mockada; nenhuma regra de cálculo é exercitada aqui.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  listarVinculos: vi.fn(),
  listarAlvosParaDropdown: vi.fn(),
  listarPosicoesManuaisParaVinculo: vi.fn(),
  listarPosicoesManuaisAtivas: vi.fn(),
  listarAjustesAtivos: vi.fn(),
  confirmarSugestoes: vi.fn(),
  marcarEmLote: vi.fn(),
  desfazerIgnorar: vi.fn(),
  restaurarEstadoVinculo: vi.fn(),
  vincularAtivo: vi.fn(),
  vincularPosicaoManual: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: m.toastSuccess,
    error: vi.fn(),
    warning: vi.fn(),
  }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/app/actions/vinculos", () => ({
  listarVinculos: m.listarVinculos,
  listarAlvosParaDropdown: m.listarAlvosParaDropdown,
  confirmarSugestoes: m.confirmarSugestoes,
  marcarEmLote: m.marcarEmLote,
  desfazerIgnorar: m.desfazerIgnorar,
  restaurarEstadoVinculo: m.restaurarEstadoVinculo,
  vincularAtivo: m.vincularAtivo,
}));
vi.mock("@/app/actions/posicoes-manuais", () => ({
  listarPosicoesManuaisParaVinculo: m.listarPosicoesManuaisParaVinculo,
  listarPosicoesManuaisAtivas: m.listarPosicoesManuaisAtivas,
  listarAjustesAtivos: m.listarAjustesAtivos,
  vincularPosicaoManual: m.vincularPosicaoManual,
  atualizarValoresPosicaoManual: vi.fn(),
  criarOuAtualizarAjuste: vi.fn(),
  criarPosicaoManual: vi.fn(),
  editarPosicaoManual: vi.fn(),
  encerrarPosicaoManual: vi.fn(),
}));

const { default: VinculosPage } = await import("@/app/vinculos/page");
const { default: PosicoesManuaisPage } = await import("@/app/posicoes-manuais/page");

const vazioManuais = { pendentes: [], vinculadas: [], foraDaCarteira: [], reservaEmergencia: [] };

function vinculosBase(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    data: {
      pendentes: [],
      vinculados: [],
      foraDaCarteira: [],
      reservaEmergencia: [],
      ignorados: [],
      statusPorChave: {},
      sugestoes: {},
      ...over,
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  m.listarAlvosParaDropdown.mockResolvedValue({
    ok: true,
    data: [{ id: "a1", nome: "Renda Fixa", percentualAlvoBps: 5000 }],
  });
  m.listarPosicoesManuaisParaVinculo.mockResolvedValue({ ok: true, data: vazioManuais });
  m.listarAjustesAtivos.mockResolvedValue({ ok: true, data: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Posições manuais", () => {
  const base = {
    id: "p1",
    chaveManual: "Imóvel",
    instituicao: "Manual",
    descricao: "Apartamento",
    nomeAlvo: null,
    valorInvestidoCentavos: 100,
    valorAtualCentavos: 200,
    motivoStatus: undefined,
  };

  it("posição manual fora da carteira/reserva exibe o rótulo do serviço, não 'Pendente'", async () => {
    m.listarPosicoesManuaisAtivas.mockResolvedValue({
      ok: true,
      data: [
        { ...base, id: "p1", status: "FORA_DA_CARTEIRA", rotuloStatus: "Fora da carteira" },
        { ...base, id: "p2", chaveManual: "Caixa", status: "RESERVA", rotuloStatus: "Reserva de emergência" },
      ],
    });
    m.listarVinculos.mockResolvedValue(vinculosBase());
    render(<PosicoesManuaisPage />);
    await waitFor(() => expect(screen.getAllByTestId("status-posicao")).toHaveLength(2));
    const textos = screen.getAllByTestId("status-posicao").map((e) => e.textContent);
    expect(textos).toEqual(["Fora da carteira", "Reserva de emergência"]);
    expect(screen.queryByText(/Pendente de vínculo/)).toBeNull();
  });

  it("sem posições mostra empty state com ação 'Nova posição manual'", async () => {
    m.listarPosicoesManuaisAtivas.mockResolvedValue({ ok: true, data: [] });
    m.listarVinculos.mockResolvedValue(vinculosBase());
    render(<PosicoesManuaisPage />);
    await screen.findByText("Nenhuma posição manual cadastrada ainda");
    expect(screen.getAllByRole("button", { name: /Nova posição manual/ }).length).toBeGreaterThan(0);
  });
});

describe("Vínculos", () => {
  const pendentes = [
    { chaveExport: "TESOURO SELIC", valorAtualCentavos: 10000 },
    { chaveExport: "XPTO", valorAtualCentavos: 500 },
  ];
  const sugestao = {
    chave: "TESOURO SELIC",
    alvoId: "a1",
    alvoNome: "Renda Fixa",
    motivo: "NOME_IGUAL_ALVO",
    score: 1,
    alternativas: [],
  };

  it("exibe a sugestão com o motivo e confirma com toast Desfazer de 8 s", async () => {
    m.listarVinculos.mockResolvedValue(
      vinculosBase({
        pendentes,
        statusPorChave: {
          "TESOURO SELIC": { status: "PENDENTE", rotuloStatus: "Pendente de vínculo" },
          XPTO: { status: "PENDENTE", rotuloStatus: "Pendente de vínculo" },
        },
        sugestoes: { "TESOURO SELIC": sugestao },
      }),
    );
    m.confirmarSugestoes.mockResolvedValue({
      ok: true,
      data: {
        aplicadas: [{ chave: "TESOURO SELIC", alvoId: "a1", alvoNome: "Renda Fixa" }],
        ignoradas: [],
        snapshot: [{ origem: "CSV", chave: "TESOURO SELIC" }],
      },
    });
    render(<VinculosPage />);
    const caixa = await screen.findByTestId("sugestao-vinculo");
    expect(caixa.textContent).toContain("Renda Fixa");
    expect(caixa.textContent).toContain("nome igual ao do alvo");

    fireEvent.click(within(caixa).getByRole("button", { name: "Confirmar sugestão" }));
    await waitFor(() => expect(m.confirmarSugestoes).toHaveBeenCalledWith(["TESOURO SELIC"]));
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalled());
    const opts = m.toastSuccess.mock.calls[0][1];
    expect(opts.duration).toBe(8000);
    expect(opts.action.label).toBe("Desfazer");
  });

  it("vincular posição manual individualmente mostra toast Desfazer que chama restaurarEstadoVinculo", async () => {
    m.listarVinculos.mockResolvedValue(vinculosBase());
    m.listarPosicoesManuaisParaVinculo.mockResolvedValue({
      ok: true,
      data: {
        ...vazioManuais,
        pendentes: [
          {
            status: "PENDENTE",
            rotuloStatus: "Pendente de vínculo",
            posicaoManualId: "p9",
            chaveManual: "Imóvel",
            descricao: "Apartamento",
            instituicao: "Manual",
            alvoId: null,
            nomeAlvo: null,
            valorAtualCentavos: 100,
          },
        ],
      },
    });
    const snapshot = [{ origem: "MANUAL", chave: "Imóvel" }];
    m.vincularPosicaoManual.mockResolvedValue({ ok: true, data: { snapshot } });
    m.restaurarEstadoVinculo.mockResolvedValue({ ok: true, data: { restaurados: 1 } });
    render(<VinculosPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(m.vincularPosicaoManual).toHaveBeenCalled());
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalled());
    const opts = m.toastSuccess.mock.calls[0][1];
    expect(opts.duration).toBe(8000);
    expect(opts.action.label).toBe("Desfazer");
    opts.action.onClick();
    await waitFor(() => expect(m.restaurarEstadoVinculo).toHaveBeenCalledWith(snapshot));
  });

  it("ignorar vínculo CSV individual mostra toast Desfazer que chama restaurarEstadoVinculo", async () => {
    m.listarVinculos.mockResolvedValue(vinculosBase({ pendentes }));
    const snapshot = [{ origem: "CSV", chave: "XPTO" }];
    m.vincularAtivo.mockResolvedValue({
      ok: true,
      data: { ignorarNoImport: true, posicaoManualPendente: true, snapshot },
    });
    m.restaurarEstadoVinculo.mockResolvedValue({ ok: true, data: { restaurados: 1 } });
    render(<VinculosPage />);
    const botoes = await screen.findAllByRole("button", { name: /Ignorar \(substituído/ });
    fireEvent.click(botoes[1]);
    await waitFor(() => expect(m.vincularAtivo).toHaveBeenCalled());
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalled());
    const opts = m.toastSuccess.mock.calls[0][1];
    expect(opts.duration).toBe(8000);
    expect(opts.action.label).toBe("Desfazer");
    opts.action.onClick();
    await waitFor(() => expect(m.restaurarEstadoVinculo).toHaveBeenCalledWith(snapshot));
  });

  it("vínculo CSV com novo alvo explica que Desfazer mantém o alvo criado (FR-039)", async () => {
    m.listarVinculos.mockResolvedValue(vinculosBase({ pendentes }));
    const snapshot = [{ origem: "CSV", chave: "XPTO" }];
    m.vincularAtivo.mockResolvedValue({
      ok: true,
      data: { ignorarNoImport: false, snapshot },
    });
    render(<VinculosPage />);
    const selects = await screen.findAllByLabelText("Resolução");
    fireEvent.change(selects[1], { target: { value: "novo" } });
    fireEvent.change(await screen.findByLabelText("Nome do alvo"), { target: { value: "Novo X" } });
    fireEvent.change(screen.getByLabelText("Percentual (%)"), { target: { value: "10" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Confirmar" })[1]);
    await waitFor(() => expect(m.vincularAtivo).toHaveBeenCalled());
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalled());
    const opts = m.toastSuccess.mock.calls[0][1];
    expect(opts.description).toContain("o alvo criado continua na carteira alvo");
    expect(opts.action.label).toBe("Desfazer");
  });

  it("vínculo CSV individual sem snapshot não oferece Desfazer", async () => {
    m.listarVinculos.mockResolvedValue(vinculosBase({ pendentes }));
    m.vincularAtivo.mockResolvedValue({
      ok: true,
      data: { ignorarNoImport: true, posicaoManualPendente: false, snapshot: [] },
    });
    render(<VinculosPage />);
    const botoes = await screen.findAllByRole("button", { name: /Ignorar \(substituído/ });
    fireEvent.click(botoes[0]);
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalled());
    expect(m.toastSuccess.mock.calls[0][1]).toBeUndefined();
  });

  it("'Confirmar todas as sugestões' envia só as chaves com sugestão", async () => {
    m.listarVinculos.mockResolvedValue(
      vinculosBase({ pendentes, sugestoes: { "TESOURO SELIC": sugestao } }),
    );
    m.confirmarSugestoes.mockResolvedValue({
      ok: true,
      data: { aplicadas: [], ignoradas: [], snapshot: [] },
    });
    render(<VinculosPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Confirmar todas as sugestões/ }));
    await waitFor(() => expect(m.confirmarSugestoes).toHaveBeenCalledWith(["TESOURO SELIC"]));
  });

  it("filtro de estado persiste em localStorage e esconde as demais seções", async () => {
    m.listarVinculos.mockResolvedValue(
      vinculosBase({
        pendentes,
        ignorados: [
          {
            chaveExport: "VELHO",
            alvoId: null,
            nomeAlvo: null,
            valorAtualCentavos: 1,
            posicaoManualPendente: true,
          },
        ],
      }),
    );
    const { unmount } = render(<VinculosPage />);
    const select = (await screen.findByLabelText("Filtrar por estado")) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "ignorados" } });
    expect(window.localStorage.getItem("gestao-aportes:vinculos:filtro-estado")).toBe('"ignorados"');
    expect(screen.queryByText(/Pendentes de vínculo/)).toBeNull();
    expect(screen.getByRole("button", { name: "Desfazer ignorar" })).toBeTruthy();
    unmount();

    render(<VinculosPage />);
    await waitFor(() =>
      expect((screen.getByLabelText("Filtrar por estado") as HTMLSelectElement).value).toBe(
        "ignorados",
      ),
    );
  });

  it("ação em lote lista os afetados no Dialog e chama marcarEmLote", async () => {
    m.listarVinculos.mockResolvedValue(vinculosBase({ pendentes }));
    m.marcarEmLote.mockResolvedValue({ ok: true, data: { afetados: 1, snapshot: [] } });
    render(<VinculosPage />);
    fireEvent.click(await screen.findByLabelText("Selecionar XPTO"));
    fireEvent.click(screen.getByRole("button", { name: "Marcar reserva de emergência" }));
    const lista = await screen.findByTestId("lista-afetados");
    expect(lista.textContent).toContain("XPTO");
    expect(lista.textContent).not.toContain("TESOURO");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(m.marcarEmLote).toHaveBeenCalledWith({
        chaves: [{ chave: "XPTO", origem: "CSV" }],
        estado: "RESERVA",
      }),
    );
  });
});
