import { prisma } from "@/db/client";
import {
  derivarStatus,
  ROTULO_STATUS,
  type MotivoPendencia,
  type StatusAtivo,
} from "@/core/status/status-ativo";
import { sugerirVinculos, type SugestaoVinculo } from "@/core/vinculo/sugestao";
import { carregarStatusItens } from "@/services/status-itens-service";

// Serviço de vínculo ativo↔alvo (T040): fonte da verdade para o estado de
// `ativo_mapeado` (data-model.md) — quem lista pendências/vínculos e quem
// aplica as três formas de resolução da tela de vínculos
// (contracts/server-actions.md, `vinculos.ts`). Camada de I/O: importa
// Prisma livremente; não é importado por src/core/**.
//
// `import-service.ts` (T036) é quem CRIA `ativo_mapeado` pendente para
// chaves novas — este módulo nunca cria pendências, apenas resolve
// (UPDATE/upsert) registros que já existem ou, no caso de uma chave nunca
// vista pelo import-service, cria o registro já resolvido diretamente
// (upsert defensivo: não deveria ocorrer no fluxo normal, mas evita um
// vínculo "impossível de registrar" caso a UI seja usada fora de ordem).
//
// Invariante inviolável (data-model.md, `ativo_mapeado`): `alvo_id`,
// `fora_da_carteira = true`, `reserva_emergencia = true` e
// `ignorar_no_import = true` são mutuamente exclusivos entre si — quando
// qualquer um dos três booleans é setado, `alvo_id` é sempre zerado (`null`).
// Não há exceção: `ignorar_no_import` NÃO carrega mais `alvo_id` (revertido
// — ver nota histórica abaixo). Toda escrita neste arquivo zera
// explicitamente os lados opostos antes de setar um dos estados.
//
// Nota histórica: `ignorar_no_import` chegou a preservar `alvo_id` (feature
// 002 inicial) para alimentar a heurística de `posicaoManualPendente` por
// alvo. Essa exceção causava vínculos incorretos na UI (obrigava escolher um
// alvo só para "Ignorar", mesmo quando a `posicao_manual` substituta ainda
// nem existia) e foi revertida: `posicaoManualPendente`/`IgnoradoRow.alvoId`
// agora derivam de um match EXATO via `posicao_manual.chave_export_origem`
// (ver `existePosicaoManualSubstituta` abaixo), não mais de `ativo_mapeado.alvo_id`.

/**
 * Status único (feature 004) de uma linha da tela de vínculos, indexado por
 * `chaveExport` em `ListarVinculosOutput.statusPorChave` (side-map: as linhas
 * dos baldes mantêm o shape original, retrocompatível).
 */
export interface StatusUnico {
  status: StatusAtivo;
  /** `ROTULO_STATUS[status]` — a UI exibe este texto. */
  rotuloStatus: string;
  /** Só PENDENTE (ex.: ALVO_ENCERRADO quando o alvo vinculado foi encerrado). */
  motivo?: MotivoPendencia;
}

export interface VinculoPendente {
  chaveExport: string;
  valorAtualCentavos: number;
}

export interface VinculoVinculado {
  chaveExport: string;
  alvoId: string;
  nomeAlvo: string;
  valorAtualCentavos: number;
}

export interface VinculoForaDaCarteira {
  chaveExport: string;
  valorAtualCentavos: number;
}

/**
 * Balde "reserva de emergência" (novo estado, mesmo shape de
 * `VinculoForaDaCarteira`): `chave_export` reconhecida do CSV que NÃO entra
 * em nenhum déficit/alocação por alvo, mas é um grupo ISOLADO próprio —
 * nunca misturado com `foraDaCarteira` nem com `pendentes`/`vinculados`.
 */
export interface VinculoReservaEmergencia {
  chaveExport: string;
  valorAtualCentavos: number;
}

/**
 * Balde "ignorados" (feature 002, FR-001): `chave_export` lida do CSV mas
 * excluída da consolidação porque foi (ou será) substituída por uma
 * `posicao_manual`. `valorAtualCentavos` é o valor bruto do CSV, exibido só
 * como referência — o motor usa o `valor_atual` da posição manual, nunca
 * este campo.
 *
 * `ativo_mapeado.alvo_id` é sempre `null` neste estado (invariante — ver
 * comentário no topo do arquivo), então `alvoId`/`nomeAlvo` aqui NÃO vêm do
 * `ativo_mapeado`: são derivados por match EXATO via
 * `posicao_manual.chave_export_origem = chaveExport` (campo desenhado
 * exatamente para isso — data-model.md da feature 002, `posicao_manual`).
 * `alvoId`/`nomeAlvo` são `null` quando ainda não existe nenhuma
 * `posicao_manual` ativa com esse `chave_export_origem` — o mesmo momento em
 * que `posicaoManualPendente` é `true`. Os dois campos são redundantes por
 * construção (`alvoId === null <=> posicaoManualPendente === true`);
 * `posicaoManualPendente` é mantido como campo próprio (em vez de inferido
 * pelo consumidor) porque a UI (`src/app/vinculos/page.tsx`) já depende
 * desse nome para decidir o CTA "cadastrar posição manual" vs. exibir o
 * alvo — remover o campo obrigaria a UI a reimplementar essa checagem.
 */
export interface IgnoradoRow {
  chaveExport: string;
  alvoId: string | null;
  nomeAlvo: string | null;
  valorAtualCentavos: number;
  posicaoManualPendente: boolean;
}

export interface ListarVinculosOutput {
  pendentes: VinculoPendente[];
  /**
   * ativo_mapeado PENDENTE cuja chave NÃO está na sessão vigente: continua
   * visível (para vincular/limpar), mas NÃO conta como pendência (R2).
   */
  pendentesForaDoImport: VinculoPendente[];
  vinculados: VinculoVinculado[];
  foraDaCarteira: VinculoForaDaCarteira[];
  /** Balde isolado "reserva de emergência" — ver `VinculoReservaEmergencia`. */
  reservaEmergencia: VinculoReservaEmergencia[];
  ignorados: IgnoradoRow[];
  /** Status único + rótulo de CADA linha de todos os baldes, por `chaveExport`. */
  statusPorChave: Record<string, StatusUnico>;
  /** Sugestão (R8) de cada pendente que tem candidato, por `chaveExport`. Nunca aplicada automaticamente. */
  sugestoes: Record<string, SugestaoVinculo>;
}

export type VincularAtivoInput =
  | { chaveExport: string; alvoId: string }
  | { chaveExport: string; foraDaCarteira: true }
  | { chaveExport: string; novoAlvo: { nome: string; percentualBps: number } }
  // "Ignorar (substituído por posição manual)" (feature 002, FR-001) — ação
  // de um clique, sem sub-modo de escolha de alvo: mesmo padrão de
  // `{chaveExport, foraDaCarteira: true}`/`{chaveExport, reservaEmergencia:
  // true}` (revertido de uma versão anterior que exigia `alvoId`/`novoAlvo`
  // — ver nota histórica no topo do arquivo).
  | { chaveExport: string; ignorarNoImport: true }
  // "Reserva de emergência": mesmo padrão de `{chaveExport, foraDaCarteira:
  // true}`, um estado isolado próprio (não combina com ignorarNoImport por
  // decisão explícita, fora de escopo por ora).
  | { chaveExport: string; reservaEmergencia: true };

export interface VinculoAtualizado {
  chaveExport: string;
  alvoId: string | null;
  nomeAlvo: string | null;
  foraDaCarteira: boolean;
  /** Sempre presente, mesmo padrão de `foraDaCarteira` — `true` só na forma `{reservaEmergencia: true}`. */
  reservaEmergencia: boolean;
  /**
   * Presentes apenas quando a resolução foi feita com `ignorarNoImport: true`
   * (contracts/server-actions.md) — omitidos (`undefined`) nas demais formas
   * para não alterar o shape que a tela 6.3 já consome há mais tempo.
   */
  ignorarNoImport?: boolean;
  posicaoManualPendente?: boolean;
  /** Só em `desfazerIgnorar` (feature 004): snapshot para `restaurarEstadoVinculo`. */
  snapshot?: SnapshotEstadoVinculo[];
}

/** Flags de estado de um ativo (CSV ou manual) num instante. */
export interface EstadoVinculo {
  alvoId: string | null;
  foraDaCarteira: boolean;
  reservaEmergencia: boolean;
  /** Sempre `false` para MANUAL. */
  ignorarNoImport: boolean;
}

/**
 * Registro do estado de UM ativo antes/depois de uma mudança de estado. Serve
 * ao "Desfazer" (`restaurarEstadoVinculo`): só restaura se o estado atual
 * ainda for `depois`. JSON-serializável.
 */
export interface SnapshotEstadoVinculo {
  origem: "CSV" | "MANUAL";
  /** `chave_export` (CSV) ou `chave_manual` (MANUAL). */
  chave: string;
  /** Só MANUAL. */
  posicaoManualId?: string;
  /** CSV: o `ativo_mapeado` já existia antes da ação? */
  existia: boolean;
  antes: EstadoVinculo;
  depois: EstadoVinculo;
}

export interface ChaveEmLote {
  chave: string;
  origem: "CSV" | "MANUAL";
}

export type EstadoEmLote = "FORA_DA_CARTEIRA" | "RESERVA";

/**
 * Sessão VIGENTE mais recente (mesmo critério de
 * `dashboard-service.obterSessaoVigenteMaisRecente`/
 * `aporte-service.obterSessaoVigenteMaisRecente`). Cópia intencional da
 * mesma query — não importada dos outros módulos (funções privadas deles)
 * para não acoplar os serviços por uma função interna; os três locais devem
 * permanecer idênticos se a regra mudar (só duas linhas de query, baixo
 * risco de divergência silenciosa).
 */
async function obterSessaoVigenteMaisRecente() {
  return prisma.sessao_import.findFirst({
    where: { status: "VIGENTE" },
    orderBy: [{ data_export: "desc" }, { criado_em: "desc" }],
  });
}

/**
 * Valor consolidado (soma de `patrimonio_hoje_centavos`) por `chave_export`
 * na sessão VIGENTE mais recente — mesmo padrão de consolidação de
 * `dashboard-service.classificarPosicoesDaSessao` (uma chave pode aparecer
 * em instituições diferentes; consolida-se numa posição só). Se não houver
 * nenhuma sessão VIGENTE ainda (app recém-instalado), retorna um Map vazio
 * — chamador trata ausência como `0`, nunca lança erro.
 * (Feature 004: retorna `null` — em vez de Map vazio — quando não há sessão vigente.)
 */
async function obterValorAtualPorChave(): Promise<Map<string, number> | null> {
  const sessao = await obterSessaoVigenteMaisRecente();
  if (!sessao) return null;

  const valorPorChave = new Map<string, number>();
  const posicoesBrutas = await prisma.posicao.findMany({
    where: { sessao_import_id: sessao.id },
    select: { chave_export: true, patrimonio_hoje_centavos: true },
  });

  for (const p of posicoesBrutas) {
    valorPorChave.set(
      p.chave_export,
      (valorPorChave.get(p.chave_export) ?? 0) + p.patrimonio_hoje_centavos,
    );
  }

  return valorPorChave;
}

/** Alvo (id/nome) da `posicao_manual` substituta de uma `chave_export`, ou `null` se ainda não existir. */
export interface PosicaoManualSubstituta {
  alvoId: string | null;
  nomeAlvo: string | null;
}

/**
 * Match EXATO via `posicao_manual.chave_export_origem` (data-model.md da
 * feature 002 — campo desenhado precisamente para isto): existe uma
 * `posicao_manual` ATIVA que substitui esta `chave_export` do CSV? Substitui
 * a heurística anterior por-alvo (`obterAlvoIdsComPosicaoManualAtiva`), que
 * dependia de `ativo_mapeado.alvo_id` continuar preenchido em
 * `ignorar_no_import = true` — invariante revertida (ver nota no topo do
 * arquivo). `alvoId`/`nomeAlvo` no retorno vêm da própria `posicao_manual`
 * e podem ser `null` se ela existir mas ainda estiver pendente de vínculo
 * (`posicao_manual.alvo_id = null`) — caso raro, tratado como "ainda sem
 * alvo para mostrar", não como "sem substituta".
 */
async function existePosicaoManualSubstituta(
  chaveExport: string,
): Promise<PosicaoManualSubstituta | null> {
  const substituta = await prisma.posicao_manual.findFirst({
    where: { chave_export_origem: chaveExport, ativo: true },
    include: { alvo: true },
  });
  if (!substituta) return null;
  return { alvoId: substituta.alvo_id, nomeAlvo: substituta.alvo?.nome ?? null };
}

/**
 * Versão em lote de `existePosicaoManualSubstituta`, usada por
 * `listarVinculos` para evitar N+1 queries (uma por `chave_export`
 * ignorada). Mesma semântica: chave = `chave_export_origem`, valor = alvo da
 * `posicao_manual` substituta ATIVA (ou ausente do Map quando não há
 * substituta cadastrada).
 */
async function obterPosicoesManuaisSubstitutasPorChaveOrigem(): Promise<
  Map<string, PosicaoManualSubstituta>
> {
  const substitutas = await prisma.posicao_manual.findMany({
    where: { chave_export_origem: { not: null }, ativo: true },
    include: { alvo: true },
  });

  const mapa = new Map<string, PosicaoManualSubstituta>();
  for (const p of substitutas) {
    // `chave_export_origem` é filtrado `{ not: null }` acima, então sempre
    // string aqui; TS não estreita automaticamente através do Prisma.
    if (p.chave_export_origem) {
      mapa.set(p.chave_export_origem, { alvoId: p.alvo_id, nomeAlvo: p.alvo?.nome ?? null });
    }
  }
  return mapa;
}

const ESTADO_PENDENTE: EstadoVinculo = {
  alvoId: null,
  foraDaCarteira: false,
  reservaEmergencia: false,
  ignorarNoImport: false,
};

const estadoAlvo = (alvoId: string): EstadoVinculo => ({ ...ESTADO_PENDENTE, alvoId });
const ESTADO_FORA: EstadoVinculo = { ...ESTADO_PENDENTE, foraDaCarteira: true };
const ESTADO_RESERVA: EstadoVinculo = { ...ESTADO_PENDENTE, reservaEmergencia: true };
const ESTADO_IGNORADO: EstadoVinculo = { ...ESTADO_PENDENTE, ignorarNoImport: true };

type ClienteTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

function estadoDeRegistro(r: {
  alvo_id: string | null;
  fora_da_carteira: boolean;
  reserva_emergencia: boolean;
  ignorar_no_import?: boolean;
}): EstadoVinculo {
  return {
    alvoId: r.alvo_id,
    foraDaCarteira: r.fora_da_carteira,
    reservaEmergencia: r.reserva_emergencia,
    ignorarNoImport: r.ignorar_no_import ?? false,
  };
}

function estadosIguais(a: EstadoVinculo, b: EstadoVinculo): boolean {
  return (
    a.alvoId === b.alvoId &&
    a.foraDaCarteira === b.foraDaCarteira &&
    a.reservaEmergencia === b.reservaEmergencia &&
    a.ignorarNoImport === b.ignorarNoImport
  );
}

function alvoEstaAberto(alvo: { vigencia_fim: Date | null; ativo: boolean } | null | undefined): boolean {
  return !!alvo && alvo.vigencia_fim === null && alvo.ativo;
}

function statusDeLinhaCsv(r: {
  alvo_id: string | null;
  fora_da_carteira: boolean;
  reserva_emergencia: boolean;
  ignorar_no_import: boolean;
  alvo: { vigencia_fim: Date | null; ativo: boolean } | null;
}) {
  return derivarStatus({
    origem: "CSV",
    temMapeamento: true,
    ignorar: r.ignorar_no_import,
    fora: r.fora_da_carteira,
    reserva: r.reserva_emergencia,
    alvoId: r.alvo_id,
    alvoAberto: alvoEstaAberto(r.alvo),
  });
}

/**
 * Escreve o estado COMPLETO de um `ativo_mapeado` (upsert). Regra de
 * integridade 1 (data-model.md, feature 004): toda mudança de estado zera os
 * demais flags — inclusive `ignorar_no_import` — porque `depois` carrega os
 * quatro campos. Retorna o snapshot antes/depois (base do "Desfazer").
 */
async function definirEstadoCsv(
  tx: ClienteTx,
  chaveExport: string,
  depois: EstadoVinculo,
): Promise<SnapshotEstadoVinculo> {
  const existente = await tx.ativo_mapeado.findUnique({ where: { chave_export: chaveExport } });
  const antes = existente ? estadoDeRegistro(existente) : ESTADO_PENDENTE;
  const dados = {
    alvo_id: depois.alvoId,
    fora_da_carteira: depois.foraDaCarteira,
    reserva_emergencia: depois.reservaEmergencia,
    ignorar_no_import: depois.ignorarNoImport,
  };
  await tx.ativo_mapeado.upsert({
    where: { chave_export: chaveExport },
    create: { chave_export: chaveExport, ...dados },
    update: dados,
  });
  return { origem: "CSV", chave: chaveExport, existia: existente !== null, antes, depois };
}

/**
 * Estado completo de `ativo_mapeado` (data-model.md, "Estados derivados"),
 * agrupado nos cinco baldes da tela 6.3. O balde de cada linha vem da regra
 * ÚNICA de status (`src/core/status`, feature 004): IGNORADO → FORA →
 * RESERVA → VINCULADO (alvo aberto) → PENDENTE. Vínculo a alvo encerrado
 * agora é PENDENTE (motivo ALVO_ENCERRADO). Cada linha tem `status` e
 * `rotuloStatus` em `statusPorChave`; cada pendente com candidato tem sua `sugestao` (R8) em `sugestoes`.
 *
 * Escopo de pendências (R2): havendo sessão vigente, uma linha pendente cuja
 * chave NÃO está na sessão não aparece em `pendentes` (não bloqueia nada), e
 * chaves da sessão sem nenhum `ativo_mapeado` aparecem como pendentes
 * (SEM_MAPEAMENTO) — o mesmo conjunto do painel.
 *
 * `valorAtualCentavos` = patrimônio consolidado da chave na sessão vigente
 * (0 se ausente).
 */
export async function listarVinculos(): Promise<ListarVinculosOutput> {
  const [registros, valorPorChave, substitutasPorChaveOrigem, alvosAbertos, manuaisVinculadas] =
    await Promise.all([
      prisma.ativo_mapeado.findMany({ include: { alvo: true }, orderBy: { chave_export: "asc" } }),
      obterValorAtualPorChave(),
      obterPosicoesManuaisSubstitutasPorChaveOrigem(),
      prisma.alvo.findMany({ where: { vigencia_fim: null, ativo: true }, orderBy: { criado_em: "asc" } }),
      prisma.posicao_manual.findMany({
        where: { ativo: true, alvo_id: { not: null }, fora_da_carteira: false, reserva_emergencia: false },
        include: { alvo: true },
      }),
    ]);
  const haSessao = valorPorChave !== null;
  const valores = valorPorChave ?? new Map<string, number>();

  const pendentesBase: VinculoPendente[] = [];
  const pendentesForaDoImport: VinculoPendente[] = [];
  const statusPorChave: Record<string, StatusUnico> = {};
  const vinculados: VinculoVinculado[] = [];
  const foraDaCarteira: VinculoForaDaCarteira[] = [];
  const reservaEmergencia: VinculoReservaEmergencia[] = [];
  const ignorados: IgnoradoRow[] = [];
  const chavesComRegistro = new Set<string>();

  for (const registro of registros) {
    chavesComRegistro.add(registro.chave_export);
    const valorAtualCentavos = valores.get(registro.chave_export) ?? 0;
    const resultado = statusDeLinhaCsv(registro);
    const unico: StatusUnico = {
      status: resultado.status,
      rotuloStatus: ROTULO_STATUS[resultado.status],
      ...(resultado.motivo ? { motivo: resultado.motivo } : {}),
    };

    // Pendente fora da sessão vigente não conta (R2).
    // Continua VISÍVEL em `pendentesForaDoImport` (balde próprio, não conta como pendência).
    statusPorChave[registro.chave_export] = unico;

    switch (resultado.status) {
      case "IGNORADO": {
        const substituta = substitutasPorChaveOrigem.get(registro.chave_export) ?? null;
        ignorados.push({
          chaveExport: registro.chave_export,
          alvoId: substituta?.alvoId ?? null,
          nomeAlvo: substituta?.nomeAlvo ?? null,
          valorAtualCentavos,
          posicaoManualPendente: substituta === null,
        });
        break;
      }
      case "FORA_DA_CARTEIRA":
        foraDaCarteira.push({ chaveExport: registro.chave_export, valorAtualCentavos });
        break;
      case "RESERVA":
        reservaEmergencia.push({ chaveExport: registro.chave_export, valorAtualCentavos });
        break;
      case "VINCULADO":
        vinculados.push({
          chaveExport: registro.chave_export,
          alvoId: registro.alvo_id as string,
          nomeAlvo: registro.alvo?.nome ?? (registro.alvo_id as string),
          valorAtualCentavos,
        });
        break;
      case "PENDENTE":
        // Escopo da sessão vigente (R2): pendência fora da sessão não conta.
        if (haSessao && !valores.has(registro.chave_export)) {
          pendentesForaDoImport.push({ chaveExport: registro.chave_export, valorAtualCentavos });
          break;
        }
        pendentesBase.push({ chaveExport: registro.chave_export, valorAtualCentavos });
        break;
    }
  }

  // Chaves da sessão sem nenhum ativo_mapeado: pendentes (SEM_MAPEAMENTO).
  for (const [chave, valorAtualCentavos] of [...valores.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (chavesComRegistro.has(chave)) continue;
    pendentesBase.push({ chaveExport: chave, valorAtualCentavos });
    statusPorChave[chave] = {
      status: "PENDENTE",
      rotuloStatus: ROTULO_STATUS.PENDENTE,
      motivo: "SEM_MAPEAMENTO",
    };
  }

  const vinculadosParaSugestao = [
    ...vinculados.map((v) => ({ chave: v.chaveExport, alvoId: v.alvoId })),
    ...manuaisVinculadas
      .filter((m) => alvoEstaAberto(m.alvo))
      .map((m) => ({ chave: m.chave_manual, alvoId: m.alvo_id as string })),
  ];
  const sugestoes = sugerirVinculos(
    pendentesBase.map((p) => ({ chave: p.chaveExport })),
    alvosAbertos.map((a) => ({ id: a.id, nome: a.nome })),
    vinculadosParaSugestao,
  );
  const sugestoesPorChave: Record<string, SugestaoVinculo> = {};
  for (const s of sugestoes) sugestoesPorChave[s.chave] = s;

  return {
    pendentes: pendentesBase,
    pendentesForaDoImport,
    vinculados,
    foraDaCarteira,
    reservaEmergencia,
    ignorados,
    statusPorChave,
    sugestoes: sugestoesPorChave,
  };
}

/**
 * Quantidade de pendências de CSV no escopo da sessão vigente (mesmo conjunto
 * de `listarVinculos().pendentes` e do painel, exceto manuais). Sem sessão
 * vigente, conta as linhas pendentes de `ativo_mapeado`. Mantida por
 * compatibilidade; a UI deve usar o conjunto do painel-service.
 */
export async function contarPendencias(): Promise<number> {
  const status = await carregarStatusItens();
  if (status.sessao) {
    return status.pendencias.filter((p) => p.origem === "CSV").length;
  }
  const registros = await prisma.ativo_mapeado.findMany({ include: { alvo: true } });
  return registros.filter((r) => statusDeLinhaCsv(r).status === "PENDENTE").length;
}

/** Alvo vigente (vigencia_fim = null) por id, ou null se não existir/estiver fechado. */
async function obterAlvoVigentePorId(alvoId: string) {
  return prisma.alvo.findFirst({ where: { id: alvoId, vigencia_fim: null } });
}

/**
 * Resolve o vínculo de uma `chave_export` (contracts/server-actions.md,
 * `vincularAtivo`). Em todos os casos o `ativo_mapeado` é criado ou
 * atualizado (upsert) e TODOS os flags de estado são reescritos juntos
 * (exclusão mútua; inclusive `ignorar_no_import`). O resultado inclui o
 * `snapshot` antes/depois para "Desfazer" (FR-039a; em "novo alvo" o
 * desfazer restaura só o vínculo — o alvo criado permanece).
 */
export async function vincularAtivo(input: VincularAtivoInput): Promise<VinculoAtualizado> {
  if ("ignorarNoImport" in input && input.ignorarNoImport) {
    return marcarIgnoradoNoImport(input.chaveExport);
  }
  if ("novoAlvo" in input) {
    return vincularNovoAlvo(input.chaveExport, input.novoAlvo);
  }
  if ("reservaEmergencia" in input && input.reservaEmergencia) {
    return marcarEstadoSemAlvo(input.chaveExport, ESTADO_RESERVA);
  }
  if ("alvoId" in input) {
    return vincularAlvoExistente(input.chaveExport, input.alvoId);
  }
  return marcarEstadoSemAlvo(input.chaveExport, ESTADO_FORA);
}

/** Forma `{chaveExport, alvoId}` — vincula a um alvo EXISTENTE da vigência aberta. */
async function vincularAlvoExistente(chaveExport: string, alvoId: string): Promise<VinculoAtualizado> {
  const alvo = await obterAlvoVigentePorId(alvoId);
  if (!alvo) {
    throw new Error(
      `vincularAtivo: alvo "${alvoId}" não encontrado na vigência aberta (vigencia_fim = null).`,
    );
  }
  const snapshot = await prisma.$transaction((tx) => definirEstadoCsv(tx, chaveExport, estadoAlvo(alvo.id)));
  return {
    chaveExport,
    alvoId: alvo.id,
    nomeAlvo: alvo.nome,
    foraDaCarteira: false,
    reservaEmergencia: false,
    snapshot: [snapshot],
  };
}

/** Formas `{foraDaCarteira: true}` e `{reservaEmergencia: true}` — estados sem alvo. */
async function marcarEstadoSemAlvo(chaveExport: string, estado: EstadoVinculo): Promise<VinculoAtualizado> {
  const snapshot = await prisma.$transaction((tx) => definirEstadoCsv(tx, chaveExport, estado));
  return {
    chaveExport,
    alvoId: null,
    nomeAlvo: null,
    foraDaCarteira: estado.foraDaCarteira,
    reservaEmergencia: estado.reservaEmergencia,
    snapshot: [snapshot],
  };
}

/**
 * Forma `{chaveExport, novoAlvo: {nome, percentualBps}}` — cria um alvo novo
 * na vigência aberta atual e vincula a chave a ele na MESMA transação
 * (FR-012). Não mexe na tag.
 */
async function vincularNovoAlvo(
  chaveExport: string,
  novoAlvo: { nome: string; percentualBps: number },
): Promise<VinculoAtualizado> {
  return prisma.$transaction(async (tx) => {
    const alvo = await tx.alvo.create({
      data: {
        nome: novoAlvo.nome,
        percentual_alvo_bps: novoAlvo.percentualBps,
        vigencia_inicio: new Date(),
        vigencia_fim: null,
      },
    });
    const snapshot = await definirEstadoCsv(tx, chaveExport, estadoAlvo(alvo.id));
    return {
      chaveExport,
      alvoId: alvo.id,
      nomeAlvo: alvo.nome,
      foraDaCarteira: false,
      reservaEmergencia: false,
      snapshot: [snapshot],
    };
  });
}

/**
 * Forma `{chaveExport, ignorarNoImport: true}` (feature 002, FR-001) — marca
 * `ignorar_no_import = true` e zera alvo/fora/reserva. Ação de um clique.
 */
async function marcarIgnoradoNoImport(chaveExport: string): Promise<VinculoAtualizado> {
  const snapshot = await prisma.$transaction((tx) => definirEstadoCsv(tx, chaveExport, ESTADO_IGNORADO));
  const substituta = await existePosicaoManualSubstituta(chaveExport);
  return {
    chaveExport,
    alvoId: substituta?.alvoId ?? null,
    nomeAlvo: substituta?.nomeAlvo ?? null,
    foraDaCarteira: false,
    reservaEmergencia: false,
    ignorarNoImport: true,
    posicaoManualPendente: substituta === null,
    snapshot: [snapshot],
  };
}

/**
 * "Desfazer ignorar" (feature 004, FR-024): tira o ativo de IGNORADO e o
 * devolve a PENDENTE (todos os flags zerados). Falha com erro claro se a
 * chave não existe ou não está ignorada.
 */
export async function desfazerIgnorar(chaveExport: string): Promise<VinculoAtualizado> {
  const snapshot = await prisma.$transaction(async (tx) => {
    const existente = await tx.ativo_mapeado.findUnique({ where: { chave_export: chaveExport } });
    if (!existente) {
      throw new Error(`desfazerIgnorar: ativo "${chaveExport}" não encontrado.`);
    }
    if (!existente.ignorar_no_import) {
      throw new Error(`desfazerIgnorar: o ativo "${chaveExport}" não está ignorado.`);
    }
    return definirEstadoCsv(tx, chaveExport, ESTADO_PENDENTE);
  });
  return {
    chaveExport,
    alvoId: null,
    nomeAlvo: null,
    foraDaCarteira: false,
    reservaEmergencia: false,
    ignorarNoImport: false,
    snapshot: [snapshot],
  };
}

export interface ConfirmarSugestoesOutput {
  aplicadas: { chave: string; alvoId: string; alvoNome: string }[];
  ignoradas: { chave: string; motivo: string }[];
  snapshot: SnapshotEstadoVinculo[];
}

/**
 * Aplica a sugestão PRINCIPAL de cada chave informada (FR-027). Só aplica a
 * chaves hoje pendentes que tenham sugestão para alvo aberto; as demais vão
 * em `ignoradas` com o motivo. Transacional.
 */
export async function confirmarSugestoes(chaves: string[]): Promise<ConfirmarSugestoesOutput> {
  const vinculos = await listarVinculos();
  const pendentes = new Set(vinculos.pendentes.map((p) => p.chaveExport));

  const aplicar: { chave: string; sugestao: SugestaoVinculo }[] = [];
  const ignoradas: { chave: string; motivo: string }[] = [];
  for (const chave of new Set(chaves)) {
    const sugestao = vinculos.sugestoes[chave];
    if (!pendentes.has(chave)) {
      ignoradas.push({ chave, motivo: "O ativo não está mais pendente." });
    } else if (!sugestao) {
      ignoradas.push({ chave, motivo: "Não há sugestão para este ativo." });
    } else {
      aplicar.push({ chave, sugestao });
    }
  }

  return prisma.$transaction(async (tx) => {
    const snapshot: SnapshotEstadoVinculo[] = [];
    const aplicadas: ConfirmarSugestoesOutput["aplicadas"] = [];
    for (const { chave, sugestao } of aplicar) {
      const alvo = await tx.alvo.findFirst({ where: { id: sugestao.alvoId, vigencia_fim: null, ativo: true } });
      if (!alvo) {
        ignoradas.push({ chave, motivo: "O alvo sugerido não está mais na vigência atual." });
        continue;
      }
      snapshot.push(await definirEstadoCsv(tx, chave, estadoAlvo(alvo.id)));
      aplicadas.push({ chave, alvoId: alvo.id, alvoNome: alvo.nome });
    }
    return { aplicadas, ignoradas, snapshot };
  });
}

export interface MarcarEmLoteInput {
  chaves: ChaveEmLote[];
  estado: EstadoEmLote;
}

export interface MarcarEmLoteOutput {
  afetados: number;
  /** Estado anterior/posterior de cada ativo, para `restaurarEstadoVinculo`. */
  snapshot: SnapshotEstadoVinculo[];
}

/**
 * Marca vários ativos (CSV e/ou posições manuais) como FORA_DA_CARTEIRA ou
 * RESERVA numa única transação (FR-028). Zera alvo e os demais flags de cada
 * um. Falha (sem escrever nada) se alguma posição manual não existe/está
 * encerrada.
 */
export async function marcarEmLote(input: MarcarEmLoteInput): Promise<MarcarEmLoteOutput> {
  if (input.estado !== "FORA_DA_CARTEIRA" && input.estado !== "RESERVA") {
    throw new Error(`marcarEmLote: estado inválido "${String(input.estado)}".`);
  }
  const destino = input.estado === "FORA_DA_CARTEIRA" ? ESTADO_FORA : ESTADO_RESERVA;

  return prisma.$transaction(async (tx) => {
    const snapshot: SnapshotEstadoVinculo[] = [];
    const vistos = new Set<string>();
    for (const { chave, origem } of input.chaves) {
      const id = `${origem}|${chave}`;
      if (vistos.has(id)) continue;
      vistos.add(id);

      if (origem === "CSV") {
        snapshot.push(await definirEstadoCsv(tx, chave, destino));
      } else {
        snapshot.push(await definirEstadoManual(tx, { chaveManual: chave }, destino));
      }
    }
    return { afetados: snapshot.length, snapshot };
  });
}

/**
 * Escreve o estado completo de uma `posicao_manual` ATIVA (identificada por
 * id ou `chave_manual`). Zera os demais flags (equivalente manual da regra 1).
 * Reutilizada por `posicao-manual-service`.
 */
export async function definirEstadoManual(
  tx: ClienteTx,
  ref: { posicaoManualId: string } | { chaveManual: string },
  depois: EstadoVinculo,
): Promise<SnapshotEstadoVinculo> {
  const existente = await tx.posicao_manual.findFirst({
    where: "posicaoManualId" in ref ? { id: ref.posicaoManualId } : { chave_manual: ref.chaveManual },
  });
  if (!existente) {
    throw new Error(
      `Posição manual não encontrada (${"posicaoManualId" in ref ? ref.posicaoManualId : ref.chaveManual}).`,
    );
  }
  if (!existente.ativo) {
    throw new Error(`A posição manual "${existente.chave_manual}" está encerrada e não pode mudar de estado.`);
  }
  const antes = estadoDeRegistro(existente);
  // Manual nunca é "ignorada": o flag fica sempre false.
  const final: EstadoVinculo = { ...depois, ignorarNoImport: false };
  await tx.posicao_manual.update({
    where: { id: existente.id },
    data: {
      alvo_id: final.alvoId,
      fora_da_carteira: final.foraDaCarteira,
      reserva_emergencia: final.reservaEmergencia,
    },
  });
  return {
    origem: "MANUAL",
    chave: existente.chave_manual,
    posicaoManualId: existente.id,
    existia: true,
    antes,
    depois: final,
  };
}

export { estadoAlvo as estadoVinculoAlvo, ESTADO_FORA, ESTADO_RESERVA };

/**
 * Restaura o estado ANTERIOR de cada item de um snapshot (desfazer de
 * `vincularAtivo`/`marcarEmLote`/`confirmarSugestoes`/`desfazerIgnorar`).
 * Transacional: só restaura se TODOS os itens ainda estão no estado
 * `depois` registrado — se algum mudou desde a ação, falha com erro claro e
 * nada é escrito. Para um CSV criado pela ação (`existia = false`) o registro
 * volta a "pendente" (nunca é apagado).
 */
export async function restaurarEstadoVinculo(
  snapshot: SnapshotEstadoVinculo[],
): Promise<{ restaurados: number }> {
  return prisma.$transaction(async (tx) => {
    for (const item of snapshot) {
      const atual =
        item.origem === "CSV"
          ? await tx.ativo_mapeado.findUnique({ where: { chave_export: item.chave } })
          : await tx.posicao_manual.findFirst({ where: { chave_manual: item.chave } });
      if (!atual || !estadosIguais(estadoDeRegistro(atual), item.depois)) {
        throw new Error(
          `Não foi possível desfazer: o estado de "${item.chave}" mudou desde a ação. Atualize a tela e ajuste manualmente.`,
        );
      }
      if (item.antes.alvoId !== null) {
        const alvo = await tx.alvo.findUnique({ where: { id: item.antes.alvoId } });
        if (!alvo) {
          throw new Error(`Não foi possível desfazer: o alvo anterior de "${item.chave}" não existe mais.`);
        }
      }
    }

    for (const item of snapshot) {
      if (item.origem === "CSV") {
        await definirEstadoCsv(tx, item.chave, item.antes);
      } else {
        await definirEstadoManual(tx, { chaveManual: item.chave }, item.antes);
      }
    }
    return { restaurados: snapshot.length };
  });
}
