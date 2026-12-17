/**
 * src/core/motor/simulacao.ts — regra 8 da spec (docs/app-gestao-aportes.md
 * seção 5): apenas os NÚMEROS da alocação "antes/depois" caso o aporte seja
 * executado como sugerido. A banda de tolerância em si é responsabilidade
 * visual da UI/dashboard — o motor nunca aplica banda, apenas fornece os
 * percentuais e déficits para quem for colorir/exibir.
 */
import { chaveCategoria, rotuloCanonico } from "@/core/categoria/categoria";
import { aplicarBps } from "@/core/money";
import type { AlvoComputado } from "./deficit";
import type { AlocacaoSimulada, LinhaDivisao } from "./types";

/**
 * Calcula, para cada alvo da fila, como fica o percentual sobre o
 * patrimônio total se a divisão final for executada como sugerida. O
 * patrimônio "depois" soma apenas o dinheiro efetivamente alocado em
 * `divisaoFinal` (troco de lote/aporte abaixo do mínimo sem destino não é
 * investido neste mês, então não entra no patrimônio simulado).
 */
export function calcularSimulacaoDepois(
  filaComputada: AlvoComputado[],
  divisaoFinal: LinhaDivisao[],
  patrimonioBaseCentavos: number,
): AlocacaoSimulada[] {
  const valorAlocadoPorAlvo = new Map(divisaoFinal.map((l) => [l.alvoId, l.valorCentavos]));
  const somaAlocada = divisaoFinal.reduce((acc, l) => acc + l.valorCentavos, 0);
  const patrimonioDepoisCentavos = patrimonioBaseCentavos + somaAlocada;

  return filaComputada.map((alvo) => {
    const valorDepoisCentavos = alvo.valorAtualCentavos + (valorAlocadoPorAlvo.get(alvo.alvoId) ?? 0);
    const percentualDepoisBps =
      patrimonioDepoisCentavos > 0
        ? Math.trunc((valorDepoisCentavos * 10000) / patrimonioDepoisCentavos)
        : 0;
    const targetDepoisCentavos = aplicarBps(patrimonioDepoisCentavos, alvo.percentualBps);

    return {
      alvoId: alvo.alvoId,
      percentualAntesBps: alvo.percentualAtualBps,
      percentualDepoisBps,
      deficitDepoisCentavos: targetDepoisCentavos - valorDepoisCentavos,
    };
  });
}

// ---------------------------------------------------------------------------
// Feature 004 (US7, FR-030, research.md R11): agregação por categoria.
// Apenas AGREGA o resultado já calculado pelo motor — nenhuma regra da seção
// 5 muda. Mesma pureza: sem I/O.
// ---------------------------------------------------------------------------

/**
 * Antes/depois de um alvo, em formato de exibição. Montado por quem chama a
 * partir de `ResultadoMotor` (`simulacaoDepois` + `divisao`): `aporteCentavos`
 * é o valor final da linha de divisão do alvo (0 se não recebeu).
 */
export interface SimulacaoAlvo {
  alvoId: string;
  percentualAntesBps: number;
  aporteCentavos: number;
  percentualDepoisBps: number;
}

export interface SimulacaoCategoria {
  /** Rótulo canônico da categoria, ou "Sem categoria". */
  categoria: string;
  percentualAntesBps: number;
  aporteCentavos: number;
  percentualDepoisBps: number;
}

export const ROTULO_SEM_CATEGORIA = "Sem categoria";

/**
 * Agrega a simulação por categoria canônica (equivalentes por caixa, acento e
 * espaços; ver `chaveCategoria`): soma os bps antes/depois e os centavos do
 * aporte. Alvos sem categoria (null, vazia ou ausente de `categoriaPorAlvo`)
 * vão para "Sem categoria", sempre por último. As demais saem em ordem
 * alfabética (pt-BR). Determinística e sem mutação das entradas.
 */
export function simularPorCategoria(
  porAlvo: SimulacaoAlvo[],
  categoriaPorAlvo: Record<string, string | null>,
): SimulacaoCategoria[] {
  const rotulos = rotuloCanonico(
    porAlvo.map((a) => categoriaPorAlvo[a.alvoId]).filter((t): t is string => typeof t === "string"),
  );
  const chaveSem = chaveCategoria(ROTULO_SEM_CATEGORIA);

  const grupos = new Map<string, SimulacaoCategoria>();
  for (const alvo of porAlvo) {
    const tag = categoriaPorAlvo[alvo.alvoId];
    const chaveBruta = typeof tag === "string" ? chaveCategoria(tag) : "";
    const chave = chaveBruta === "" ? chaveSem : chaveBruta;
    const rotulo = chave === chaveSem ? ROTULO_SEM_CATEGORIA : (rotulos.get(chave) ?? (tag as string).trim());

    const atual = grupos.get(chave) ?? {
      categoria: rotulo,
      percentualAntesBps: 0,
      aporteCentavos: 0,
      percentualDepoisBps: 0,
    };
    atual.percentualAntesBps += alvo.percentualAntesBps;
    atual.aporteCentavos += alvo.aporteCentavos;
    atual.percentualDepoisBps += alvo.percentualDepoisBps;
    grupos.set(chave, atual);
  }

  return [...grupos.entries()]
    .sort(([ka], [kb]) => {
      if (ka === chaveSem) return kb === chaveSem ? 0 : 1;
      if (kb === chaveSem) return -1;
      return ka.localeCompare(kb, "pt-BR");
    })
    .map(([, v]) => v);
}
