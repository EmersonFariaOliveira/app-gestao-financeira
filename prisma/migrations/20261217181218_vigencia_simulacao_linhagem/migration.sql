-- CreateTable
CREATE TABLE "vigencia_alvo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "inicio" DATETIME NOT NULL,
    "nome" TEXT,
    "descricao" TEXT,
    "desvinculados" TEXT NOT NULL DEFAULT '[]',
    "criado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "simulacao_aporte" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nome" TEXT NOT NULL,
    "sessao_import_id" TEXT NOT NULL,
    "valor_total_centavos" INTEGER NOT NULL,
    "parametros" TEXT NOT NULL,
    "resultado" TEXT NOT NULL,
    "criado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "simulacao_aporte_sessao_import_id_fkey" FOREIGN KEY ("sessao_import_id") REFERENCES "sessao_import" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_alvo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nome" TEXT NOT NULL,
    "percentual_alvo_bps" INTEGER NOT NULL,
    "tag" TEXT,
    "vigencia_inicio" DATETIME NOT NULL,
    "vigencia_fim" DATETIME,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem_alvo_id" TEXT,
    CONSTRAINT "alvo_origem_alvo_id_fkey" FOREIGN KEY ("origem_alvo_id") REFERENCES "alvo" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_alvo" ("ativo", "criado_em", "id", "nome", "percentual_alvo_bps", "tag", "vigencia_fim", "vigencia_inicio") SELECT "ativo", "criado_em", "id", "nome", "percentual_alvo_bps", "tag", "vigencia_fim", "vigencia_inicio" FROM "alvo";
DROP TABLE "alvo";
ALTER TABLE "new_alvo" RENAME TO "alvo";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "vigencia_alvo_inicio_key" ON "vigencia_alvo"("inicio");
