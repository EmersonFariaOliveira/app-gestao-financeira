// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>{children}</a>
  ),
}));

import { EmptyState } from "@/components/ui/empty-state";

afterEach(cleanup);

describe("EmptyState", () => {
  it("mostra título e descrição sem ação", () => {
    render(<EmptyState titulo="Nada aqui" descricao="Importe dados" />);
    expect(screen.getByText("Nada aqui")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("ação com href vira link", () => {
    render(<EmptyState titulo="x" acao={{ rotulo: "Importar", href: "/import" }} />);
    expect(screen.getByRole("link", { name: "Importar" }).getAttribute("href")).toBe("/import");
  });
  it("ação com onClick vira botão", () => {
    const fn = vi.fn();
    render(<EmptyState titulo="x" acao={{ rotulo: "Criar", onClick: fn }} />);
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    expect(fn).toHaveBeenCalled();
  });
});
