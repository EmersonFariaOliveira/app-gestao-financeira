// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>{children}</a>
  ),
}));

import { AtencaoAgora } from "@/components/painel/atencao-agora";
import { AvisosConsistencia } from "@/components/painel/avisos-consistencia";
import { ChecklistMensal } from "@/components/painel/checklist-mensal";
import { AlocacaoAtualVsAlvo } from "@/components/dashboard/alocacao-atual-vs-alvo";
import type { ResultadoChecklist } from "@/core/checklist/checklist-mensal";
import type { AvisoConsistencia } from "@/core/consistencia/checagens";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const passo = (id: "IMPORT" | "VINCULOS" | "ALVOS" | "APORTE", o = {}) => ({
  id,
  titulo: `Passo ${id}`,
  concluido: false,
  proximo: false,
  referencia: `ref ${id}`,
  pendencias: 0,
  destino: `/${id.toLowerCase()}`,
  avisos: [],
  ...o,
});

describe("ChecklistMensal", () => {
  it("destaca o próximo passo e mostra referência e link", () => {
    const c: ResultadoChecklist = {
      passos: [passo("IMPORT", { concluido: true }), passo("VINCULOS", { proximo: true, destino: "/vinculos" })],
      tudoConcluido: false,
      proximoPasso: "VINCULOS",
    };
    render(<ChecklistMensal checklist={c} />);
    expect(screen.getByText("Próximo passo")).toBeTruthy();
    expect(screen.getByText("ref VINCULOS")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Ir/ }).getAttribute("href")).toBe("/vinculos");
  });

  it("recolhe numa linha quando tudo concluído e expande sob demanda", () => {
    const c: ResultadoChecklist = {
      passos: [passo("IMPORT", { concluido: true })],
      tudoConcluido: true,
      proximoPasso: null,
    };
    render(<ChecklistMensal checklist={c} mesRef="2026-11" />);
    expect(screen.getByText("Mês de novembro/2026 concluído")).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expandir" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("AvisosConsistencia", () => {
  it("mostra diferença em R$ e p.p. e link Corrigir", () => {
    const avisos: AvisoConsistencia[] = [
      { tipo: "SOMA_ALVOS", severidade: "BLOQUEANTE", titulo: "Soma", detalhe: "d", diferencaBps: 150, itens: [], destino: "/alvos" },
      { tipo: "VALOR_ALVO_ENCERRADO", severidade: "INFORMATIVO", titulo: "Encerrado", detalhe: "d", diferencaCentavos: 12345, itens: [], destino: "/vinculos" },
    ];
    render(<AvisosConsistencia avisos={avisos} />);
    expect(screen.getByText(/1,50 p\.p\./)).toBeTruthy();
    expect(screen.getByText(/123,45/)).toBeTruthy();
    const links = screen.getAllByRole("link", { name: "Corrigir" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/alvos", "/vinculos"]);
  });
});

const alvo = (alvoId: string, nomeAlvo: string, desvioBps: number) => ({
  alvoId,
  nomeAlvo,
  percentualAlvoBps: 5000,
  valorAtualCentavos: 1000,
  percentualAtualBps: 5000 + desvioBps,
  desvioBps,
  dentroDaBanda: false,
  faltaCentavos: 500,
  ativos: [] as string[],
});

describe("AtencaoAgora", () => {
  it("clicar num alvo chama o filtro e permite limpar", () => {
    const onFiltrar = vi.fn();
    const onLimpar = vi.fn();
    const a = alvo("a1", "Ações", -300);
    const { rerender } = render(
      <AtencaoAgora atencao={{ foraDaBanda: [a], maioresFaltas: [] }} filtroAlvoId={null} onFiltrar={onFiltrar} onLimpar={onLimpar} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ações/ }));
    expect(onFiltrar).toHaveBeenCalledWith("a1");
    rerender(
      <AtencaoAgora atencao={{ foraDaBanda: [a], maioresFaltas: [] }} filtroAlvoId="a1" onFiltrar={onFiltrar} onLimpar={onLimpar} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtro" }));
    expect(onLimpar).toHaveBeenCalled();
  });
});

describe("AlocacaoAtualVsAlvo filtro", () => {
  it("filtra por alvo e por busca", () => {
    const alocacao = [alvo("a1", "Ações", -300), alvo("a2", "FIIs", 200)];
    const { rerender } = render(<AlocacaoAtualVsAlvo alocacao={alocacao} filtroAlvoId="a2" />);
    expect(screen.queryByText("Ações")).toBeNull();
    expect(screen.getAllByText("FIIs").length).toBeGreaterThan(0);
    rerender(<AlocacaoAtualVsAlvo alocacao={alocacao} />);
    fireEvent.change(screen.getByLabelText("Buscar alvo ou ativo"), { target: { value: "aç" } });
    expect(screen.queryByText("FIIs")).toBeNull();
    expect(screen.getAllByText("Ações").length).toBeGreaterThan(0);
  });

  it("busca também por ativo do alvo", () => {
    const alocacao = [
      { ...alvo("a1", "Ações", -300), ativos: ["PETR4", "VALE3"] },
      { ...alvo("a2", "FIIs", 200), ativos: ["HGLG11"] },
    ];
    render(<AlocacaoAtualVsAlvo alocacao={alocacao} />);
    fireEvent.change(screen.getByLabelText("Buscar alvo ou ativo"), { target: { value: "hglg" } });
    expect(screen.queryByText("Ações")).toBeNull();
    expect(screen.getAllByText("FIIs").length).toBeGreaterThan(0);
  });
});
