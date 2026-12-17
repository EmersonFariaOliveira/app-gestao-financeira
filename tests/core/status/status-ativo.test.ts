import { describe, expect, it } from "vitest";
import {
  ROTULO_STATUS,
  conjuntoPendencias,
  contarPorStatus,
  derivarStatus,
  type EntradaStatus,
  type ResultadoStatus,
} from "@/core/status/status-ativo";

function entrada(parcial: Partial<EntradaStatus> = {}): EntradaStatus {
  return {
    origem: "CSV",
    temMapeamento: true,
    ignorar: false,
    fora: false,
    reserva: false,
    alvoId: null,
    alvoAberto: false,
    ...parcial,
  };
}

describe("derivarStatus — 5 estados × origem", () => {
  for (const origem of ["CSV", "MANUAL"] as const) {
    describe(`origem ${origem}`, () => {
      it("FORA_DA_CARTEIRA quando fora=true", () => {
        expect(derivarStatus(entrada({ origem, fora: true }))).toEqual({
          status: "FORA_DA_CARTEIRA",
          conflito: false,
        });
      });

      it("RESERVA quando reserva=true", () => {
        expect(derivarStatus(entrada({ origem, reserva: true }))).toEqual({
          status: "RESERVA",
          conflito: false,
        });
      });

      it("VINCULADO quando tem alvo aberto", () => {
        expect(derivarStatus(entrada({ origem, alvoId: "a1", alvoAberto: true }))).toEqual({
          status: "VINCULADO",
          conflito: false,
        });
      });

      it("PENDENTE/SEM_ALVO quando mapeado sem alvo e sem flags", () => {
        expect(derivarStatus(entrada({ origem }))).toEqual({
          status: "PENDENTE",
          motivo: "SEM_ALVO",
          conflito: false,
        });
      });

      it("PENDENTE/ALVO_ENCERRADO quando alvo está fechado/inativo", () => {
        expect(derivarStatus(entrada({ origem, alvoId: "a1", alvoAberto: false }))).toEqual({
          status: "PENDENTE",
          motivo: "ALVO_ENCERRADO",
          conflito: false,
        });
      });
    });
  }

  it("IGNORADO só existe para CSV", () => {
    expect(derivarStatus(entrada({ origem: "CSV", ignorar: true }))).toEqual({
      status: "IGNORADO",
      conflito: false,
    });
  });

  it("manual com ignorar=true é inválido: conflito, status pelos demais campos", () => {
    expect(derivarStatus(entrada({ origem: "MANUAL", ignorar: true }))).toEqual({
      status: "PENDENTE",
      motivo: "SEM_ALVO",
      conflito: true,
    });
    expect(
      derivarStatus(entrada({ origem: "MANUAL", ignorar: true, alvoId: "a1", alvoAberto: true })),
    ).toEqual({ status: "VINCULADO", conflito: true });
  });

  it("CSV sem mapeamento → PENDENTE/SEM_MAPEAMENTO", () => {
    expect(derivarStatus(entrada({ temMapeamento: false }))).toEqual({
      status: "PENDENTE",
      motivo: "SEM_MAPEAMENTO",
      conflito: false,
    });
  });

  it("manual ignora temMapeamento (a própria posição manual é o registro)", () => {
    expect(
      derivarStatus(entrada({ origem: "MANUAL", temMapeamento: false, alvoId: "a1", alvoAberto: true })).status,
    ).toBe("VINCULADO");
  });
});

describe("derivarStatus — prioridade e conflito", () => {
  it("prioridade ignorado → fora → reserva → vinculado → pendente", () => {
    expect(derivarStatus(entrada({ ignorar: true, fora: true, reserva: true })).status).toBe("IGNORADO");
    expect(derivarStatus(entrada({ fora: true, reserva: true })).status).toBe("FORA_DA_CARTEIRA");
    expect(derivarStatus(entrada({ reserva: true, alvoId: "a", alvoAberto: true })).status).toBe("RESERVA");
    expect(derivarStatus(entrada({ fora: true, alvoId: "a", alvoAberto: true })).status).toBe("FORA_DA_CARTEIRA");
  });

  it("dois flags → status pela prioridade + conflito true", () => {
    expect(derivarStatus(entrada({ fora: true, reserva: true }))).toEqual({
      status: "FORA_DA_CARTEIRA",
      conflito: true,
    });
    expect(derivarStatus(entrada({ ignorar: true, reserva: true }))).toEqual({
      status: "IGNORADO",
      conflito: true,
    });
    expect(derivarStatus(entrada({ ignorar: true, fora: true, reserva: true })).conflito).toBe(true);
  });

  it("um único flag não é conflito; alvo vinculado + flag único não é conflito", () => {
    expect(derivarStatus(entrada({ reserva: true, alvoId: "a", alvoAberto: true })).conflito).toBe(false);
  });

  it("sem mapeamento ignora flags residuais e não é conflito", () => {
    expect(derivarStatus(entrada({ temMapeamento: false, fora: true, reserva: true }))).toEqual({
      status: "PENDENTE",
      motivo: "SEM_MAPEAMENTO",
      conflito: false,
    });
  });

  it("é determinístico", () => {
    const e = entrada({ fora: true, reserva: true });
    expect(derivarStatus(e)).toEqual(derivarStatus({ ...e }));
  });
});

describe("conjuntoPendencias", () => {
  const r = (parcial: Partial<EntradaStatus>): ResultadoStatus => derivarStatus(entrada(parcial));

  it("retorna só os PENDENTE, com origem e motivo, na ordem de entrada", () => {
    const itens = [
      { chave: "A", origem: "CSV" as const, status: r({ alvoId: "x", alvoAberto: true }) },
      { chave: "B", origem: "CSV" as const, status: r({ temMapeamento: false }) },
      { chave: "C", origem: "MANUAL" as const, status: r({ origem: "MANUAL", alvoId: "x", alvoAberto: false }) },
      { chave: "D", origem: "CSV" as const, status: r({ fora: true }) },
      { chave: "E", origem: "MANUAL" as const, status: r({ origem: "MANUAL" }) },
    ];
    expect(conjuntoPendencias(itens)).toEqual([
      { chave: "B", origem: "CSV", motivo: "SEM_MAPEAMENTO" },
      { chave: "C", origem: "MANUAL", motivo: "ALVO_ENCERRADO" },
      { chave: "E", origem: "MANUAL", motivo: "SEM_ALVO" },
    ]);
  });

  it("não duplica o mesmo (origem, chave); mesma chave em origens diferentes são itens distintos", () => {
    const p = r({});
    expect(
      conjuntoPendencias([
        { chave: "A", origem: "CSV", status: p },
        { chave: "A", origem: "CSV", status: p },
        { chave: "A", origem: "MANUAL", status: p },
      ]),
    ).toHaveLength(2);
  });

  it("vazio → vazio", () => {
    expect(conjuntoPendencias([])).toEqual([]);
  });
});

describe("contarPorStatus", () => {
  it("sempre devolve as 5 chaves, zeradas quando ausentes", () => {
    expect(contarPorStatus([])).toEqual({
      PENDENTE: 0,
      VINCULADO: 0,
      FORA_DA_CARTEIRA: 0,
      RESERVA: 0,
      IGNORADO: 0,
    });
  });

  it("conta cada status", () => {
    const mk = (parcial: Partial<EntradaStatus>) => ({ status: derivarStatus(entrada(parcial)) });
    expect(
      contarPorStatus([
        mk({}),
        mk({}),
        mk({ alvoId: "a", alvoAberto: true }),
        mk({ fora: true }),
        mk({ reserva: true }),
        mk({ ignorar: true }),
        mk({ ignorar: true }),
      ]),
    ).toEqual({ PENDENTE: 2, VINCULADO: 1, FORA_DA_CARTEIRA: 1, RESERVA: 1, IGNORADO: 2 });
  });
});

describe("ROTULO_STATUS", () => {
  it("rótulos exatos do contrato", () => {
    expect(ROTULO_STATUS).toEqual({
      PENDENTE: "Pendente de vínculo",
      VINCULADO: "Vinculado",
      FORA_DA_CARTEIRA: "Fora da carteira",
      RESERVA: "Reserva de emergência",
      IGNORADO: "Ignorado (substituído por posição manual)",
    });
  });
});
