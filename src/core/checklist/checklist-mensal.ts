/**
 * src/core/checklist/checklist-mensal.ts — checklist mensal do Dashboard e
 * badges do menu (feature 004, FR-010..FR-016; research.md R5; contracts/
 * core-status-consistencia.md). Lógica pura, zero I/O; `hoje` é injetado.
 *
 * Decisões de borda (documentadas):
 * - Datas são formatadas com getters LOCAIS (mesmo critério das telas do
 *   app); nos testes use `new Date(ano, mesIndex, dia)`.
 * - Avisos são anexados ao passo cujo `destino` coincide; avisos com destino
 *   "/posicoes-manuais" vão para o passo VINCULOS (posições manuais fazem
 *   parte do conjunto de vínculos).
 * - `PassoChecklist.pendencias`: IMPORT/APORTE = 0 ou 1; VINCULOS =
 *   `qtdPendencias`; ALVOS = nº de avisos bloqueantes de alvo (mínimo 1
 *   quando a soma dos alvos não está ok).
 * - `calcularBadges.alvos` usa a MESMA regra de conclusão do passo ALVOS
 *   (soma ok e nenhum aviso bloqueante de `TIPOS_AVISO_DE_ALVO`), para os
 *   números do menu e do checklist nunca divergirem (FR-016).
 */
import { TIPOS_AVISO_DE_ALVO, type AvisoConsistencia } from "@/core/consistencia/checagens";

export interface PassoChecklist {
  id: "IMPORT" | "VINCULOS" | "ALVOS" | "APORTE";
  titulo: string;
  concluido: boolean;
  proximo: boolean;
  referencia: string;
  pendencias: number;
  destino: string;
  avisos: AvisoConsistencia[];
}

export interface Badges {
  vinculos: number;
  /** Manuais ativas sem valor na sessão vigente. */
  posicoesManuais: number;
  /** 1 se a soma dos alvos ≠ 100% ou há aviso bloqueante de alvo; senão 0. */
  alvos: number;
}

export interface EntradaChecklist {
  hoje: { ano: number; mes: number };
  mesRefVigente: string | null;
  qtdPendencias: number;
  avisos: AvisoConsistencia[];
  somaAlvosOk: boolean;
  vigenciaInicio: Date | null;
  ultimoAporteDoMesRef: Date | null;
}

export interface ResultadoChecklist {
  passos: PassoChecklist[];
  tudoConcluido: boolean;
  proximoPasso: PassoChecklist["id"] | null;
}

const NOMES_MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function parseMesRef(mesRef: string | null): { ano: number; mes: number } | null {
  if (mesRef === null) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(mesRef);
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return null;
  return { ano, mes };
}

function formatarData(d: Date): string {
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  return `${dia}/${mes}/${d.getFullYear()}`;
}

function bloqueanteDeAlvo(a: AvisoConsistencia): boolean {
  return a.severidade === "BLOQUEANTE" && TIPOS_AVISO_DE_ALVO.includes(a.tipo);
}

function passoDoAviso(a: AvisoConsistencia): PassoChecklist["id"] | null {
  switch (a.destino) {
    case "/import":
      return "IMPORT";
    case "/vinculos":
    case "/posicoes-manuais":
      return "VINCULOS";
    case "/alvos":
      return "ALVOS";
    default:
      return null;
  }
}

export function montarChecklist(e: EntradaChecklist): ResultadoChecklist {
  // IMPORT
  const ref = parseMesRef(e.mesRefVigente);
  const anterior =
    e.hoje.mes === 1 ? { ano: e.hoje.ano - 1, mes: 12 } : { ano: e.hoje.ano, mes: e.hoje.mes - 1 };
  const importOk =
    ref !== null &&
    ((ref.ano === e.hoje.ano && ref.mes === e.hoje.mes) || (ref.ano === anterior.ano && ref.mes === anterior.mes));
  const referenciaImport = ref
    ? `último import: ${NOMES_MESES[ref.mes - 1]}/${ref.ano}`
    : e.mesRefVigente === null
      ? "nenhum import"
      : `último import: ${e.mesRefVigente}`;

  // VINCULOS
  const vinculosOk = e.qtdPendencias === 0;

  // ALVOS
  const bloqueantes = e.avisos.filter(bloqueanteDeAlvo);
  const alvosOk = e.somaAlvosOk && bloqueantes.length === 0;

  // APORTE
  const aporteOk = e.ultimoAporteDoMesRef !== null;

  const avisosPorPasso: Record<PassoChecklist["id"], AvisoConsistencia[]> = {
    IMPORT: [],
    VINCULOS: [],
    ALVOS: [],
    APORTE: [],
  };
  for (const a of e.avisos) {
    const id = passoDoAviso(a);
    if (id !== null) avisosPorPasso[id].push(a);
  }

  const passos: PassoChecklist[] = [
    {
      id: "IMPORT",
      titulo: "Posição do mês importada",
      concluido: importOk,
      proximo: false,
      referencia: referenciaImport,
      pendencias: importOk ? 0 : 1,
      destino: "/import",
      avisos: avisosPorPasso.IMPORT,
    },
    {
      id: "VINCULOS",
      titulo: "Vínculos sem pendência",
      concluido: vinculosOk,
      proximo: false,
      referencia: vinculosOk
        ? "sem pendências"
        : `${e.qtdPendencias} ${e.qtdPendencias === 1 ? "pendência" : "pendências"}`,
      pendencias: e.qtdPendencias,
      destino: "/vinculos",
      avisos: avisosPorPasso.VINCULOS,
    },
    {
      id: "ALVOS",
      titulo: "Alvos atualizados",
      concluido: alvosOk,
      proximo: false,
      referencia: e.vigenciaInicio ? `desde ${formatarData(e.vigenciaInicio)}` : "sem vigência",
      pendencias: alvosOk ? 0 : Math.max(bloqueantes.length, e.somaAlvosOk ? 0 : 1),
      destino: "/alvos",
      avisos: avisosPorPasso.ALVOS,
    },
    {
      id: "APORTE",
      titulo: "Aporte calculado",
      concluido: aporteOk,
      proximo: false,
      referencia: e.ultimoAporteDoMesRef
        ? `registrado em ${formatarData(e.ultimoAporteDoMesRef)}`
        : "nenhum aporte neste mês de referência",
      pendencias: aporteOk ? 0 : 1,
      destino: "/aporte",
      avisos: avisosPorPasso.APORTE,
    },
  ];

  const primeiroPendente = passos.find((p) => !p.concluido);
  if (primeiroPendente) primeiroPendente.proximo = true;

  return {
    passos,
    tudoConcluido: primeiroPendente === undefined,
    proximoPasso: primeiroPendente?.id ?? null,
  };
}

export interface EntradaBadges {
  qtdPendencias: number;
  qtdManuaisSemValor: number;
  somaAlvosOk: boolean;
  avisos: AvisoConsistencia[];
}

export function calcularBadges(painel: EntradaBadges): Badges {
  const alvoComProblema = !painel.somaAlvosOk || painel.avisos.some(bloqueanteDeAlvo);
  return {
    vinculos: painel.qtdPendencias,
    posicoesManuais: painel.qtdManuaisSemValor,
    alvos: alvoComProblema ? 1 : 0,
  };
}
