"use client";

import { useCallback, useEffect, useState } from "react";

const PREFIXO = "gestao-aportes:";

/**
 * Preferência persistida em localStorage (JSON, chave prefixada). Seguro
 * para SSR: o primeiro render usa `padrao`; o valor salvo é lido no effect
 * (evita hydration mismatch). Falhas de storage/JSON são ignoradas.
 */
export function usePreferenciaLocal<T>(
  chave: string,
  padrao: T,
): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(padrao);

  useEffect(() => {
    try {
      const bruto = window.localStorage.getItem(PREFIXO + chave);
      if (bruto !== null) setValor(JSON.parse(bruto) as T);
    } catch {
      /* mantém o padrão */
    }
  }, [chave]);

  const definir = useCallback(
    (v: T) => {
      setValor(v);
      try {
        window.localStorage.setItem(PREFIXO + chave, JSON.stringify(v));
      } catch {
        /* storage indisponível: vale só na sessão */
      }
    },
    [chave],
  );

  return [valor, definir];
}
