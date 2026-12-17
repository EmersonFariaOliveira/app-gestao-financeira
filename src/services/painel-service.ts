import { prisma } from "@/db/client";
import { calcularBadges, montarChecklist, type Badges, type ResultadoChecklist } from "@/core/checklist/checklist-mensal";
import {
  verificarConsistencia,
  type AvisoConsistencia,
  type ItemConsistencia,
} from "@/core/consistencia/checagens";
import { aplicarBps, formatCentavosParaReais } from "@/core/money";
import { dadosDashboard, type AlocacaoPorAlvo, type DadosDashboardOutput } from "@/services/dashboard-service";
import {
  carregarStatusItens,
  type ItemStatus,
  type PendenciaItem,
  type SessaoVigenteResumo,
  type StatusItensCarregados,
} from "@/services/status-itens-service";

// Serviço agregador do painel (feature 004, research.md R3; contracts/
// server-actions.md "painel-service"). Faz as leituras UMA vez (sessão
// vigente, itens com status, alvos abertos, último aporte, config) e chama o
// core puro para status, avisos, checklist e badges. Camada de LEITURA PURA:
// nenhuma escrita, nenhuma regra própria — toda a regra vive em
// `src/core/status`, `src/core/consistencia` e `src/core/checklist`.

export { carregarStatusItens };
export type { ItemStatus, PendenciaItem, SessaoVigenteResumo, StatusItensCarregados };

/** Tolerância da soma dos alvos, em bps (mesma de `alvo-service`). */
const TOLERANCIA_SOMA_ALVOS_BPS = 1;

export interface BaseCalculo {
  /** Mesmo número de `patrimonioNaCarteiraCentavos` do dashboard. */
  totalNaCarteiraCentavos: number;
  descricao: string;
}

/** Alvo do bloco "Atenção agora": alocação do dashboard + falta em R$. */
export interface AlvoAtencao extends AlocacaoPorAlvo {
  /** Quanto falta (R$) para o alvo atingir o percentual-alvo sobre a base; > 0 nas maiores faltas. */
  faltaCentavos: number;
}

export interface Atencao {
  /** Alvos fora da banda de tolerância, maior |desvio| primeiro. */
  foraDaBanda: AlvoAtencao[];
  /** Até 3 alvos com maior falta em R$ (> 0), maior primeiro. */
  maioresFaltas: AlvoAtencao[];
}

export interface PainelOutput {
  sessao: SessaoVigenteResumo | null;
  baseCalculo: BaseCalculo;
  itens: ItemStatus[];
  pendencias: PendenciaItem[];
  avisos: AvisoConsistencia[];
  checklist: ResultadoChecklist;
  badges: Badges;
  atencao: Atencao;
  /** Mesma leitura do Dashboard usada para base/avisos/atenção (uma leitura coerente). */
  dashboard: DadosDashboardOutput;
}

function descricaoBase(totalCentavos: number): string {
  return (
    `Percentuais sobre ${formatCentavosParaReais(totalCentavos)} na carteira alvo ` +
    `(exclui fora da carteira, reserva de emergência e pendentes de vínculo).`
  );
}

/**
 * Valor por categoria EXATAMENTE como o Dashboard exibe (linhas de
 * `agruparAlocacaoPorTag`, rótulo/chave canônicos). A checagem SOMA_CATEGORIAS
 * compara esta soma com a base de cálculo, então pega divergências de exibição
 * (ex.: valor vinculado a alvo sem linha de alocação). Sem dados -> [].
 */
function valorPorCategoria(dashboard: DadosDashboardOutput): { categoria: string; valorCentavos: number }[] {
  if (dashboard.vazio) return [];
  return dashboard.alocacaoPorTag.map((l) => ({ categoria: l.tag, valorCentavos: l.valorAtualCentavos }));
}

function somaAlvosOk(carregado: StatusItensCarregados): boolean {
  const soma = carregado.alvosAbertos.reduce((acc, a) => acc + a.percentualBps, 0);
  return Math.abs(soma - 10000) <= TOLERANCIA_SOMA_ALVOS_BPS;
}

function montarAvisos(
  carregado: StatusItensCarregados,
  dashboard: DadosDashboardOutput,
): AvisoConsistencia[] {
  const totalNaCarteiraCentavos = dashboard.vazio ? 0 : dashboard.patrimonioNaCarteiraCentavos;
  const haSessaoVigente = carregado.sessao !== null;
  const itens: ItemConsistencia[] = carregado.itens.map((i) => ({
    chave: i.chave,
    rotulo: i.rotulo,
    origem: i.origem,
    status: i.status,
    valorCentavos: i.valorCentavos,
    alvoId: i.alvoId,
  }));
  // Manuais ativas, não pendentes, sem snapshot na sessão vigente.
  const manuaisSemValorNaSessao = carregado.itens
    .filter((i) => i.origem === "MANUAL" && i.valorCentavos === null && i.status.status !== "PENDENTE")
    .map((i) => ({ chave: i.chave, rotulo: i.rotulo }));

  return verificarConsistencia({
    alvosAbertos: carregado.alvosAbertos.map((a) => ({
      id: a.id,
      nome: a.nome,
      percentualBps: a.percentualBps,
      tag: a.tag,
    })),
    toleranciaSomaBps: TOLERANCIA_SOMA_ALVOS_BPS,
    totalNaCarteiraCentavos,
    valorPorCategoriaCentavos: haSessaoVigente ? valorPorCategoria(dashboard) : [],
    itens,
    manuaisSemValorNaSessao,
    haSessaoVigente,
  });
}

function qtdManuaisSemValor(avisos: AvisoConsistencia[]): number {
  return avisos.find((a) => a.tipo === "MANUAL_SEM_VALOR")?.itens.length ?? 0;
}

/**
 * Badges do menu (leve, usado no layout): mesma fonte do painel, sem montar
 * dashboard/checklist. Os números coincidem com os do painel completo.
 */
export async function carregarBadges(): Promise<Badges> {
  const carregado = await carregarStatusItens();
  const avisos = montarAvisos(carregado, await dadosDashboard(carregado));
  return calcularBadges({
    qtdPendencias: carregado.pendencias.length,
    qtdManuaisSemValor: qtdManuaisSemValor(avisos),
    somaAlvosOk: somaAlvosOk(carregado),
    avisos,
  });
}

function montarAtencao(
  alocacao: AlocacaoPorAlvo[],
  baseCentavos: number,
): Atencao {
  const comFalta: AlvoAtencao[] = alocacao.map((a) => ({
    ...a,
    faltaCentavos: aplicarBps(baseCentavos, a.percentualAlvoBps) - a.valorAtualCentavos,
  }));
  const foraDaBanda = comFalta
    .filter((a) => !a.dentroDaBanda)
    .sort((a, b) => Math.abs(b.desvioBps) - Math.abs(a.desvioBps) || a.nomeAlvo.localeCompare(b.nomeAlvo, "pt-BR"));
  const maioresFaltas = comFalta
    .filter((a) => a.faltaCentavos > 0)
    .sort((a, b) => b.faltaCentavos - a.faltaCentavos || a.nomeAlvo.localeCompare(b.nomeAlvo, "pt-BR"))
    .slice(0, 3);
  return { foraDaBanda, maioresFaltas };
}

/**
 * Painel completo (Dashboard): uma leitura coerente de itens/status, base de
 * cálculo, pendências, avisos, checklist, badges e bloco "Atenção agora".
 * `hoje` é injetável (testes); o padrão é a data corrente.
 */
export async function carregarPainel(
  hoje: Date = new Date(),
  /** Injetável (testes); padrão: leitura nova de `carregarStatusItens()`. */
  carregadoInjetado?: StatusItensCarregados,
): Promise<PainelOutput> {
  const carregado = carregadoInjetado ?? (await carregarStatusItens());
  const dashboard = await dadosDashboard(carregado);

  const totalNaCarteiraCentavos = dashboard.vazio ? 0 : dashboard.patrimonioNaCarteiraCentavos;
  const avisos = montarAvisos(carregado, dashboard);
  const somaOk = somaAlvosOk(carregado);
  const qtdPendencias = carregado.pendencias.length;

  // Último aporte do mês de referência vigente: aporte mais recente cuja
  // sessão tem mes_referencia == mesRef vigente (a sessão pode ter sido
  // substituída depois — o aporte continua vinculado a ela).
  let ultimoAporteDoMesRef: Date | null = null;
  if (carregado.sessao) {
    const ultimo = await prisma.aporte.findFirst({
      where: { sessao_import: { mes_referencia: carregado.sessao.mesRef } },
      orderBy: { criado_em: "desc" },
      select: { criado_em: true },
    });
    ultimoAporteDoMesRef = ultimo?.criado_em ?? null;
  }

  const vigenciaInicio = carregado.alvosAbertos.reduce<Date | null>(
    (acc, a) => (acc === null || a.vigenciaInicio > acc ? a.vigenciaInicio : acc),
    null,
  );

  const checklist = montarChecklist({
    hoje: { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 },
    mesRefVigente: carregado.sessao?.mesRef ?? null,
    qtdPendencias,
    avisos,
    somaAlvosOk: somaOk,
    vigenciaInicio,
    ultimoAporteDoMesRef,
  });

  const badges = calcularBadges({
    qtdPendencias,
    qtdManuaisSemValor: qtdManuaisSemValor(avisos),
    somaAlvosOk: somaOk,
    avisos,
  });

  // A banda da config já está aplicada em `alocacao[].dentroDaBanda` (mesmos
  // dados de alocação do dashboard).
  const atencao = dashboard.vazio
    ? { foraDaBanda: [], maioresFaltas: [] }
    : montarAtencao(dashboard.alocacao, dashboard.patrimonioNaCarteiraCentavos);

  return {
    sessao: carregado.sessao,
    baseCalculo: { totalNaCarteiraCentavos, descricao: descricaoBase(totalNaCarteiraCentavos) },
    itens: carregado.itens,
    pendencias: carregado.pendencias,
    avisos,
    checklist,
    badges,
    atencao,
    dashboard,
  };
}
