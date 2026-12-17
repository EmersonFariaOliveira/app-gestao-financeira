// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn() } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>{children}</a>
  ),
}));

const acoes = vi.hoisted(() => ({
  listarAtivosConhecidos: vi.fn(),
  listarDividendos: vi.fn(),
  excluirDividendo: vi.fn(),
  restaurarDividendo: vi.fn(),
  lancarDividendo: vi.fn(),
  editarDividendo: vi.fn(),
}));
vi.mock("@/app/actions/dividendos", () => acoes);

const aporte = vi.hoisted(() => ({
  prepararCalculadora: vi.fn(),
  calcular: vi.fn(),
  registrarAporte: vi.fn(),
  salvarSimulacao: vi.fn(),
  listarSimulacoes: vi.fn(),
  obterSimulacao: vi.fn(),
  excluirSimulacao: vi.fn(),
  restaurarSimulacao: vi.fn(),
  gerarListaCompras: vi.fn(),
}));
vi.mock("@/app/actions/aporte", () => aporte);

import AportePage from "@/app/aporte/page";
import DividendosPage from "@/app/dividendos/page";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const dividendo = {
  id: "d1",
  chaveExport: "ITSA4",
  mesReferencia: "2026-12",
  valorCentavos: 15000,
  aporteId: null,
  criadoEm: new Date(),
};

describe("Dividendos", () => {
  it("empty state com ação de lançar dividendo", async () => {
    acoes.listarAtivosConhecidos.mockResolvedValue({ ok: true, data: [{ chaveExport: "ITSA4", rotulo: null }] });
    acoes.listarDividendos.mockResolvedValue({ ok: true, data: { lancamentos: [], totalDisponivelCentavos: 0, totalLancadoFiltroCentavos: 0 } });
    render(<DividendosPage />);
    expect(await screen.findByRole("button", { name: "Lançar dividendo" })).toBeTruthy();
  });

  it("excluir pede confirmação antes de chamar a action e oferece Desfazer", async () => {
    acoes.listarAtivosConhecidos.mockResolvedValue({ ok: true, data: [{ chaveExport: "ITSA4", rotulo: null }] });
    acoes.listarDividendos.mockResolvedValue({ ok: true, data: { lancamentos: [dividendo], totalDisponivelCentavos: 15000, totalLancadoFiltroCentavos: 15000 } });
    acoes.excluirDividendo.mockResolvedValue({ ok: true, data: { snapshot: { id: "d1" } } });
    render(<DividendosPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    expect(acoes.excluirDividendo).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar exclusão" }));
    await waitFor(() => expect(acoes.excluirDividendo).toHaveBeenCalledWith({ id: "d1" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    const opts = toastSuccess.mock.calls[0][1];
    expect(opts.duration).toBe(8000);
    expect(opts.action.label).toBe("Desfazer");
  });
});

describe("Aporte slider", () => {
  it("dispara recálculo (debounce) via action calcular sem registrar", async () => {
    aporte.prepararCalculadora.mockResolvedValue({
      ok: true,
      data: { bloqueada: false, pendencias: [], dividendosDisponiveisCentavos: 0, trocoAnteriorCentavos: 0, aporteMinimoCentavos: 0 },
    });
    aporte.listarSimulacoes.mockResolvedValue({ ok: true, data: [] });
    aporte.calcular.mockResolvedValue({ ok: false, erro: "x" });
    render(<AportePage />);
    const thumb = (await screen.findByLabelText("Valor do aporte (simulação)")) as HTMLInputElement;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(thumb, { target: { value: "5000" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    vi.useRealTimers();
    await waitFor(() => expect(aporte.calcular).toHaveBeenCalled());
    expect(aporte.calcular.mock.calls[0][0].valorCentavos).toBe("50,00");
    expect(aporte.registrarAporte).not.toHaveBeenCalled();
  });
});
