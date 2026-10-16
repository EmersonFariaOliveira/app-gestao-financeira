import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // tsconfig.json usa "jsx": "preserve" (exigido pelo Next.js/SWC no build
  // real da app). Sem isto, o transformador do Vite (oxc, na v8) herda
  // "preserve" ao ler o tsconfig e falha ao importar qualquer .tsx que
  // contenha JSX de verdade (erro "Failed to parse source for import
  // analysis... make sure to not set jsx to preserve"). Isto só afeta a
  // transformação usada pelos testes — o build de produção continua via
  // Next.js/SWC, inalterado.
  oxc: {
    jsx: { runtime: "automatic" },
  },
  test: {
    environment: "node",
    // "vmForks" em vez do default "threads": nesta máquina (Node 26.1.0 +
    // Vitest 4) tanto "threads" quanto "forks" falham em TODO arquivo de
    // teste com "Vitest failed to find the current suite" — regressão de
    // ambiente, não do código. "vmForks" roda a suíte inteira verde sem
    // mudar nenhuma asserção; reavaliar (voltar ao default) quando a
    // combinação Vitest/Node corrigir os pools de threads/forks.
    pool: "vmForks",
    coverage: {
      provider: "v8",
    },
    passWithNoTests: true,
  },
});
