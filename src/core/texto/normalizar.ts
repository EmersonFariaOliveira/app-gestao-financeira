/**
 * src/core/texto/normalizar.ts — helper puro compartilhado de normalização
 * de texto (feature 004). Usado por categoria (`chaveCategoria`), vínculo
 * (`normalizarNome`) e edição de alvos em lote (`validarEdicaoLote`).
 * Sem I/O.
 */

/**
 * Normalização básica: trim, colapsa qualquer sequência de espaços em branco
 * para um único espaço, remove acentos (NFD + descarta marcas combinantes) e
 * converte para minúsculas. NÃO remove pontuação.
 */
export function normalizarBasico(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
