# Feature Specification: Usabilidade, Navegação e Consistência (Status Único + Fluxo Mensal Guiado)

**Feature Branch**: `004-status-unico-consistencia`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "Utilizando o fluxo do speckit quero desenvolver isso no meu app" — referindo-se ao documento *Gestão de Aportes · Sugestões de melhoria para facilitar a navegação do cliente* (exploração real do app em 17/12/2026), que propõe: aviso de consistência e status único entre telas; checklist mensal no Dashboard e badges no menu; Dashboard orientado a decisão; edição de alvos em lote com resumo de diferenças; vínculos assistidos; aporte com antes e depois, simulação salva e lista de compras exportável; pacote rápido (menu agrupado, tags padronizadas, estados vazios com ação, confirmações com consequência e desfazer); histórico de vigências comparável, acessibilidade e cartões em telas menores.

## Clarifications

### Session 2026-12-17

Execução autônoma a pedido do usuário ("só me chame se for algo extremamente importante"). Nenhuma das decisões abaixo altera escopo negativo, imutabilidade de imports ou o motor; por isso foram tomadas com defaults razoáveis, registrados aqui e em Assumptions.

- Q: O documento cobre 8 entregas. Uma feature ou várias? → A: Uma feature (004) com histórias priorizadas na ordem sugerida pelo documento; cada história é testável e entregável isoladamente.
- Q: Quais estados um ativo pode ter? → A: Cinco estados, já existentes no modelo: **Pendente de vínculo**, **Vinculado** (a um alvo), **Fora da carteira**, **Reserva de emergência** e **Ignorado (substituído por posição manual — só ativos do CSV)**. O documento cita quatro; "Ignorado" é o quinto, já existente, e continua existindo.
- Q: Como o checklist decide que "alvos atualizados" está concluído, se o app não sabe quando a Finclass mudou a carteira? → A: O passo é concluído quando a soma dos alvos vigentes fecha 100% e nenhuma checagem de consistência ligada a alvos falha. O passo sempre mostra a data de início da vigência atual, para o usuário julgar se ainda vale.
- Q: "Desfazer a última abertura de vigência" é compatível com a auditabilidade? → A: Sim, só quando nenhum aporte foi registrado depois da abertura e a vigência aberta ainda não teve alterações que dependam dela (ex.: vínculo a um alvo criado nela). Caso contrário, a ação fica indisponível com a explicação do motivo.
- Q: "Registro de quem alterou o quê" numa vigência, num app single-user sem autenticação? → A: Registra-se **quando** e **o quê** (nome/descrição opcional da vigência, data de abertura, diferenças para a anterior); "quem" é sempre o único usuário e não é armazenado.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mesmo ativo, mesmo status em todas as telas (Priority: P1)

O usuário abre Dashboard, Vínculos, Posições manuais e Carteira alvo e vê, para cada ativo (do CSV ou posição manual), exatamente o mesmo status e as mesmas contagens. Hoje uma posição manual marcada como fora da carteira ou reserva aparece como "Pendente de vínculo" na tela de Posições manuais, a contagem de pendências do Dashboard é calculada por uma regra diferente da que bloqueia a calculadora, e cada tela tem sua própria regra.

**Why this priority**: É o que impede o usuário de decidir com número errado. Uma divergência de status entre telas mina a confiança em qualquer outro número do app.

**Independent Test**: Montar uma carteira com pelo menos um ativo de cada estado (CSV e manual), abrir as quatro telas e conferir que cada ativo mostra o mesmo rótulo e que as contagens por estado batem entre telas e com o bloqueio da calculadora.

**Acceptance Scenarios**:

1. **Given** uma posição manual marcada como fora da carteira (ou reserva), **When** o usuário abre a tela de Posições manuais, **Then** ela aparece como "Fora da carteira" (ou "Reserva de emergência"), nunca como "Pendente de vínculo".
2. **Given** ativos pendentes do CSV e posições manuais pendentes, **When** o usuário compara o número de pendências do Dashboard, o número de itens da lista de pendentes, o contador do menu e o bloqueio da calculadora, **Then** os quatro usam o mesmo conjunto de itens e o mesmo número.
3. **Given** um alvo com dois ativos do CSV e uma posição manual ativa vinculados, **When** o usuário vê a contagem de ativos vinculados na Carteira alvo, **Then** a contagem é 3 e a interface indica que inclui posições manuais.
4. **Given** um ativo do CSV marcado como ignorado, **When** o usuário o vincula a um alvo ou o marca como fora da carteira, **Then** ele deixa de ser ignorado e passa ao novo estado em todas as telas (os estados são mutuamente exclusivos).
5. **Given** um ativo do CSV marcado como ignorado, **When** o usuário abre Vínculos, **Then** consegue desfazer o "ignorar" e o ativo volta a ser pendente.

---

### User Story 2 - Checagens de consistência automáticas com aviso nomeado (Priority: P1)

Sempre que posição, vínculo ou alvo muda, o app roda checagens e mostra no Dashboard um aviso nomeado para cada falha, com a diferença em R$ (quando aplicável) e um link para a tela onde se corrige. O aviso teria denunciado na hora o bug em que posições manuais deixaram de ser atribuídas aos alvos depois de uma nova vigência.

**Why this priority**: Transforma "número estranho que o usuário precisa notar sozinho" em pendência explícita. Junto com a US1, é a entrega 1 do documento.

**Independent Test**: Provocar cada inconsistência conhecida (soma dos alvos ≠ 100%, valor vinculado a alvo encerrado, posição manual ativa sem valor na sessão vigente, alvo ativo sem nenhum ativo vinculado) e conferir que cada uma gera exatamente um aviso nomeado, com link correto, e que o aviso some quando a causa é corrigida.

**Acceptance Scenarios**:

1. **Given** a soma dos percentuais dos alvos vigentes diferente de 100%, **When** o usuário abre o Dashboard, **Then** vê o aviso "Soma dos alvos em X% (faltam/sobram Y p.p.)" com link para Carteira alvo.
2. **Given** a soma do valor por categoria (tag) diferente do total na carteira alvo, **When** o usuário abre o Dashboard, **Then** vê o aviso com a diferença em R$ e a lista do que explica a diferença (ex.: valor vinculado a alvo encerrado), com link para a correção.
3. **Given** uma posição manual ativa vinculada sem valor informado na sessão vigente, **When** o usuário abre o Dashboard, **Then** vê o aviso "Posição manual sem valor no import vigente" nomeando a posição, com link para Posições manuais — em vez de a posição ser omitida em silêncio.
4. **Given** um alvo vigente sem nenhum ativo ou posição manual vinculada, **When** o usuário abre o Dashboard, **Then** vê um aviso informativo nomeando o alvo (alvo novo sem posição é um caso legítimo; o aviso explica, não bloqueia).
5. **Given** nenhuma inconsistência, **When** o usuário abre o Dashboard, **Then** nenhum aviso de consistência é exibido.

---

### User Story 3 - Checklist mensal e badges no menu (Priority: P1)

No topo do Dashboard, um checklist com quatro passos — posição do mês importada, vínculos sem pendência, alvos atualizados, aporte calculado — mostra o status de cada um, a data ou referência do mês e um link direto para a tela certa. O menu lateral mostra um contador nas telas com pendência. Quando tudo está concluído, o checklist encolhe e o Dashboard volta a ser leitura de posição.

**Why this priority**: É o que tira do usuário a obrigação de lembrar a ordem das telas todo mês (entrega 2 do documento).

**Independent Test**: Simular o início de um mês sem import do mês, conferir que o checklist aponta "Importar posição" como próximo passo; completar cada passo e conferir que o checklist avança até encolher.

**Acceptance Scenarios**:

1. **Given** que a sessão vigente mais recente é de um mês anterior ao mês anterior ao corrente, **When** o usuário abre o app, **Then** o passo "Posição do mês importada" aparece pendente, como próximo passo, com link para Import mensal e a referência do último import ("último import: outubro/2026").
2. **Given** pendências de vínculo, **When** o usuário vê o checklist e o menu, **Then** o passo "Vínculos sem pendência" aparece pendente com a quantidade, e o item Vínculos do menu mostra o mesmo número.
3. **Given** falhas de checagem de consistência (US2), **When** o usuário vê o checklist, **Then** cada falha aparece como pendência no passo correspondente, com link para a correção.
4. **Given** um aporte registrado sobre a sessão vigente do mês de referência atual, **When** o usuário vê o checklist, **Then** o passo "Aporte calculado" aparece concluído com a data do registro.
5. **Given** os quatro passos concluídos, **When** o usuário abre o Dashboard, **Then** o checklist aparece recolhido numa linha ("Mês de novembro/2026 concluído") e pode ser expandido.

---

### User Story 4 - Dashboard orientado a decisão (Priority: P1)

Na primeira dobra do Dashboard, um bloco "O que merece atenção agora" lista os alvos fora da banda de tolerância e as maiores faltas; clicar num item filtra a tabela. A tabela de alocação ganha busca por alvo/ativo e ordenação por desvio, valor e percentual, com a ordenação atual sempre indicada no cabeçalho. A data da posição e a base do cálculo ficam sempre visíveis, e banda, desvio e pendente de vínculo ganham explicação curta.

**Why this priority**: Entrega 3 do documento, também prioridade alta: responde "onde agir" sem sair do Dashboard.

**Independent Test**: Com uma carteira com alvos dentro e fora da banda, conferir que o bloco lista só os fora da banda e as maiores faltas, que clicar filtra a tabela, que a busca e a ordenação funcionam e que todo percentual tem base e data visíveis.

**Acceptance Scenarios**:

1. **Given** alvos fora da banda de tolerância, **When** o usuário abre o Dashboard, **Then** o bloco "O que merece atenção agora" lista esses alvos e as até 3 maiores faltas em R$, e um clique num item filtra a tabela para ele.
2. **Given** a tabela de alocação, **When** o usuário digita parte do nome de um alvo ou ativo na busca, **Then** a tabela mostra só as linhas correspondentes, e uma ação limpa o filtro.
3. **Given** a tabela de alocação, **When** o usuário ordena por desvio, valor ou percentual, **Then** o cabeçalho indica a coluna e a direção da ordenação atual.
4. **Given** qualquer percentual exibido, **When** o usuário o lê, **Then** a tela mostra a data da posição e a base do cálculo ("% sobre R$ X na carteira alvo, sem reserva, sem fora da carteira e sem pendentes").
5. **Given** os termos banda, desvio e pendente de vínculo, **When** o usuário passa o cursor ou foca o ícone de ajuda, **Then** vê uma explicação curta; diferenças entre dois percentuais aparecem em "p.p.".

---

### User Story 5 - Edição de alvos em lote na nova vigência, com resumo de diferenças (Priority: P2)

Ao atualizar a carteira de referência, o usuário edita todos os alvos numa única tela: nome, percentual e categoria, com a soma fixa no topo, indicando em tempo real quanto falta ou sobra para 100%. Pode adicionar e remover alvos. Antes de confirmar, vê o resumo do que entrou, saiu e mudou de percentual em relação à vigência atual. Nenhuma vigência é aberta sem soma em 100%.

**Why this priority**: Entrega 4 do documento. Elimina o "salvar alvo por alvo e só descobrir no fim se a soma fechou".

**Independent Test**: Abrir a edição em lote, alterar três percentuais, remover um alvo e adicionar outro; conferir a soma em tempo real, o bloqueio enquanto ≠ 100% e o resumo de diferenças antes de confirmar; confirmar e conferir que vínculos dos alvos mantidos foram transferidos para a nova vigência.

**Acceptance Scenarios**:

1. **Given** a tela de edição em lote, **When** o usuário altera percentuais, **Then** a soma no topo atualiza a cada alteração e mostra "faltam X p.p." ou "sobram X p.p.".
2. **Given** soma diferente de 100%, **When** o usuário tenta confirmar, **Then** a confirmação fica indisponível com o motivo.
3. **Given** soma em 100%, **When** o usuário pede para confirmar, **Then** vê o resumo: alvos novos, alvos removidos (com os ativos vinculados que ficarão pendentes) e alvos com percentual alterado (de → para), e só então confirma.
4. **Given** a confirmação, **When** a nova vigência é aberta, **Then** a vigência anterior é encerrada, os alvos mantidos herdam os vínculos de ativos do CSV e de posições manuais, e os ativos de alvos removidos ficam pendentes de vínculo (e aparecem no checklist).
5. **Given** um alvo removido com ativos vinculados, **When** o resumo é exibido, **Then** o usuário vê quantos ativos ficarão pendentes por causa disso antes de confirmar.

---

### User Story 6 - Vínculos assistidos (Priority: P2)

Na tela de Vínculos, cada pendente já chega com uma sugestão de alvo (por ticker igual ao nome do alvo, ou por nome parecido com um alvo ou com um ativo já vinculado), que o usuário confirma ou troca. O usuário seleciona vários ativos e os marca de uma vez como fora da carteira ou reserva. Filtros (pendentes, vinculados, fora da carteira, reserva, ignorados) e busca ficam lembrados entre visitas.

**Why this priority**: Entrega 5 do documento. Vincular é a tarefa mais repetitiva do mês.

**Independent Test**: Importar ativos novos cujos nomes coincidem ou se parecem com alvos existentes; conferir as sugestões, confirmar uma com um clique, marcar três ativos como fora da carteira numa ação, sair e voltar à tela e conferir que o filtro escolhido continua aplicado.

**Acceptance Scenarios**:

1. **Given** um ativo pendente "WRLD11" e um alvo vigente "WRLD11", **When** o usuário abre Vínculos, **Then** o ativo mostra a sugestão "WRLD11" com ação "Confirmar".
2. **Given** um ativo pendente "Tesouro Selic 2031" e um ativo "Tesouro Selic 2027" já vinculado ao alvo "Pós-fixado", **When** o usuário abre Vínculos, **Then** a sugestão é "Pós-fixado", com o motivo ("parecido com Tesouro Selic 2027").
3. **Given** nenhum alvo ou ativo parecido, **When** o usuário abre Vínculos, **Then** nenhuma sugestão é exibida (o app nunca vincula sozinho).
4. **Given** vários ativos selecionados, **When** o usuário escolhe "Marcar como fora da carteira" (ou "Reserva"), **Then** todos mudam de estado numa ação, com confirmação que lista os ativos afetados.
5. **Given** um filtro e uma busca aplicados, **When** o usuário sai da tela e volta, **Then** o mesmo filtro continua aplicado.

---

### User Story 7 - Aporte com antes e depois, simulação salva e lista de compras (Priority: P2)

Na calculadora de aporte, o usuário vê lado a lado, por alvo e por categoria, o percentual atual, o valor sugerido e o percentual projetado depois do aporte. Ajusta o valor total por um controle deslizante, além do campo numérico, e a distribuição recalcula na hora. Salva a simulação com nome e data para comparar cenários entre meses, e exporta a lista de compras (alvo, ativo quando houver um único, valor, cotas quando aplicável) para executar na corretora sem redigitar.

**Why this priority**: Entrega 6 do documento. Hoje a simulação "depois" existe só por alvo e não pode ser guardada nem exportada.

**Independent Test**: Calcular um aporte, mover o controle deslizante e conferir o recálculo imediato; conferir a visão por categoria; salvar a simulação, reabri-la depois e conferir os mesmos números; exportar a lista e conferir que soma o total sugerido.

**Acceptance Scenarios**:

1. **Given** uma sugestão calculada, **When** o usuário vê o resultado, **Then** cada alvo e cada categoria mostram % atual, valor sugerido e % projetado depois do aporte.
2. **Given** o controle deslizante, **When** o usuário o move, **Then** a distribuição é recalculada com as mesmas regras do motor (déficit, mínimo, transbordo, lote) e o campo numérico acompanha.
3. **Given** uma simulação, **When** o usuário a salva com um nome, **Then** ela aparece numa lista de simulações salvas com nome, data, sessão de origem e valor total, e pode ser reaberta ou excluída, sem nunca ser tratada como aporte executado.
4. **Given** uma sugestão, **When** o usuário exporta a lista de compras, **Then** recebe uma lista simples (copiável e em arquivo) com uma linha por compra e o total.
5. **Given** uma simulação salva sobre uma sessão que depois foi substituída, **When** o usuário a reabre, **Then** vê os números como foram calculados e um aviso de que a sessão de origem não é mais a vigente.

---

### User Story 8 - Pacote rápido de navegação e componentes (Priority: P3)

Menu lateral agrupado em Carteira, Dados e Configuração. Categoria do alvo escolhida de uma lista (com cor consistente em todas as telas) ou criada explicitamente, em vez de texto livre. Telas vazias oferecem o botão do próximo passo. Ações destrutivas explicam a consequência antes e o aviso de sucesso oferece "Desfazer".

**Why this priority**: Entrega 7 do documento; pode entrar em paralelo, baixo risco.

**Independent Test**: Conferir os três grupos do menu; criar uma categoria e reutilizá-la sem duplicar por diferença de digitação; abrir Dividendos sem lançamentos e usar o botão do próximo passo; excluir um dividendo e desfazer pelo aviso.

**Acceptance Scenarios**:

1. **Given** o menu lateral, **When** o usuário o abre, **Then** vê os itens agrupados em Carteira (Dashboard, Aporte, Carteira alvo, Rendimento, Histórico), Dados (Import mensal, Vínculos, Posições manuais, Dividendos) e Configuração (Configurações).
2. **Given** uma categoria "Renda Fixa" existente, **When** o usuário digita "renda fixa" ao editar um alvo, **Then** o app oferece a categoria existente em vez de criar uma nova (comparação sem distinção de maiúsculas, acentos e espaços nas pontas).
3. **Given** uma tela sem lançamentos (Dividendos, Histórico, Posições manuais, Rendimento), **When** o usuário a abre, **Then** vê uma explicação curta e o botão da próxima ação.
4. **Given** a remoção de um alvo, de um vínculo, de um dividendo ou de uma simulação salva, **When** o usuário pede a remoção, **Then** a confirmação descreve a consequência (ex.: "2 ativos ficarão pendentes de vínculo").
5. **Given** uma remoção concluída, **When** o aviso de sucesso aparece, **Then** oferece "Desfazer" por alguns segundos, que restaura exatamente o estado anterior.

---

### User Story 9 - Histórico de vigências comparável, acessibilidade e telas menores (Priority: P3)

Na Carteira alvo, o usuário vê a lista de vigências (nome opcional, data de início e fim) e compara quaisquer duas: alvos que entraram, saíram e mudaram de percentual. Pode desfazer a última abertura de vigência quando ainda for seguro. Tabelas e formulários têm foco de teclado visível, ordem de tabulação lógica e contraste adequado; em telas estreitas, tabelas largas viram cartões com alvo, % atual, desvio e status legíveis sem rolagem lateral.

**Why this priority**: Entrega 8 do documento; sustenta a revisão, mas não bloqueia o uso mensal.

**Independent Test**: Abrir três vigências, comparar a primeira com a terceira e conferir as diferenças; desfazer a última abertura; navegar Dashboard e Carteira alvo só com teclado; abrir o Dashboard numa janela estreita e conferir os cartões.

**Acceptance Scenarios**:

1. **Given** duas ou mais vigências, **When** o usuário escolhe duas para comparar, **Then** vê o que entrou, saiu e mudou (de → para), com as datas de cada vigência.
2. **Given** a última vigência aberta sem aporte registrado depois e sem vínculos novos a alvos dela, **When** o usuário escolhe "Desfazer abertura", **Then** a vigência anterior é reaberta, os vínculos voltam aos alvos dela e a vigência desfeita deixa de existir.
3. **Given** um aporte registrado depois da abertura da última vigência, **When** o usuário vê a ação "Desfazer abertura", **Then** ela está indisponível com o motivo.
4. **Given** qualquer tabela ou formulário, **When** o usuário navega por teclado, **Then** o foco é sempre visível e segue a ordem visual.
5. **Given** uma janela estreita (largura típica de celular), **When** o usuário abre o Dashboard, **Then** a alocação aparece em cartões sem rolagem horizontal.

---

### Edge Cases

- Posição manual vinculada sem valor na sessão vigente: hoje é omitida em silêncio do Dashboard; passa a gerar aviso nomeado (US2) e continua fora do cálculo até o valor ser informado.
- Ativo do CSV com `ativo_mapeado` que não aparece na sessão vigente: não conta como pendência do mês (pendência é sempre escopada à sessão vigente mais as posições manuais ativas), mas continua visível em Vínculos.
- Chave da sessão vigente sem `ativo_mapeado`: conta como pendente em todas as telas.
- Dados legados com estados conflitantes (ex.: reserva e fora ao mesmo tempo): resolvidos por uma única ordem de prioridade (ignorado → fora da carteira → reserva → vinculado → pendente) aplicada igual em todas as telas, e sinalizados como inconsistência (US2).
- Nenhum import ainda: o checklist mostra só o passo 1 como próximo passo; nenhuma checagem de consistência baseada em posição roda.
- Mês de referência: o import do início do mês costuma ser do mês anterior (export de 01/12 com posições de 30/11 = novembro). O passo 1 do checklist é concluído quando há sessão vigente do mês anterior ao corrente ou do mês corrente.
- Desfazer uma ação destrutiva depois de outra alteração que dependa dela (ex.: alvo removido e outro alvo criado com o mesmo nome): o desfazer falha com mensagem clara, sem estado parcial.
- Exclusão de alvo continua bloqueada quando há ativos ou posições manuais ativas vinculadas (comportamento atual); na edição em lote, remover um alvo com vínculos é permitido e os vínculos viram pendência, mostrada no resumo antes da confirmação.
- Simulação salva continua válida para leitura mesmo depois de nova vigência de alvos ou novo import; nunca é recalculada em silêncio.
- Lista de compras de alvo com vários ativos vinculados: a linha mostra o alvo e lista os ativos candidatos, sem escolher um por conta própria.
- Sugestão de vínculo com mais de um alvo igualmente parecido: mostrar a melhor e oferecer as demais na troca; nunca vincular sem confirmação.

## Requirements *(mandatory)*

### Functional Requirements

**Status único (US1)**

- **FR-001**: O sistema MUST derivar o status de cada ativo (do CSV ou posição manual) de uma única regra compartilhada, com cinco estados: Pendente de vínculo, Vinculado, Fora da carteira, Reserva de emergência e Ignorado (só CSV), aplicando a prioridade ignorado → fora da carteira → reserva → vinculado → pendente.
- **FR-002**: Dashboard, Vínculos, Posições manuais, Carteira alvo, menu e calculadora de aporte MUST usar essa regra única; nenhuma tela pode ter regra própria de status ou de contagem.
- **FR-003**: O conjunto de pendências MUST ser um só: chaves da sessão vigente mais recente sem vínculo resolvido + posições manuais ativas sem vínculo resolvido. O número exibido no Dashboard, no checklist, no menu e o bloqueio da calculadora MUST vir desse conjunto.
- **FR-004**: A contagem de ativos vinculados a um alvo MUST incluir ativos do CSV e posições manuais ativas, e a interface MUST indicar o critério.
- **FR-005**: Mudar o estado de um ativo MUST deixá-lo em exatamente um estado; vincular ou marcar como fora/reserva um ativo ignorado remove o "ignorado".
- **FR-006**: O usuário MUST conseguir desfazer o "ignorar" de um ativo do CSV, que volta a pendente.

**Checagens de consistência (US2)**

- **FR-007**: O sistema MUST avaliar, a cada carregamento do Dashboard e após qualquer mudança de posição, vínculo ou alvo, as checagens: (a) soma dos alvos vigentes = 100%; (b) soma das categorias = total na carteira alvo; (c) nenhum valor atribuído a alvo encerrado ou inexistente; (d) toda posição manual ativa e classificada (vinculada, fora da carteira ou reserva) tem valor na sessão vigente — sem valor ela some em silêncio do total; (e) todo alvo vigente tem ao menos um ativo ou posição manual vinculada (informativo); (f) nenhum ativo com estados conflitantes.
- **FR-008**: Cada falha MUST virar um aviso nomeado, com descrição, diferença em R$ ou p.p. quando aplicável, severidade (bloqueante para a decisão vs. informativo) e link para a tela de correção.
- **FR-009**: As checagens MUST ser lógica pura, testável sem banco, sobre os mesmos dados já carregados para o Dashboard.

**Checklist mensal e badges (US3)**

- **FR-010**: O Dashboard MUST exibir no topo um checklist de quatro passos — posição do mês importada, vínculos sem pendência, alvos atualizados, aporte calculado — cada um com status (concluído/pendente), referência (mês ou data) e link para a tela.
- **FR-011**: "Posição do mês importada" MUST ser concluído quando houver sessão vigente com mês de referência igual ao mês corrente ou ao anterior.
- **FR-012**: "Vínculos sem pendência" MUST ser concluído quando o conjunto de FR-003 estiver vazio.
- **FR-013**: "Alvos atualizados" MUST ser concluído quando a soma dos alvos vigentes for 100% e nenhuma checagem bloqueante ligada a alvos falhar; MUST mostrar a data de início da vigência atual.
- **FR-014**: "Aporte calculado" MUST ser concluído quando houver aporte registrado sobre uma sessão do mesmo mês de referência da sessão vigente mais recente; MUST mostrar a data do registro.
- **FR-015**: O checklist MUST destacar o primeiro passo pendente como "próximo passo" e MUST recolher numa linha quando os quatro estiverem concluídos, podendo ser expandido.
- **FR-016**: O menu lateral MUST mostrar contador de pendências em Vínculos (FR-003) e indicador em Posições manuais (posições sem valor na sessão vigente) e Carteira alvo (soma ≠ 100%), com os mesmos números do checklist.

**Dashboard orientado a decisão (US4)**

- **FR-017**: O Dashboard MUST exibir um bloco "O que merece atenção agora" com os alvos fora da banda de tolerância e as até 3 maiores faltas em R$; cada item MUST filtrar a tabela de alocação ao ser clicado.
- **FR-018**: A tabela de alocação MUST oferecer busca por nome de alvo ou de ativo vinculado e ordenação por desvio, valor e percentual, indicando coluna e direção ativas no cabeçalho.
- **FR-019**: O Dashboard MUST exibir sempre a data da posição e a base dos percentuais (total na carteira alvo, sem reserva, fora da carteira e pendentes).
- **FR-020**: Banda, desvio e pendente de vínculo MUST ter explicação curta acessível por cursor e teclado; diferenças entre dois percentuais MUST usar "p.p.".

**Edição de alvos em lote (US5)**

- **FR-021**: O usuário MUST conseguir abrir uma nova vigência editando todos os alvos (nome, percentual, categoria; adicionar e remover) numa única tela, pré-preenchida com a vigência atual.
- **FR-022**: A soma MUST ficar fixa no topo e atualizar a cada alteração, indicando quanto falta ou sobra; a confirmação MUST ficar indisponível enquanto a soma ≠ 100% (mesma tolerância atual) ou houver nome duplicado/vazio.
- **FR-023**: Antes de confirmar, o sistema MUST exibir o resumo de diferenças em relação à vigência atual (entrou, saiu, mudou de → para) e quantos ativos ficarão pendentes por remoção de alvo.
- **FR-024**: A confirmação MUST encerrar a vigência atual e abrir a nova numa única operação atômica, transferindo os vínculos (CSV e posições manuais) dos alvos mantidos (identificados pela linha editada, não pelo nome) e deixando pendentes os de alvos removidos.
- **FR-025**: A nova vigência MUST poder receber nome/descrição opcional; a data de abertura é registrada.

**Vínculos assistidos (US6)**

- **FR-026**: Para cada pendente, o sistema MUST sugerir no máximo um alvo principal, por: (1) nome do ativo igual ao nome de um alvo vigente (sem distinção de maiúsculas/acentos); (2) nome parecido com um alvo vigente; (3) nome parecido com um ativo já vinculado, sugerindo o alvo dele. A sugestão MUST mostrar o motivo e MUST NOT ser aplicada sem confirmação.
- **FR-027**: A lógica de sugestão MUST ser pura e determinística (mesma entrada, mesma sugestão), sem dados externos.
- **FR-028**: O usuário MUST conseguir selecionar vários ativos e marcá-los, numa ação, como fora da carteira ou reserva (e confirmar várias sugestões de uma vez), com confirmação que lista os afetados.
- **FR-029**: A tela de Vínculos MUST ter filtros por estado (pendentes, vinculados, fora, reserva, ignorados) e busca por nome, lembrados entre visitas no mesmo navegador.

**Aporte com antes e depois (US7)**

- **FR-030**: O resultado do cálculo MUST mostrar, por alvo e por categoria, % atual, valor sugerido e % projetado depois do aporte.
- **FR-031**: O valor total MUST ser ajustável por controle deslizante sincronizado ao campo numérico, recalculando a distribuição com as regras do motor a cada mudança, sem registrar nada.
- **FR-032**: O usuário MUST conseguir salvar uma simulação com nome; a simulação guarda sessão de origem, data, parâmetros (valor, mínimo, dividendos/troco incluídos, ajustes do usuário) e o resultado calculado, em centavos.
- **FR-033**: Simulações salvas MUST poder ser listadas, reabertas (exibindo os números gravados) e excluídas; MUST NOT ser tratadas como aporte executado nem afetar dividendos, troco, incrementos de valor investido ou posições. O usuário MUST conseguir comparar duas simulações salvas lado a lado (por alvo: valor sugerido e % depois em cada uma, e a diferença).
- **FR-034**: O usuário MUST conseguir exportar a lista de compras (alvo, ativo quando o alvo tem um único ativo elegível, valor em R$, cotas quando houver arredondamento por lote, total) como texto copiável e como arquivo CSV.

**Pacote rápido (US8)**

- **FR-035**: O menu MUST ser agrupado em Carteira, Dados e Configuração.
- **FR-036**: A categoria do alvo MUST ser escolhida entre as existentes ou criada explicitamente; nomes equivalentes (maiúsculas, acentos, espaços nas pontas) MUST ser tratados como a mesma categoria; cada categoria MUST ter cor e ícone consistentes em todas as telas (derivados de forma estável do rótulo canônico, sem cadastro extra).
- **FR-037**: Telas sem dados MUST oferecer o botão da próxima ação.
- **FR-038**: Remoção de alvo, de vínculo, de dividendo e de simulação salva MUST explicar a consequência antes de confirmar; exclusão de dividendo MUST passar a pedir confirmação.
- **FR-039a**: Toda mudança de estado de vínculo, inclusive individual (vincular a alvo, fora, reserva, ignorar — CSV ou posição manual), MUST oferecer "Desfazer" no aviso de sucesso.
- **FR-039**: Após uma remoção, o aviso de sucesso MUST oferecer "Desfazer", que restaura o estado anterior por completo ou falha com mensagem clara, nunca parcialmente.

**Vigências, acessibilidade e telas menores (US9)**

- **FR-040**: A Carteira alvo MUST listar as vigências (nome, início, fim) e comparar quaisquer duas (entrou, saiu, mudou).
- **FR-041**: O usuário MUST conseguir desfazer a última abertura de vigência somente se nenhum aporte foi registrado depois dela e nenhum vínculo novo aponta para alvo criado nela; caso contrário a ação MUST ficar indisponível com o motivo.
- **FR-042**: Tabelas e formulários MUST ter foco de teclado visível, ordem de tabulação igual à visual e contraste mínimo WCAG AA nos dois temas.
- **FR-043**: Em telas estreitas, a tabela de alocação do Dashboard e a lista de alvos MUST virar cartões com alvo, % atual, desvio e status, sem rolagem horizontal.

**Restrições transversais**

- **FR-044**: Nenhuma entrega MUST alterar as regras do motor de aporte (seção 5 de `docs/app-gestao-aportes.md`), a imutabilidade das sessões de import, a regra de que posições só mudam via import, nem introduzir item do escopo negativo (cotação, preço médio, imposto, rentabilidade, proventos automáticos, recomendação de ativos).
- **FR-045**: Todo valor monetário novo (simulações, lista de compras, avisos) MUST trafegar e ser armazenado em centavos inteiros.
- **FR-046**: `docs/app-gestao-aportes.md` MUST ser atualizado com as telas, estados e entidades novas antes ou junto da implementação (Princípio X).

### Key Entities

- **Status do ativo (conceito derivado, não persistido)**: um dos cinco estados, derivado dos campos já existentes do vínculo (CSV) ou da posição manual, pela regra única de FR-001.
- **Aviso de consistência (derivado)**: tipo, severidade, descrição, diferença (R$ ou p.p.), itens envolvidos e destino de correção.
- **Passo do checklist mensal (derivado)**: passo, status, referência (mês/data), quantidade de pendências, destino.
- **Vigência da carteira alvo (existente, ampliada)**: conjunto de alvos com início e fim; ganha nome/descrição opcional e passa a ser comparável e listável.
- **Sugestão de vínculo (derivada)**: ativo, alvo sugerido, motivo, alternativas.
- **Simulação de aporte salva (nova, persistida)**: nome, data, sessão de origem, parâmetros, resultado calculado (por alvo, em centavos). Não é aporte executado.
- **Categoria (existente, padronizada)**: hoje é texto livre no alvo; passa a ser escolhida/criada explicitamente, com normalização e cor estável.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% das combinações de estado testadas (5 estados × origem CSV/manual), o mesmo ativo mostra o mesmo status em Dashboard, Vínculos, Posições manuais e Carteira alvo.
- **SC-002**: O número de pendências exibido no Dashboard, no checklist, no menu e o usado no bloqueio da calculadora são iguais em 100% dos cenários testados.
- **SC-003**: Toda inconsistência da lista de FR-007 reproduzida em teste gera exatamente um aviso nomeado com link para a correção; o cenário do bug de posições manuais após nova vigência gera aviso.
- **SC-004**: Ao abrir o app em um mês novo, o usuário identifica o próximo passo em menos de 1 minuto, sem visitar outra tela.
- **SC-005**: Qualquer percentual do Dashboard pode ser explicado (base, data, significado do status) sem sair do Dashboard.
- **SC-006**: Nenhuma vigência é aberta com soma diferente de 100% nem sem o usuário ver a lista do que mudou.
- **SC-007**: Vincular 10 ativos novos com nomes coincidentes com alvos existentes leva no máximo 10 confirmações, sem abrir seletor.
- **SC-008**: O usuário sai da tela de Aporte sabendo quanto comprar de cada alvo e como a carteira fica depois, sem conta fora do app; a lista exportada soma exatamente o total sugerido.
- **SC-009**: Toda ação destrutiva coberta (FR-038) explica a consequência antes e pode ser desfeita depois.
- **SC-010**: O fluxo mensal completo, do import ao aporte exportado, é feito sem anotação fora do app.
- **SC-011**: A suíte de testes existente continua passando, e o motor de aporte não tem alteração de comportamento.

## Assumptions

- Feature única com 9 histórias na ordem de prioridade do documento; cada história pode ser entregue isoladamente, e a implementação segue essa ordem.
- "Reserva" no documento é a **reserva de emergência** já existente no modelo (feature 003); "Ignorado (substituído por posição manual)" é o quinto estado, existente, mantido.
- "Categoria" no documento é a **tag** do alvo, já existente; passa a ser padronizada (seleção + criação explícita), sem migração destrutiva dos valores atuais — tags existentes que só diferem por maiúsculas/acentos/espaços são tratadas como a mesma na exibição e oferecidas para unificação.
- Cor e ícone de categoria: ambos derivados de forma estável do rótulo canônico (paleta fixa com contraste adequado nos dois temas + conjunto fixo de ícones), sem cadastro extra.
- A tolerância da soma dos alvos continua a atual; a banda de tolerância continua a configurada (padrão 1,5 p.p.).
- Filtros de Vínculos e preferência do checklist recolhido ficam guardados no navegador (preferência de interface, não dado de negócio).
- O "Desfazer" do aviso de sucesso vale por alguns segundos (padrão ~8 s) e só para a última ação; não há histórico de desfazer.
- A simulação "depois" por alvo já existe na calculadora; esta feature acrescenta a visão por categoria, o controle deslizante, salvar e exportar.
- O app continua single-user e local; "quem alterou" não é registrado.
- Exportação da lista de compras é local (copiar / baixar arquivo); nenhuma integração com corretora (Princípio VIII).
- Acessibilidade alvo: WCAG 2.1 AA para contraste e foco; não inclui leitor de tela completo além de rótulos e nomes acessíveis básicos.
