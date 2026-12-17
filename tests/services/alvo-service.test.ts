/**
 * tests/services/alvo-service.test.ts — testes de integração (T046) de
 * src/services/alvo-service.ts contra um SQLite TEMPORÁRIO, isolado do
 * `data/app.db` real/seed.
 *
 * Segue o mesmo padrão de tests/services/aporte-service.test.ts: como o
 * singleton `@/db/client` lê `DATABASE_URL` do ambiente na hora em que é
 * instanciado, este arquivo aponta `process.env.DATABASE_URL` para um
 * arquivo `.db` temporário ANTES de importar `@/db/client`/
 * `@/services/alvo-service` — por isso os imports desses módulos são
 * DINÂMICOS (`await import(...)`) dentro de `beforeAll`, nunca `import`
 * estático no topo (que rodaria antes do `beforeAll` e pegaria o `.env` do
 * projeto). Esquema aplicado via `prisma migrate deploy` contra o arquivo
 * temporário, criado com `fs.mkdtempSync`.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let tmpDir: string;
let prisma: typeof import("@/db/client")["prisma"];
let alvoService: typeof import("@/services/alvo-service");
let dashboardService: typeof import("@/services/dashboard-service");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alvo-service-test-"));
  const dbPath = path.join(tmpDir, "test.db").split(path.sep).join("/");
  const databaseUrl = `file:${dbPath}`;
  process.env.DATABASE_URL = databaseUrl;

  try {
    execSync("npx prisma migrate deploy", {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: "pipe",
    });
  } catch (erro) {
    console.error((erro as { stdout?: Buffer }).stdout?.toString());
    throw erro;
  }

  const dbModule = await import("@/db/client");
  prisma = dbModule.prisma;
  alvoService = await import("@/services/alvo-service");
  dashboardService = await import("@/services/dashboard-service");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** Limpa todas as tabelas (ordem respeita FKs, igual a prisma/seed.ts). */
async function resetDb() {
  await prisma.incremento_valor_investido_pendente.deleteMany();
  await prisma.simulacao_aporte.deleteMany();
  await prisma.vigencia_alvo.deleteMany();
  await prisma.dividendo.deleteMany();
  await prisma.aporte.deleteMany();
  await prisma.posicao.deleteMany();
  await prisma.posicao_manual_valor.deleteMany();
  await prisma.posicao_manual.deleteMany();
  await prisma.ativo_mapeado.deleteMany();
  await prisma.sessao_import.deleteMany();
  await prisma.alvo.deleteMany();
  await prisma.config.deleteMany();
}

beforeEach(async () => {
  await resetDb();
});

describe("alvo-service", () => {
  describe("validação da soma dos alvos vigentes (não bloqueante)", () => {
    it("soma inválida (9500 bps) é sinalizada, mas o CRUD continua funcionando", async () => {
      await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 5000 });
      await alvoService.criarAlvo({ nome: "FIIs", percentualAlvoBps: 3000 });
      await alvoService.criarAlvo({ nome: "Pós-fixado", percentualAlvoBps: 1500 });

      const listagem = await alvoService.listarAlvos();

      expect(listagem.somaBps).toBe(9500);
      expect(listagem.somaValida).toBe(false);
      expect(listagem.alvos).toHaveLength(3);

      // CRUD continua liberado mesmo com soma inválida — não é bloqueado.
      const novo = await alvoService.criarAlvo({ nome: "Exterior", percentualAlvoBps: 500 });
      expect(novo.id).toBeTruthy();
      const atualizado = await alvoService.atualizarAlvo(novo.id, { percentualAlvoBps: 600 });
      expect(atualizado.percentualAlvoBps).toBe(600);
    });

    it("soma exata (3333+3333+3334=10000) é válida", async () => {
      await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 3333 });
      await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 3333 });
      await alvoService.criarAlvo({ nome: "C", percentualAlvoBps: 3334 });

      const listagem = await alvoService.listarAlvos();
      expect(listagem.somaBps).toBe(10000);
      expect(listagem.somaValida).toBe(true);
    });

    /**
     * Interpretação adotada para a tolerância ±1 bps (documentada em
     * alvo-service.ts): diferença absoluta ≤ 1 entre a soma e 10000. Logo
     * 9999 (diff=1) e 10001 (diff=1) são válidos; 9998/10002 (diff=2) não.
     */
    it("soma 9999 (diferença absoluta 1) é válida pela tolerância ±1", async () => {
      await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 4999 });
      await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 5000 });

      const listagem = await alvoService.listarAlvos();
      expect(listagem.somaBps).toBe(9999);
      expect(listagem.somaValida).toBe(true);
    });

    it("soma 10001 (diferença absoluta 1) é válida, mas 10002 (diferença 2) não", async () => {
      await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 5001 });
      await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 5000 });
      const listagem1 = await alvoService.listarAlvos();
      expect(listagem1.somaBps).toBe(10001);
      expect(listagem1.somaValida).toBe(true);

      const alvoB = listagem1.alvos.find((a) => a.nome === "B")!;
      await alvoService.atualizarAlvo(alvoB.id, { percentualAlvoBps: 5001 });
      const listagem2 = await alvoService.listarAlvos();
      expect(listagem2.somaBps).toBe(10002);
      expect(listagem2.somaValida).toBe(false);
    });

    it("alvo removido (soft delete, ativo=false) não entra na soma nem na listagem", async () => {
      const a = await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 7000 });
      await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 3000 });

      await alvoService.removerAlvo(a.id);

      const listagem = await alvoService.listarAlvos();
      expect(listagem.alvos.map((x) => x.nome)).toEqual(["B"]);
      expect(listagem.somaBps).toBe(3000);
    });
  });

  describe("vigência fechada é somente-leitura", () => {
    it("atualizarAlvo em alvo de vigência fechada é rejeitado, sem alterar nada", async () => {
      const alvo = await prisma.alvo.create({
        data: {
          nome: "Antigo",
          percentual_alvo_bps: 10000,
          vigencia_inicio: new Date("2026-01-01"),
          vigencia_fim: new Date("2026-06-01"),
        },
      });

      await expect(
        alvoService.atualizarAlvo(alvo.id, { percentualAlvoBps: 9000 }),
      ).rejects.toThrow(/vigência fechada|somente.leitura/i);

      const intacto = await prisma.alvo.findUniqueOrThrow({ where: { id: alvo.id } });
      expect(intacto.percentual_alvo_bps).toBe(10000);
      expect(intacto.nome).toBe("Antigo");
    });

    it("removerAlvo em alvo de vigência fechada é rejeitado, sem alterar nada", async () => {
      const alvo = await prisma.alvo.create({
        data: {
          nome: "Antigo",
          percentual_alvo_bps: 10000,
          vigencia_inicio: new Date("2026-01-01"),
          vigencia_fim: new Date("2026-06-01"),
        },
      });

      await expect(alvoService.removerAlvo(alvo.id)).rejects.toThrow(/vigência fechada|somente.leitura/i);

      const intacto = await prisma.alvo.findUniqueOrThrow({ where: { id: alvo.id } });
      expect(intacto.ativo).toBe(true);
    });
  });

  describe("novaVigencia()", () => {
    it("fecha a vigência atual, clona os alvos (mesmo nome/percentual/tag, novo id, vigência aberta) e preserva o histórico", async () => {
      const acoes = await alvoService.criarAlvo({
        nome: "Ações BR",
        percentualAlvoBps: 6000,
        tag: "A-AÇÕES",
      });
      // Sem tag (null) — a propagação da tag também precisa preservar o null.
      const rendaFixa = await alvoService.criarAlvo({ nome: "Pós-fixado", percentualAlvoBps: 4000 });

      const { alvos: clones } = await alvoService.novaVigencia();

      expect(clones).toHaveLength(2);
      const clonePorNome = new Map(clones.map((c) => [c.nome, c]));
      expect(clonePorNome.get("Ações BR")?.percentualAlvoBps).toBe(6000);
      expect(clonePorNome.get("Pós-fixado")?.percentualAlvoBps).toBe(4000);
      // A tag sobrevive ao versionamento: se o alvo tinha tag "A-AÇÕES" antes
      // de novaVigencia(), o clone na nova vigência também deve ter.
      expect(clonePorNome.get("Ações BR")?.tag).toBe("A-AÇÕES");
      expect(clonePorNome.get("Pós-fixado")?.tag).toBeNull();
      for (const clone of clones) {
        expect(clone.vigenciaFim).toBeNull();
        expect(clone.id).not.toBe(acoes.id);
        expect(clone.id).not.toBe(rendaFixa.id);
      }

      // Vigência antiga fechada e intacta (histórico preservado).
      const acoesAntigo = await prisma.alvo.findUniqueOrThrow({ where: { id: acoes.id } });
      const rendaFixaAntigo = await prisma.alvo.findUniqueOrThrow({ where: { id: rendaFixa.id } });
      expect(acoesAntigo.vigencia_fim).not.toBeNull();
      expect(rendaFixaAntigo.vigencia_fim).not.toBeNull();
      expect(acoesAntigo.percentual_alvo_bps).toBe(6000);
      expect(acoesAntigo.nome).toBe("Ações BR");

      // A listagem de vigentes agora só mostra os clones.
      const listagem = await alvoService.listarAlvos();
      expect(listagem.alvos.map((a) => a.id).sort()).toEqual(
        clones.map((c) => c.id).sort(),
      );

      // Histórico continua consultável (não sumiu do banco).
      const vigenciasFechadas = await alvoService.listarVigenciasFechadas();
      expect(vigenciasFechadas).toHaveLength(1);
      expect(vigenciasFechadas[0].alvos.map((a) => a.nome).sort()).toEqual([
        "Ações BR",
        "Pós-fixado",
      ]);
    });

    it("CRÍTICO: ativo_mapeado que apontava para o alvo antigo passa a apontar para o clone correspondente (mesmo nome), preservando o vínculo do usuário", async () => {
      const acoes = await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000 });
      await prisma.ativo_mapeado.create({
        data: { chave_export: "PRIO3", alvo_id: acoes.id, fora_da_carteira: false },
      });

      const { alvos: clones } = await alvoService.novaVigencia();
      const cloneAcoes = clones.find((c) => c.nome === "Ações BR")!;

      const vinculo = await prisma.ativo_mapeado.findUniqueOrThrow({
        where: { chave_export: "PRIO3" },
      });
      expect(vinculo.alvo_id).toBe(cloneAcoes.id);
      expect(vinculo.alvo_id).not.toBe(acoes.id);

      // ativosPorAlvo reflete o re-apontamento: o alvo antigo não tem mais
      // nenhum vínculo, o clone tem o vínculo migrado.
      expect(await alvoService.ativosPorAlvo(acoes.id)).toEqual([]);
      expect(await alvoService.ativosPorAlvo(cloneAcoes.id)).toEqual(["PRIO3"]);
    });

    it("CRÍTICO: posicao_manual vinculada é reapontada ao clone vigente; sem vínculo/fora_da_carteira/reserva_emergencia permanecem intactas; Dashboard atribui o valor ao alvo certo e a soma fecha", async () => {
      const bitcoin = await alvoService.criarAlvo({ nome: "BITCOIN", percentualAlvoBps: 4000, tag: "CRIPTO" });
      const cdb = await alvoService.criarAlvo({ nome: "CDB", percentualAlvoBps: 6000, tag: "RF" });

      const sessao = await prisma.sessao_import.create({
        data: {
          mes_referencia: "2026-07",
          data_export: new Date("2026-07-28"),
          status: "VIGENTE",
          instituicoes: JSON.stringify(["Itaú"]),
        },
      });

      const criarManual = async (
        chave: string,
        dados: { alvo_id?: string; fora_da_carteira?: boolean; reserva_emergencia?: boolean },
        valorCentavos: number,
      ) => {
        const p = await prisma.posicao_manual.create({
          data: { chave_manual: chave, instituicao: "Itaú", descricao: chave, ...dados },
        });
        await prisma.posicao_manual_valor.create({
          data: {
            posicao_manual_id: p.id,
            sessao_import_id: sessao.id,
            valor_investido_centavos: valorCentavos,
            valor_atual_centavos: valorCentavos,
          },
        });
        return p;
      };

      const btc = await criarManual("BTC", { alvo_id: bitcoin.id }, 1_000_000);
      const cdbCaixa = await criarManual("CDB-CAIXA", { alvo_id: cdb.id }, 1_397_125);
      const pendente = await criarManual("PENDENTE", {}, 10_000);
      const fora = await criarManual("FORA", { fora_da_carteira: true }, 20_000);
      const reserva = await criarManual("RESERVA", { reserva_emergencia: true }, 30_000);

      // Antes: contagem do alvo já inclui a posição manual vinculada.
      const antes = await alvoService.listarAlvos();
      expect(antes.alvos.find((a) => a.id === bitcoin.id)?.qtdAtivosMapeados).toBe(1);

      const { alvos: clones } = await alvoService.novaVigencia();
      const cloneBitcoin = clones.find((c) => c.nome === "BITCOIN")!;
      const cloneCdb = clones.find((c) => c.nome === "CDB")!;

      const reler = (id: string) => prisma.posicao_manual.findUniqueOrThrow({ where: { id } });
      expect((await reler(btc.id)).alvo_id).toBe(cloneBitcoin.id);
      expect((await reler(cdbCaixa.id)).alvo_id).toBe(cloneCdb.id);

      const pendenteDepois = await reler(pendente.id);
      expect(pendenteDepois.alvo_id).toBeNull();
      expect(pendenteDepois.fora_da_carteira).toBe(false);
      expect(pendenteDepois.reserva_emergencia).toBe(false);
      const foraDepois = await reler(fora.id);
      expect(foraDepois.alvo_id).toBeNull();
      expect(foraDepois.fora_da_carteira).toBe(true);
      const reservaDepois = await reler(reserva.id);
      expect(reservaDepois.alvo_id).toBeNull();
      expect(reservaDepois.reserva_emergencia).toBe(true);

      // Contagem em Carteira alvo inclui posições manuais vinculadas.
      const depois = await alvoService.listarAlvos();
      expect(depois.alvos.find((a) => a.id === cloneBitcoin.id)?.qtdAtivosMapeados).toBe(1);
      expect(depois.alvos.find((a) => a.id === cloneCdb.id)?.qtdAtivosMapeados).toBe(1);

      // Dashboard atribui o valor ao alvo vigente e a soma fecha com "Na carteira alvo".
      const dados = await dashboardService.dadosDashboard();
      if (dados.vazio) throw new Error("não deveria ser vazio");
      expect(dados.alocacao.find((a) => a.alvoId === cloneBitcoin.id)?.valorAtualCentavos).toBe(1_000_000);
      expect(dados.alocacao.find((a) => a.alvoId === cloneCdb.id)?.valorAtualCentavos).toBe(1_397_125);
      expect(dados.patrimonioNaCarteiraCentavos).toBe(2_397_125);
      const somaAlvos = dados.alocacao.reduce((acc, a) => acc + a.valorAtualCentavos, 0);
      expect(somaAlvos).toBe(dados.patrimonioNaCarteiraCentavos);
    });

    it("rejeita quando não há vigência aberta para fechar", async () => {
      await expect(alvoService.novaVigencia()).rejects.toThrow(/não há vigência aberta/i);
    });

    it("um novo alvo criado após novaVigencia() entra na MESMA vigência aberta dos clones (mesmo vigencia_inicio)", async () => {
      await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000 });
      const { alvos: clones } = await alvoService.novaVigencia();

      const novo = await alvoService.criarAlvo({ nome: "FIIs", percentualAlvoBps: 2000 });

      expect(novo.vigenciaInicio.getTime()).toBe(clones[0].vigenciaInicio.getTime());
      expect(novo.vigenciaFim).toBeNull();
    });

    it("chamada duas vezes seguidas: a segunda fecha a vigência dos clones da primeira e gera uma 3ª geração, sem perder o histórico de nenhuma", async () => {
      const original = await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000 });

      const { alvos: geracao2 } = await alvoService.novaVigencia();
      expect(geracao2).toHaveLength(1);
      expect(geracao2[0].id).not.toBe(original.id);

      const { alvos: geracao3 } = await alvoService.novaVigencia();
      expect(geracao3).toHaveLength(1);
      expect(geracao3[0].id).not.toBe(original.id);
      expect(geracao3[0].id).not.toBe(geracao2[0].id);

      // A geração 2 (intermediária) também deve ter sido fechada pela
      // segunda chamada — não fica "esquecida" aberta.
      const geracao2Db = await prisma.alvo.findUniqueOrThrow({ where: { id: geracao2[0].id } });
      expect(geracao2Db.vigencia_fim).not.toBeNull();

      // Só a geração 3 está vigente.
      const listagem = await alvoService.listarAlvos();
      expect(listagem.alvos.map((a) => a.id)).toEqual([geracao3[0].id]);

      // As 3 gerações continuam no histórico (nada deletado).
      const vigenciasFechadas = await alvoService.listarVigenciasFechadas();
      expect(vigenciasFechadas).toHaveLength(2); // original fechada + geração 2 fechada
    });

    it("rejeita a segunda chamada consecutiva se nada foi criado entre elas E a primeira já fechou tudo — não há vigência aberta pela segunda vez seguida sem novos alvos", async () => {
      await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000 });
      await alvoService.novaVigencia(); // fecha e clona — geração 2 fica aberta

      // A segunda chamada NÃO deveria falhar aqui: geração 2 está aberta (o
      // caso de erro só ocorre se não houver NENHUM alvo com vigencia_fim
      // null). Este teste documenta que novaVigencia() encadeada continua
      // funcionando enquanto houver alvos na vigência aberta (a clonagem da
      // primeira chamada sempre deixa algo aberto para a segunda fechar).
      await expect(alvoService.novaVigencia()).resolves.toBeDefined();
    });
  });

  describe("removerAlvo com ativo_mapeado ainda vinculado a ele (cenário 'zumbi')", () => {
    it("recusa a remoção com erro claro quando existe ativo_mapeado apontando para o alvo, sem alterar nada (fecha o bug do 'vínculo zumbi')", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Zumbi", percentualAlvoBps: 3000 });
      await prisma.ativo_mapeado.create({
        data: { chave_export: "ZUMBI-ATIVO", alvo_id: alvo.id, fora_da_carteira: false },
      });

      // Comportamento corrigido: removerAlvo recusa a operação em vez de
      // deixar o vínculo órfão apontando para um alvo com ativo=false — esse
      // estado nunca seria filtrado por
      // mapeamento-service.contarPendencias/listarVinculos (que só olham
      // alvo_id null vs. não-null) nem pelo motor (aporte-service exclui o
      // alvo de `alvos`, mas incluiria a posição vinculada a ele em
      // patrimonioBase — ver tests/services/aporte-service.test.ts).
      await expect(alvoService.removerAlvo(alvo.id)).rejects.toThrow(
        `Não é possível remover o alvo 'Zumbi': há 1 ativo(s)/posição(ões) manual(is) vinculado(s) a ele. Revincule-os a outro alvo ou marque como fora da carteira antes de remover.`,
      );

      // Nada foi alterado: o vínculo continua íntegro e o alvo continua ativo.
      const vinculo = await prisma.ativo_mapeado.findUniqueOrThrow({
        where: { chave_export: "ZUMBI-ATIVO" },
      });
      expect(vinculo.alvo_id).toBe(alvo.id);
      expect(vinculo.fora_da_carteira).toBe(false);

      const alvoNaoRemovido = await prisma.alvo.findUniqueOrThrow({ where: { id: alvo.id } });
      expect(alvoNaoRemovido.ativo).toBe(true);

      const mapeamentoService = await import("@/services/mapeamento-service");
      const vinculos = await mapeamentoService.listarVinculos();
      expect(vinculos.pendentes).toEqual([]);
      expect(vinculos.vinculados).toEqual([
        { chaveExport: "ZUMBI-ATIVO", alvoId: alvo.id, nomeAlvo: "Zumbi", valorAtualCentavos: 0 },
      ]);
      const listagemAlvos = await alvoService.listarAlvos();
      expect(listagemAlvos.alvos.find((a) => a.id === alvo.id)).toBeDefined();
    });

    it("continua removendo normalmente um alvo sem nenhum ativo_mapeado vinculado (caso feliz não regride)", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Sem vínculos", percentualAlvoBps: 3000 });

      const removido = await alvoService.removerAlvo(alvo.id);
      expect(removido.ativo).toBe(false);

      const alvoNoBanco = await prisma.alvo.findUniqueOrThrow({ where: { id: alvo.id } });
      expect(alvoNoBanco.ativo).toBe(false);
    });
  });

  describe("removerAlvo com posicao_manual vinculada", () => {
    it("recusa a remoção quando há posição manual ativa vinculada, sem alterar nada", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Manual", percentualAlvoBps: 3000 });
      await prisma.posicao_manual.create({
        data: { chave_manual: "BTC-M", instituicao: "X", descricao: "BTC", alvo_id: alvo.id, ativo: true },
      });
      await prisma.ativo_mapeado.create({
        data: { chave_export: "MAP-M", alvo_id: alvo.id, fora_da_carteira: false },
      });

      await expect(alvoService.removerAlvo(alvo.id)).rejects.toThrow(
        `Não é possível remover o alvo 'Manual': há 2 ativo(s)/posição(ões) manual(is) vinculado(s) a ele.`,
      );
      const naoRemovido = await prisma.alvo.findUniqueOrThrow({ where: { id: alvo.id } });
      expect(naoRemovido.ativo).toBe(true);
    });

    it("bloqueia só com posição manual ativa (sem ativo_mapeado)", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "SoManual", percentualAlvoBps: 3000 });
      await prisma.posicao_manual.create({
        data: { chave_manual: "SO-M", instituicao: "X", descricao: "SO", alvo_id: alvo.id, ativo: true },
      });
      await expect(alvoService.removerAlvo(alvo.id)).rejects.toThrow(/1 ativo\(s\)\/posição\(ões\) manual\(is\)/);
    });

    it("permite remover quando a posição manual vinculada está inativa", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Inativa", percentualAlvoBps: 3000 });
      await prisma.posicao_manual.create({
        data: { chave_manual: "INAT-M", instituicao: "X", descricao: "I", alvo_id: alvo.id, ativo: false },
      });
      const removido = await alvoService.removerAlvo(alvo.id);
      expect(removido.ativo).toBe(false);
    });

    it("permite remover quando existe posição manual ativa sem vínculo a este alvo", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Livre", percentualAlvoBps: 3000 });
      const outro = await alvoService.criarAlvo({ nome: "Outro", percentualAlvoBps: 3000 });
      await prisma.posicao_manual.createMany({
        data: [
          { chave_manual: "SEM-V", instituicao: "X", descricao: "S", alvo_id: null, ativo: true },
          { chave_manual: "OUTRO-V", instituicao: "X", descricao: "O", alvo_id: outro.id, ativo: true },
        ],
      });
      const removido = await alvoService.removerAlvo(alvo.id);
      expect(removido.ativo).toBe(false);
    });
  });

  describe("ativosPorAlvo (FR-019)", () => {
    it("lista as chave_export vinculadas a um alvo vigente", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000 });
      await prisma.ativo_mapeado.createMany({
        data: [
          { chave_export: "PRIO3", alvo_id: alvo.id, fora_da_carteira: false },
          { chave_export: "VALE3", alvo_id: alvo.id, fora_da_carteira: false },
          { chave_export: "FORA-CARTEIRA", alvo_id: null, fora_da_carteira: true },
        ],
      });

      const chaves = await alvoService.ativosPorAlvo(alvo.id);
      expect(chaves.sort()).toEqual(["PRIO3", "VALE3"]);

      const listagem = await alvoService.listarAlvos();
      expect(listagem.alvos[0].qtdAtivosMapeados).toBe(2);
    });
  });

  describe("tag (categorização livre)", () => {
    it("criarAlvo sem tag grava null", async () => {
      const alvo = await alvoService.criarAlvo({ nome: "Sem tag", percentualAlvoBps: 10000 });
      expect(alvo.tag).toBeNull();
    });

    it("criarAlvo normaliza string vazia/só espaço para null", async () => {
      const vazia = await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 5000, tag: "" });
      expect(vazia.tag).toBeNull();

      const soEspaco = await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 5000, tag: "   " });
      expect(soEspaco.tag).toBeNull();
    });

    it("criarAlvo grava a tag com trim() aplicado", async () => {
      const alvo = await alvoService.criarAlvo({
        nome: "Ações BR",
        percentualAlvoBps: 10000,
        tag: "  A-AÇÕES  ",
      });
      expect(alvo.tag).toBe("A-AÇÕES");
    });

    it("atualizarAlvo com tag=undefined (campo omitido) não altera a tag existente", async () => {
      const alvo = await alvoService.criarAlvo({
        nome: "Ações BR",
        percentualAlvoBps: 10000,
        tag: "A-AÇÕES",
      });

      const atualizado = await alvoService.atualizarAlvo(alvo.id, { percentualAlvoBps: 9000 });
      expect(atualizado.tag).toBe("A-AÇÕES");
      expect(atualizado.percentualAlvoBps).toBe(9000);
    });

    it("atualizarAlvo com tag=null ou string vazia LIMPA a tag existente", async () => {
      const alvoNull = await alvoService.criarAlvo({
        nome: "Ações BR",
        percentualAlvoBps: 10000,
        tag: "A-AÇÕES",
      });
      const limpoPorNull = await alvoService.atualizarAlvo(alvoNull.id, { tag: null });
      expect(limpoPorNull.tag).toBeNull();

      const alvoVazio = await alvoService.criarAlvo({
        nome: "Pós-fixado",
        percentualAlvoBps: 10000,
        tag: "R-RENDA FIXA",
      });
      const limpoPorVazia = await alvoService.atualizarAlvo(alvoVazio.id, { tag: "   " });
      expect(limpoPorVazia.tag).toBeNull();
    });

    it("atualizarAlvo troca a tag existente por uma nova (com trim)", async () => {
      const alvo = await alvoService.criarAlvo({
        nome: "Ações BR",
        percentualAlvoBps: 10000,
        tag: "A-AÇÕES",
      });

      const atualizado = await alvoService.atualizarAlvo(alvo.id, { tag: "  R-REAL ESTATE  " });
      expect(atualizado.tag).toBe("R-REAL ESTATE");
    });
  });

  describe("listarTagsExistentes", () => {
    it("nenhum alvo cadastrado: retorna lista vazia", async () => {
      expect(await alvoService.listarTagsExistentes()).toEqual([]);
    });

    it("retorna tags distintas, não-nulas, ordenadas alfabeticamente, ignorando duplicatas e nulls", async () => {
      await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 3000, tag: "A-AÇÕES" });
      await alvoService.criarAlvo({ nome: "Ações US", percentualAlvoBps: 2000, tag: "A-AÇÕES" });
      await alvoService.criarAlvo({ nome: "FIIs", percentualAlvoBps: 3000, tag: "R-REAL ESTATE" });
      await alvoService.criarAlvo({ nome: "Caixa", percentualAlvoBps: 2000 }); // sem tag

      const tags = await alvoService.listarTagsExistentes();
      expect(tags).toEqual(["A-AÇÕES", "R-REAL ESTATE"]);
    });

    it("inclui tags de vigências FECHADAS, não só da vigência aberta", async () => {
      await alvoService.criarAlvo({ nome: "Ações BR", percentualAlvoBps: 10000, tag: "A-AÇÕES" });
      // Fecha a vigência atual (a tag "A-AÇÕES" migra para o clone, mas o
      // original fechado também continua no banco com a mesma tag).
      await alvoService.novaVigencia();

      // Um alvo de vigência fechada "pura" (criado direto via prisma, sem
      // passar pelo clone) também deve alimentar a sugestão do autocomplete.
      await prisma.alvo.create({
        data: {
          nome: "Legado",
          percentual_alvo_bps: 10000,
          tag: "C-CAIXA",
          vigencia_inicio: new Date("2020-01-01"),
          vigencia_fim: new Date("2020-06-01"),
        },
      });

      const tags = await alvoService.listarTagsExistentes();
      expect(tags).toEqual(["A-AÇÕES", "C-CAIXA"]);
    });
  });

  // ---------------------------------------------------------------------
  // Feature 004
  // ---------------------------------------------------------------------

  async function cenarioBase() {
    const a = await alvoService.criarAlvo({ nome: "Ações", percentualAlvoBps: 6000, tag: "A-AÇÕES" });
    const b = await alvoService.criarAlvo({ nome: "FIIs", percentualAlvoBps: 4000, tag: "R-REAL" });
    const csvA = await prisma.ativo_mapeado.create({ data: { chave_export: "PETR4", alvo_id: a.id } });
    const csvB = await prisma.ativo_mapeado.create({ data: { chave_export: "HGLG11", alvo_id: b.id } });
    const manA = await prisma.posicao_manual.create({
      data: { chave_manual: "CDB-M", instituicao: "X", descricao: "CDB", alvo_id: a.id },
    });
    const manB = await prisma.posicao_manual.create({
      data: { chave_manual: "LCI-M", instituicao: "X", descricao: "LCI", alvo_id: b.id },
    });
    return { a, b, csvA, csvB, manA, manB };
  }

  async function aporteQualquer() {
    const sessao = await prisma.sessao_import.create({
      data: { mes_referencia: "2026-06", data_export: new Date("2026-06-28"), status: "VIGENTE", instituicoes: "[]" },
    });
    return prisma.aporte.create({
      data: {
        sessao_import_id: sessao.id,
        valor_total_centavos: 1000,
        valor_dividendos_centavos: 0,
        sugestao: "[]",
        executado: "[]",
        troco_centavos: 0,
      },
    });
  }

  describe("contagem de vinculados (status único)", () => {
    it("conta CSV + manuais ativas VINCULADOS; ignora fora/reserva/manual inativa", async () => {
      const { a } = await cenarioBase();
      await prisma.ativo_mapeado.create({ data: { chave_export: "FORA1", alvo_id: a.id, fora_da_carteira: true } });
      await prisma.ativo_mapeado.create({ data: { chave_export: "RES1", alvo_id: a.id, reserva_emergencia: true } });
      await prisma.posicao_manual.create({
        data: { chave_manual: "INAT", instituicao: "X", descricao: "i", alvo_id: a.id, ativo: false },
      });
      const l = await alvoService.listarAlvos();
      const la = l.alvos.find((x) => x.id === a.id)!;
      expect(la.qtdVinculados).toBe(2);
      expect(la.qtdManuais).toBe(1);
      expect(la.qtdAtivosMapeados).toBe(2);
      expect(la.contagemIncluiManuais).toBe(true);
    });
  });

  describe("novaVigenciaEmLote / previsualizarEdicaoLote", () => {
    it("recusa soma inválida e não escreve nada", async () => {
      const { a } = await cenarioBase();
      await expect(
        alvoService.novaVigenciaEmLote({ linhas: [{ origemAlvoId: a.id, nome: "Ações", percentualBps: 5000 }] }),
      ).rejects.toThrow(/inválida/);
      expect(await prisma.vigencia_alvo.count()).toBe(0);
      expect(await prisma.alvo.count({ where: { vigencia_fim: null } })).toBe(2);
    });

    it("preserva vínculos dos mantidos (CSV e manual) e desvincula os removidos", async () => {
      const { a, b, csvA, csvB, manA, manB } = await cenarioBase();
      const r = await alvoService.novaVigenciaEmLote({
        nome: "Rebalanceamento",
        descricao: "teste",
        linhas: [
          { origemAlvoId: a.id, nome: "Ações BR", percentualBps: 7000, tag: "A-AÇÕES" },
          { nome: "Exterior", percentualBps: 3000, tag: "E" },
        ],
      });
      expect(r.alvos).toHaveLength(2);
      const novoA = r.alvos.find((x) => x.nome === "Ações BR")!;

      const antigoA = await prisma.alvo.findUnique({ where: { id: a.id } });
      const antigoB = await prisma.alvo.findUnique({ where: { id: b.id } });
      expect(antigoA!.vigencia_fim).not.toBeNull();
      expect(antigoB!.vigencia_fim).not.toBeNull();
      expect((await prisma.alvo.findUnique({ where: { id: novoA.id } }))!.origem_alvo_id).toBe(a.id);

      expect((await prisma.ativo_mapeado.findUnique({ where: { id: csvA.id } }))!.alvo_id).toBe(novoA.id);
      expect((await prisma.posicao_manual.findUnique({ where: { id: manA.id } }))!.alvo_id).toBe(novoA.id);
      expect((await prisma.ativo_mapeado.findUnique({ where: { id: csvB.id } }))!.alvo_id).toBeNull();
      expect((await prisma.posicao_manual.findUnique({ where: { id: manB.id } }))!.alvo_id).toBeNull();

      expect(r.desvinculados).toEqual(
        expect.arrayContaining([
          { tipo: "CSV", id: csvB.id, alvoIdAnterior: b.id },
          { tipo: "MANUAL", id: manB.id, alvoIdAnterior: b.id },
        ]),
      );
      const reg = await prisma.vigencia_alvo.findFirst();
      expect(reg!.nome).toBe("Rebalanceamento");
      expect(reg!.descricao).toBe("teste");
      expect(JSON.parse(reg!.desvinculados)).toHaveLength(2);
      expect(reg!.inicio.getTime()).toBe(antigoA!.vigencia_fim!.getTime());
    });

    it("previsualizar devolve diff e validação sem escrever", async () => {
      const { a, b } = await cenarioBase();
      const p = await alvoService.previsualizarEdicaoLote([
        { origemAlvoId: a.id, nome: "Ações", percentualBps: 7000, tag: "A-AÇÕES" },
        { nome: "Novo", percentualBps: 3000 },
      ]);
      expect(p.validacao.ok).toBe(true);
      expect(p.diff.entraram.map((x) => x.nome)).toEqual(["Novo"]);
      expect(p.diff.sairam).toEqual([expect.objectContaining({ alvoId: b.id, qtdVinculos: 2 })]);
      expect(p.diff.mudaram).toHaveLength(1);
      expect(p.qtdFicamPendentes).toBe(2);
      expect(await prisma.vigencia_alvo.count()).toBe(0);
      expect(await prisma.alvo.count()).toBe(2);

      const inv = await alvoService.previsualizarEdicaoLote([{ origemAlvoId: a.id, nome: "Ações", percentualBps: 5000 }]);
      expect(inv.validacao.ok).toBe(false);
    });

    it("linha sem origemAlvoId é alvo novo mesmo com mesmo nome (FR-024)", async () => {
      const { a, csvA } = await cenarioBase();
      const p = await alvoService.previsualizarEdicaoLote([
        { nome: "Ações", percentualBps: 5000, tag: "A-AÇÕES" },
        { origemAlvoId: a.id, nome: "Ações 2", percentualBps: 5000, tag: "A-AÇÕES" },
      ]);
      expect(p.diff.entraram.map((x) => x.nome)).toEqual(["Ações"]);
      const r = await alvoService.novaVigenciaEmLote({
        linhas: [
          { nome: "FIIs", percentualBps: 5000 },
          { origemAlvoId: a.id, nome: "Ações", percentualBps: 5000, tag: "A-AÇÕES" },
        ],
      });
      const fiis = r.alvos.find((x) => x.nome === "FIIs")!;
      expect((await prisma.alvo.findUnique({ where: { id: fiis.id } }))!.origem_alvo_id).toBeNull();
      expect((await prisma.ativo_mapeado.findUnique({ where: { id: csvA.id } }))!.alvo_id).toBe(
        r.alvos.find((x) => x.nome === "Ações")!.id,
      );
      expect(r.desvinculados.length).toBeGreaterThan(0);
    });

    it("novaVigencia() grava linhagem e vigencia_alvo", async () => {
      const { a } = await cenarioBase();
      const { alvos } = await alvoService.novaVigencia();
      const clone = alvos.find((x) => x.nome === "Ações")!;
      expect((await prisma.alvo.findUnique({ where: { id: clone.id } }))!.origem_alvo_id).toBe(a.id);
      expect(await prisma.vigencia_alvo.count()).toBe(1);
    });
  });

  describe("listarVigencias / compararVigencias", () => {
    it("lista vigência legada (sem registro) como não desfazível e a nova como desfazível", async () => {
      const { a } = await cenarioBase();
      let v = await alvoService.listarVigencias();
      expect(v).toHaveLength(1);
      expect(v[0].desfazivel).toBe(false);
      expect(v[0].motivoNaoDesfazivel).toMatch(/legada/);

      await alvoService.novaVigenciaEmLote({
        nome: "V2",
        linhas: [
          { origemAlvoId: a.id, nome: "Ações", percentualBps: 10000, tag: "A-AÇÕES" },
        ],
      });
      v = await alvoService.listarVigencias();
      expect(v).toHaveLength(2);
      expect(v[0].fim).toBeNull();
      expect(v[0].nome).toBe("V2");
      expect(v[0].qtdAlvos).toBe(1);
      expect(v[0].desfazivel).toBe(true);
      expect(v[1].fim).not.toBeNull();
      expect(v[1].desfazivel).toBe(false);
      expect(v[1].qtdAlvos).toBe(2);
    });

    it("compara vigências pela linhagem (renomeado conta como mudança, não entrou/saiu)", async () => {
      const { a } = await cenarioBase();
      await alvoService.novaVigenciaEmLote({
        linhas: [{ origemAlvoId: a.id, nome: "Ações Brasil", percentualBps: 10000, tag: "A-AÇÕES" }],
      });
      const [nova, antiga] = await alvoService.listarVigencias();
      const diff = await alvoService.compararVigencias(antiga.inicio, nova.inicio);
      expect(diff.entraram).toHaveLength(0);
      expect(diff.mudaram).toEqual([expect.objectContaining({ renomeadoDe: "Ações", paraBps: 10000 })]);
      expect(diff.sairam.map((s) => s.nome)).toEqual(["FIIs"]);
    });
  });

  describe("desfazerUltimaVigencia", () => {
    async function cenarioComLote() {
      const base = await cenarioBase();
      const r = await alvoService.novaVigenciaEmLote({
        linhas: [
          { origemAlvoId: base.a.id, nome: "Ações", percentualBps: 10000, tag: "A-AÇÕES" },
        ],
      });
      return { ...base, novoA: r.alvos[0] };
    }

    it("sucesso: restaura vínculos, reabre anteriores e apaga a vigência desfeita", async () => {
      const { a, b, csvA, csvB, manA, manB, novoA } = await cenarioComLote();
      const r = await alvoService.desfazerUltimaVigencia();
      expect(r.alvosReabertos).toBe(2);

      expect(await prisma.alvo.findUnique({ where: { id: novoA.id } })).toBeNull();
      expect(await prisma.vigencia_alvo.count()).toBe(0);
      const abertos = await prisma.alvo.findMany({ where: { vigencia_fim: null } });
      expect(abertos.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
      expect((await prisma.ativo_mapeado.findUnique({ where: { id: csvA.id } }))!.alvo_id).toBe(a.id);
      expect((await prisma.posicao_manual.findUnique({ where: { id: manA.id } }))!.alvo_id).toBe(a.id);
      expect((await prisma.ativo_mapeado.findUnique({ where: { id: csvB.id } }))!.alvo_id).toBe(b.id);
      expect((await prisma.posicao_manual.findUnique({ where: { id: manB.id } }))!.alvo_id).toBe(b.id);
    });

    it("bloqueado com aporte posterior", async () => {
      await cenarioComLote();
      await aporteQualquer();
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/aporte/);
      expect(await prisma.alvo.count({ where: { vigencia_fim: null } })).toBe(1);
    });

    it("bloqueado com vínculo a alvo novo (sem origem)", async () => {
      await cenarioComLote();
      const novo = await alvoService.criarAlvo({ nome: "Extra", percentualAlvoBps: 100 });
      await prisma.ativo_mapeado.create({ data: { chave_export: "NOVO1", alvo_id: novo.id } });
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/sem origem/);
    });

    it("bloqueado se um desvinculado já foi re-vinculado", async () => {
      const { csvB, novoA } = await cenarioComLote();
      await prisma.ativo_mapeado.update({ where: { id: csvB.id }, data: { alvo_id: novoA.id } });
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/vinculado ou reclassificado/);
    });

    it("bloqueado se um desvinculado foi marcado depois como fora da carteira", async () => {
      const { csvB } = await cenarioComLote();
      await prisma.ativo_mapeado.update({ where: { id: csvB.id }, data: { fora_da_carteira: true } });
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/reclassificado/);
    });

    it("bloqueado se um manual desvinculado foi marcado depois como reserva", async () => {
      const { manB } = await cenarioComLote();
      await prisma.posicao_manual.update({ where: { id: manB.id }, data: { reserva_emergencia: true } });
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/reclassificado/);
    });

    it("bloqueado com vigência legada (sem registro)", async () => {
      await cenarioBase();
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/legada/);
    });

    it("bloqueado se incremento pendente aponta para alvo da vigência atual", async () => {
      const { novoA } = await cenarioComLote();
      // aporte anterior à vigência não bloqueia pela guarda de aporte; cria incremento direto.
      const ap = await aporteQualquer();
      await prisma.aporte.update({ where: { id: ap.id }, data: { criado_em: new Date("2020-01-01") } });
      await prisma.incremento_valor_investido_pendente.create({
        data: { alvo_id: novoA.id, chave_export: "PETR4", aporte_id: ap.id, valor_incremento_centavos: 100 },
      });
      await expect(alvoService.desfazerUltimaVigencia()).rejects.toThrow(/incrementos/);
    });
  });

  describe("categorias", () => {
    it("lista equivalentes agrupadas com rótulo canônico e unifica só na vigência aberta", async () => {
      await alvoService.criarAlvo({ nome: "A", percentualAlvoBps: 5000, tag: "Renda Fixa" });
      await alvoService.criarAlvo({ nome: "B", percentualAlvoBps: 2500, tag: "renda  fixa" });
      await alvoService.criarAlvo({ nome: "C", percentualAlvoBps: 2500, tag: "Renda Fixa" });
      await alvoService.novaVigencia();
      // vigência fechada guarda as tags originais; a aberta recebe cópia
      const cats = await alvoService.listarCategorias();
      expect(cats).toHaveLength(1);
      expect(cats[0].rotulo).toBe("Renda Fixa");
      expect(cats[0].chave).toBe("renda fixa");
      expect(cats[0].qtd).toBe(6);

      const r = await alvoService.unificarCategorias(["renda  fixa"], "Renda Fixa BR");
      expect(r.alvosAtualizados).toBe(3);
      const abertos = await prisma.alvo.findMany({ where: { vigencia_fim: null } });
      expect(abertos.every((x) => x.tag === "Renda Fixa BR")).toBe(true);
      const fechados = await prisma.alvo.findMany({ where: { vigencia_fim: { not: null } } });
      expect(fechados.some((x) => x.tag === "Renda Fixa BR")).toBe(false);
    });
  });

  describe("consequenciaRemocaoAlvo / reativarAlvo", () => {
    it("informa bloqueio com vínculos e libera sem", async () => {
      const { a } = await cenarioBase();
      const c = await alvoService.consequenciaRemocaoAlvo(a.id);
      expect(c).toMatchObject({ qtdAtivosCsv: 1, qtdManuais: 1, bloqueado: true });
      expect(c.mensagem).toMatch(/2 ativo/);

      const livre = await alvoService.criarAlvo({ nome: "Livre", percentualAlvoBps: 100 });
      const c2 = await alvoService.consequenciaRemocaoAlvo(livre.id);
      expect(c2.bloqueado).toBe(false);
    });

    it("reativa alvo removido; erro claro para vigência fechada", async () => {
      const livre = await alvoService.criarAlvo({ nome: "Livre", percentualAlvoBps: 100 });
      await alvoService.removerAlvo(livre.id);
      const r = await alvoService.reativarAlvo(livre.id);
      expect(r.ativo).toBe(true);

      await alvoService.novaVigencia();
      await expect(alvoService.reativarAlvo(livre.id)).rejects.toThrow(/fechada/);
    });
  });
});
