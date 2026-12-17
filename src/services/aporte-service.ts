import { prisma } from "@/db/client";
import { getConfig, setConfig } from "@/services/config-service";
import { totalDisponivelCentavos as totalDividendosDisponivelCentavos } from "@/services/dividendo-service";
import { calcularAporte } from "@/core/motor";
import {
  listaComprasParaCsv,
  listaComprasParaTexto,
  montarListaCompras,
  type ListaCompras,
} from "@/core/aporte/lista-compras";
import {
  simularPorCategoria,
  type SimulacaoAlvo,
  type SimulacaoCategoria,
} from "@/core/motor/simulacao";
import { carregarStatusItens } from "@/services/status-itens-service";
import type {
  AjusteUsuario,
  AlvoVigente,
  CotacaoB3,
  EntradaMotor,
  LinhaDivisao,
  OrigemLinhaDivisao,
  PosicaoConsolidada,
  ResultadoMotor,
} from "@/core/motor";

// Serviço de orquestração da calculadora de aporte (T026). Camada de I/O:
// pode importar Prisma livremente, mas NUNCA é importado por src/core/**
// (o motor é lógica pura — ver eslint.config.mjs). Este módulo é responsável
// por resolver a sessão de import vigente em EntradaMotor, aplicar a regra
// de bloqueio por pendência de vínculo (FR-015) e persistir o registro do
// aporte sem jamais escrever em `posicao` (regra 9, inviolável).

/**
 * Grupos B3 (regra 7 — arredondamento por lote): quantidade sempre inteira,
 * preço derivado por cota. Ações, FIIs/Fiagros e ETFs.
 */
const GRUPOS_B3 = new Set(["ACOES", "FII_FIAGRO", "ETF"]);

/**
 * Heurística de `rendaFixa` (contracts/motor.md não lista os `tipo_grupo`
 * exaustivamente — decisão documentada aqui, conforme instrução da tarefa):
 * qualquer `tipo_grupo` que NÃO seja B3 (ações/FIIs/ETFs) nem EXTERIOR conta
 * como renda fixa (TESOURO_DIRETO, FUNDOS_INVESTIMENTO, OUTROS_FUNDOS, e
 * quaisquer outros valores opacos futuros). Um alvo é `rendaFixa` quando
 * TODAS as posições atualmente vinculadas a ele são desse tipo — um alvo
 * misto (ex.: ações + fundo no mesmo alvo) não é tratado como destino de
 * troco fracionário, já que ele próprio teria ativos sujeitos a lote.
 * Um alvo sem nenhuma posição hoje (déficit "do zero") não tem como ser
 * classificado por este método e assume `rendaFixa = false` por padrão.
 */
const GRUPOS_NAO_RENDA_FIXA = new Set([...GRUPOS_B3, "EXTERIOR"]);

/** Shape persistido em `aporte.sugestao` / `aporte.executado` (data-model.md). */
export interface LinhaAporte {
  alvo_id: string;
  nome_alvo: string;
  valor_centavos: number;
  origem: OrigemLinhaDivisao;
  cotas?: number;
  preco_centavos?: number;
}

export interface PrepararCalculadoraOutput {
  bloqueada: boolean;
  pendencias: string[];
  dividendosDisponiveisCentavos: number;
  trocoAnteriorCentavos: number;
  aporteMinimoCentavos: number;
}

export interface CalcularInput {
  valorCentavos: number;
  incluirDividendos: boolean;
  incluirTroco: boolean;
  aporteMinimoCentavos: number;
  ajustesUsuario?: AjusteUsuario[];
}

export interface CalcularOutput {
  resultado: ResultadoMotor;
  sessaoImportId: string;
  valorTotalCentavos: number;
  valorDividendosCentavos: number;
  dividendosIncluidosIds: string[];
  trocoAnteriorIncluidoCentavos: number;
  /** `resultado.divisao` já convertido para o shape persistido, com nome do alvo denormalizado. */
  sugestao: LinhaAporte[];
  /**
   * Nome de TODO alvo vigente (`contexto.alvos`, não só os presentes em
   * `sugestao`/`resultado.divisao`), indexado por `alvoId`. Necessário porque
   * `resultado.fila` (research.md / motor.md) inclui todos os alvos vigentes,
   * inclusive os que não recebem fatia (déficit <= 0) — a UI precisa resolver
   * o nome desses também, não só dos que aparecem em `divisao`. Objeto plano
   * (não `Map`) porque este valor atravessa a borda server action → client
   * component via JSON (contracts/server-actions.md), onde `Map` não
   * serializa.
   */
  nomesPorAlvoId: Record<string, string>;
  /**
   * Percentual-alvo (`AlvoVigente.percentualBps`, em bps) de TODO alvo
   * vigente, indexado por `alvoId` — mesmo padrão/motivo de `nomesPorAlvoId`
   * acima: `resultado.fila` inclui alvos sem fatia em `divisao`, e o motor
   * não devolve `percentualBps` de volta em `ResultadoMotor` (ele só entra
   * como entrada, via `contexto.alvos`), então precisa ser exposto aqui para
   * a UI não perder o dado.
   */
  percentuaisAlvoPorAlvoId: Record<string, number>;
  /** Antes/depois por alvo (feature 004, FR-030): `simulacaoDepois` + valor final da `divisao`. */
  porAlvo: SimulacaoAlvo[];
  /** `porAlvo` agregado por categoria canônica (tag dos alvos); "Sem categoria" por último. */
  porCategoria: SimulacaoCategoria[];
}

export interface RegistrarAporteInput {
  /** Sessão vigente NO MOMENTO do cálculo (vem de `CalcularOutput.sessaoImportId`) — nunca re-derivada aqui. */
  sessaoImportId: string;
  sugestao: LinhaAporte[];
  executado: LinhaAporte[];
  /**
   * OPCIONAL e apenas referência (total da tela): é IGNORADO na gravação.
   * `aporte.valor_total_centavos` = Σ `executado[].valor_centavos`, calculado aqui.
   */
  valorTotalCentavos?: number;
  valorDividendosCentavos: number;
  /** `resultado.trocoCentavos` do motor (research.md R10). */
  trocoCentavos: number;
  /** IDs de `dividendo` (aporte_id ainda null) a marcar como utilizados nesta transação. */
  dividendosIncluidosIds?: string[];
}

/**
 * Sessão de import VIGENTE mais recente (uma por `mes_referencia`, mas o
 * cálculo sempre parte da mais recente entre todos os meses).
 */
async function obterSessaoVigenteMaisRecente() {
  return prisma.sessao_import.findFirst({
    where: { status: "VIGENTE" },
    orderBy: [{ data_export: "desc" }, { criado_em: "desc" }],
  });
}

/**
 * Pendências da calculadora = o conjunto ÚNICO de pendências (feature 004,
 * FR-003, research.md R2): chaves da sessão vigente mais recente com status
 * PENDENTE (inclui chave sem `ativo_mapeado` e vínculo a alvo encerrado) +
 * posições manuais ativas PENDENTES (independentes de sessão — contam mesmo
 * sem sessão vigente). `ignorar_no_import`, fora da carteira e reserva são
 * estados resolvidos. Identificadas por `chave_export`/`chave_manual`.
 */
export async function listarPendencias(): Promise<string[]> {
  const { pendencias } = await carregarStatusItens();
  return pendencias.map((p) => p.chave);
}

/** Soma quantidades decimais (string) B3; retorna `null` se o total não for inteiro (não deveria ocorrer em B3 — research.md R6). */
function somarQuantidadesInteiras(quantidades: string[]): number | null {
  let total = 0;
  for (const quantidade of quantidades) {
    const numero = Number(quantidade);
    if (!Number.isFinite(numero)) return null;
    total += numero;
  }
  return Number.isInteger(total) ? total : null;
}

interface ContextoEntradaMotor {
  sessaoId: string;
  alvos: AlvoVigente[];
  posicoes: PosicaoConsolidada[];
  cotacoes: CotacaoB3[];
  /** Categoria (tag) de cada alvo vigente; `null` = sem categoria. */
  tagPorAlvoId: Record<string, string | null>;
}

/**
 * Monta o contexto completo (alvos, posições consolidadas e cotações B3) a
 * partir da sessão VIGENTE mais recente. Lança erro se não houver sessão ou
 * se houver qualquer pendência de vínculo — a calculadora nunca deve
 * calcular sobre uma base incompleta (FR-015).
 */
async function montarContextoEntradaMotor(): Promise<ContextoEntradaMotor> {
  const sessao = await obterSessaoVigenteMaisRecente();
  if (!sessao) {
    throw new Error(
      "Nenhuma sessão de import VIGENTE encontrada — realize um import antes de calcular o aporte.",
    );
  }

  // Combina pendências de ativo_mapeado/CSV (da sessão) com pendências de
  // posicao_manual (independentes de sessão — ver
  // listarPendenciasPosicoesManuais) — mesmo bloqueio (FR-015) para as duas
  // origens, mesma mensagem de erro.
  const pendencias = await listarPendencias();
  if (pendencias.length > 0) {
    throw new Error(
      `Calculadora bloqueada: ${pendencias.length} ativo(s) pendente(s) de vínculo (${pendencias.join(", ")}). Resolva em /vinculos antes de calcular.`,
    );
  }

  const posicoesBrutas = await prisma.posicao.findMany({
    where: { sessao_import_id: sessao.id },
  });

  const chaves = Array.from(new Set(posicoesBrutas.map((p) => p.chave_export)));
  const mapeamentos = await prisma.ativo_mapeado.findMany({
    where: { chave_export: { in: chaves } },
  });
  const mapaPorChave = new Map(mapeamentos.map((m) => [m.chave_export, m]));

  // Consolidação por chave_export (data-model.md: "em leitura, nunca
  // materializada") — mesma chave em instituições diferentes vira uma só
  // posição, somando patrimônio e acumulando as quantidades para a
  // derivação de preço por cota (B3).
  interface Consolidado {
    valorCentavos: number;
    tipoGrupo: string;
    quantidades: string[];
  }
  const consolidadoPorChave = new Map<string, Consolidado>();
  for (const p of posicoesBrutas) {
    // Regra §2.1 (contracts/motor-integracao.md): chave_export marcado
    // ignorar_no_import é excluída INTEIRAMENTE da consolidação do CSV —
    // nunca entra em posicoes[] com o dado do CSV, é substituída pela
    // posicao_manual identificada por chave_export_origem (bloco abaixo,
    // §2.2) — não pelo mesmo alvo (alvo_id fica null nesse estado).
    if (mapaPorChave.get(p.chave_export)?.ignorar_no_import) continue;

    const existente = consolidadoPorChave.get(p.chave_export);
    if (existente) {
      existente.valorCentavos += p.patrimonio_hoje_centavos;
      existente.quantidades.push(p.quantidade);
    } else {
      consolidadoPorChave.set(p.chave_export, {
        valorCentavos: p.patrimonio_hoje_centavos,
        tipoGrupo: p.tipo_grupo,
        quantidades: [p.quantidade],
      });
    }
  }

  const posicoes: PosicaoConsolidada[] = [];
  const tiposGrupoPorAlvoId = new Map<string, Set<string>>();
  const candidatosCotacaoPorAlvo = new Map<string, number[]>();

  for (const [chaveExport, dados] of consolidadoPorChave) {
    const mapeamento = mapaPorChave.get(chaveExport);

    // Reserva de emergência: EXCLUÍDA inteiramente da base que vai para o
    // motor de déficit, mesmo tratamento que ignorar_no_import recebe acima
    // (nunca entra em `posicoes[]`) — não é apenas um `foraDaCarteira: true`
    // porque não deve nem aparecer como candidata no laço de tipos/cotação
    // por alvo abaixo (alvo_id é sempre null aqui, pela invariante da
    // aplicação, então o motor já a ignoraria de qualquer forma — excluir
    // aqui só torna essa exclusão explícita, sem depender de um detalhe de
    // implementação do motor).
    if (mapeamento?.reserva_emergencia) continue;

    const alvoId = mapeamento?.alvo_id ?? null;
    const foraDaCarteira = mapeamento?.fora_da_carteira ?? false;

    posicoes.push({
      chaveExport,
      alvoId,
      foraDaCarteira,
      valorCentavos: dados.valorCentavos,
      tipoGrupo: dados.tipoGrupo,
    });

    if (!alvoId || foraDaCarteira) continue;

    const tipos = tiposGrupoPorAlvoId.get(alvoId) ?? new Set<string>();
    tipos.add(dados.tipoGrupo);
    tiposGrupoPorAlvoId.set(alvoId, tipos);

    // Regra 7 / research.md R6: cotação só para B3 (ações/FIIs/ETFs);
    // EXTERIOR e renda fixa nunca entram em `cotacoes`.
    if (GRUPOS_B3.has(dados.tipoGrupo)) {
      const quantidadeTotal = somarQuantidadesInteiras(dados.quantidades);
      if (quantidadeTotal !== null && quantidadeTotal > 0) {
        const precoCentavos = Math.round(dados.valorCentavos / quantidadeTotal);
        const lista = candidatosCotacaoPorAlvo.get(alvoId) ?? [];
        lista.push(precoCentavos);
        candidatosCotacaoPorAlvo.set(alvoId, lista);
      }
    }
  }

  // §2.2 (contracts/motor-integracao.md): posicao_manual ativas com
  // snapshot na sessão vigente entram em posicoes[] usando SEMPRE
  // valor_atual_centavos — nunca valor_investido_centavos (FR-006). Uma
  // posicao_manual ativa SEM snapshot na sessão vigente (§2.3) é omitida
  // silenciosamente (não é erro): ainda não existe dado suficiente para
  // ela entrar no cálculo deste mês.
  //
  // posicao_manual tem a MESMA máquina de estados que ativo_mapeado
  // (alvo_id: string | null, fora_da_carteira, reserva_emergencia,
  // mutuamente exclusivos) — o tratamento abaixo espelha exatamente o
  // bloco do CSV acima: reserva_emergencia exclui inteiramente de
  // posicoes[]; alvo_id null (pendente) ou fora_da_carteira entram em
  // posicoes[] mas não participam da agregação de tipos/cotação por alvo.
  const chavesConsolidadasDoCsv = new Set(consolidadoPorChave.keys());
  const chavesManuaisInseridas = new Set<string>();
  const posicoesManuaisAtivas = await prisma.posicao_manual.findMany({
    where: { ativo: true },
  });
  if (posicoesManuaisAtivas.length > 0) {
    const snapshots = await prisma.posicao_manual_valor.findMany({
      where: {
        sessao_import_id: sessao.id,
        posicao_manual_id: { in: posicoesManuaisAtivas.map((p) => p.id) },
      },
    });
    const snapshotPorPosicaoManualId = new Map(
      snapshots.map((s) => [s.posicao_manual_id, s]),
    );

    for (const posicaoManual of posicoesManuaisAtivas) {
      const snapshot = snapshotPorPosicaoManualId.get(posicaoManual.id);
      if (!snapshot) continue;

      // Guarda de colisão de identidade (fail loud, research.md R8, §2.2):
      // uma chave_manual não pode coincidir com um chave_export já
      // consolidado do CSV nem com outra chave_manual já inserida — nunca
      // somar silenciosamente duas posições distintas sob a mesma chave.
      // Checada ANTES de qualquer `continue` de reserva/pendente/fora da
      // carteira — mesmo uma posição manual que não vai para o déficit
      // precisa ser validada quanto à colisão de identidade.
      if (
        chavesConsolidadasDoCsv.has(posicaoManual.chave_manual) ||
        chavesManuaisInseridas.has(posicaoManual.chave_manual)
      ) {
        throw new Error(
          `Colisão de identidade: a chave manual "${posicaoManual.chave_manual}" coincide com um ativo já importado do CSV (ou outra posição manual) nesta sessão — corrija o cadastro da posição manual antes de calcular o aporte.`,
        );
      }
      chavesManuaisInseridas.add(posicaoManual.chave_manual);

      // Mesma máquina de estados de ativo_mapeado (bloco CSV acima):
      // reserva_emergencia exclui INTEIRAMENTE de posicoes[] — nem
      // pendente nem fora-da-carteira chegam a esse ponto se forem
      // reserva de emergência (mutuamente exclusivo com alvo_id/fora_da_carteira
      // por invariante de aplicação, mas o `continue` aqui documenta a
      // exclusão explicitamente, no mesmo padrão do bloco CSV).
      if (posicaoManual.reserva_emergencia) continue;

      const alvoId = posicaoManual.alvo_id;
      const foraDaCarteira = posicaoManual.fora_da_carteira;

      posicoes.push({
        chaveExport: posicaoManual.chave_manual,
        alvoId,
        foraDaCarteira,
        valorCentavos: snapshot.valor_atual_centavos,
        tipoGrupo: posicaoManual.tipo_grupo,
      });

      // Mesmo `if (!alvoId || foraDaCarteira) continue;` do bloco CSV:
      // posição manual pendente (alvoId null) ou fora da carteira entra em
      // posicoes[] mas não participa da agregação de tipos/cotação por
      // alvo (regra 4).
      if (!alvoId || foraDaCarteira) continue;

      const tipos = tiposGrupoPorAlvoId.get(alvoId) ?? new Set<string>();
      tipos.add(posicaoManual.tipo_grupo);
      tiposGrupoPorAlvoId.set(alvoId, tipos);
      // Nunca entra em candidatosCotacaoPorAlvo: GRUPOS_B3 não inclui
      // RENDA_FIXA_MANUAL, então posições manuais nunca são candidatas ao
      // arredondamento por lote (regra 7 — "não se aplica a posições
      // manuais"), por construção, sem caso especial de código.
    }
  }

  const alvosDb = await prisma.alvo.findMany({
    where: { vigencia_fim: null, ativo: true },
  });
  const alvos: AlvoVigente[] = alvosDb.map((a) => {
    const tipos = tiposGrupoPorAlvoId.get(a.id);
    const rendaFixa =
      tipos !== undefined &&
      tipos.size > 0 &&
      [...tipos].every((tipo) => !GRUPOS_NAO_RENDA_FIXA.has(tipo));
    return {
      alvoId: a.id,
      nome: a.nome,
      percentualBps: a.percentual_alvo_bps,
      rendaFixa,
    };
  });

  const cotacoes: CotacaoB3[] = [];
  for (const [alvoId, precos] of candidatosCotacaoPorAlvo) {
    // Limitação documentada: o contrato do motor modela cotação por ALVO
    // (não por chave_export). Se o alvo consolidar mais de um ticket B3
    // distinto (config incomum — cada alvo normalmente corresponde a 1
    // ticket), não existe um único "preço por cota" válido; nesse caso
    // omitimos a cotação para o alvo em vez de escolher um preço arbitrário
    // — ele simplesmente fica de fora do arredondamento por lote.
    if (precos.length === 1) {
      cotacoes.push({ alvoId, precoCentavos: precos[0] });
    }
  }

  const tagPorAlvoId = Object.fromEntries(alvosDb.map((a) => [a.id, a.tag]));

  return { sessaoId: sessao.id, alvos, posicoes, cotacoes, tagPorAlvoId };
}

/** Troco do arredondamento por lote do último aporte registrado (research.md R10). */
async function obterTrocoAnterior(): Promise<number> {
  const ultimoAporte = await prisma.aporte.findFirst({
    orderBy: { criado_em: "desc" },
  });
  return ultimoAporte?.troco_centavos ?? 0;
}

/**
 * Dividendos ainda não utilizados (`aporte_id = null`), com os registros
 * completos (não só a soma) porque `calcular()` precisa dos `id`s para
 * marcá-los como utilizados em `registrarAporte` (`dividendosIncluidosIds`).
 * Mantido aqui — em vez de expor uma listagem completa em
 * `dividendo-service.ts` só para isso — porque é uma query trivial e o
 * shape (`{id, valor_centavos}` do Prisma) é interno a este módulo; a SOMA
 * usada em `prepararCalculadora` (T049/T050) já delega para
 * `dividendo-service.totalDisponivelCentavos()` logo abaixo, evitando a
 * duplicação de regra de negócio que antes existia aqui.
 */
async function listarDividendosDisponiveis() {
  return prisma.dividendo.findMany({ where: { aporte_id: null } });
}

/**
 * Dados de abertura da calculadora (contracts/server-actions.md,
 * `aporte.ts`): estado de bloqueio por pendência (FR-015), oferta de
 * dividendos não utilizados (FR-030) e troco do mês anterior (R10).
 */
export async function prepararCalculadora(): Promise<PrepararCalculadoraOutput> {
  const [pendencias, dividendosDisponiveisCentavos, trocoAnteriorCentavos, aporteMinimoCentavos] =
    await Promise.all([
      listarPendencias(),
      // Delegado a dividendo-service (T049) em vez de duplicar a query de
      // soma — este módulo continua responsável apenas por buscar os
      // registros completos quando precisa dos `id`s (`listarDividendosDisponiveis`,
      // usado só por `calcular`).
      totalDividendosDisponivelCentavos(),
      obterTrocoAnterior(),
      getConfig("aporte_minimo_centavos"),
    ]);

  return {
    bloqueada: pendencias.length > 0,
    pendencias,
    dividendosDisponiveisCentavos,
    trocoAnteriorCentavos,
    aporteMinimoCentavos,
  };
}

/** Converte uma `LinhaDivisao` do motor no shape persistido (`nome_alvo` denormalizado). */
function paraLinhaAporte(linha: LinhaDivisao, nomePorAlvoId: Map<string, string>): LinhaAporte {
  const base: LinhaAporte = {
    alvo_id: linha.alvoId,
    nome_alvo: nomePorAlvoId.get(linha.alvoId) ?? linha.alvoId,
    valor_centavos: linha.valorCentavos,
    origem: linha.origem,
  };
  if (linha.cotas !== undefined) base.cotas = linha.cotas;
  if (linha.precoCentavos !== undefined) base.preco_centavos = linha.precoCentavos;
  return base;
}

/**
 * Monta a `EntradaMotor` a partir da sessão vigente (bloqueando por
 * pendência), soma dividendos/troco quando solicitado e delega ao motor
 * puro `calcularAporte`. Atualiza `aporte_minimo_centavos` na config
 * ("lembrado da última vez", data-model.md). Lança erro se a calculadora
 * estiver bloqueada — nunca calcula silenciosamente sobre base incompleta.
 */
export async function calcular(input: CalcularInput): Promise<CalcularOutput> {
  const contexto = await montarContextoEntradaMotor();

  let valorDividendosCentavos = 0;
  let dividendosIncluidosIds: string[] = [];
  if (input.incluirDividendos) {
    const disponiveis = await listarDividendosDisponiveis();
    valorDividendosCentavos = disponiveis.reduce((acc, d) => acc + d.valor_centavos, 0);
    dividendosIncluidosIds = disponiveis.map((d) => d.id);
  }

  let trocoAnteriorIncluidoCentavos = 0;
  if (input.incluirTroco) {
    trocoAnteriorIncluidoCentavos = await obterTrocoAnterior();
  }

  const valorTotalCentavos =
    input.valorCentavos + valorDividendosCentavos + trocoAnteriorIncluidoCentavos;

  const entradaMotor: EntradaMotor = {
    alvos: contexto.alvos,
    posicoes: contexto.posicoes,
    valorAporteCentavos: valorTotalCentavos,
    aporteMinimoCentavos: input.aporteMinimoCentavos,
    ajustesUsuario: input.ajustesUsuario,
    cotacoes: contexto.cotacoes.length > 0 ? contexto.cotacoes : undefined,
  };

  const resultado = calcularAporte(entradaMotor);

  // "Lembrado da última vez" (data-model.md, tabela de config).
  await setConfig("aporte_minimo_centavos", input.aporteMinimoCentavos);

  const nomePorAlvoId = new Map(contexto.alvos.map((a) => [a.alvoId, a.nome]));
  const sugestao = resultado.divisao.map((linha) => paraLinhaAporte(linha, nomePorAlvoId));
  const nomesPorAlvoId = Object.fromEntries(nomePorAlvoId);
  const percentuaisAlvoPorAlvoId = Object.fromEntries(
    contexto.alvos.map((a) => [a.alvoId, a.percentualBps]),
  );

  // Feature 004 (US7): antes/depois por alvo e por categoria. Só agrega o
  // resultado do motor (nenhuma regra muda); nada é persistido aqui.
  const aportePorAlvo = new Map(resultado.divisao.map((l) => [l.alvoId, l.valorCentavos]));
  const porAlvo: SimulacaoAlvo[] = resultado.simulacaoDepois.map((s) => ({
    alvoId: s.alvoId,
    percentualAntesBps: s.percentualAntesBps,
    aporteCentavos: aportePorAlvo.get(s.alvoId) ?? 0,
    percentualDepoisBps: s.percentualDepoisBps,
  }));
  const porCategoria = simularPorCategoria(porAlvo, contexto.tagPorAlvoId);

  return {
    resultado,
    sessaoImportId: contexto.sessaoId,
    valorTotalCentavos,
    valorDividendosCentavos,
    dividendosIncluidosIds,
    trocoAnteriorIncluidoCentavos,
    sugestao,
    nomesPorAlvoId,
    percentuaisAlvoPorAlvoId,
    porAlvo,
    porCategoria,
  };
}

/** Tipo mínimo do client de transação usado por `gerarIncrementosPendentes` (evita depender do tipo `Prisma.TransactionClient` só para esta assinatura). */
type ClienteTransacao = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Gera `incremento_valor_investido_pendente` para uma linha de `executado`
 * (contracts/motor-integracao.md §3, algoritmo de "mapeamento exclusivo").
 * Roda inteiramente dentro da transação (`tx`) de `registrarAporte` —
 * nenhuma query aqui usa o `prisma` global, para garantir atomicidade real
 * (se qualquer `create` abaixo falhar, o `aporte` inteiro reverte).
 *
 * Conjunto de elegíveis, avaliado no estado ATUAL do banco (§3.1):
 *   (a) posicao_manual WHERE alvo_id = X AND ativo = true
 *   (b) chave_export WHERE ativo_mapeado.alvo_id = X
 *         AND fora_da_carteira = false AND ignorar_no_import = false
 *         AND EXISTS ajuste_valor_investido histórico para essa chave
 *
 * n=0 → nada é criado. n=1 → incremento exclusivo (FK correspondente
 * preenchido). n>=2 → incremento ambíguo de alvo (ambos FKs null, FR-012).
 */
async function gerarIncrementosPendentes(
  tx: ClienteTransacao,
  alvoId: string,
  valorIncrementoCentavos: number,
  aporteId: string,
): Promise<void> {
  const [posicoesManuaisElegiveis, ativosMapeadosDoAlvo] = await Promise.all([
    tx.posicao_manual.findMany({
      where: { alvo_id: alvoId, ativo: true },
      select: { id: true },
    }),
    tx.ativo_mapeado.findMany({
      where: { alvo_id: alvoId, fora_da_carteira: false, ignorar_no_import: false },
      select: { chave_export: true },
    }),
  ]);

  let ajustesElegiveis: { chave_export: string }[] = [];
  if (ativosMapeadosDoAlvo.length > 0) {
    const chaves = ativosMapeadosDoAlvo.map((a) => a.chave_export);
    // "Ajuste ativo" (§3.1-b, decisão de julgamento §5.1): exige EXISTS de
    // ao menos 1 ajuste_valor_investido histórico para a chave — não
    // precisa ser da sessão vigente, só existir alguma vez.
    const chavesComHistorico = await tx.ajuste_valor_investido.findMany({
      where: { chave_export: { in: chaves } },
      select: { chave_export: true },
      distinct: ["chave_export"],
    });
    ajustesElegiveis = chavesComHistorico;
  }

  const n = posicoesManuaisElegiveis.length + ajustesElegiveis.length;
  if (n === 0) return;

  if (n === 1) {
    const dadosBase = {
      alvo_id: alvoId,
      aporte_id: aporteId,
      valor_incremento_centavos: valorIncrementoCentavos,
      aplicado: false,
    };
    if (posicoesManuaisElegiveis.length === 1) {
      await tx.incremento_valor_investido_pendente.create({
        data: { ...dadosBase, posicao_manual_id: posicoesManuaisElegiveis[0].id, chave_export: null },
      });
    } else {
      await tx.incremento_valor_investido_pendente.create({
        data: { ...dadosBase, chave_export: ajustesElegiveis[0].chave_export, posicao_manual_id: null },
      });
    }
    return;
  }

  // n >= 2: pendência ambígua, nível do alvo (FR-012) — nenhum dos dois FKs.
  await tx.incremento_valor_investido_pendente.create({
    data: {
      alvo_id: alvoId,
      chave_export: null,
      posicao_manual_id: null,
      aporte_id: aporteId,
      valor_incremento_centavos: valorIncrementoCentavos,
      aplicado: false,
    },
  });
}

/**
 * Registra o cálculo + execução declarada em transação: cria `aporte`
 * amarrado à sessão informada (permanente — NUNCA re-derivada/re-vinculada
 * aqui, mesmo que ela já não seja mais a vigente no momento do registro),
 * marca os dividendos incluídos como utilizados e gera
 * `incremento_valor_investido_pendente` para cada linha de `executado` com
 * valor > 0 (contracts/motor-integracao.md §3).
 *
 * REGRA 9 (inviolável, data-model.md): esta função NUNCA escreve em
 * `posicao` — nenhuma linha de código abaixo faz update/create/delete em
 * `posicao`, sob nenhuma circunstância. Não "corrigir" isso.
 */
export async function registrarAporte(
  input: RegistrarAporteInput,
): Promise<{ aporteId: string }> {
  for (const l of input.executado) {
    if (!Number.isInteger(l.valor_centavos) || l.valor_centavos < 0) {
      throw new Error(
        `registrarAporte: valor_centavos inválido para o alvo ${l.alvo_id} (esperado inteiro >= 0, recebido ${l.valor_centavos}).`,
      );
    }
  }
  const valorExecutadoCentavos = input.executado.reduce((soma, l) => soma + l.valor_centavos, 0);
  if (valorExecutadoCentavos <= 0) {
    throw new Error("registrarAporte: o total executado deve ser > 0.");
  }
  if (valorExecutadoCentavos < input.valorDividendosCentavos) {
    throw new Error(
      "Executado menor que os dividendos incluídos — desmarque os dividendos e recalcule.",
    );
  }

  const aporteId = await prisma.$transaction(async (tx) => {
    // Falhar alto, nunca em silêncio: antes de criar o `aporte`, confirma que
    // TODOS os `dividendosIncluidosIds` ainda estão disponíveis
    // (`aporte_id: null`). Sem essa checagem, o `updateMany` abaixo aceitaria
    // silenciosamente ids já usados por outro aporte (guarda `WHERE
    // aporte_id: null` some sem erro) — o `aporte` seria criado com
    // `valor_dividendos_centavos` divergente do que de fato foi marcado como
    // utilizado. Cenário de concorrência teórico (app single-user local),
    // mas a validação garante que a transação inteira reverte em vez de
    // persistir um registro divergente.
    if (input.dividendosIncluidosIds && input.dividendosIncluidosIds.length > 0) {
      const disponiveis = await tx.dividendo.count({
        where: { id: { in: input.dividendosIncluidosIds }, aporte_id: null },
      });
      if (disponiveis !== input.dividendosIncluidosIds.length) {
        throw new Error(
          "Um ou mais dividendos incluídos já foram utilizados em outro aporte — recalcule antes de registrar.",
        );
      }
    }

    const aporte = await tx.aporte.create({
      data: {
        sessao_import_id: input.sessaoImportId,
        valor_total_centavos: valorExecutadoCentavos,
        valor_dividendos_centavos: input.valorDividendosCentavos,
        sugestao: JSON.stringify(input.sugestao),
        executado: JSON.stringify(input.executado),
        troco_centavos: input.trocoCentavos,
      },
    });

    if (input.dividendosIncluidosIds && input.dividendosIncluidosIds.length > 0) {
      await tx.dividendo.updateMany({
        where: { id: { in: input.dividendosIncluidosIds }, aporte_id: null },
        data: { aporte_id: aporte.id },
      });
    }

    // contracts/motor-integracao.md §3: para cada linha de executado com
    // valor > 0 (linhas com 0 ou ausentes não geram pendência), gera o(s)
    // incremento_valor_investido_pendente correspondente, na MESMA
    // transação — se qualquer create falhar, o aporte inteiro reverte.
    for (const linha of input.executado) {
      if (linha.valor_centavos <= 0) continue;
      await gerarIncrementosPendentes(tx, linha.alvo_id, linha.valor_centavos, aporte.id);
    }

    return aporte.id;
  });

  return { aporteId };
}

// ---------------------------------------------------------------------------
// Feature 004 (US7): simulações salvas e lista de compras.
//
// `simulacao_aporte` guarda o que foi EXIBIDO (nunca recalcula ao reabrir) e
// NUNCA é lida pelo motor nem toca em dividendos, troco, incrementos ou
// posições: salvar/excluir/restaurar escrevem somente nessa tabela.
// ---------------------------------------------------------------------------

export interface ParametrosSimulacao {
  valorAporteCentavos: number;
  aporteMinimoCentavos: number;
  incluirDividendos: boolean;
  dividendosCentavos: number;
  incluirTroco: boolean;
  trocoCentavos: number;
  ajustes: AjusteUsuario[];
}

export interface ResultadoSimulacao {
  linhas: LinhaAporte[];
  porAlvo: SimulacaoAlvo[];
  porCategoria: SimulacaoCategoria[];
  trocoCentavos: number;
  /** Nomes dos alvos por id, gravados para reabrir sem consultar alvos (opcional). */
  nomesPorAlvoId?: Record<string, string>;
}

export interface SalvarSimulacaoInput {
  nome: string;
  sessaoImportId: string;
  parametros: ParametrosSimulacao;
  resultado: ResultadoSimulacao;
  /** Opcional; padrão = aporte + dividendos (se incluídos) + troco (se incluído). */
  valorTotalCentavos?: number;
}

export interface SimulacaoResumo {
  id: string;
  nome: string;
  criadoEm: Date;
  sessaoImportId: string;
  mesReferencia: string;
  valorTotalCentavos: number;
  sessaoAindaVigente: boolean;
}

export interface SimulacaoCompleta extends SimulacaoResumo {
  parametros: ParametrosSimulacao;
  resultado: ResultadoSimulacao;
}

/** Linha completa da tabela, serializável (JSON) — retorno de `excluirSimulacao`, entrada de `restaurarSimulacao`. */
export interface SnapshotSimulacao {
  id: string;
  nome: string;
  sessaoImportId: string;
  valorTotalCentavos: number;
  /** JSON string, exatamente como gravado. */
  parametros: string;
  /** JSON string, exatamente como gravado. */
  resultado: string;
  /** ISO 8601. */
  criadoEm: string;
}

const NOME_SIMULACAO_MAX = 80;

function validarNomeSimulacao(nome: string): string {
  const aparado = typeof nome === "string" ? nome.trim() : "";
  if (aparado.length < 1 || aparado.length > NOME_SIMULACAO_MAX) {
    throw new Error(`O nome da simulação deve ter entre 1 e ${NOME_SIMULACAO_MAX} caracteres.`);
  }
  return aparado;
}

function inteiroNaoNegativo(valor: unknown, campo: string): number {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0) {
    throw new Error(`salvarSimulacao: "${campo}" deve ser um inteiro em centavos >= 0.`);
  }
  return valor;
}

/** Salva uma simulação nomeada. Valida o nome (1–80 após trim) e que os valores são inteiros em centavos. */
export async function salvarSimulacao(input: SalvarSimulacaoInput): Promise<{ id: string }> {
  const nome = validarNomeSimulacao(input.nome);
  const p = input.parametros;
  inteiroNaoNegativo(p.valorAporteCentavos, "parametros.valorAporteCentavos");
  inteiroNaoNegativo(p.aporteMinimoCentavos, "parametros.aporteMinimoCentavos");
  inteiroNaoNegativo(p.dividendosCentavos, "parametros.dividendosCentavos");
  inteiroNaoNegativo(p.trocoCentavos, "parametros.trocoCentavos");

  p.ajustes.forEach((a, i) => inteiroNaoNegativo(a.valorCentavos, `parametros.ajustes[${i}].valorCentavos`));
  const r = input.resultado;
  r.linhas.forEach((l, i) => inteiroNaoNegativo(l.valor_centavos, `resultado.linhas[${i}].valor_centavos`));
  r.porAlvo.forEach((a, i) => {
    inteiroNaoNegativo(a.aporteCentavos, `resultado.porAlvo[${i}].aporteCentavos`);
    inteiroNaoNegativo(a.percentualAntesBps, `resultado.porAlvo[${i}].percentualAntesBps`);
    inteiroNaoNegativo(a.percentualDepoisBps, `resultado.porAlvo[${i}].percentualDepoisBps`);
  });
  r.porCategoria.forEach((c, i) => {
    inteiroNaoNegativo(c.aporteCentavos, `resultado.porCategoria[${i}].aporteCentavos`);
    inteiroNaoNegativo(c.percentualAntesBps, `resultado.porCategoria[${i}].percentualAntesBps`);
    inteiroNaoNegativo(c.percentualDepoisBps, `resultado.porCategoria[${i}].percentualDepoisBps`);
  });
  inteiroNaoNegativo(r.trocoCentavos, "resultado.trocoCentavos");

  const valorTotalCentavos = inteiroNaoNegativo(
    input.valorTotalCentavos ??
      p.valorAporteCentavos + (p.incluirDividendos ? p.dividendosCentavos : 0) + (p.incluirTroco ? p.trocoCentavos : 0),
    "valorTotalCentavos",
  );

  const sessao = await prisma.sessao_import.findUnique({ where: { id: input.sessaoImportId } });
  if (!sessao) {
    throw new Error("salvarSimulacao: sessão de import não encontrada.");
  }

  const criada = await prisma.simulacao_aporte.create({
    data: {
      nome,
      sessao_import_id: sessao.id,
      valor_total_centavos: valorTotalCentavos,
      parametros: JSON.stringify(p),
      resultado: JSON.stringify(input.resultado),
    },
  });
  return { id: criada.id };
}

type LinhaSimulacaoDb = {
  id: string;
  nome: string;
  sessao_import_id: string;
  valor_total_centavos: number;
  criado_em: Date;
  sessao_import: { mes_referencia: string; status: string };
};

function paraResumo(l: LinhaSimulacaoDb): SimulacaoResumo {
  return {
    id: l.id,
    nome: l.nome,
    criadoEm: l.criado_em,
    sessaoImportId: l.sessao_import_id,
    mesReferencia: l.sessao_import.mes_referencia,
    valorTotalCentavos: l.valor_total_centavos,
    sessaoAindaVigente: l.sessao_import.status === "VIGENTE",
  };
}

/** Simulações salvas, mais recentes primeiro. `sessaoAindaVigente` = a sessão de origem ainda é VIGENTE. */
export async function listarSimulacoes(): Promise<SimulacaoResumo[]> {
  const linhas = await prisma.simulacao_aporte.findMany({
    include: { sessao_import: { select: { mes_referencia: true, status: true } } },
    orderBy: [{ criado_em: "desc" }, { id: "desc" }],
  });
  return linhas.map(paraResumo);
}

/**
 * Reabre uma simulação: devolve os números GRAVADOS (nunca recalcula) e
 * `sessaoAindaVigente` (aviso na UI se a sessão foi substituída). `null` se
 * o id não existe.
 */
export async function obterSimulacao(id: string): Promise<SimulacaoCompleta | null> {
  const linha = await prisma.simulacao_aporte.findUnique({
    where: { id },
    include: { sessao_import: { select: { mes_referencia: true, status: true } } },
  });
  if (!linha) return null;
  return {
    ...paraResumo(linha),
    parametros: JSON.parse(linha.parametros) as ParametrosSimulacao,
    resultado: JSON.parse(linha.resultado) as ResultadoSimulacao,
  };
}

/** Exclusão física permitida (não é dado de auditoria); retorna o snapshot completo para o "Desfazer". */
export async function excluirSimulacao(id: string): Promise<{ snapshot: SnapshotSimulacao }> {
  const linha = await prisma.simulacao_aporte.findUnique({ where: { id } });
  if (!linha) {
    throw new Error("excluirSimulacao: simulação não encontrada.");
  }
  await prisma.simulacao_aporte.delete({ where: { id } });
  return {
    snapshot: {
      id: linha.id,
      nome: linha.nome,
      sessaoImportId: linha.sessao_import_id,
      valorTotalCentavos: linha.valor_total_centavos,
      parametros: linha.parametros,
      resultado: linha.resultado,
      criadoEm: linha.criado_em.toISOString(),
    },
  };
}

/** Recria a simulação excluída com os mesmos campos (id e data originais). Falha se o id já existe. */
export async function restaurarSimulacao(snapshot: SnapshotSimulacao): Promise<{ id: string }> {
  const nome = validarNomeSimulacao(snapshot.nome);
  const [existente, sessao] = await Promise.all([
    prisma.simulacao_aporte.findUnique({ where: { id: snapshot.id } }),
    prisma.sessao_import.findUnique({ where: { id: snapshot.sessaoImportId } }),
  ]);
  if (existente) {
    throw new Error("Não foi possível desfazer: a simulação já existe.");
  }
  if (!sessao) {
    throw new Error("Não foi possível desfazer: a sessão de import da simulação não existe mais.");
  }
  const criada = await prisma.simulacao_aporte.create({
    data: {
      id: snapshot.id,
      nome,
      sessao_import_id: snapshot.sessaoImportId,
      valor_total_centavos: snapshot.valorTotalCentavos,
      parametros: snapshot.parametros,
      resultado: snapshot.resultado,
      criado_em: new Date(snapshot.criadoEm),
    },
  });
  return { id: criada.id };
}

export interface GerarListaComprasOutput {
  /** Texto copiável (para a área de transferência). */
  texto: string;
  /** CSV (`;`, BOM UTF-8) — soma das linhas = total do aporte. */
  csv: string;
  lista: ListaCompras;
}

/**
 * Lista de compras do aporte (FR-034). `ativosPorAlvo` = ativos VINCULADOS
 * (status único) a cada alvo, CSV da sessão vigente + manuais ativas, em
 * ordem alfabética; alvo com vários ativos lista os candidatos sem escolher.
 */
export async function gerarListaCompras(linhas: LinhaAporte[]): Promise<GerarListaComprasOutput> {
  const { itens } = await carregarStatusItens();
  const ativosPorAlvo: Record<string, string[]> = {};
  for (const item of itens) {
    if (item.status.status !== "VINCULADO" || item.alvoId === null) continue;
    (ativosPorAlvo[item.alvoId] ??= []).push(item.chave);
  }
  for (const chaves of Object.values(ativosPorAlvo)) {
    chaves.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
  const lista = montarListaCompras(linhas, ativosPorAlvo);
  return { texto: listaComprasParaTexto(lista), csv: listaComprasParaCsv(lista), lista };
}
