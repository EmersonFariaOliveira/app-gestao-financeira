// @vitest-environment jsdom
/**
 * tests/app/alvos/alvos-page-busca.test.tsx — busca por nome no card "Alvos
 * vigentes" (`src/app/alvos/page.tsx`): filtro case-insensitive, ignora
 * acentos, busca vazia mostra tudo, contagem "X de N", mensagem de nenhum
 * resultado, interação com ordenação.
 *
 * `@/app/actions/alvos` é MOCKADO .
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
  listarCategorias: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  listarVigencias: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  consequenciaRemocao: vi.fn().mockResolvedValue({
    ok: true,
    data: { mensagem: "Sem consequências.", bloqueado: false },
  }),
  reativarAlvo: vi.fn(),
  unificarCategorias: vi.fn(),
  compararVigencias: vi.fn(),
  desfazerUltimaVigencia: vi.fn(),
  previsualizarEdicaoLote: vi.fn(),
  abrirVigenciaEmLote: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: AlvosPage } = await import("@/app/alvos/page");

function alvo(id: string, nome: string, bps: number): AlvoComContagemDto {
  return {
    id,
    nome,
    percentualAlvoBps: bps,
    tag: null,
    vigenciaInicio: new Date("2026-01-01"),
    vigenciaFim: null,
    ativo: true,
    criadoEm: new Date("2026-01-01"),
    qtdAtivosMapeados: 1,
    qtdVinculados: 1,
    qtdManuais: 0,
    contagemIncluiManuais: true,
  };
}

function dados(alvos: AlvoComContagemDto[]): ListarAlvosOutput {
  const somaBps = alvos.reduce((s, a) => s + a.percentualAlvoBps, 0);
  return { alvos, somaBps, somaValida: somaBps === 10000 };
}

const ACOES = alvo("1", "Ações Brasil", 3000);
const EXT = alvo("2", "Exterior", 2000);
const RENDA = alvo("3", "Renda Fixa", 4000);
const REAL = alvo("4", "AÇÕES EUA", 1000);
const TODOS = [ACOES, EXT, RENDA, REAL];

beforeEach(() => {
  vi.clearAllMocks();
  listarAlvosMock.mockResolvedValue({ ok: true, data: dados(TODOS) });
  listarTagsMock.mockResolvedValue({ ok: true, data: [] });
});

afterEach(() => cleanup());

async function renderPronta() {
  render(<AlvosPage />);
  await screen.findAllByText("Exterior");
}

function buscar(texto: string) {
  fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: texto } });
}

/** Nomes exibidos nas linhas de dados, na ordem (primeira célula de cada linha). */
function nomesNaTabela(): string[] {
  return screen
    .queryAllByRole("row")
    .slice(1)
    .map((r) => {
      return r.querySelector("td")?.textContent ?? "";
    });
}

describe("busca por nome em Alvos vigentes", () => {
  it("expõe o campo type=search com placeholder esperado", async () => {
    await renderPronta();
    const campo = screen.getByLabelText("Buscar") as HTMLInputElement;
    expect(campo.type).toBe("search");
    expect(campo.placeholder).toBe("Buscar alvo pelo nome");
  });

  it("busca vazia (ou só espaços) mostra todos e o texto de contagem antigo", async () => {
    await renderPronta();
    expect(nomesNaTabela()).toHaveLength(4);
    expect(screen.getByText("4 alvo(s) nesta vigência.")).toBeTruthy();
    buscar("   ");
    expect(nomesNaTabela()).toHaveLength(4);
    expect(screen.getByText("4 alvo(s) nesta vigência.")).toBeTruthy();
  });

  it("é case-insensitive", async () => {
    await renderPronta();
    buscar("EXTERIOR");
    expect(nomesNaTabela()).toEqual(["Exterior"]);
    buscar("renda fixa");
    expect(nomesNaTabela()).toEqual(["Renda Fixa"]);
  });

  it("ignora acentos em ambos os lados (consulta e nome)", async () => {
    await renderPronta();
    buscar("acoes");
    expect(nomesNaTabela().sort()).toEqual(["AÇÕES EUA", "Ações Brasil"].sort());
    buscar("AÇÕES");
    expect(nomesNaTabela().sort()).toEqual(["AÇÕES EUA", "Ações Brasil"].sort());
  });

  it("casa por substring e aplica trim na consulta", async () => {
    await renderPronta();
    buscar("  a fi ");
    expect(nomesNaTabela()).toEqual(["Renda Fixa"]);
  });

  it("com busca ativa a descrição mostra 'X de N alvo(s)'", async () => {
    await renderPronta();
    buscar("acoes");
    expect(screen.getByText("2 de 4 alvo(s) nesta vigência.")).toBeTruthy();
    expect(screen.queryByText("4 alvo(s) nesta vigência.")).toBeNull();
  });

  it("sem correspondência mostra a mensagem e esconde a tabela; limpar restaura", async () => {
    await renderPronta();
    buscar("zzz");
    expect(screen.getByText("Nenhum alvo corresponde à busca.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("0 de 4 alvo(s) nesta vigência.")).toBeTruthy();
    expect(screen.queryByText(/Nenhum alvo cadastrado/)).toBeNull();
    buscar("");
    expect(screen.queryByText("Nenhum alvo corresponde à busca.")).toBeNull();
    expect(nomesNaTabela()).toHaveLength(4);
  });

  it("lista realmente vazia mostra 'Nenhum alvo cadastrado' (não a mensagem de busca)", async () => {
    listarAlvosMock.mockResolvedValue({ ok: true, data: dados([]) });
    render(<AlvosPage />);
    expect(
      await screen.findByText("Nenhum alvo cadastrado"),
    ).toBeTruthy();
    buscar("qualquer");
    expect(screen.getByText("Nenhum alvo cadastrado")).toBeTruthy();
    expect(screen.queryByText("Nenhum alvo corresponde à busca.")).toBeNull();
  });

  it("ordenação se aplica ao subconjunto filtrado e persiste ao mudar a busca", async () => {
    await renderPronta();
    buscar("acoes");
    // Percentual: Ações Brasil 30% e AÇÕES EUA 10%. Primeiro clique: asc.
    fireEvent.click(screen.getByRole("button", { name: /Percentual alvo/ }));
    const asc = nomesNaTabela();
    expect(asc).toEqual(["AÇÕES EUA", "Ações Brasil"]);
    fireEvent.click(screen.getByRole("button", { name: /Percentual alvo/ }));
    expect(nomesNaTabela()).toEqual(["Ações Brasil", "AÇÕES EUA"]);
    // Ampliar a busca mantém a ordenação desc por percentual.
    buscar("");
    expect(nomesNaTabela()).toEqual(["Renda Fixa", "Ações Brasil", "Exterior", "AÇÕES EUA"]);
  });

  it("remover um alvo mantém o filtro e atualiza o N da contagem", async () => {
    removerAlvoMock.mockResolvedValue({ ok: true, data: dados([ACOES, EXT, RENDA]) });
    await renderPronta();
    buscar("acoes");
    const linhaEua = screen.getAllByText("AÇÕES EUA").find((e) => e.closest("tr"))!.closest("tr") as HTMLElement;
    fireEvent.click(within(linhaEua).getByRole("button", { name: "Remover" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar remoção" }));
    await waitFor(() => expect(screen.getByText("1 de 3 alvo(s) nesta vigência.")).toBeTruthy());
    expect(nomesNaTabela()).toEqual(["Ações Brasil"]);
  });
});
