# App de Gestão de Aportes

App local (Next.js + Prisma + SQLite) que divide o aporte mensal entre os ativos mais abaixo da carteira alvo. **`docs/app-gestao-aportes.md` é a fonte da verdade** para toda decisão de produto e arquitetura.

## Delegação obrigatória

Antes de implementar qualquer coisa, delegue ao subagente dono da camada (os agentes não se acionam entre si — o líder, na sessão principal, decide quem faz o quê):

| Subagente | Domínio |
|---|---|
| `especialista-csv` | `src/parser/**` — formato/parse dos CSVs do MyCapital |
| `calculista-aporte` | `src/core/**` — déficit, fila, divisão, transbordo, mínimo, arredondamento, dividendos, rendimento (lógica pura) |
| `arquiteto-dados` | `prisma/**`, `src/db/**`, `src/services/**` — schema, migrations, SQLite, backups |
| `desenvolvedor-ui` | `src/app/**` (inclui `actions/`), `src/components/**`, `src/hooks/**` |
| `engenheiro-testes` | `tests/**` — suíte completa e lacunas de cobertura |
| `guardiao-spec` | Gate somente-leitura do diff contra a spec |
| `gerente-release` | Commits locais, só após "sim" explícito do usuário |
| `mapeador-escopo` | Somente-leitura: dado um pedido, lista arquivos tocados e o dono de cada um (use no início de tasks não triviais) |
| `investigador-browser` | Sobe o app e usa o Chrome para reproduzir bugs de tela difíceis de achar só lendo código |

É **proibido implementar lógica do motor no thread principal** — qualquer regra de cálculo vai para `calculista-aporte`.

**Pré-implementação (pedido direto, fora do speckit):** antes de editar ou delegar, acione o `mapeador-escopo` para descobrir arquivos e donos sem gastar contexto da conversa principal com Glob/Grep exploratório — e delegue a partir da lista que ele devolver. Se for bug de tela que o usuário não sabe localizar no código, acione primeiro o `investigador-browser` para reproduzir e apontar `arquivo:linha`. Dispensável só para mudanças triviais em que o arquivo já foi apontado pelo usuário.

## Pós-implementação (sempre, em ordem)

1. Acionar **engenheiro-testes** — rodar a suíte completa e cobrir lacunas de teste.
2. Acionar **guardiao-spec** — revisar o diff contra a spec (escopo negativo, regras intencionais, camadas).
3. Resumir ao usuário o que mudou e perguntar explicitamente **"Quer que eu commite?"**. Só com um sim explícito, acionar o **gerente-release** passando o escopo de arquivos da task — ele agrupa, commita (Conventional Commits) e devolve os hashes. NUNCA commitar sem o sim; se o usuário recusar, não insistir.

## Regras invioláveis

- **Centavos inteiros:** valores monetários sempre como inteiro em centavos; nunca float.
- **Imports imutáveis:** sessões de import nunca são deletadas nem sobrescritas — apenas marcadas SUBSTITUIDO.
- **Posições só mudam via import** (regra 9 da seção 5): registrar aporte executado NÃO atualiza posições — não "corrigir".
- **Camadas isoladas:** UI não acessa banco nem calcula; motor não faz I/O; só o parser conhece o formato do CSV.
- **Escopo negativo da seção 1:** sem cotações em tempo real, sem preço médio/imposto, sem rentabilidade/proventos automáticos, sem recomendação de ativos.

> Este fluxo (delegação + pós-implementação) vale tanto para pedidos diretos quanto para os comandos/skills do Spec Kit (`speckit-implement`, etc.).
