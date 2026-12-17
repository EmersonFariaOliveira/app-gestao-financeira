// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CategoriaSelect } from "@/components/ui/categoria-select";

afterEach(cleanup);
const cats = [
  { chave: "acoes", rotulo: "Ações" },
  { chave: "caixa", rotulo: "Caixa" },
];

describe("CategoriaSelect", () => {
  it("oferece a existente, e não criar, para texto equivalente", () => {
    const onChange = vi.fn();
    render(<CategoriaSelect categorias={cats} valor={null} onChange={onChange} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "  acoes " } });
    expect(screen.queryByText(/Criar/)).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Ações/ }));
    expect(onChange).toHaveBeenCalledWith("Ações");
  });
  it("oferece criar para texto novo", () => {
    const onChange = vi.fn();
    render(<CategoriaSelect categorias={cats} valor={null} onChange={onChange} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Cripto" } });
    fireEvent.click(screen.getByRole("option", { name: /Criar/ }));
    expect(onChange).toHaveBeenCalledWith("Cripto");
  });
  it("renderiza marcador (cor + ícone) decorativo no valor e nas opções", () => {
    const { container } = render(
      <CategoriaSelect categorias={cats} valor="Ações" onChange={vi.fn()} />,
    );
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "a" } });
    const marcadores = container.querySelectorAll('span[aria-hidden="true"] svg');
    expect(marcadores.length).toBeGreaterThan(0);
  });
});
