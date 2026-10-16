// @vitest-environment jsdom
/**
 * tests/app/vinculos-page.test.tsx — comportamento observável da tela
 * /vinculos (seção 6.3) com as actions MOCKADAS: faixa "Tudo vinculado",
 * ações permitidas por origem/categoria, Salvar/Vincular condicionais,
 * confirmação de "Ignorar", busca/filtro e validações de toast do pendente.
 * Sem regra de negócio aqui (UI não calcula).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  listarVinculos: vi.fn(),
  listarAlvosParaDropdown: vi.fn(),
  vincularAtivo: vi.fn(),
  listarPosicoesManuaisParaVinculo: vi.fn(),
  vincularPosicaoManual: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/app/actions/vinculos", () => ({
  listarVinculos: m.listarVinculos,
  listarAlvosParaDropdown: m.listarAlvosParaDropdown,
  vincularAtivo: m.vincularAtivo,
}));
vi.mock("@/app/actions/posicoes-manuais", () => ({
  listarPosicoesManuaisParaVinculo: m.listarPosicoesManuaisParaVinculo,
  vincularPosicaoManual: m.vincularPosicaoManual,
}));
vi.mock("sonner", () => ({ toast: { error: m.toastError, success: m.toastSuccess } }));

const { default: VinculosPage } = await import("@/app/vinculos/page");

const ALVOS = [
  { id: "a1", nome: "Ações BR", percentualAlvoBps: 5000 },
  { id: "a2", nome: "FIIs", percentualAlvoBps: 5000 },
];

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = Record<string, any>;

function manual(id: string, chave: string, extra: Obj = {}) {
  return {
    posicaoManualId: id,
    chaveManual: chave,
    descricao: "Desc " + chave,
    instituicao: "Banco X",
    alvoId: null,
    nomeAlvo: null,
    valorAtualCentavos: 1000,
    ...extra,
  };
}

function setup(vinc: Obj = {}, man: Obj = {}) {
  m.listarVinculos.mockResolvedValue({
    ok: true,
    data: {
      pendentes: [],
      vinculados: [],
      foraDaCarteira: [],
      reservaEmergencia: [],
      ignorados: [],
      ...vinc,
    },
  });
  m.listarAlvosParaDropdown.mockResolvedValue({ ok: true, data: ALVOS });
  m.listarPosicoesManuaisParaVinculo.mockResolvedValue({
    ok: true,
    data: { pendentes: [], vinculadas: [], foraDaCarteira: [], reservaEmergencia: [], ...man },
  });
  m.vincularAtivo.mockResolvedValue({ ok: true, data: { ignorarNoImport: false } });
  m.vincularPosicaoManual.mockResolvedValue({ ok: true, data: {} });
  return render(<VinculosPage />);
}

const csv = (chaveExport: string) => ({ chaveExport, valorAtualCentavos: 100 });
const vinculado = (chaveExport: string, alvoId: string, nomeAlvo: string) => ({
  chaveExport,
  alvoId,
  nomeAlvo,
  valorAtualCentavos: 100,
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

async function pronto() {
  await screen.findByText("Vínculo de ativos");
  await waitFor(() => expect(screen.queryByText("Carregando vínculos…")).toBeNull());
}

describe("VinculosPage — faixa de pendências", () => {
  it("com 0 pendentes mostra 'Tudo vinculado' e não mostra o card de pendentes", async () => {
    setup();
    await pronto();
    expect(screen.getByRole("status").textContent).toContain("Tudo vinculado");
    expect(screen.queryByText(/Pendentes de vínculo/)).toBeNull();
  });

  it("com pendentes mostra o card e some a faixa", async () => {
    setup({ pendentes: [csv("XPTO")] });
    await pronto();
    expect(screen.getByText("Pendentes de vínculo (1)")).toBeTruthy();
    expect(screen.queryByText(/Tudo vinculado/)).toBeNull();
  });
});

describe("VinculosPage — ação Ignorar", () => {
  it("pendente CSV tem Ignorar; pendente manual não", async () => {
    setup({ pendentes: [csv("CSV1")] }, { pendentes: [manual("m1", "MAN1")] });
    await pronto();
    expect(screen.getAllByRole("button", { name: /^Ignorar CSV1/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Ignorar MAN1/ })).toBeNull();
    expect(screen.getAllByText("Manual", { selector: "span" }).length).toBeGreaterThan(0);
  });

  it("Reserva não tem Ignorar; Fora e Vinculados (CSV) têm", async () => {
    setup({
      vinculados: [vinculado("VIN1", "a1", "Ações BR")],
      foraDaCarteira: [csv("FOR1")],
      reservaEmergencia: [csv("RES1")],
    });
    await pronto();
    expect(screen.queryByRole("button", { name: /^Ignorar RES1/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Ignorar FOR1/, hidden: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Ignorar VIN1/ })).toBeTruthy();
  });

  it("Ignorar abre o Dialog e só chama vincularAtivo após Confirmar", async () => {
    setup({ pendentes: [csv("CSV1")] });
    await pronto();
    fireEvent.click(screen.getByRole("button", { name: /^Ignorar CSV1/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Ignorar ativo?")).toBeTruthy();
    expect(m.vincularAtivo).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(m.vincularAtivo).toHaveBeenCalledWith({ chaveExport: "CSV1", ignorarNoImport: true }),
    );
  });

  it("Cancelar no Dialog não chama vincularAtivo", async () => {
    setup({ pendentes: [csv("CSV1")] });
    await pronto();
    fireEvent.click(screen.getByRole("button", { name: /^Ignorar CSV1/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(m.vincularAtivo).not.toHaveBeenCalled();
  });
});

describe("VinculosPage — tabelas de categoria", () => {
  it("Salvar em Vinculados só aparece ao mudar o select e chama vincularAtivo com o alvo", async () => {
    setup({ vinculados: [vinculado("VIN1", "a1", "Ações BR")] });
    await pronto();
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Alvo de VIN1"), { target: { value: "a2" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(m.vincularAtivo).toHaveBeenCalledWith({ chaveExport: "VIN1", alvoId: "a2" }),
    );
  });

  it("voltar ao alvo original esconde o Salvar", async () => {
    setup({ vinculados: [vinculado("VIN1", "a1", "Ações BR")] });
    await pronto();
    const select = screen.getByLabelText("Alvo de VIN1");
    fireEvent.change(select, { target: { value: "a2" } });
    fireEvent.change(select, { target: { value: "a1" } });
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });

  it("Vincular em Fora fica desabilitado até escolher um alvo", async () => {
    setup({ foraDaCarteira: [csv("FOR1")] });
    await pronto();
    const botao = screen.getByRole("button", { name: "Vincular", hidden: true }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Vincular a alvo: FOR1"), { target: { value: "a2" } });
    expect(botao.disabled).toBe(false);
    fireEvent.click(botao);
    await waitFor(() =>
      expect(m.vincularAtivo).toHaveBeenCalledWith({ chaveExport: "FOR1", alvoId: "a2" }),
    );
  });
});

describe("VinculosPage — busca e filtro de origem", () => {
  const dados = () =>
    setup(
      { vinculados: [vinculado("PETR4", "a1", "Ações BR"), vinculado("HGLG11", "a2", "FIIs")] },
      { vinculadas: [manual("m1", "CDB-X", { alvoId: "a1", nomeAlvo: "Ações BR" })] },
    );

  it("busca (sem acento/caixa/espaços) filtra e atualiza contagens", async () => {
    dados();
    await pronto();
    expect(screen.getByText("Vinculados (3)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar ativos"), { target: { value: "  ACOES  " } });
    expect(screen.getByText("Vinculados (2 de 3)")).toBeTruthy();
    expect(screen.queryByText("HGLG11")).toBeNull();
    expect(screen.getByText("PETR4")).toBeTruthy();
  });

  it("busca sem resultado mostra 'Nenhum ativo corresponde à busca.'", async () => {
    dados();
    await pronto();
    fireEvent.change(screen.getByLabelText("Buscar ativos"), { target: { value: "zzzz" } });
    expect(screen.getAllByText("Nenhum ativo corresponde à busca.").length).toBeGreaterThan(0);
  });

  it("filtro de origem Manual mostra só manuais; CSV esconde manuais", async () => {
    dados();
    await pronto();
    const filtro = screen.getByLabelText("Filtrar por origem");
    fireEvent.change(filtro, { target: { value: "manual" } });
    expect(screen.getByText("Vinculados (1 de 3)")).toBeTruthy();
    expect(screen.queryByText("PETR4")).toBeNull();
    expect(screen.getByText("CDB-X")).toBeTruthy();
    fireEvent.change(filtro, { target: { value: "csv" } });
    expect(screen.getByText("Vinculados (2 de 3)")).toBeTruthy();
    expect(screen.queryByText("CDB-X")).toBeNull();
  });

  it("sem filtro e sem dados mostra a mensagem padrão, não a de busca", async () => {
    setup();
    await pronto();
    expect(screen.getByText("Nenhum ativo vinculado ainda.")).toBeTruthy();
    expect(screen.queryByText("Nenhum ativo corresponde à busca.")).toBeNull();
  });
});

describe("VinculosPage — Ignorados", () => {
  it("link de cadastrar posição manual codifica alvoId e descricaoSugerida", async () => {
    setup({
      ignorados: [
        {
          chaveExport: "A B&C/1",
          alvoId: "id x",
          nomeAlvo: "Alvo",
          valorAtualCentavos: 100,
          posicaoManualPendente: true,
        },
      ],
    });
    await pronto();
    const link = screen.getByRole("button", { name: /Cadastrar posição manual/, hidden: true });
    expect(link.getAttribute("href")).toBe(
      "/posicoes-manuais?alvoId=id%20x&descricaoSugerida=A%20B%26C%2F1",
    );
  });

  it("sem pendência de posição manual mostra 'Já cadastrada' e sem link", async () => {
    setup({
      ignorados: [
        {
          chaveExport: "IGN1",
          alvoId: "a1",
          nomeAlvo: "Ações BR",
          valorAtualCentavos: 100,
          posicaoManualPendente: false,
        },
      ],
    });
    await pronto();
    expect(screen.getByText("Já cadastrada")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cadastrar posição manual/, hidden: true })).toBeNull();
  });
});

describe("VinculosPage — validações do pendente", () => {
  async function pendenteNovo() {
    setup({ pendentes: [csv("CSV1")] });
    await pronto();
    fireEvent.change(screen.getByLabelText("Resolução"), { target: { value: "novo" } });
  }

  it("novo alvo sem nome -> toast de erro, sem chamar action", async () => {
    await pendenteNovo();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Informe o nome do novo alvo."));
    expect(m.vincularAtivo).not.toHaveBeenCalled();
  });

  it("percentual inválido -> toast de erro", async () => {
    await pendenteNovo();
    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "Novo" } });
    fireEvent.change(screen.getByLabelText("Percentual (%)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("Percentual inválido — use um decimal (ex.: 12,5)."),
    );
    expect(m.vincularAtivo).not.toHaveBeenCalled();
  });

  it("percentual <= 0 -> toast de erro", async () => {
    await pendenteNovo();
    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "Novo" } });
    fireEvent.change(screen.getByLabelText("Percentual (%)"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("Percentual do novo alvo deve ser maior que zero."),
    );
    expect(m.vincularAtivo).not.toHaveBeenCalled();
  });

  it("novo alvo válido envia percentual em bps (12,5 -> 1250)", async () => {
    await pendenteNovo();
    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: " Novo " } });
    fireEvent.change(screen.getByLabelText("Percentual (%)"), { target: { value: "12,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(m.vincularAtivo).toHaveBeenCalledWith({
        chaveExport: "CSV1",
        novoAlvo: { nome: "Novo", percentualBps: 1250 },
      }),
    );
  });
});
