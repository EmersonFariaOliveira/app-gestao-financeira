// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiffVigenciaView } from "@/components/alvos/diff-vigencia";
import { EditorLote } from "@/components/alvos/editor-lote";
import { HistoricoVigencias } from "@/components/alvos/historico-vigencias";

afterEach(cleanup);

const alvos = [
  { id: "a1", nome: "Ações", percentualAlvoBps: 6000, tag: "Renda variável" },
  { id: "a2", nome: "Caixa", percentualAlvoBps: 4000, tag: null },
];

function montar(extra: Partial<Parameters<typeof EditorLote>[0]> = {}) {
  const previsualizar = vi.fn(async () => ({
    ok: true as const,
    data: {
      validacao: { ok: true, somaBps: 10000, faltamBps: 0, erros: [] },
      diff: { entraram: [], sairam: [], mudaram: [], inalterados: 2 },
      qtdFicamPendentes: 0,
    },
  }));
  const abrir = vi.fn(async () => ({
    ok: true as const,
    data: { alvos: [], somaBps: 10000, somaValida: true },
  }));
  render(
    <EditorLote
      alvos={alvos}
      categorias={[]}
      previsualizar={previsualizar}
      abrir={abrir}
      onConcluido={vi.fn()}
      onCancelar={vi.fn()}
      {...extra}
    />,
  );
  return { previsualizar, abrir };
}

describe("EditorLote", () => {
  it("pré-preenche e mostra soma 100% com confirmar habilitado", () => {
    montar();
    expect(screen.getByTestId("soma-lote").textContent).toContain("OK");
    expect(screen.getByRole("button", { name: /Revisar e confirmar/ })).toHaveProperty("disabled", false);
  });

  it("atualiza faltam/sobram em tempo real e bloqueia se != 100%", () => {
    montar();
    const pct = screen.getByLabelText("Percentual do alvo 1 (%)");
    fireEvent.change(pct, { target: { value: "50,00" } });
    expect(screen.getByTestId("soma-lote").textContent).toMatch(/faltam/);
    expect(screen.getByRole("button", { name: /Revisar e confirmar/ })).toHaveProperty("disabled", true);
    expect(screen.getByTestId("motivo-bloqueio").textContent).toMatch(/100%/);
    fireEvent.change(pct, { target: { value: "70,00" } });
    expect(screen.getByTestId("soma-lote").textContent).toMatch(/sobram/);
  });

  it("adicionar e remover linha altera a soma", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Remover linha 2" }));
    expect(screen.getByTestId("soma-lote").textContent).toMatch(/faltam/);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar linha" }));
    expect(screen.getAllByLabelText(/Nome do alvo/)).toHaveLength(2);
  });

  it("revisar chama previsualizar, mostra diff e confirma via abrir", async () => {
    const { previsualizar, abrir } = montar();
    fireEvent.click(screen.getByRole("button", { name: /Revisar e confirmar/ }));
    await waitFor(() => expect(screen.getByTestId("diff-vigencia")).toBeTruthy());
    expect(previsualizar).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Abrir nova vigência/ }));
    await waitFor(() => expect(abrir).toHaveBeenCalledOnce());
  });
});

describe("DiffVigenciaView", () => {
  it("exibe entraram, saíram com pendentes, mudaram e renomeados", () => {
    render(
      <DiffVigenciaView
        qtdFicamPendentes={3}
        diff={{
          entraram: [{ nome: "Novo", percentualBps: 1000, tag: null }],
          sairam: [{ alvoId: "x", nome: "Velho", percentualBps: 500, qtdVinculos: 3 }],
          mudaram: [
            { alvoIdAnterior: "y", nome: "B", deBps: 1000, paraBps: 2000, deTag: null, paraTag: null, renomeadoDe: "A" },
          ],
          inalterados: 4,
        }}
      />,
    );
    expect(screen.getByText(/Novo/)).toBeTruthy();
    expect(screen.getAllByText(/ativo\(s\) ficarão pendentes de vínculo/)).toHaveLength(2);
    expect(screen.getByText(/Renomeado:/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/3 ativo/);
  });
});

describe("HistoricoVigencias", () => {
  const base = { descricao: null, qtdAlvos: 2 };
  it("desfazer fica desabilitado com o motivo", () => {
    render(
      <HistoricoVigencias
        vigencias={[
          { ...base, inicio: new Date("2026-01-01"), fim: null, nome: "Atual", desfazivel: false, motivoNaoDesfazivel: "Há aporte posterior." },
        ]}
        comparar={vi.fn()}
        desfazer={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Desfazer abertura" })).toHaveProperty("disabled", true);
    expect(screen.getByTestId("motivo-desfazer").textContent).toBe("Há aporte posterior.");
  });

  it("desfazer pede confirmação e compara duas vigências", async () => {
    const desfazer = vi.fn(async () => ({ ok: true }));
    const comparar = vi.fn(async () => ({
      ok: true as const,
      data: { entraram: [], sairam: [], mudaram: [], inalterados: 1 },
    }));
    render(
      <HistoricoVigencias
        vigencias={[
          { ...base, inicio: new Date("2026-01-01"), fim: null, nome: "Atual", desfazivel: true },
          { ...base, inicio: new Date("2025-01-01"), fim: new Date("2026-01-01"), nome: "Antiga", desfazivel: false },
        ]}
        comparar={comparar}
        desfazer={desfazer}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Desfazer abertura" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar desfazer" }));
    await waitFor(() => expect(desfazer).toHaveBeenCalledOnce());

    fireEvent.change(screen.getByLabelText("Vigência A"), { target: { value: new Date("2025-01-01").toISOString() } });
    fireEvent.change(screen.getByLabelText("Vigência B"), { target: { value: new Date("2026-01-01").toISOString() } });
    fireEvent.click(screen.getByRole("button", { name: "Comparar" }));
    await waitFor(() => expect(screen.getByTestId("diff-vigencia")).toBeTruthy());
  });
});
