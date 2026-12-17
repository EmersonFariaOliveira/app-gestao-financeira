// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/vinculos" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>{children}</a>
  ),
}));

import { SidebarNav } from "@/components/nav/sidebar-nav";

afterEach(cleanup);

describe("SidebarNav", () => {
  it("agrupa em Carteira, Dados e Configuração", () => {
    render(<SidebarNav />);
    const g = (n: string) => screen.getByRole("group", { name: n });
    expect(g("Carteira").textContent).toContain("Rendimento");
    expect(g("Dados").textContent).toContain("Posições manuais");
    expect(g("Configuração").textContent).toContain("Configurações");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("exibe badges com aria-label descritivo", () => {
    render(<SidebarNav badges={{ vinculos: 3, posicoesManuais: 1, alvos: 2 }} />);
    expect(screen.getByLabelText("3 pendências").textContent).toBe("3");
    expect(screen.getByLabelText("1 pendência")).toBeTruthy();
    expect(screen.getByLabelText("2 alertas na carteira alvo").textContent).toBe("!");
  });

  it("não exibe badge com contagem zero", () => {
    render(<SidebarNav badges={{ vinculos: 0, posicoesManuais: 0, alvos: 0 }} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
