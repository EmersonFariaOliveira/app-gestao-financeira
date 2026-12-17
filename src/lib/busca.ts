/** Normaliza para busca: minúsculas, sem acentos e sem espaços nas pontas (só exibição). */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
