// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Ajuda, TEXTO_AJUDA } from "@/components/ui/ajuda";
import { Slider } from "@/components/ui/slider";

afterEach(cleanup);

describe("Ajuda", () => {
  it("mostra no foco, liga aria-describedby e fecha com Esc", () => {
    render(<Ajuda texto={TEXTO_AJUDA.banda} />);
    const b = screen.getByRole("button", { name: "Ajuda" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(b);
    const tip = screen.getByRole("tooltip");
    expect(b.getAttribute("aria-describedby")).toBe(tip.id);
    fireEvent.keyDown(b, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("Slider", () => {
  it("expõe o rótulo e o valor", () => {
    render(<Slider rotulo="Aporte" min={0} max={1000} step={50} value={200} onValueChange={() => {}} />);
    const input = screen.getByLabelText("Aporte") as HTMLInputElement;
    expect(input.value).toBe("200");
  });
});
