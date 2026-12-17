/**
 * src/core/categoria/categoria.ts — equivalência de categorias (tag dos
 * alvos). Feature 004, FR-036, research.md R14. Lógica pura, zero I/O.
 */
import { normalizarBasico } from "@/core/texto/normalizar";

/** Chave de comparação: trim, colapsa espaços, sem acento, minúsculas. */
export function chaveCategoria(tag: string): string {
  return normalizarBasico(tag);
}

function compararCodigo(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Para cada chave de categoria, o rótulo canônico: a grafia (aparada e com
 * espaços colapsados, preservando caixa/acento) mais usada. Empate: primeiro
 * em ordem alfabética por código de caractere (determinístico; maiúscula
 * antes de minúscula). Tags vazias são ignoradas.
 */
export function rotuloCanonico(tags: string[]): Map<string, string> {
  const contagem = new Map<string, Map<string, number>>();
  for (const tag of tags) {
    const rotulo = tag.trim().replace(/\s+/g, " ");
    const chave = chaveCategoria(rotulo);
    if (chave === "") continue;
    const porRotulo = contagem.get(chave) ?? new Map<string, number>();
    porRotulo.set(rotulo, (porRotulo.get(rotulo) ?? 0) + 1);
    contagem.set(chave, porRotulo);
  }

  const resultado = new Map<string, string>();
  // Ordem de inserção determinística (por chave), independente da entrada.
  for (const [chave, porRotulo] of [...contagem.entries()].sort((a, b) => compararCodigo(a[0], b[0]))) {
    const [melhor] = [...porRotulo.entries()].sort(
      (a, b) => b[1] - a[1] || compararCodigo(a[0], b[0]),
    );
    resultado.set(chave, melhor[0]);
  }
  return resultado;
}
