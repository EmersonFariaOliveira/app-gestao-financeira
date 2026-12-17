// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { usePreferenciaLocal } from "@/hooks/use-preferencia-local";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("usePreferenciaLocal", () => {
  it("usa o padrão e persiste com prefixo", () => {
    const { result } = renderHook(() => usePreferenciaLocal("filtro", "todos"));
    expect(result.current[0]).toBe("todos");
    act(() => result.current[1]("so-abertos"));
    expect(result.current[0]).toBe("so-abertos");
    expect(window.localStorage.getItem("gestao-aportes:filtro")).toBe('"so-abertos"');
  });
  it("lê valor salvo no effect", () => {
    window.localStorage.setItem("gestao-aportes:n", "5");
    const { result } = renderHook(() => usePreferenciaLocal("n", 1));
    expect(result.current[0]).toBe(5);
  });
  it("JSON inválido mantém o padrão", () => {
    window.localStorage.setItem("gestao-aportes:n", "{x");
    const { result } = renderHook(() => usePreferenciaLocal("n", 1));
    expect(result.current[0]).toBe(1);
  });
});
