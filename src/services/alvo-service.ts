import type { Prisma } from "@prisma/client";
import { prisma } from "@/db/client";
import { chaveCategoria, rotuloCanonico } from "@/core/categoria/categoria";
import { derivarStatus } from "@/core/status/status-ativo";
import {
  diffVigencias,
  validarEdicaoLote,
  type DiffVigencia,
  type ResultadoValidacaoLote,
} from "@/core/vigencia/diff";

type Db = Prisma.TransactionClient;

// Serviço de gestão da carteira alvo (T045): CRUD de `alvo` restrito à
// vigência ABERTA (`vigencia_fim = null`), validação (não bloqueante) da
// soma dos percentuais vigentes, e versionamento por vigência
// (`novaVigencia`) que fecha a vigência atual, clona os alvos e re-aponta os
// vínculos de `ativo_mapeado` — tudo em uma única transação (data-model.md,
// seção 4 de docs/app-gestao-aportes.md). Camada de serviço com I/O: pode
// importar Prisma livremente, mas nunca é importada por src/core/**.

/**
 * Tolerância de arredondamento da soma dos `percentual_alvo_bps` vigentes
 * (data-model.md: "soma dos alvos da vigência ativa = 10000 (validação na
 * tela/serviço, com tolerância ±1 bps de arredondamento)"). Interpretação
 * adotada aqui, documentada explicitamente pois a spec não formaliza a
 * fórmula: **diferença absoluta ≤ 1**, i.e. `soma` é válida quando
 * `Math.abs(soma - 10000) <= 1` — cobre tanto 9999 quanto 10001 como
 * "praticamente 100%", mas nada além disso (9998/10002 já sinalizam
 * inválido). A validação nunca bloqueia o CRUD (o usuário pode estar no
 * meio de um ajuste) — ela é apenas parte do retorno de leitura/gravação.
 */
const TOLERANCIA_SOMA_BPS = 1;
const SOMA_ALVO_BPS = 10000;

function somaValida(somaBps: number): boolean {
  return Math.abs(somaBps - SOMA_ALVO_BPS) <= TOLERANCIA_SOMA_BPS;
}

/** Shape básico de `alvo` para consumo externo (camelCase, sem detalhes do Prisma). */
export interface AlvoDto {
  id: string;
  nome: string;
  percentualAlvoBps: number;
  tag: string | null;
  vigenciaInicio: Date;
  vigenciaFim: Date | null;
  ativo: boolean;
  criadoEm: Date;
}

/** `AlvoDto` com a contagem de `ativo_mapeado` que apontam para ele (FR-019). */
export interface AlvoComContagemDto extends AlvoDto {
  /**
   * Quantidade de ativos com status VINCULADO a este alvo (status único,
   * feature 004): CSV + posições manuais ativas. Mantido por retrocompat.
   */
  qtdAtivosMapeados: number;
  /** Mesmo valor de `qtdAtivosMapeados` (nome explícito). */
  qtdVinculados: number;
  /** Parcela de `qtdVinculados` que vem de posições manuais. */
  qtdManuais: number;
  /** Sempre true: a contagem inclui posições manuais ativas. */
  contagemIncluiManuais: true;
}

export interface ListarAlvosOutput {
  /**
   * Alvos **vigentes** (data-model.md: `vigencia_fim = null AND ativo =
   * true`) — a listagem principal da tela 6.4. Alvos da vigência aberta que
   * foram removidos (`ativo = false`, ver `removerAlvo`) não aparecem aqui.
   */
  alvos: AlvoComContagemDto[];
  somaBps: number;
  somaValida: boolean;
}

export interface DadosAlvo {
  nome: string;
  percentualAlvoBps: number;
  tag?: string | null;
}

/** Grupo de alvos de uma vigência fechada (mesmo par `vigencia_inicio`/`vigencia_fim`), para histórico/auditoria. */
export interface VigenciaFechadaDto {
  vigenciaInicio: Date;
  vigenciaFim: Date;
  alvos: AlvoDto[];
}

function paraAlvoDto(a: {
  id: string;
  nome: string;
  percentual_alvo_bps: number;
  tag: string | null;
  vigencia_inicio: Date;
  vigencia_fim: Date | null;
  ativo: boolean;
  criado_em: Date;
}): AlvoDto {
  return {
    id: a.id,
    nome: a.nome,
    percentualAlvoBps: a.percentual_alvo_bps,
    tag: a.tag,
    vigenciaInicio: a.vigencia_inicio,
    vigenciaFim: a.vigencia_fim,
    ativo: a.ativo,
    criadoEm: a.criado_em,
  };
}

/**
 * Normaliza uma tag recebida do usuário: string vazia/só espaço vira `null`
 * (limpa a tag), qualquer outro valor é gravado com `trim()`. Usado tanto em
 * `criarAlvo` quanto `atualizarAlvo` para que os dois pontos de escrita
 * apliquem exatamente a mesma regra.
 */
function normalizarTag(tag: string | null | undefined): string | null {
  if (tag === null || tag === undefined) return null;
  const t = tag.trim();
  return t === "" ? null : t;
}

/**
 * `vigencia_inicio` a usar para um novo alvo criado agora: se já existe
 * algum alvo na vigência aberta, o novo entra na MESMA vigência (reaproveita
 * o `vigencia_inicio` mais antigo entre os abertos); se não há nenhum alvo
 * aberto ainda (carteira nova), abre a primeira vigência agora.
 */
async function obterVigenciaInicioAberta(): Promise<Date> {
  const existente = await prisma.alvo.findFirst({
    where: { vigencia_fim: null },
    orderBy: { vigencia_inicio: "asc" },
  });
  return existente?.vigencia_inicio ?? new Date();
}

/**
 * Lista os alvos vigentes com a soma dos percentuais e o indicador de
 * validade (não bloqueante — contracts/server-actions.md, `listarAlvos`) e a
 * contagem de `ativo_mapeado` de cada um (FR-019).
 */
export async function listarAlvos(): Promise<ListarAlvosOutput> {
  const alvosVigentes = await prisma.alvo.findMany({
    where: { vigencia_fim: null, ativo: true },
    orderBy: { criado_em: "asc" },
  });

  const contagemPorAlvoId = await contarVinculadosPorAlvoId(alvosVigentes.map((a) => a.id));

  const somaBps = alvosVigentes.reduce((acc, a) => acc + a.percentual_alvo_bps, 0);

  return {
    alvos: alvosVigentes.map((a) => {
      const c = contagemPorAlvoId.get(a.id) ?? { csv: 0, manuais: 0 };
      const total = c.csv + c.manuais;
      return {
        ...paraAlvoDto(a),
        qtdAtivosMapeados: total,
        qtdVinculados: total,
        qtdManuais: c.manuais,
        contagemIncluiManuais: true as const,
      };
    }),
    somaBps,
    somaValida: somaValida(somaBps),
  };
}

/**
 * Contagem de ativos VINCULADOS por alvo aberto, via regra única de status
 * (`derivarStatus`): ativo_mapeado (CSV) e posições manuais ativas; ativos
 * ignorados/fora/reserva não contam. Os ids recebidos devem ser de alvos
 * abertos e ativos.
 */
async function contarVinculadosPorAlvoId(
  alvoIds: string[],
  db: Db | typeof prisma = prisma,
): Promise<Map<string, { csv: number; manuais: number }>> {
  const contagem = new Map<string, { csv: number; manuais: number }>();
  if (alvoIds.length === 0) return contagem;
  const entrada = (id: string) => {
    let c = contagem.get(id);
    if (!c) {
      c = { csv: 0, manuais: 0 };
      contagem.set(id, c);
    }
    return c;
  };

  const csv = await db.ativo_mapeado.findMany({ where: { alvo_id: { in: alvoIds } } });
  for (const v of csv) {
    const r = derivarStatus({
      origem: "CSV",
      temMapeamento: true,
      ignorar: v.ignorar_no_import,
      fora: v.fora_da_carteira,
      reserva: v.reserva_emergencia,
      alvoId: v.alvo_id,
      alvoAberto: true,
    });
    if (r.status === "VINCULADO" && v.alvo_id) entrada(v.alvo_id).csv += 1;
  }
  const manuais = await db.posicao_manual.findMany({
    where: { alvo_id: { in: alvoIds }, ativo: true },
  });
  for (const m of manuais) {
    const r = derivarStatus({
      origem: "MANUAL",
      temMapeamento: true,
      ignorar: false,
      fora: m.fora_da_carteira,
      reserva: m.reserva_emergencia,
      alvoId: m.alvo_id,
      alvoAberto: true,
    });
    if (r.status === "VINCULADO" && m.alvo_id) entrada(m.alvo_id).manuais += 1;
  }
  return contagem;
}

/**
 * Contagem BRUTA de vínculos por alvo (qualquer estado; manuais só ativas):
 * é o que fica pendente se o alvo sair da carteira.
 */
async function contarVinculosBrutosPorAlvo(
  alvoIds: string[],
  db: Db | typeof prisma = prisma,
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  if (alvoIds.length === 0) return out;
  const csv = await db.ativo_mapeado.findMany({ where: { alvo_id: { in: alvoIds } }, select: { alvo_id: true } });
  const man = await db.posicao_manual.findMany({
    where: { alvo_id: { in: alvoIds }, ativo: true },
    select: { alvo_id: true },
  });
  for (const v of [...csv, ...man]) {
    if (v.alvo_id) out[v.alvo_id] = (out[v.alvo_id] ?? 0) + 1;
  }
  return out;
}

/**
 * Quais `chave_export` apontam hoje para um dado alvo (FR-019) — usado pela
 * tela para mostrar "N ativos apontam para este alvo" e por confirmações de
 * remoção.
 */
export async function ativosPorAlvo(alvoId: string): Promise<string[]> {
  const vinculos = await prisma.ativo_mapeado.findMany({
    where: { alvo_id: alvoId },
    select: { chave_export: true },
  });
  return vinculos.map((v) => v.chave_export);
}

function validarDadosAlvo(dados: Partial<DadosAlvo>): void {
  if (dados.nome !== undefined && dados.nome.trim() === "") {
    throw new Error("Nome do alvo não pode ser vazio.");
  }
  if (dados.percentualAlvoBps !== undefined && !(dados.percentualAlvoBps > 0)) {
    throw new Error("percentualAlvoBps deve ser um inteiro positivo (bps).");
  }
}

/** Cria um alvo novo na vigência ABERTA (FR-017). */
export async function criarAlvo(dados: DadosAlvo): Promise<AlvoDto> {
  validarDadosAlvo(dados);
  if (!dados.nome || dados.percentualAlvoBps === undefined) {
    throw new Error("criarAlvo: nome e percentualAlvoBps são obrigatórios.");
  }

  const vigenciaInicio = await obterVigenciaInicioAberta();

  const criado = await prisma.alvo.create({
    data: {
      nome: dados.nome,
      percentual_alvo_bps: dados.percentualAlvoBps,
      tag: normalizarTag(dados.tag),
      vigencia_inicio: vigenciaInicio,
      vigencia_fim: null,
      ativo: true,
    },
  });

  return paraAlvoDto(criado);
}

/**
 * Garante que o alvo existe e pertence à vigência aberta — alvos de
 * vigência fechada são somente-leitura (data-model.md, regra de
 * integridade 1); qualquer tentativa de alterá-los é rejeitada com erro
 * claro, sem tocar no banco.
 */
async function exigirAlvoDaVigenciaAberta(alvoId: string) {
  const alvo = await prisma.alvo.findUnique({ where: { id: alvoId } });
  if (!alvo) {
    throw new Error(`Alvo "${alvoId}" não encontrado.`);
  }
  if (alvo.vigencia_fim !== null) {
    throw new Error(
      `Alvo "${alvo.nome}" pertence a uma vigência fechada (vigência encerrada em ${alvo.vigencia_fim.toISOString()}) — somente leitura. Use novaVigencia() para editar uma cópia na vigência aberta.`,
    );
  }
  return alvo;
}

/** Atualiza nome e/ou percentual de um alvo — só permitido na vigência aberta (FR-017). */
export async function atualizarAlvo(
  alvoId: string,
  dados: Partial<DadosAlvo>,
): Promise<AlvoDto> {
  validarDadosAlvo(dados);
  await exigirAlvoDaVigenciaAberta(alvoId);

  const atualizado = await prisma.alvo.update({
    where: { id: alvoId },
    data: {
      ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
      ...(dados.percentualAlvoBps !== undefined
        ? { percentual_alvo_bps: dados.percentualAlvoBps }
        : {}),
      ...(dados.tag !== undefined ? { tag: normalizarTag(dados.tag) } : {}),
    },
  });

  return paraAlvoDto(atualizado);
}

export interface ConsequenciaRemocaoAlvo {
  qtdAtivosCsv: number;
  qtdManuais: number;
  /** true = a remoção é recusada enquanto houver vínculos. */
  bloqueado: boolean;
  mensagem: string;
}

/**
 * O que acontece se o alvo for removido: conta ativos CSV (qualquer
 * `ativo_mapeado` apontando para ele) e posições manuais ativas vinculadas.
 * Mesma regra de bloqueio usada por `removerAlvo`. Não escreve nada.
 */
export async function consequenciaRemocaoAlvo(alvoId: string): Promise<ConsequenciaRemocaoAlvo> {
  const alvo = await prisma.alvo.findUnique({ where: { id: alvoId } });
  if (!alvo) throw new Error(`Alvo "${alvoId}" não encontrado.`);
  const [qtdAtivosCsv, qtdManuais] = await Promise.all([
    prisma.ativo_mapeado.count({ where: { alvo_id: alvoId } }),
    prisma.posicao_manual.count({ where: { alvo_id: alvoId, ativo: true } }),
  ]);
  const qtd = qtdAtivosCsv + qtdManuais;
  if (qtd > 0) {
    return {
      qtdAtivosCsv,
      qtdManuais,
      bloqueado: true,
      mensagem: `Não é possível remover o alvo '${alvo.nome}': há ${qtd} ativo(s)/posição(ões) manual(is) vinculado(s) a ele. Revincule-os a outro alvo ou marque como fora da carteira antes de remover.`,
    };
  }
  return {
    qtdAtivosCsv,
    qtdManuais,
    bloqueado: false,
    mensagem: `O alvo '${alvo.nome}' não tem ativos vinculados e pode ser removido.`,
  };
}

/**
 * Desfaz a remoção de um alvo (`ativo = false` → `true`). Só vale para alvo da
 * vigência aberta; alvo de vigência fechada → erro claro. Idempotente se já
 * estiver ativo.
 */
export async function reativarAlvo(alvoId: string): Promise<AlvoDto> {
  const alvo = await exigirAlvoDaVigenciaAberta(alvoId);
  if (alvo.ativo) return paraAlvoDto(alvo);
  const reativado = await prisma.alvo.update({ where: { id: alvoId }, data: { ativo: true } });
  return paraAlvoDto(reativado);
}

/**
 * Remove um alvo da vigência aberta. Implementado como **soft delete**
 * (`ativo = false`), nunca `DELETE` físico: o campo `ativo` existe
 * exatamente para isso (data-model.md define "alvos vigentes" como
 * `vigencia_fim = null AND ativo = true`), e um `DELETE` quebraria a FK de
 * qualquer `ativo_mapeado` que já aponte para ele. Só permitido na vigência
 * aberta — remover um alvo de vigência fechada é rejeitado (somente
 * leitura, histórico nunca é alterado).
 *
 * Bloqueia a remoção (sem tocar no banco) se ainda existir algum
 * `ativo_mapeado` ou `posicao_manual` ativa (`ativo: true`) vinculada a
 * este alvo (`alvo_id` = id do alvo; manuais inativas não bloqueiam): um alvo
 * removido é filtrado da lista de `alvos` usada pelo motor
 * (`aporte-service.montarContextoEntradaMotor`, `ativo: true`), mas o
 * patrimônio da chave vinculada continua entrando em
 * `patrimonioBaseCentavos` (regra 1) sem nunca ser creditado a nenhum alvo
 * real na fila/divisão — um "vínculo zumbi" que distorce o déficit de todos
 * os alvos em silêncio, violando a regra 4 (seção 5: ativos fora da
 * carteira alvo não participam da base) e o princípio de "falhar alto,
 * nunca em silêncio". Seguindo o mesmo padrão já usado para vigência
 * fechada (recusar com erro claro em vez de decidir sozinho o que fazer com
 * os vínculos), a resolução (revincular a outro alvo ou marcar fora da
 * carteira) é responsabilidade do usuário via tela de vínculos — este
 * serviço nunca reassocia automaticamente.
 */
export async function removerAlvo(alvoId: string): Promise<AlvoDto> {
  await exigirAlvoDaVigenciaAberta(alvoId);

  const consequencia = await consequenciaRemocaoAlvo(alvoId);
  if (consequencia.bloqueado) {
    throw new Error(consequencia.mensagem);
  }

  const removido = await prisma.alvo.update({
    where: { id: alvoId },
    data: { ativo: false },
  });

  return paraAlvoDto(removido);
}

/**
 * "A carteira de referência mudou" (seção 6.4 / FR-018): fecha a vigência
 * atual (seta `vigencia_fim` em TODOS os alvos com `vigencia_fim = null`,
 * inclusive os já removidos/`ativo = false` — fazem parte da mesma
 * vigência e precisam ser fechados junto) e clona cada um deles numa nova
 * vigência aberta (mesmo nome/percentual/`ativo`, novo id, `vigencia_inicio
 * = agora`, `vigencia_fim = null`). Na mesma transação, re-aponta todo
 * `ativo_mapeado.alvo_id` e `posicao_manual.alvo_id` que apontava para um alvo antigo (agora fechado)
 * para o clone correspondente — a correspondência é feita 1:1 pelo id
 * original capturado no momento da clonagem, o que é estritamente
 * equivalente a "casar pelo nome" (cada clone nasce com o MESMO `nome` do
 * seu original) mas sem ambiguidade caso dois alvos abertos compartilhem o
 * mesmo nome.
 *
 * Lança erro se não houver vigência aberta para fechar (nada a versionar).
 */
export async function novaVigencia(): Promise<{ alvos: AlvoDto[] }> {
  const clones = await prisma.$transaction(async (tx) => {
    const abertos = await tx.alvo.findMany({ where: { vigencia_fim: null } });
    if (abertos.length === 0) {
      throw new Error("novaVigencia: não há vigência aberta para fechar.");
    }

    const agora = new Date();

    await tx.alvo.updateMany({
      where: { id: { in: abertos.map((a) => a.id) } },
      data: { vigencia_fim: agora },
    });

    const clonesCriados: Awaited<ReturnType<typeof tx.alvo.create>>[] = [];
    for (const alvoAntigo of abertos) {
      const clone = await tx.alvo.create({
        data: {
          nome: alvoAntigo.nome,
          percentual_alvo_bps: alvoAntigo.percentual_alvo_bps,
          tag: alvoAntigo.tag,
          vigencia_inicio: agora,
          vigencia_fim: null,
          ativo: alvoAntigo.ativo,
          origem_alvo_id: alvoAntigo.id,
        },
      });
      clonesCriados.push(clone);

      // Re-aponta os vínculos que apontavam para o alvo antigo (id original,
      // capturado antes do fechamento) para o clone correspondente. Vale tanto
      // para ativos importados (ativo_mapeado) quanto para posições manuais
      // (posicao_manual); sem isso o Dashboard (que agrega pelo id do alvo
      // vigente) ignora as posições manuais, embora elas somem no total.
      await tx.ativo_mapeado.updateMany({
        where: { alvo_id: alvoAntigo.id },
        data: { alvo_id: clone.id },
      });
      await tx.posicao_manual.updateMany({
        where: { alvo_id: alvoAntigo.id },
        data: { alvo_id: clone.id },
      });
    }

    await tx.vigencia_alvo.create({ data: { inicio: agora, desvinculados: "[]" } });

    return clonesCriados;
  });

  return { alvos: clones.map(paraAlvoDto) };
}

/**
 * Histórico das vigências já fechadas, agrupado por par
 * (`vigencia_inicio`, `vigencia_fim`) — cada grupo representa uma vigência
 * inteira que foi encerrada de uma vez por `novaVigencia()`. Nunca inclui
 * `DELETE`: alvos de vigência fechada continuam para sempre no banco,
 * acessíveis para auditoria/leitura (data-model.md, regra de integridade 1).
 */
export async function listarVigenciasFechadas(): Promise<VigenciaFechadaDto[]> {
  const fechados = await prisma.alvo.findMany({
    where: { vigencia_fim: { not: null } },
    orderBy: [{ vigencia_inicio: "asc" }, { criado_em: "asc" }],
  });

  const grupos = new Map<string, typeof fechados>();
  for (const alvo of fechados) {
    const chave = `${alvo.vigencia_inicio.toISOString()}|${alvo.vigencia_fim!.toISOString()}`;
    const lista = grupos.get(chave);
    if (lista) {
      lista.push(alvo);
    } else {
      grupos.set(chave, [alvo]);
    }
  }

  return Array.from(grupos.values()).map((alvos) => ({
    vigenciaInicio: alvos[0].vigencia_inicio,
    vigenciaFim: alvos[0].vigencia_fim!,
    alvos: alvos.map(paraAlvoDto),
  }));
}

/**
 * Tags distintas já usadas em QUALQUER alvo (todas as vigências, não só a
 * aberta — vigências fechadas também alimentam a sugestão, já que a
 * categorização do usuário tende a se repetir ao longo do tempo), não-nulas,
 * ordenadas alfabeticamente. Alimenta o autocomplete de tag na UI (6.4).
 */
export async function listarTagsExistentes(): Promise<string[]> {
  const registros = await prisma.alvo.findMany({
    where: { tag: { not: null } },
    select: { tag: true },
    distinct: ["tag"],
  });

  return registros
    .map((r) => r.tag)
    .filter((t): t is string => t !== null)
    .sort((a, b) => a.localeCompare(b));
}


// ---------------------------------------------------------------------------
// Categorias (feature 004, FR-036, research R14)
// ---------------------------------------------------------------------------

export interface CategoriaDto {
  chave: string;
  rotulo: string;
  /** Quantidade de alvos (todas as vigências) com a categoria. */
  qtd: number;
}

/** Categorias existentes em todas as vigências, agrupadas por equivalência, com rótulo canônico. */
export async function listarCategorias(): Promise<CategoriaDto[]> {
  const registros = await prisma.alvo.findMany({
    where: { tag: { not: null } },
    select: { tag: true },
  });
  const tags = registros.map((r) => r.tag).filter((t): t is string => t !== null);
  const rotulos = rotuloCanonico(tags);
  const qtd = new Map<string, number>();
  for (const t of tags) {
    const chave = chaveCategoria(t);
    if (chave === "") continue;
    qtd.set(chave, (qtd.get(chave) ?? 0) + 1);
  }
  return [...rotulos.entries()]
    .map(([chave, rotulo]) => ({ chave, rotulo, qtd: qtd.get(chave) ?? 0 }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo));
}

/**
 * Renomeia para `para` a tag de todos os alvos **da vigência aberta** cuja
 * categoria é equivalente a alguma de `de` (ou à própria `para`). Vigências
 * fechadas nunca são reescritas.
 */
export async function unificarCategorias(
  de: string[],
  para: string,
): Promise<{ alvosAtualizados: number }> {
  const destino = para.trim().replace(/\s+/g, " ");
  if (destino === "") throw new Error("Informe o nome da categoria de destino.");
  const chaves = new Set([...de, destino].map(chaveCategoria).filter((c) => c !== ""));
  const abertos = await prisma.alvo.findMany({
    where: { vigencia_fim: null, tag: { not: null } },
    select: { id: true, tag: true },
  });
  const ids = abertos
    .filter((a) => a.tag !== null && chaves.has(chaveCategoria(a.tag)) && a.tag !== destino)
    .map((a) => a.id);
  if (ids.length > 0) {
    await prisma.alvo.updateMany({ where: { id: { in: ids } }, data: { tag: destino } });
  }
  return { alvosAtualizados: ids.length };
}

// ---------------------------------------------------------------------------
// Edição em lote / nova vigência com linhagem (feature 004, R6/R7)
// ---------------------------------------------------------------------------

export interface LinhaLoteInput {
  /** Id do alvo ABERTO de que esta linha descende; null/ausente = alvo novo. */
  origemAlvoId?: string | null;
  nome: string;
  percentualBps: number;
  tag?: string | null;
}

export interface NovaVigenciaEmLoteInput {
  nome?: string;
  descricao?: string;
  linhas: LinhaLoteInput[];
}

export interface VinculoDesvinculado {
  tipo: "CSV" | "MANUAL";
  id: string;
  alvoIdAnterior: string;
}

export interface PrevisaoEdicaoLote {
  validacao: ResultadoValidacaoLote;
  diff: DiffVigencia;
  /** Quantidade de ativos/posições que ficarão pendentes (vínculos de alvos removidos). */
  qtdFicamPendentes: number;
}

type AlvoRow = Awaited<ReturnType<typeof prisma.alvo.findMany>>[number];

/**
 * Resolve a origem de cada linha: `origemAlvoId` informado deve apontar para
 * um alvo aberto ativo (e não repetir); linhas sem origem são alvos NOVOS
 * (FR-024: sem casamento por nome).
 */
function resolverOrigens(
  linhas: LinhaLoteInput[],
  abertosAtivos: AlvoRow[],
): { origens: (string | null)[]; erros: string[] } {
  const porId = new Map(abertosAtivos.map((a) => [a.id, a]));
  const usados = new Set<string>();
  const origens: (string | null)[] = linhas.map(() => null);
  const erros: string[] = [];
  linhas.forEach((l, i) => {
    if (l.origemAlvoId == null) return;
    if (!porId.has(l.origemAlvoId)) {
      erros.push(`Linha ${i + 1}: origemAlvoId "${l.origemAlvoId}" não é um alvo vigente.`);
    } else if (usados.has(l.origemAlvoId)) {
      erros.push(`Linha ${i + 1}: o alvo de origem foi usado em mais de uma linha.`);
    } else {
      usados.add(l.origemAlvoId);
      origens[i] = l.origemAlvoId;
    }
  });
  // FR-024: identificação pela linha, não pelo nome — sem origem = alvo novo.
  return { origens, erros };
}

function aoDiff(abertosAtivos: AlvoRow[], linhas: LinhaLoteInput[], origens: (string | null)[], qtd: Record<string, number>) {
  return diffVigencias(
    abertosAtivos.map((a) => ({ id: a.id, nome: a.nome, percentualBps: a.percentual_alvo_bps, tag: a.tag })),
    linhas.map((l, i) => ({
      // FR-024: sem origem = alvo novo; sentinela não-nula evita o fallback por nome do diff (legado).
      origemAlvoId: origens[i] ?? `__novo__:${i}`,
      nome: l.nome,
      percentualBps: l.percentualBps,
      tag: l.tag ?? null,
    })),
    qtd,
  );
}

/** Prévia da edição em lote (sem escrita): validação + diff contra a vigência aberta. */
export async function previsualizarEdicaoLote(linhas: LinhaLoteInput[]): Promise<PrevisaoEdicaoLote> {
  const abertosAtivos = await prisma.alvo.findMany({
    where: { vigencia_fim: null, ativo: true },
    orderBy: { criado_em: "asc" },
  });
  const { origens, erros } = resolverOrigens(linhas, abertosAtivos);
  const validacao = validarEdicaoLote(linhas.map((l) => ({ nome: l.nome, percentualBps: l.percentualBps, tag: l.tag })));
  for (const mensagem of erros) validacao.erros.push({ mensagem });
  if (erros.length > 0) validacao.ok = false;
  const qtd = await contarVinculosBrutosPorAlvo(abertosAtivos.map((a) => a.id));
  const diff = aoDiff(abertosAtivos, linhas, origens, qtd);
  return {
    validacao,
    diff,
    qtdFicamPendentes: diff.sairam.reduce((acc, s) => acc + s.qtdVinculos, 0),
  };
}

/**
 * Abre uma nova vigência a partir de um conjunto completo de linhas (editor em
 * lote), em UMA transação: valida (recusa se inválido), fecha todos os alvos
 * abertos, cria os novos com linhagem (`origem_alvo_id`), registra
 * `vigencia_alvo`, re-aponta os vínculos (CSV e manuais) dos alvos mantidos e
 * zera `alvo_id` dos vínculos de alvos removidos (registrados em
 * `desvinculados`, para o desfazer). Aceita não haver vigência aberta
 * (primeira carteira).
 */
export async function novaVigenciaEmLote(
  input: NovaVigenciaEmLoteInput,
): Promise<{ alvos: AlvoDto[]; desvinculados: VinculoDesvinculado[] }> {
  return prisma.$transaction(async (tx) => {
    const abertos = await tx.alvo.findMany({ where: { vigencia_fim: null }, orderBy: { criado_em: "asc" } });
    const abertosAtivos = abertos.filter((a) => a.ativo);
    const { origens, erros } = resolverOrigens(input.linhas, abertosAtivos);
    const validacao = validarEdicaoLote(
      input.linhas.map((l) => ({ nome: l.nome, percentualBps: l.percentualBps, tag: l.tag })),
    );
    const mensagens = [...validacao.erros.map((e) => e.mensagem), ...erros];
    if (!validacao.ok || erros.length > 0) {
      throw new Error(`Edição em lote inválida: ${mensagens.join(" ")}`);
    }

    const agora = new Date();
    if (abertos.length > 0) {
      await tx.alvo.updateMany({
        where: { id: { in: abertos.map((a) => a.id) } },
        data: { vigencia_fim: agora },
      });
    }

    const criados: AlvoRow[] = [];
    for (let i = 0; i < input.linhas.length; i++) {
      const l = input.linhas[i];
      const novo = await tx.alvo.create({
        data: {
          nome: l.nome.trim(),
          percentual_alvo_bps: l.percentualBps,
          tag: normalizarTag(l.tag),
          vigencia_inicio: agora,
          vigencia_fim: null,
          ativo: true,
          origem_alvo_id: origens[i],
        },
      });
      criados.push(novo);
      if (origens[i]) {
        await tx.ativo_mapeado.updateMany({ where: { alvo_id: origens[i] }, data: { alvo_id: novo.id } });
        await tx.posicao_manual.updateMany({ where: { alvo_id: origens[i] }, data: { alvo_id: novo.id } });
      }
    }

    const mantidos = new Set(origens.filter((o): o is string => o !== null));
    const removidos = abertos.filter((a) => !mantidos.has(a.id)).map((a) => a.id);
    const desvinculados: VinculoDesvinculado[] = [];
    if (removidos.length > 0) {
      const csv = await tx.ativo_mapeado.findMany({ where: { alvo_id: { in: removidos } } });
      const man = await tx.posicao_manual.findMany({ where: { alvo_id: { in: removidos } } });
      for (const v of csv) desvinculados.push({ tipo: "CSV", id: v.id, alvoIdAnterior: v.alvo_id! });
      for (const v of man) desvinculados.push({ tipo: "MANUAL", id: v.id, alvoIdAnterior: v.alvo_id! });
      await tx.ativo_mapeado.updateMany({ where: { alvo_id: { in: removidos } }, data: { alvo_id: null } });
      await tx.posicao_manual.updateMany({ where: { alvo_id: { in: removidos } }, data: { alvo_id: null } });
    }

    await tx.vigencia_alvo.create({
      data: {
        inicio: agora,
        nome: input.nome?.trim() || null,
        descricao: input.descricao?.trim() || null,
        desvinculados: JSON.stringify(desvinculados),
      },
    });

    return { alvos: criados.map(paraAlvoDto), desvinculados };
  });
}

// ---------------------------------------------------------------------------
// Histórico, comparação e desfazer de vigências (feature 004, R6, FR-025..)
// ---------------------------------------------------------------------------

export interface VigenciaResumoDto {
  inicio: Date;
  /** null = vigência aberta. */
  fim: Date | null;
  nome: string | null;
  descricao: string | null;
  qtdAlvos: number;
  desfazivel: boolean;
  motivoNaoDesfazivel?: string;
}

/**
 * Avalia as guardas de R6 para a vigência aberta. Retorna `{ok: true, ...}`
 * com o contexto necessário à execução ou `{ok: false, motivo}`.
 */
async function avaliarDesfazer(db: Db | typeof prisma) {
  const abertos = await db.alvo.findMany({ where: { vigencia_fim: null } });
  if (abertos.length === 0) {
    return { ok: false as const, motivo: "Não há vigência aberta." };
  }
  const inicio = abertos.reduce((m, a) => (a.vigencia_inicio < m ? a.vigencia_inicio : m), abertos[0].vigencia_inicio);
  const registro = await db.vigencia_alvo.findUnique({ where: { inicio } });
  if (!registro) {
    return {
      ok: false as const,
      motivo: "Vigência anterior ao registro de histórico (legada): não pode ser desfeita.",
    };
  }
  const aportePosterior = await db.aporte.count({ where: { criado_em: { gte: inicio } } });
  if (aportePosterior > 0) {
    return {
      ok: false as const,
      motivo: "Já existe aporte registrado nesta vigência; desfazer alteraria uma auditoria.",
    };
  }
  const idsAbertos = abertos.map((a) => a.id);
  const semOrigem = abertos.filter((a) => a.origem_alvo_id === null).map((a) => a.id);
  if (semOrigem.length > 0) {
    const [csv, man] = await Promise.all([
      db.ativo_mapeado.count({ where: { alvo_id: { in: semOrigem } } }),
      db.posicao_manual.count({ where: { alvo_id: { in: semOrigem } } }),
    ]);
    if (csv + man > 0) {
      return {
        ok: false as const,
        motivo: "Há ativos vinculados a alvos criados nesta vigência (sem origem); desfazer os deixaria sem alvo.",
      };
    }
  }
  const incrementos = await db.incremento_valor_investido_pendente.count({
    where: { alvo_id: { in: idsAbertos } },
  });
  if (incrementos > 0) {
    return {
      ok: false as const,
      motivo: "Há incrementos de valor investido referenciando alvos desta vigência.",
    };
  }
  let desvinculados: VinculoDesvinculado[] = [];
  try {
    desvinculados = JSON.parse(registro.desvinculados) as VinculoDesvinculado[];
  } catch {
    return { ok: false as const, motivo: "Registro de desvinculados ilegível." };
  }
  for (const d of desvinculados) {
    // R6(d): o item precisa continuar EXATAMENTE pendente (alvo nulo e nenhuma
    // classificação posterior: fora/reserva/ignorar; manual também ativo).
    const exatamentePendente =
      d.tipo === "CSV"
        ? await db.ativo_mapeado.findFirst({
            where: {
              id: d.id,
              alvo_id: null,
              fora_da_carteira: false,
              reserva_emergencia: false,
              ignorar_no_import: false,
            },
            select: { id: true },
          })
        : await db.posicao_manual.findFirst({
            where: { id: d.id, alvo_id: null, fora_da_carteira: false, reserva_emergencia: false, ativo: true },
            select: { id: true },
          });
    const existe =
      d.tipo === "CSV"
        ? await db.ativo_mapeado.findUnique({ where: { id: d.id }, select: { id: true } })
        : await db.posicao_manual.findUnique({ where: { id: d.id }, select: { id: true } });
    if (existe && !exatamentePendente) {
      return {
        ok: false as const,
        motivo:
          "Um ativo desvinculado nesta vigência já foi vinculado ou reclassificado depois; desfazer sobrescreveria essa escolha.",
      };
    }
  }
  return { ok: true as const, abertos, inicio, registro, desvinculados };
}

/**
 * Lista todas as vigências (mais recente primeiro), inclusive legadas sem
 * `vigencia_alvo` (agrupadas por `vigencia_inicio`). Só a vigência aberta
 * pode ser desfeita, e só se passar as guardas de R6.
 */
export async function listarVigencias(): Promise<VigenciaResumoDto[]> {
  const alvos = await prisma.alvo.findMany({ orderBy: [{ vigencia_inicio: "asc" }, { criado_em: "asc" }] });
  const registros = await prisma.vigencia_alvo.findMany();
  const regPorInicio = new Map(registros.map((r) => [r.inicio.getTime(), r]));

  const grupos = new Map<number, AlvoRow[]>();
  for (const a of alvos) {
    const k = a.vigencia_inicio.getTime();
    const g = grupos.get(k);
    if (g) g.push(a);
    else grupos.set(k, [a]);
  }

  const avaliacao = await avaliarDesfazer(prisma);

  const lista: VigenciaResumoDto[] = [];
  for (const [k, g] of grupos) {
    const aberta = g.some((a) => a.vigencia_fim === null);
    const reg = regPorInicio.get(k);
    const fim = aberta ? null : g.reduce<Date | null>((m, a) => (m === null || a.vigencia_fim! > m ? a.vigencia_fim : m), null);
    let desfazivel = false;
    let motivo: string | undefined;
    if (!aberta) {
      motivo = "Somente a vigência atual pode ser desfeita.";
    } else if (!avaliacao.ok) {
      motivo = avaliacao.motivo;
    } else {
      desfazivel = true;
    }
    lista.push({
      inicio: g[0].vigencia_inicio,
      fim,
      nome: reg?.nome ?? null,
      descricao: reg?.descricao ?? null,
      qtdAlvos: g.filter((a) => a.ativo).length,
      desfazivel,
      ...(motivo ? { motivoNaoDesfazivel: motivo } : {}),
    });
  }
  return lista.sort((a, b) => b.inicio.getTime() - a.inicio.getTime());
}

/**
 * Compara duas vigências (identificadas por `vigencia_inicio`); A é tratada
 * como a mais antiga (se vierem invertidas, são trocadas). Usa a linhagem
 * (`origem_alvo_id`) quando B descende diretamente de A (`fim` de A == `inicio`
 * de B); caso contrário casa por nome normalizado.
 */
export async function compararVigencias(inicioA: Date, inicioB: Date): Promise<DiffVigencia> {
  let [a, b] = [inicioA, inicioB];
  if (a.getTime() > b.getTime()) [a, b] = [b, a];
  const alvosA = await prisma.alvo.findMany({ where: { vigencia_inicio: a, ativo: true }, orderBy: { criado_em: "asc" } });
  const alvosB = await prisma.alvo.findMany({ where: { vigencia_inicio: b, ativo: true }, orderBy: { criado_em: "asc" } });
  if (alvosA.length === 0) throw new Error("Vigência A não encontrada.");
  if (alvosB.length === 0) throw new Error("Vigência B não encontrada.");

  const idsA = new Set(alvosA.map((x) => x.id));
  const direta = alvosA.some((x) => x.vigencia_fim !== null && x.vigencia_fim.getTime() === b.getTime());
  const qtd = await contarVinculosBrutosPorAlvo(alvosA.map((x) => x.id));
  return diffVigencias(
    alvosA.map((x) => ({ id: x.id, nome: x.nome, percentualBps: x.percentual_alvo_bps, tag: x.tag })),
    alvosB.map((x) => ({
      origemAlvoId: direta && x.origem_alvo_id && idsA.has(x.origem_alvo_id) ? x.origem_alvo_id : null,
      nome: x.nome,
      percentualBps: x.percentual_alvo_bps,
      tag: x.tag,
    })),
    qtd,
  );
}

/**
 * Desfaz a vigência aberta (research R6), em transação, se as guardas
 * permitirem; senão lança erro com o motivo. Re-aponta vínculos para a origem,
 * restaura os desvinculados, reabre os alvos da vigência anterior, apaga os
 * alvos da vigência desfeita e o seu `vigencia_alvo`.
 */
export async function desfazerUltimaVigencia(): Promise<{ vigenciaDesfeitaInicio: Date; alvosReabertos: number }> {
  return prisma.$transaction(async (tx) => {
    const av = await avaliarDesfazer(tx);
    if (!av.ok) throw new Error(`Não é possível desfazer a vigência: ${av.motivo}`);

    const { abertos, inicio, registro, desvinculados } = av;

    // 1) vínculos dos alvos atuais voltam para a origem
    for (const a of abertos) {
      if (!a.origem_alvo_id) continue;
      await tx.ativo_mapeado.updateMany({ where: { alvo_id: a.id }, data: { alvo_id: a.origem_alvo_id } });
      await tx.posicao_manual.updateMany({ where: { alvo_id: a.id }, data: { alvo_id: a.origem_alvo_id } });
    }
    // 2) restaura os vínculos desfeitos por remoção
    for (const d of desvinculados) {
      if (d.tipo === "CSV") {
        await tx.ativo_mapeado.updateMany({
          where: { id: d.id },
          data: { alvo_id: d.alvoIdAnterior, fora_da_carteira: false, reserva_emergencia: false, ignorar_no_import: false },
        });
      } else {
        await tx.posicao_manual.updateMany({
          where: { id: d.id },
          data: { alvo_id: d.alvoIdAnterior, fora_da_carteira: false, reserva_emergencia: false },
        });
      }
    }
    // 3) reabre a vigência anterior
    const reabertos = await tx.alvo.updateMany({
      where: { vigencia_fim: inicio },
      data: { vigencia_fim: null },
    });
    // 4) apaga alvos da vigência desfeita (zera linhagem de eventuais derivados por segurança)
    const ids = abertos.map((a) => a.id);
    await tx.alvo.updateMany({ where: { origem_alvo_id: { in: ids } }, data: { origem_alvo_id: null } });
    await tx.alvo.deleteMany({ where: { id: { in: ids } } });
    await tx.vigencia_alvo.delete({ where: { id: registro.id } });

    return { vigenciaDesfeitaInicio: inicio, alvosReabertos: reabertos.count };
  });
}
