# Quickstart: validar a feature 004

Pré-requisitos: `npm install`, `npm run db:migrate` (aplica `vigencia_simulacao_linhagem`), `npm run dev`.

## Automático
```bash
npm test                     # suíte completa verde
npx vitest run tests/core    # status, consistência, checklist, vigência, vínculo, categoria, lista de compras
npx vitest run tests/motor   # inalterado
git diff --stat src/core/motor   # só simulacao.ts
npm run lint && npx tsc --noEmit
```

## Manual (cenários-chave)
1. **Status único (US1)**: marque uma posição manual como Reserva em Vínculos → Posições manuais mostra "Reserva de emergência". Contador do menu = banner do Dashboard = itens da lista = bloqueio do Aporte.
2. **Consistência (US2)**: deixe soma dos alvos em 95% → aviso "Soma dos alvos" com link. Crie posição manual vinculada sem valor na sessão vigente → aviso "Posição manual sem valor".
3. **Checklist (US3)**: com o último import de 2 meses atrás, passo 1 aparece como próximo; após importar, vincular e registrar aporte, o checklist recolhe.
4. **Dashboard (US4)**: bloco "O que merece atenção agora" lista alvos fora da banda; clicar filtra; busca e ordenação indicadas; base e data visíveis; tooltips por teclado.
5. **Lote (US5)**: Carteira alvo → "A carteira de referência mudou" abre o editor; soma no topo; confirmar só com 100%; resumo de diferenças; vínculos dos mantidos preservados.
6. **Vínculos (US6)**: pendente com nome igual a alvo mostra sugestão; marcar 3 como fora em lote; filtro persiste após navegar.
7. **Aporte (US7)**: slider recalcula; tabela por categoria; salvar simulação, reabrir; exportar CSV e copiar texto (soma = total).
8. **Pacote rápido (US8)**: menu em 3 grupos; excluir dividendo pede confirmação e o toast desfaz.
9. **Vigências (US9)**: comparar duas vigências; desfazer a última (sem aporte posterior); janela estreita mostra cartões.
