"use client";

import { useId, useMemo, useState } from "react";

import { chaveCategoria } from "@/core/categoria/categoria";
import { corParaTag } from "@/components/ui/tag-badge";
import { Input } from "@/components/ui/input";

export type CategoriaOpcao = { chave: string; rotulo: string };

function Bolinha({ rotulo }: { rotulo: string }) {
  return (
    <span
      aria-hidden
      className="size-2 shrink-0 rounded-full"
      style={{ background: corParaTag(rotulo) }}
    />
  );
}

/**
 * Combobox: escolhe categoria existente ou cria nova. Se o texto digitado é
 * equivalente (chaveCategoria) a uma existente, oferece só a existente.
 * `valor` é o rótulo da categoria selecionada (ou null).
 */
export function CategoriaSelect({
  categorias,
  valor,
  onChange,
  rotulo = "Categoria",
}: {
  categorias: CategoriaOpcao[];
  valor: string | null;
  onChange: (v: string | null) => void;
  rotulo?: string;
}) {
  const listId = useId();
  const [texto, setTexto] = useState(valor ?? "");
  const [aberto, setAberto] = useState(false);

  const chaveTexto = chaveCategoria(texto);
  const filtradas = useMemo(
    () =>
      categorias.filter(
        (c) => chaveTexto === "" || c.chave.includes(chaveTexto),
      ),
    [categorias, chaveTexto],
  );
  const equivalente = categorias.find((c) => c.chave === chaveTexto);
  const podeCriar = chaveTexto !== "" && !equivalente;

  function escolher(v: string | null) {
    setTexto(v ?? "");
    setAberto(false);
    onChange(v);
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        {valor && <Bolinha rotulo={valor} />}
        <Input
          role="combobox"
          aria-label={rotulo}
          aria-expanded={aberto}
          aria-controls={listId}
          aria-autocomplete="list"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAberto(true);
          }}
          onFocus={() => setAberto(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setAberto(false);
            if (e.key === "Enter" && aberto) {
              e.preventDefault();
              if (equivalente) escolher(equivalente.rotulo);
              else if (podeCriar) escolher(texto.trim().replace(/\s+/g, " "));
            }
          }}
          onBlur={() => setTimeout(() => setAberto(false), 150)}
        />
      </div>
      {aberto && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`Opções de ${rotulo.toLowerCase()}`}
          className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-popover p-1 text-sm shadow-md"
        >
          {filtradas.map((c) => (
            <li
              key={c.chave}
              role="option"
              aria-selected={valor === c.rotulo}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(c.rotulo)}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted"
            >
              <Bolinha rotulo={c.rotulo} />
              {c.rotulo}
              {equivalente?.chave === c.chave && chaveTexto !== "" && (
                <span className="ml-auto text-xs text-muted-foreground">
                  já existe
                </span>
              )}
            </li>
          ))}
          {podeCriar && (
            <li
              role="option"
              aria-selected={false}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(texto.trim().replace(/\s+/g, " "))}
              className="cursor-pointer rounded px-2 py-1 hover:bg-muted"
            >
              Criar &ldquo;{texto.trim()}&rdquo;
            </li>
          )}
          {valor && (
            <li
              role="option"
              aria-selected={false}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(null)}
              className="cursor-pointer rounded px-2 py-1 text-muted-foreground hover:bg-muted"
            >
              Sem categoria
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
