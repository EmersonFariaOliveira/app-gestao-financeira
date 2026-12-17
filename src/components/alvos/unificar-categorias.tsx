"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CategoriaSelect, type CategoriaOpcao } from "@/components/ui/categoria-select";

export function UnificarCategorias({
  categorias,
  onUnificar,
}: {
  categorias: (CategoriaOpcao & { qtd: number })[];
  onUnificar: (de: string[], para: string) => Promise<void>;
}) {
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [destino, setDestino] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function alternar(rotulo: string) {
    setSelecionadas((s) => (s.includes(rotulo) ? s.filter((x) => x !== rotulo) : [...s, rotulo]));
  }

  async function aplicar() {
    if (!destino) return;
    setOcupado(true);
    try {
      await onUnificar(selecionadas, destino);
      setSelecionadas([]);
      setDestino(null);
    } finally {
      setOcupado(false);
    }
  }

  if (categorias.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhuma categoria cadastrada ainda.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">Categorias a unificar</legend>
        {categorias.map((c) => (
          <label key={c.chave} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selecionadas.includes(c.rotulo)}
              onChange={() => alternar(c.rotulo)}
            />
            {c.rotulo} <span className="text-muted-foreground">({c.qtd})</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <span className="text-sm font-medium">Rótulo de destino</span>
        <CategoriaSelect
          categorias={categorias}
          valor={destino}
          rotulo="Rótulo de destino"
          onChange={setDestino}
        />
      </div>
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={ocupado || selecionadas.length === 0 || !destino}
          onClick={() => void aplicar()}
        >
          Unificar categorias
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Só altera os alvos da vigência atual; vigências anteriores permanecem como estavam.
      </p>
    </div>
  );
}
