import { describe, expect, it } from "vitest";
import { calcularBadges, montarChecklist } from "@/core/checklist/checklist-mensal";
import type { AvisoConsistencia, TipoAviso } from "@/core/consistencia/checagens";

function aviso(
  tipo: TipoAviso,
  parcial: Partial<AvisoConsistencia> = {},
): AvisoConsistencia {
  const destinos = {
    SOMA_ALVOS: "/alvos",
    SOMA_CATEGORIAS: "/vinculos",
    VALOR_ALVO_ENCERRADO: "/vinculos",
    MANUAL_SEM_VALOR: "/posicoes-manuais",
    ALVO_SEM_POSICAO: "/vinculos",
    ESTADO_CONFLITANTE: "/vinculos",
  } as const;
  return {
    tipo,
    severidade: tipo === "ALVO_SEM_POSICAO" ? "INFORMATIVO" : "BLOQUEANTE",
    titulo: tipo,
    detalhe: "",
    itens: [],
    destino: destinos[tipo],
    ...parcial,
  };
}

const COMPLETO = {
  hoje: { ano: 2026, mes: 12 },
  mesRefVigente: "2026-12",
  qtdPendencias: 0,
  avisos: [] as AvisoConsistencia[],
  somaAlvosOk: true,
  vigenciaInicio: new Date(2026, 11, 3),
  ultimoAporteDoMesRef: new Date(2026, 11, 5),
};

const passo = (r: ReturnType<typeof montarChecklist>, id: string) => r.passos.find((p) => p.id === id)!;

describe("montarChecklist — estrutura", () => {
  it("quatro passos na ordem IMPORT, VINCULOS, ALVOS, APORTE com destino", () => {
    const r = montarChecklist(COMPLETO);
    expect(r.passos.map((p) => [p.id, p.destino])).toEqual([
      ["IMPORT", "/import"],
      ["VINCULOS", "/vinculos"],
      ["ALVOS", "/alvos"],
      ["APORTE", "/aporte"],
    ]);
  });

  it("tudo concluído → tudoConcluido, sem próximo passo", () => {
    const r = montarChecklist(COMPLETO);
    expect(r.tudoConcluido).toBe(true);
    expect(r.proximoPasso).toBeNull();
    expect(r.passos.every((p) => p.concluido && !p.proximo)).toBe(true);
  });

  it("referências dos passos concluídos", () => {
    const r = montarChecklist(COMPLETO);
    expect(passo(r, "IMPORT").referencia).toBe("último import: dezembro/2026");
    expect(passo(r, "ALVOS").referencia).toBe("desde 03/12/2026");
    expect(passo(r, "APORTE").referencia).toBe("registrado em 05/12/2026");
  });
});

describe("passo IMPORT", () => {
  it("mês corrente conta", () => {
    expect(passo(montarChecklist({ ...COMPLETO, mesRefVigente: "2026-12" }), "IMPORT").concluido).toBe(true);
  });

  it("mês anterior conta", () => {
    expect(passo(montarChecklist({ ...COMPLETO, mesRefVigente: "2026-11" }), "IMPORT").concluido).toBe(true);
  });

  it("dois meses atrás não conta e vira o próximo passo", () => {
    const r = montarChecklist({ ...COMPLETO, mesRefVigente: "2026-10" });
    expect(passo(r, "IMPORT").concluido).toBe(false);
    expect(passo(r, "IMPORT").referencia).toBe("último import: outubro/2026");
    expect(r.proximoPasso).toBe("IMPORT");
    expect(passo(r, "IMPORT").proximo).toBe(true);
    expect(r.tudoConcluido).toBe(false);
  });

  it("virada de ano: em janeiro, dezembro do ano anterior conta", () => {
    const r = montarChecklist({ ...COMPLETO, hoje: { ano: 2027, mes: 1 }, mesRefVigente: "2026-12" });
    expect(passo(r, "IMPORT").concluido).toBe(true);
  });

  it("virada de ano: em janeiro, novembro do ano anterior não conta", () => {
    const r = montarChecklist({ ...COMPLETO, hoje: { ano: 2027, mes: 1 }, mesRefVigente: "2026-11" });
    expect(passo(r, "IMPORT").concluido).toBe(false);
  });

  it("mês futuro (relativo a hoje) não conta", () => {
    expect(passo(montarChecklist({ ...COMPLETO, mesRefVigente: "2027-01" }), "IMPORT").concluido).toBe(false);
  });

  it("sem import → 'nenhum import' e pendente", () => {
    const r = montarChecklist({ ...COMPLETO, mesRefVigente: null });
    expect(passo(r, "IMPORT").concluido).toBe(false);
    expect(passo(r, "IMPORT").referencia).toBe("nenhum import");
  });

  it("formato inválido de mês é tratado como pendente", () => {
    expect(passo(montarChecklist({ ...COMPLETO, mesRefVigente: "dez/2026" }), "IMPORT").concluido).toBe(false);
  });
});

describe("passo VINCULOS", () => {
  it("concluído se zero pendências", () => {
    const p = passo(montarChecklist(COMPLETO), "VINCULOS");
    expect(p.concluido).toBe(true);
    expect(p.pendencias).toBe(0);
  });

  it("pendente se há pendências, com a quantidade", () => {
    const r = montarChecklist({ ...COMPLETO, qtdPendencias: 3 });
    const p = passo(r, "VINCULOS");
    expect(p.concluido).toBe(false);
    expect(p.pendencias).toBe(3);
    expect(p.referencia).toBe("3 pendências");
    expect(r.proximoPasso).toBe("VINCULOS");
  });

  it("singular para 1 pendência", () => {
    expect(passo(montarChecklist({ ...COMPLETO, qtdPendencias: 1 }), "VINCULOS").referencia).toBe("1 pendência");
  });
});

describe("passo ALVOS", () => {
  it("soma não ok → não concluído", () => {
    const r = montarChecklist({ ...COMPLETO, somaAlvosOk: false });
    expect(passo(r, "ALVOS").concluido).toBe(false);
    expect(passo(r, "ALVOS").pendencias).toBe(1);
    expect(r.proximoPasso).toBe("ALVOS");
  });

  it.each(["SOMA_ALVOS", "SOMA_CATEGORIAS", "VALOR_ALVO_ENCERRADO", "ESTADO_CONFLITANTE"] as const)(
    "aviso bloqueante %s impede a conclusão",
    (tipo) => {
      const r = montarChecklist({ ...COMPLETO, avisos: [aviso(tipo)] });
      expect(passo(r, "ALVOS").concluido).toBe(false);
    },
  );

  it("MANUAL_SEM_VALOR e ALVO_SEM_POSICAO não impedem a conclusão", () => {
    const r = montarChecklist({
      ...COMPLETO,
      avisos: [aviso("MANUAL_SEM_VALOR"), aviso("ALVO_SEM_POSICAO")],
    });
    expect(passo(r, "ALVOS").concluido).toBe(true);
  });

  it("avisos são anexados ao passo pelo destino (posições manuais vão para VINCULOS)", () => {
    const soma = aviso("SOMA_ALVOS");
    const cat = aviso("SOMA_CATEGORIAS");
    const man = aviso("MANUAL_SEM_VALOR");
    const r = montarChecklist({ ...COMPLETO, somaAlvosOk: false, avisos: [soma, cat, man] });
    expect(passo(r, "ALVOS").avisos).toEqual([soma]);
    expect(passo(r, "VINCULOS").avisos).toEqual([cat, man]);
    expect(passo(r, "IMPORT").avisos).toEqual([]);
    expect(passo(r, "APORTE").avisos).toEqual([]);
  });

  it("referência: sem vigência → 'sem vigência'", () => {
    expect(passo(montarChecklist({ ...COMPLETO, vigenciaInicio: null }), "ALVOS").referencia).toBe("sem vigência");
  });
});

describe("passo APORTE", () => {
  it("sem aporte no mês de referência → pendente", () => {
    const r = montarChecklist({ ...COMPLETO, ultimoAporteDoMesRef: null });
    expect(passo(r, "APORTE").concluido).toBe(false);
    expect(passo(r, "APORTE").referencia).toBe("nenhum aporte neste mês de referência");
    expect(r.proximoPasso).toBe("APORTE");
  });

  it("data formatada com zero à esquerda", () => {
    const r = montarChecklist({ ...COMPLETO, ultimoAporteDoMesRef: new Date(2026, 0, 7) });
    expect(passo(r, "APORTE").referencia).toBe("registrado em 07/01/2026");
  });
});

describe("próximo passo", () => {
  it("é o primeiro não concluído e só ele tem proximo=true", () => {
    const r = montarChecklist({ ...COMPLETO, qtdPendencias: 2, ultimoAporteDoMesRef: null });
    expect(r.proximoPasso).toBe("VINCULOS");
    expect(r.passos.filter((p) => p.proximo).map((p) => p.id)).toEqual(["VINCULOS"]);
  });

  it("é determinístico", () => {
    expect(montarChecklist(COMPLETO)).toEqual(montarChecklist({ ...COMPLETO }));
  });
});

describe("calcularBadges", () => {
  const sem = { qtdPendencias: 0, qtdManuaisSemValor: 0, somaAlvosOk: true, avisos: [] as AvisoConsistencia[] };

  it("tudo ok → zeros", () => {
    expect(calcularBadges(sem)).toEqual({ vinculos: 0, posicoesManuais: 0, alvos: 0 });
  });

  it("vinculos = pendências; posicoesManuais = manuais sem valor", () => {
    expect(calcularBadges({ ...sem, qtdPendencias: 4, qtdManuaisSemValor: 2 })).toEqual({
      vinculos: 4,
      posicoesManuais: 2,
      alvos: 0,
    });
  });

  it("alvos = 1 se soma ≠ 100%", () => {
    expect(calcularBadges({ ...sem, somaAlvosOk: false }).alvos).toBe(1);
  });

  it("alvos = 1 com aviso bloqueante de alvo, mesmo com soma ok (mesma regra do passo ALVOS)", () => {
    expect(calcularBadges({ ...sem, avisos: [aviso("VALOR_ALVO_ENCERRADO")] }).alvos).toBe(1);
  });

  it("alvos continua 0 com avisos que não são de alvo", () => {
    expect(
      calcularBadges({ ...sem, avisos: [aviso("MANUAL_SEM_VALOR"), aviso("ALVO_SEM_POSICAO")] }).alvos,
    ).toBe(0);
  });

  it("badge de alvos é coerente com o passo ALVOS do checklist", () => {
    const avisos = [aviso("SOMA_CATEGORIAS")];
    const r = montarChecklist({ ...COMPLETO, avisos });
    expect(calcularBadges({ ...sem, avisos }).alvos === 1).toBe(!passo(r, "ALVOS").concluido);
  });
});
