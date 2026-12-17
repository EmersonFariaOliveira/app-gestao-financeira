import { describe, expect, it } from "vitest";
import {
  verificarConsistencia,
  type AvisoConsistencia,
  type EntradaConsistencia,
  type ItemConsistencia,
} from "@/core/consistencia/checagens";
import { derivarStatus } from "@/core/status/status-ativo";

function item(p: Partial<ItemConsistencia> & { chave: string }): ItemConsistencia {
  const origem = p.origem ?? "CSV";
  return {
    rotulo: p.chave,
    origem,
    status:
      p.status ??
      derivarStatus({
        origem,
        temMapeamento: true,
        ignorar: false,
        fora: false,
        reserva: false,
        alvoId: p.alvoId ?? null,
        alvoAberto: p.alvoId != null,
      }),
    valorCentavos: 10000,
    alvoId: null,
    ...p,
  };
}

const ALVOS = [
  { id: "a1", nome: "Ações BR", percentualBps: 6000, tag: "Renda Variável" },
  { id: "a2", nome: "Tesouro", percentualBps: 4000, tag: "Renda Fixa" },
];

/** Cenário saudável: tudo consistente, sem avisos. */
function base(parcial: Partial<EntradaConsistencia> = {}): EntradaConsistencia {
  return {
    alvosAbertos: ALVOS,
    toleranciaSomaBps: 1,
    totalNaCarteiraCentavos: 30000,
    valorPorCategoriaCentavos: [
      { categoria: "Renda Variável", valorCentavos: 20000 },
      { categoria: "Renda Fixa", valorCentavos: 10000 },
    ],
    itens: [
      item({ chave: "PETR4", alvoId: "a1" }),
      item({ chave: "VALE3", alvoId: "a1" }),
      item({ chave: "SELIC", alvoId: "a2" }),
    ],
    manuaisSemValorNaSessao: [],
    haSessaoVigente: true,
    ...parcial,
  };
}

const tipos = (avisos: AvisoConsistencia[]) => avisos.map((a) => a.tipo);

describe("verificarConsistencia — cenário saudável", () => {
  it("não gera avisos", () => {
    expect(verificarConsistencia(base())).toEqual([]);
  });
});

describe("SOMA_ALVOS", () => {
  it("alvos somando 98% → bloqueante com diferença negativa em bps", () => {
    const avisos = verificarConsistencia(
      base({ alvosAbertos: [{ ...ALVOS[0], percentualBps: 5800 }, ALVOS[1]] }),
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "SOMA_ALVOS",
      severidade: "BLOQUEANTE",
      diferencaBps: -200,
      destino: "/alvos",
      itens: [],
    });
    expect(avisos[0].detalhe).toContain("2,00 p.p.");
  });

  it("soma acima de 100% → diferença positiva", () => {
    const avisos = verificarConsistencia(
      base({ alvosAbertos: [{ ...ALVOS[0], percentualBps: 6500 }, ALVOS[1]] }),
    );
    expect(avisos[0]).toMatchObject({ tipo: "SOMA_ALVOS", diferencaBps: 500 });
  });

  it("dentro da tolerância (1 bps) não avisa; acima avisa", () => {
    const dentro = verificarConsistencia(
      base({ alvosAbertos: [{ ...ALVOS[0], percentualBps: 6001 }, ALVOS[1]] }),
    );
    expect(tipos(dentro)).not.toContain("SOMA_ALVOS");
    const fora = verificarConsistencia(
      base({ alvosAbertos: [{ ...ALVOS[0], percentualBps: 6002 }, ALVOS[1]] }),
    );
    expect(tipos(fora)).toContain("SOMA_ALVOS");
  });

  it("sem alvos abertos soma 0 → aviso", () => {
    const avisos = verificarConsistencia(base({ alvosAbertos: [], itens: [] }));
    expect(avisos[0]).toMatchObject({ tipo: "SOMA_ALVOS", diferencaBps: -10000 });
  });
});

describe("SOMA_CATEGORIAS", () => {
  it("soma das categorias diferente do total → bloqueante com diferença em centavos", () => {
    const avisos = verificarConsistencia(base({ totalNaCarteiraCentavos: 35000 }));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "SOMA_CATEGORIAS",
      severidade: "BLOQUEANTE",
      diferencaCentavos: -5000,
    });
    expect(avisos[0].detalhe).toContain("R$ 50,00");
  });

  it("categorias maiores que o total → diferença positiva", () => {
    const avisos = verificarConsistencia(base({ totalNaCarteiraCentavos: 29000 }));
    expect(avisos[0]).toMatchObject({ tipo: "SOMA_CATEGORIAS", diferencaCentavos: 1000 });
  });
});

describe("VALOR_ALVO_ENCERRADO", () => {
  const encerrado = (chave: string, origem: "CSV" | "MANUAL", valor: number | null) =>
    item({
      chave,
      origem,
      alvoId: "morto",
      valorCentavos: valor,
      status: derivarStatus({
        origem,
        temMapeamento: true,
        ignorar: false,
        fora: false,
        reserva: false,
        alvoId: "morto",
        alvoAberto: false,
      }),
    });

  it("item com alvo encerrado e valor > 0 gera aviso listando o item e somando o valor", () => {
    const avisos = verificarConsistencia(
      base({ itens: [...base().itens, encerrado("OLD11", "CSV", 5000), encerrado("Casa", "CSV", 2500)] }),
    );
    const aviso = avisos.find((a) => a.tipo === "VALOR_ALVO_ENCERRADO")!;
    expect(aviso.severidade).toBe("BLOQUEANTE");
    expect(aviso.itens).toEqual([
      { chave: "OLD11", rotulo: "OLD11" },
      { chave: "Casa", rotulo: "Casa" },
    ]);
    expect(aviso.diferencaCentavos).toBe(7500);
    expect(aviso.destino).toBe("/vinculos");
  });

  it("valor zero ou nulo não gera aviso", () => {
    const avisos = verificarConsistencia(
      base({ itens: [...base().itens, encerrado("OLD11", "CSV", 0), encerrado("X", "CSV", null)] }),
    );
    expect(tipos(avisos)).not.toContain("VALOR_ALVO_ENCERRADO");
  });

  it("pendente por outro motivo (SEM_ALVO) não conta", () => {
    const avisos = verificarConsistencia(base({ itens: [...base().itens, item({ chave: "N" })] }));
    expect(tipos(avisos)).not.toContain("VALOR_ALVO_ENCERRADO");
  });

  it("só manuais → destino /posicoes-manuais", () => {
    const avisos = verificarConsistencia(base({ itens: [...base().itens, encerrado("Casa", "MANUAL", 9000)] }));
    expect(avisos.find((a) => a.tipo === "VALOR_ALVO_ENCERRADO")!.destino).toBe("/posicoes-manuais");
  });

  it("cenário do bug: manual não re-apontada após nova vigência gera VALOR_ALVO_ENCERRADO e SOMA_CATEGORIAS", () => {
    // Manual de R$ 90,00 ainda aponta para alvo fechado: entra no total da
    // carteira alvo mas em nenhuma categoria.
    const avisos = verificarConsistencia(
      base({
        totalNaCarteiraCentavos: 39000,
        itens: [...base().itens, encerrado("Casa", "MANUAL", 9000)],
      }),
    );
    expect(tipos(avisos)).toEqual(["SOMA_CATEGORIAS", "VALOR_ALVO_ENCERRADO"]);
    expect(avisos[0].diferencaCentavos).toBe(-9000);
  });
});

describe("MANUAL_SEM_VALOR", () => {
  it("lista as manuais sem snapshot, destino /posicoes-manuais", () => {
    const avisos = verificarConsistencia(
      base({ manuaisSemValorNaSessao: [{ chave: "m1", rotulo: "Imóvel" }, { chave: "m2", rotulo: "Carro" }] }),
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "MANUAL_SEM_VALOR",
      severidade: "BLOQUEANTE",
      destino: "/posicoes-manuais",
      itens: [
        { chave: "m1", rotulo: "Imóvel" },
        { chave: "m2", rotulo: "Carro" },
      ],
    });
  });
});

describe("ESTADO_CONFLITANTE", () => {
  it("item com conflito gera aviso bloqueante", () => {
    const conflitante = item({
      chave: "X",
      origem: "CSV",
      status: derivarStatus({
        origem: "CSV",
        temMapeamento: true,
        ignorar: false,
        fora: true,
        reserva: true,
        alvoId: null,
        alvoAberto: false,
      }),
      valorCentavos: 0,
    });
    const avisos = verificarConsistencia(base({ itens: [...base().itens, conflitante] }));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "ESTADO_CONFLITANTE",
      severidade: "BLOQUEANTE",
      itens: [{ chave: "X", rotulo: "X" }],
      destino: "/vinculos",
    });
  });
});

describe("ALVO_SEM_POSICAO", () => {
  it("alvo aberto sem item VINCULADO a ele → informativo", () => {
    const avisos = verificarConsistencia(
      base({
        itens: [item({ chave: "PETR4", alvoId: "a1" })],
        totalNaCarteiraCentavos: 10000,
        valorPorCategoriaCentavos: [{ categoria: "Renda Variável", valorCentavos: 10000 }],
      }),
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "ALVO_SEM_POSICAO",
      severidade: "INFORMATIVO",
      itens: [{ chave: "a2", rotulo: "Tesouro" }],
      destino: "/vinculos",
    });
  });

  it("item fora/reserva ou pendente não conta como posição do alvo", () => {
    const fora = item({
      chave: "F",
      alvoId: "a2",
      status: { status: "FORA_DA_CARTEIRA", conflito: false },
    });
    const avisos = verificarConsistencia(
      base({ itens: [item({ chave: "PETR4", alvoId: "a1" }), fora] }),
    );
    expect(avisos.find((a) => a.tipo === "ALVO_SEM_POSICAO")!.itens).toEqual([{ chave: "a2", rotulo: "Tesouro" }]);
  });
});

describe("sem sessão vigente", () => {
  it("avalia só SOMA_ALVOS e ESTADO_CONFLITANTE", () => {
    const conflitante = item({
      chave: "X",
      status: { status: "FORA_DA_CARTEIRA", conflito: true },
    });
    const avisos = verificarConsistencia(
      base({
        haSessaoVigente: false,
        alvosAbertos: [{ ...ALVOS[0], percentualBps: 5000 }, ALVOS[1]],
        totalNaCarteiraCentavos: 1,
        itens: [conflitante],
        manuaisSemValorNaSessao: [{ chave: "m", rotulo: "m" }],
      }),
    );
    expect(tipos(avisos)).toEqual(["SOMA_ALVOS", "ESTADO_CONFLITANTE"]);
  });
});

describe("ordem estável", () => {
  it("bloqueantes primeiro, depois pela ordem de tipos; informativo por último", () => {
    const conflitante = item({
      chave: "X",
      status: { status: "RESERVA", conflito: true },
    });
    const avisos = verificarConsistencia(
      base({
        alvosAbertos: [{ ...ALVOS[0], percentualBps: 5000 }, ALVOS[1], { id: "a3", nome: "Vazio", percentualBps: 0, tag: null }],
        totalNaCarteiraCentavos: 99999,
        itens: [conflitante, item({ chave: "SELIC", alvoId: "a2" })],
        manuaisSemValorNaSessao: [{ chave: "m", rotulo: "m" }],
      }),
    );
    expect(tipos(avisos)).toEqual([
      "SOMA_ALVOS",
      "SOMA_CATEGORIAS",
      "MANUAL_SEM_VALOR",
      "ESTADO_CONFLITANTE",
      "ALVO_SEM_POSICAO",
    ]);
    expect(avisos.map((a) => a.severidade)).toEqual([
      "BLOQUEANTE",
      "BLOQUEANTE",
      "BLOQUEANTE",
      "BLOQUEANTE",
      "INFORMATIVO",
    ]);
  });

  it("é determinístico", () => {
    const e = base({ totalNaCarteiraCentavos: 1 });
    expect(verificarConsistencia(e)).toEqual(verificarConsistencia(structuredClone(e)));
  });
});
