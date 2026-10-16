/**
 * src/core/motor/arredondamento.ts — regra 7 da spec (v1,
 * docs/app-gestao-aportes.md seção 5): arredondamento por lote para ativos
 * B3 (ações/FIIs/ETFs). Para cada alvo presente em `cotacoes`,
 * `cotas = floor(valor / precoCentavos)` e `valorAjustado = cotas *
 * precoCentavos`; a soma das sobras vai para o alvo de renda fixa da fila
 * com maior déficit ou, na ausência de um, para `trocoCentavos`. Nunca se
 * aplica a EXTERIOR nem a renda fixa/Tesouro — essa exclusão é garantida
 * por quem monta `cotacoes` (nunca inclui esses alvos), não por este
 * módulo.
 *
 * Convenções adotadas (documentadas também em tests/motor/arredondamento.test.ts):
 * - Linhas com origem `AJUSTE_USUARIO` NUNCA são arredondadas: o valor que o
 *   usuário fixou (ex.: o que ele de fato executou na corretora) é preservado
 *   intacto, sem `cotas`/`precoCentavos` e sem gerar sobra.
 * - Destino da sobra: o primeiro alvo de renda fixa da fila (maior déficit)
 *   que NÃO tenha linha `AJUSTE_USUARIO` (nem zerada) — o usuário fixou aquele
 *   valor e a sobra nunca o altera. Se não houver destino elegível, a sobra
 *   vai para `trocoCentavos`.
 * - Quando a sobra cria uma linha nova para o alvo de renda fixa (que não
 *   tinha `LinhaDivisao` própria antes), a origem é `TRANSBORDO` — o
 *   contrato não define uma origem específica para "troco de lote" e o tipo
 *   `OrigemLinhaDivisao` só tem DEFICIT/TRANSBORDO/AJUSTE_USUARIO. Se a sobra
 *   for menor que `aporteMinimoCentavos`, a linha NÃO é criada (respeita a
 *   regra 5) e a sobra vai para `trocoCentavos`. Se o destino já tem linha, a
 *   sobra é somada normalmente.
 *
 * BUG REAL ENCONTRADO E CORRIGIDO (revisão T059 do calculista-aporte):
 * `CotacaoB3.precoCentavos` não era validado antes de `Math.floor(valor /
 * preco)`. Com `precoCentavos = 0`, o resultado é `Infinity` cotas e
 * `valorAjustado = Infinity * 0 = NaN`, que se propagava em silêncio por
 * `sobraTotal` e por toda a `divisao` (violando a invariante "Σ divisao +
 * troco = valorAporteCentavos" sem nenhum erro visível). Com
 * `precoCentavos` negativo, `cotas` fica negativo e `valorAjustado` vira
 * MAIOR que o valor original (`cotas * preco` = negativo * negativo =
 * positivo), inflando a linha e tornando `sobraTotal` negativo — outra
 * violação silenciosa de invariante. Seguindo o mesmo princípio já usado em
 * divisao.ts (Princípio V, "Falhar Alto, Nunca em Silêncio"): uma cotação
 * com `precoCentavos <= 0` é entrada inválida (cotação de mercado nunca é
 * zero ou negativa) e agora lança um erro explícito ANTES de qualquer
 * cálculo, em vez de produzir NaN/valores inflados sem avisar.
 */
import type { AlvoComputado } from "./deficit";
import type { CotacaoB3, LinhaDivisao } from "./types";

export interface ResultadoArredondamento {
  divisao: LinhaDivisao[];
  trocoCentavos: number;
}

/**
 * Aplica o arredondamento por lote (regra 7) sobre a divisão já calculada
 * pelas regras 3/5/6. Sem `cotacoes` (ausente ou vazio), retorna a divisão
 * original intacta e `trocoCentavos = 0` (sem arredondamento por lote).
 */
export function aplicarArredondamentoLote(
  divisaoOriginal: LinhaDivisao[],
  cotacoes: CotacaoB3[] | undefined,
  filaOrdenada: AlvoComputado[],
  aporteMinimoCentavos: number,
): ResultadoArredondamento {
  if (!cotacoes || cotacoes.length === 0) {
    return { divisao: divisaoOriginal, trocoCentavos: 0 };
  }

  for (const cotacao of cotacoes) {
    if (!Number.isInteger(cotacao.precoCentavos) || cotacao.precoCentavos <= 0) {
      throw new Error(
        `CotacaoB3.precoCentavos inválido para o alvo "${cotacao.alvoId}": esperado um inteiro positivo em centavos, recebido ${cotacao.precoCentavos}.`,
      );
    }
  }

  const cotacaoPorAlvo = new Map(cotacoes.map((c) => [c.alvoId, c.precoCentavos]));
  const divisao = divisaoOriginal.map((linha) => ({ ...linha }));

  let sobraTotal = 0;
  for (const linha of divisao) {
    const preco = cotacaoPorAlvo.get(linha.alvoId);
    if (preco === undefined || linha.valorCentavos <= 0) continue;
    // Valor fixado pelo usuário é intocável (ver cabeçalho): sem lote, sem sobra.
    if (linha.origem === "AJUSTE_USUARIO") continue;

    const cotas = Math.floor(linha.valorCentavos / preco);
    const valorAjustado = cotas * preco;
    sobraTotal += linha.valorCentavos - valorAjustado;
    linha.valorCentavos = valorAjustado;
    linha.cotas = cotas;
    linha.precoCentavos = preco;
  }

  let trocoCentavos = 0;
  if (sobraTotal > 0) {
    // Regra 7: sobra vai para o alvo de renda fixa da fila com maior
    // déficit — a fila já está ordenada por déficit desc (regra 2), então
    // o primeiro alvo elegível com rendaFixa=true é exatamente esse. Alvos
    // com linha AJUSTE_USUARIO (inclusive zerada) são pulados.
    const alvosFixados = new Set(
      divisao.filter((l) => l.origem === "AJUSTE_USUARIO").map((l) => l.alvoId),
    );
    const alvoRendaFixa = filaOrdenada.find((a) => a.rendaFixa && !alvosFixados.has(a.alvoId));
    const existente = alvoRendaFixa
      ? divisao.find((l) => l.alvoId === alvoRendaFixa.alvoId)
      : undefined;

    if (alvoRendaFixa && existente) {
      existente.valorCentavos += sobraTotal;
    } else if (alvoRendaFixa && sobraTotal >= aporteMinimoCentavos) {
      divisao.push({ alvoId: alvoRendaFixa.alvoId, valorCentavos: sobraTotal, origem: "TRANSBORDO" });
    } else {
      // Sem destino elegível, ou sobra abaixo do mínimo para criar linha nova:
      // fica registrada como troco para o mês seguinte.
      trocoCentavos = sobraTotal;
    }
  }

  // Uma linha B3 cujo valor cai a zero por arredondamento (menos que 1
  // cota) não deve permanecer como LinhaDivisao "fantasma" — mesma
  // convenção usada em divisao.ts (linhas com total 0 são omitidas),
  // exceto quando o próprio usuário fixou 0 explicitamente (regra 6).
  const divisaoFiltrada = divisao.filter(
    (l) => l.valorCentavos > 0 || l.origem === "AJUSTE_USUARIO",
  );

  return { divisao: divisaoFiltrada, trocoCentavos };
}
