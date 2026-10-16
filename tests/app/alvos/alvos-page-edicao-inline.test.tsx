// @vitest-environment jsdom
/**
 * tests/app/alvos/alvos-page-edicao-inline.test.tsx — edição inline da tabela
 * de carteira alvo (`src/app/alvos/page.tsx`, seção 6.4 da spec): Editar vira
 * inputs; Salvar/Enter salva; Cancelar/Esc descarta; uma linha por vez; erro
 * na própria linha; formulário do topo só cria; ordem congelada durante a
 * edição; nova vigência cancela a edição.
 *
 * `@/app/actions/alvos` é MOCKADO (UI não acessa banco nem calcula).
 *
 * Nota: a linha em edição não exibe o botão Remover, então "remover o alvo em
 * edição" só é alcançável por esse caminho no código (guarda defensiva) e não
 * é testável pela UI; aqui se garante que remover OUTRA linha não derruba a
 * edição em curso.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlvoComContagemDto, ListarAlvosOutput } from "@/services/alvo-service";

const listarAlvosMock = vi.fn();
const listarTagsMock = vi.fn();
const salvarAlvoMock = vi.fn();
const removerAlvoMock = vi.fn();
const novaVigenciaMock = vi.fn();

vi.mock("@/app/actions/alvos", () => ({
  listarAlvos: listarAlvosMock,
  listarTagsExistentes: listarTagsMock,
  salvarAlvo: salvarAlvoMock,
  removerAlvo: removerAlvoMock,
  novaVigencia: novaVigenciaMock,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: AlvosPage } = await import("@/app/alvos/page");

function alvo(id: string, nome: string, bps: number, tag: string | null): AlvoComContagemDto {
  return {
    id,
    nome,
    percentualAlvoBps: bps,
    tag,
    vigenciaInicio: new Date("2026-01-01"),
    vigenciaFim: null,
    ativo: true,
    criadoEm: new Date("2026-01-01"),
    qtdAtivosMapeados: 2,
  };
}

function dados(alvos: AlvoComContagemDto[]): ListarAlvosOutput {
  const somaBps = alvos.reduce((s, a) => s + a.percentualAlvoBps, 0);
  return { alvos, somaBps, somaValida: somaBps === 10000 };
}

const A = alvo("a", "Alfa", 6000, "A-AÇÕES");
const B = alvo("b", "Beta", 4000, null);

beforeEach(() => {
  vi.clearAllMocks();
  listarAlvosMock.mockResolvedValue({ ok: true, data: dados([A, B]) });
  listarTagsMock.mockResolvedValue({ ok: true, data: ["A-AÇÕES"] });
  salvarAlvoMock.mockResolvedValue({ ok: true, data: dados([A, B]) });
});

afterEach(() => cleanup());

async function renderPronta() {
  render(<AlvosPage />);
  await screen.findByText("Alfa");
}

function linha(nome: string): HTMLElement {
  return screen.getByText(nome).closest("tr") as HTMLElement;
}

function editar(nome: string) {
  fireEvent.click(within(linha(nome)).getByRole("button", { name: "Editar" }));
}

function linhaEmEdicao(): HTMLElement {
  return screen.getByLabelText("Nome do alvo").closest("tr") as HTMLElement;
}

function campoLinha(rotulo: string): HTMLInputElement {
  return within(linhaEmEdicao()).getByLabelText(rotulo) as HTMLInputElement;
}

describe("edição inline de alvos", () => {
  it("Editar transforma a linha em inputs preenchidos (percentual em decimal pt-BR)", async () => {
    await renderPronta();
    editar("Alfa");
    expect((screen.getByLabelText("Nome do alvo") as HTMLInputElement).value).toBe("Alfa");
    expect((campoLinha("Percentual alvo") as HTMLInputElement).value).toBe("60,00");
    expect((campoLinha("Tag") as HTMLInputElement).value).toBe("A-AÇÕES");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("só uma linha em edição: Editar em outra linha troca a edição", async () => {
    await renderPronta();
    editar("Alfa");
    editar("Beta");
    expect(screen.getAllByLabelText("Nome do alvo")).toHaveLength(1);
    expect((screen.getByLabelText("Nome do alvo") as HTMLInputElement).value).toBe("Beta");
  });

  it("Salvar chama salvarAlvo com id, nome, bps inteiros e tag aparada", async () => {
    await renderPronta();
    editar("Alfa");
    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "  Alfa2 " } });
    fireEvent.change(campoLinha("Percentual alvo"), { target: { value: "12,5%" } });
    fireEvent.change(campoLinha("Tag"), { target: { value: " X-TAG " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(salvarAlvoMock).toHaveBeenCalledTimes(1));
    expect(salvarAlvoMock).toHaveBeenCalledWith({
      id: "a",
      nome: "Alfa2",
      percentualAlvoBps: 1250,
      tag: "X-TAG",
    });
    await waitFor(() => expect(screen.queryByLabelText("Nome do alvo")).toBeNull());
  });

  it("Enter salva", async () => {
    await renderPronta();
    editar("Alfa");
    fireEvent.keyDown(screen.getByLabelText("Nome do alvo"), { key: "Enter" });
    await waitFor(() => expect(salvarAlvoMock).toHaveBeenCalledTimes(1));
    expect(salvarAlvoMock.mock.calls[0][0]).toMatchObject({ id: "a", percentualAlvoBps: 6000 });
  });

  it("Esc cancela sem chamar salvarAlvo", async () => {
    await renderPronta();
    editar("Alfa");
    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "Mudou" } });
    fireEvent.keyDown(screen.getByLabelText("Nome do alvo"), { key: "Escape" });
    expect(screen.queryByLabelText("Nome do alvo")).toBeNull();
    expect(salvarAlvoMock).not.toHaveBeenCalled();
    expect(screen.getByText("Alfa")).toBeTruthy();
  });

  it("Cancelar descarta a edição sem salvar", async () => {
    await renderPronta();
    editar("Alfa");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Nome do alvo")).toBeNull();
    expect(salvarAlvoMock).not.toHaveBeenCalled();
  });

  it("validação: nome vazio, percentual inválido e <= 0 mostram erro na linha sem chamar a action", async () => {
    await renderPronta();
    editar("Alfa");

    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await within(linhaEmEdicao()).findByText("Informe o nome do alvo.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Nome do alvo"), { target: { value: "Alfa" } });
    fireEvent.change(campoLinha("Percentual alvo"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await within(linhaEmEdicao()).findByText(/Percentual inválido/)).toBeTruthy();

    fireEvent.change(campoLinha("Percentual alvo"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await within(linhaEmEdicao()).findByText("O percentual do alvo deve ser maior que zero."),
    ).toBeTruthy();

    expect(salvarAlvoMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Nome do alvo")).toBeTruthy();
  });

  it("erro da action aparece na própria linha e mantém a edição aberta", async () => {
    salvarAlvoMock.mockResolvedValue({ ok: false, erro: "Nome duplicado." });
    await renderPronta();
    editar("Alfa");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await within(linhaEmEdicao()).findByText("Nome duplicado.")).toBeTruthy();
    expect(screen.getByLabelText("Nome do alvo")).toBeTruthy();
  });

  it("formulário do topo só cria: Criar alvo envia sem id", async () => {
    await renderPronta();
    fireEvent.change(document.getElementById("alvo-nome") as HTMLInputElement, {
      target: { value: "Gama" },
    });
    fireEvent.change(document.getElementById("alvo-percentual") as HTMLInputElement, {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar alvo" }));
    await waitFor(() => expect(salvarAlvoMock).toHaveBeenCalledTimes(1));
    const input = salvarAlvoMock.mock.calls[0][0];
    expect(input.id).toBeUndefined();
    expect(input).toMatchObject({ nome: "Gama", percentualAlvoBps: 1000 });
  });

  it("Editar não preenche o formulário do topo", async () => {
    await renderPronta();
    editar("Alfa");
    expect((document.getElementById("alvo-nome") as HTMLInputElement).value).toBe("");
    expect((document.getElementById("alvo-percentual") as HTMLInputElement).value).toBe("");
  });

  it("ordem congelada: alterar o percentual durante a edição não reordena as linhas", async () => {
    await renderPronta();
    // ordena por percentual: Beta (40%) e Alfa (60%) em alguma ordem estável
    fireEvent.click(screen.getByRole("button", { name: /Percentual alvo/ }));
    const ordem = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((r) => (r.textContent?.includes("Beta") ? "Beta" : "Alfa"));
    const inicial = ordem();
    editar("Alfa");
    // 1% deixaria Alfa abaixo de Beta se a ordem fosse recalculada em tempo real
    fireEvent.change(campoLinha("Percentual alvo"), { target: { value: "1" } });
    expect(ordem()).toEqual(inicial);
  });

  it("remover OUTRA linha não derruba a edição em curso", async () => {
    removerAlvoMock.mockResolvedValue({ ok: true, data: dados([A]) });
    await renderPronta();
    editar("Alfa");
    expect(within(linhaEmEdicao()).queryByRole("button", { name: "Remover" })).toBeNull();
    fireEvent.click(within(linha("Beta")).getByRole("button", { name: "Remover" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar remoção" }));
    await waitFor(() => expect(removerAlvoMock).toHaveBeenCalledWith({ alvoId: "b" }));
    await waitFor(() => expect(screen.queryByText("Beta")).toBeNull());
    expect(screen.getByLabelText("Nome do alvo")).toBeTruthy();
  });

  it("abrir nova vigência cancela a edição", async () => {
    novaVigenciaMock.mockResolvedValue({ ok: true, data: dados([A, B]) });
    await renderPronta();
    editar("Alfa");
    fireEvent.click(screen.getByRole("button", { name: "A carteira de referência mudou" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar nova vigência" }));
    await waitFor(() => expect(novaVigenciaMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText("Nome do alvo")).toBeNull());
  });
});
