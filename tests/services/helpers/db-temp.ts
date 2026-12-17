/**
 * Helper de testes de serviço (feature 004): cria um SQLite TEMPORÁRIO com o
 * schema aplicado via `prisma migrate deploy`, isolado de `data/app.db`.
 * `DATABASE_URL` é redirecionado ANTES de qualquer import de `@/db/client`
 * (por isso este helper não importa nada de `src/`; os testes importam
 * `@/db/client` dinamicamente depois de chamar `criarDbTemp`).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function criarDbTemp(prefixo: string): { tmpDir: string } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefixo}-`));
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
  return { tmpDir };
}

export function removerDbTemp(tmpDir: string | undefined): void {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
}

type Prisma = typeof import("@/db/client")["prisma"];

/** Limpa todas as tabelas (ordem respeita FKs). */
export async function limparTudo(prisma: Prisma): Promise<void> {
  await prisma.simulacao_aporte.deleteMany();
  await prisma.dividendo.deleteMany();
  await prisma.incremento_valor_investido_pendente.deleteMany();
  await prisma.aporte.deleteMany();
  await prisma.posicao.deleteMany();
  await prisma.posicao_manual_valor.deleteMany();
  await prisma.posicao_manual.deleteMany();
  await prisma.ajuste_valor_investido.deleteMany();
  await prisma.ativo_mapeado.deleteMany();
  await prisma.sessao_import.deleteMany();
  await prisma.vigencia_alvo.deleteMany();
  await prisma.alvo.deleteMany();
  await prisma.config.deleteMany();
}

export async function criarSessao(
  prisma: Prisma,
  opts: { mes?: string; data?: string; status?: string; posicoes?: [string, number][] } = {},
) {
  const sessao = await prisma.sessao_import.create({
    data: {
      mes_referencia: opts.mes ?? "2026-12",
      data_export: new Date(opts.data ?? "2026-12-10"),
      status: opts.status ?? "VIGENTE",
      instituicoes: JSON.stringify(["Itaú"]),
    },
  });
  if (opts.posicoes?.length) {
    await prisma.posicao.createMany({
      data: opts.posicoes.map(([chave, valor]) => ({
        sessao_import_id: sessao.id,
        chave_export: chave,
        instituicao: "Itaú",
        quantidade: "1",
        patrimonio_hoje_centavos: valor,
        tipo_grupo: "ACOES",
      })),
    });
  }
  return sessao;
}
