/**
 * src/core/aporte/lista-compras.ts — lista de compras exportável do aporte
 * (feature 004, FR-034; research.md R9). Lógica pura, zero I/O; dinheiro em
 * centavos inteiros.
 *
 * Decisões de borda (documentadas):
 * - `LinhaAporteCompras` espelha, estruturalmente, o shape persistido
 *   `LinhaAporte` de `aporte-service` (snake_case) sem importá-lo (o core não
 *   depende de services). Qualquer `LinhaAporte[]` é aceito.
 * - `ativosPorAlvo`: id do alvo → ativos elegíveis. 1 ativo = definido;
 *   >1 = candidatos (nunca escolhe um); 0/ausente = lista vazia (mostra-se o
 *   nome do alvo).
 * - Linhas com valor ≤ 0 são omitidas.
 * - CSV: BOM UTF-8, separador `;`, fim de linha CRLF, valores "1.234,56"
 *   (sem "R$"), candidatos unidos por " / ", coluna Cotas vazia sem lote,
 *   campos com `;`, `"` ou quebra de linha entre aspas, e uma linha final
 *   "Total;;<valor>;".
 */
import { formatCentavosParaReais } from "@/core/money";

export interface LinhaAporteCompras {
  alvo_id: string;
  nome_alvo: string;
  valor_centavos: number;
  cotas?: number;
  preco_centavos?: number;
}

export interface LinhaListaCompras {
  alvoNome: string;
  /** 1 = ativo definido; >1 = candidatos. */
  ativos: string[];
  valorCentavos: number;
  cotas?: number;
  precoUnitarioCentavos?: number;
}

export interface ListaCompras {
  linhas: LinhaListaCompras[];
  totalCentavos: number;
}

export function montarListaCompras(
  linhas: LinhaAporteCompras[],
  ativosPorAlvo: Record<string, string[]>,
): ListaCompras {
  const resultado: LinhaListaCompras[] = [];
  let totalCentavos = 0;

  for (const linha of linhas) {
    if (linha.valor_centavos <= 0) continue;
    const item: LinhaListaCompras = {
      alvoNome: linha.nome_alvo,
      ativos: [...(ativosPorAlvo[linha.alvo_id] ?? [])],
      valorCentavos: linha.valor_centavos,
    };
    if (linha.cotas !== undefined) item.cotas = linha.cotas;
    if (linha.preco_centavos !== undefined) item.precoUnitarioCentavos = linha.preco_centavos;
    resultado.push(item);
    totalCentavos += linha.valor_centavos;
  }

  return { linhas: resultado, totalCentavos };
}

function rotuloCotas(cotas: number): string {
  return `${cotas} ${cotas === 1 ? "cota" : "cotas"}`;
}

export function listaComprasParaTexto(lista: ListaCompras): string {
  const linhas = lista.linhas.map((l) => {
    const nome =
      l.ativos.length === 1
        ? l.ativos[0]
        : l.ativos.length > 1
          ? `${l.alvoNome} (${l.ativos.join(" ou ")})`
          : l.alvoNome;
    const cotas = l.cotas !== undefined ? ` (${rotuloCotas(l.cotas)})` : "";
    return `${nome} — ${formatCentavosParaReais(l.valorCentavos)}${cotas}`;
  });
  linhas.push(`Total — ${formatCentavosParaReais(lista.totalCentavos)}`);
  return linhas.join("\n");
}

function valorPtBr(centavos: number): string {
  return formatCentavosParaReais(centavos).replace(/^R\$ /, "");
}

function campoCsv(valor: string): string {
  return /[;"\r\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
}

export function listaComprasParaCsv(lista: ListaCompras): string {
  const linhas = ["Alvo;Ativo;Valor (R$);Cotas"];
  for (const l of lista.linhas) {
    linhas.push(
      [
        campoCsv(l.alvoNome),
        campoCsv(l.ativos.join(" / ")),
        valorPtBr(l.valorCentavos),
        l.cotas !== undefined ? String(l.cotas) : "",
      ].join(";"),
    );
  }
  linhas.push(`Total;;${valorPtBr(lista.totalCentavos)};`);
  return "\uFEFF" + linhas.join("\r\n");
}
