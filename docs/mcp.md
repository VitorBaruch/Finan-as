# MCP — Conectar IA (Muse, Gemini, Claude)

Servidor MCP remoto do Finanças da Família, para a pessoa perguntar
conversando com a IA que já usa: “quanto posso gastar hoje?”, “quais
contas vencem essa semana?”, “lança Uber vinte reais”.

## Por que o Gemini recusava só o endereço (corrigido)

Gemini e Claude não aceitam chave colada na tela de servidor MCP: eles
esperam OAuth 2.1 com descoberta. Antes, `initialize` sem token
respondia 200, `tools/list` respondia 401 sem `WWW-Authenticate`, não
havia Protected Resource Metadata (RFC 9728) e o servidor OAuth do
Supabase Auth estava desligado (`OAuth server is disabled`). Resultado:
“Não foi possível se conectar a este servidor”.

## Desenho atual

- **Transporte**: Streamable HTTP stateless, JSON-RPC 2.0
  (`initialize`, `ping`, `tools/list`, `tools/call`), protocolos
  2025-11-25 / 2025-06-18 / 2025-03-26, Edge Function Supabase `mcp`.
- **Endereço**: `https://<projeto>.supabase.co/functions/v1/mcp`.
- **Descoberta**: sem token, toda chamada responde `401` com
  `WWW-Authenticate: Bearer resource_metadata="<endereço>/.well-known/oauth-protected-resource", scope="openid email"`.
  Esse GET devolve o PRM (RFC 9728): `resource` = endereço do MCP e
  `authorization_servers` = `https://<projeto>.supabase.co/auth/v1`.
  A raiz `/.well-known/...` do domínio Supabase não é nossa; por isso o
  ponteiro no cabeçalho é o caminho oficial.
- **Autorização**: Supabase Auth como servidor OAuth 2.1 — metadata
  RFC 8414/OIDC, registro dinâmico de cliente (RFC 7591, exigido pelo
  Gemini), PKCE S256, callbacks do Google e do Claude aceitos pelo
  registro dinâmico. A pessoa aprova em `/#/oauth/consent`
  (`src/pages/OAuthConsent.tsx`) escolhendo **só leitura (padrão)** ou
  **leitura e escrita com aprovação no app**. Os escopos do Supabase
  são só de identidade (`openid email`); a escolha é preferência do
  app em `mcp_concessoes_oauth` (por usuário + `client_id` do token),
  com nome/host autodeclarados rotulados como tal. Concessão antiga,
  sem registro, é tratada como **só leitura até reconectar** — a
  leitura do Gemini/Claude já conectado não quebra e a escrita não
  fica aberta por legado. Revogar em Configurações → Conectar IA
  marca a revogação local (o MCP nega na hora, mesmo com token ainda
  válido) e corta o grant no Auth (`listGrants`/`revokeGrant` quando
  o SDK expõe; sem isso, o card avisa e orienta sair de todos os
  aparelhos).
- **Token**: a função valida emissor, papel `authenticated`, expiração
  e audiência, e confirma o usuário no Auth antes de ler qualquer dado.
  O Supabase ignora o `resource` (RFC 8707) e emite `aud=authenticated`.
- **Alternativa**: chave pessoal revogável `ffmcp_...` (hash SHA-256 em
  `mcp_chaves`) para clientes que aceitam cabeçalho personalizado.
- **Escopo por pessoa**: resolve a família e lê/escreve só nos dados do
  dono, respeitando `so_ver`. Auditoria em `mcp_auditoria`, sem conteúdo
  financeiro. Cálculo vem de `src/domain`, sem duplicar.
- **Anotações**: cada ferramenta declara `readOnlyHint`,
  `destructiveHint: false` e `openWorldHint: false` (o Gemini pede).

## Ferramentas

Leitura: `livre_por_dia`, `vencimentos`, `orcamento`, `folego`,
`dividas`, `casal_acerto`, `meu_trabalho_resumo`,
`investimentos_resumo`, `listar_lancamentos`, `saldos_contas`,
`revisar_dados`, `assinaturas`, `caca_vazamentos`.

Escrita com aprovação dentro do app: `lancar_texto`, `marcar_pago`,
`editar_lancamento`, `bater_ponto`. A 1ª chamada cria um pedido
pendente em `mcp_pedidos_escrita` (prévia exata, argumentos mínimos,
hash canônico amarrando ferramenta + usuário + dono + argumentos,
validade de ~10 min) e devolve `precisa_aprovacao_no_app` +
`pedido_id`. A pessoa aprova/recusa em Configurações → Conectar IA;
a 2ª chamada, com os mesmos argumentos e o `pedido_id`, reivindica o
pedido de forma atômica (`aprovado → executando → executado`),
confere que a prévia recalculada é a mesma aprovada e executa uma
única vez. `confirmar=true` sozinho **não executa** (campo legado no
schema). Recusado/expirado/executado/erro não executa de novo
(anti-replay); falha de execução encerra o pedido como `erro` para
não duplicar lançamento. Pedido encerrado é apagado após 30 dias.
Vale para chave pessoal e OAuth com escrita; chave/OAuth só leitura
e membro `so_ver` continuam barrados, assim como privacidade
(conta privada de outra pessoa e titular excluído fora do MCP),
MFA (`aal2` quando há authenticator) e rate limit.
Nunca apagar, mover dinheiro, pagar boleto, cancelar assinatura
externamente ou recomendar investimento.

Em 29/12/2026 a função foi republicada na versão 11, ativa e com
`verify_jwt` desligado, incluindo `assinaturas` e
`caca_vazamentos`. Sem autenticação, `tools/list` e as chamadas às
ferramentas novas respondem 401 sem expor ferramentas ou dados; o
PRM OAuth responde 200. Teste autenticado com dados reais não foi
executado nessa republicação.

## Aprovação no app e escopo OAuth (29/12/2026, publicado)

Migração `supabase/migrations/20261229_mcp_aprovacao_oauth.sql` cria
`mcp_pedidos_escrita` e `mcp_concessoes_oauth` com RLS só do próprio
usuário (cliente só lê; criar pedido é da Edge com service role;
aprovar/recusar/registrar/revogar são RPCs `security definer` com
`search_path` fixo e `auth.uid()`). Edge Function v1.2.0, tela de
consentimento com escolha de escopo e card Conectar IA com pedidos
pendentes (prévia legível, expiração, aprovar/recusar, atualizar) e
IAs conectadas por login (escopo, último uso, voltar para só leitura,
revogar).

Ordem de publicação (nada disso foi aplicado ainda):

1. Backup e aplicar a migração `20261229_mcp_aprovacao_oauth.sql`.
2. Republicar a Edge Function `mcp` (verify_jwt desligado). Se a
   função subir antes da migração, OAuth cai para só leitura e a
   escrita falha ao criar pedido — leitura não quebra.
3. Publicar o site/app (consentimento + card). Se o site subir antes
   da migração, registrar a concessão falha e a tela não aprova no
   escuro; o card mostra pedidos indisponíveis sem derrubar o resto.
4. Conferir num token OAuth real se o claim `client_id` (ou `azp`)
   vem no JWT do Supabase Auth: sem ele, a Edge trata como só leitura
   (fail-safe) e a escrita via OAuth fica desligada até confirmar —
   chave pessoal continua funcionando. Testar Gemini/Claude: leitura
   imediata (legado), reconectar escolhendo escrita, pedir um
   lançamento, aprovar no app, concluir na IA, repetir o mesmo
   `pedido_id` e ver a recusa de replay, revogar e ver o corte.

## Como conectar

- **Gemini/Claude**: colar só o endereço, sem chave. A IA abre o app,
  a pessoa entra e aprova.
- **Cliente com cabeçalho**: gerar chave em Configurações → Conectar IA
  e usar `Authorization: Bearer SUA_CHAVE`.

## Para ativar (o que falta, nesta ordem)

1. Publicar o site (tela de consentimento + instruções novas).
2. Republicar a Edge Function `mcp` com `verify_jwt` desligado
   (autenticação é OAuth/chave conferidos dentro dela).
3. No Supabase: Authentication → OAuth Server → ativar, Authorization
   Path `/#/oauth/consent` (o app usa HashRouter) e ativar Dynamic
   Client Registration. Conferir Site URL =
   `https://financas-da-familia-gules.vercel.app`.
4. Testar no Gemini e no Claude com conta real: colar endereço →
   login → aprovar → `tools/list` → “quanto posso gastar hoje?”.
   Registro dinâmico permite qualquer cliente se registrar; a proteção
   é a aprovação da pessoa na tela de consentimento.

## Auditoria do Gemini (27/12/2026) — veredito

Fazia sentido na maior parte. Correções aplicadas no código (publicar
site + republicar a Edge Function para valer):

- **Salário no livre/fôlego do MCP**: bug real só do MCP. A tela já
  somava receitas virtuais do ponto/freelance; o MCP não. Agora soma as
  mesmas, com empresa atual.
- **Adiantamento × salário**: bug real de fluxo de caixa. Adiantamento
  dia 30 e salário dia 15 ⇒ salário da competência cai dia 15 do mês
  seguinte (30/01 desconta em 15/02, não em 15/01).
- **Fôlego**: prevista manual que duplicava ocorrência de fixa saiu da
  conta; vencida virou linha própria de atrasadas (continua precisando
  de caixa, não é dupla contagem quando é ocorrência passada não paga);
  parcela finita separada de conta fixa eterna nas linhas.
- **Orçamento**: exatamente 100% é "atenção/no limite", estourado só
  acima de 100; categorias sem limite aparecem em `sem_limite`.
- **Casal**: padrão `compartilhado` (gasto individual fora do 50/50),
  `escopo=tudo` disponível e os dois acertos devolvidos; titular sem
  gasto aparece com 0. A tela já tinha essa escolha; o MCP dividia tudo.
- **Conciliação**: `lancar_texto` acha previsto parecido e dá baixa
  nele ao confirmar (`criar_novo=true` força lançamento separado).
- **Contrato**: respostas em snake_case, strings aparadas, números a
  2 casas; `vencimentos` sem duplicar (`vencidas` + `a_vencer`).
- **Ferramentas novas**: `listar_lancamentos`, `saldos_contas`,
  `editar_lancamento` (prévia antes/depois, confirmação). Excluir
  continua recusado de propósito: apagar por IA é irreversível e a
  promessa do MCP é nunca apagar; duplicidade se corrige editando ou
  dando baixa no previsto.
- **Falso alarme parcial**: contas vencidas sem baixa e Moradia a 300%
  são higiene de dado (pago lançado à parte sem baixar o previsto), não
  fórmula — a conciliação acima ataca a causa. Base de março maior é o
  salário novo cadastrado a partir de 21/03, agora explicado em
  `nota_salario`.

## Auditoria do Gemini, 2ª rodada (27/12/2026) — veredito

Correções confirmadas no código (publicar site + republicar Edge
Function para valer; nenhum dado real foi alterado):

- **Alimentação duplicada**: real. `sem_limite` agrupava por
  categoria_id; agora agrupa por nome normalizado, devolve
  `categoria_ids` e marca `duplicada`. Revisão assistida em
  Configurações mescla as cópias com confirmação.
- **categorias_em_risco x atenção**: semântica, não fórmula. "Em risco"
  é projetado acima de 100% ainda não estourado; 100% exato é atenção.
  Resumo ganhou `categorias_em_atencao` e a tela mostra os dois selos.
- **Contas de seed duplicadas**: plausível e detectável (Carteira,
  Conta Corrente ativas em dobro). `saldos_contas` devolve
  `duplicadas_provaveis`; mescla é assistida e confirmada, nunca
  automática. Seed novo já funde com a nuvem; duplicada antiga fica
  para a pessoa aprovar a mescla.
- **Capitalização do casal**: real. O normalizador rebaixava chave que
  é nome de pessoa; agora mapa por titular/pessoa preserva o nome.
- **Livre por dia negativo**: UX real. Domínio devolve
  `livre_por_dia_seguro` (travado em 0) e `deficit_ate_receita`; a tela
  Hoje mostra 0 e o valor que falta. O livre real negativo continua
  disponível para cálculo/simulação.
- **Aluguel triplicado e Pix vai-e-vem**: leitura plausível dos dados,
  não provada sem aprovação dele. Nova ferramenta `revisar_dados`
  (só leitura) detecta grupo provável e Pix entre pessoas; limpeza é
  assistida em Configurações → Revisão de dados, com confirmação.
- **Pix da família modelado**: com titular (Nicole, transporte/comida)
  é acerto — mover dinheiro para gasto compartilhado não é receita
  nem despesa nova. Mãe/família que empresta é empréstimo: entrada é
  dívida a devolver (passivo no balanço), devolução abate. Classificado
  sai do DRE, do orçamento e do acerto do casal; saldo por pessoa
  mostra quem deve para quem. Classificação em tags sincronizáveis,
  reversível, só com confirmação.

## Auditoria Gemini 27/12/2026 — 3ª rodada (revisar_dados)

Era real nos dois bugs. Corrigido no código, sem mexer em dado real:

- **Pix entre pessoas vazio**: o parser não lia o formato do extrato
  Nubank sem a palavra "Pix" e com separador pipe
  ("Transferência Recebida|Nome", "Transferência enviada pelo
  Pix|Nome", "Transferência enviada|Nome"). Agora lê pipe, capitalização
  e acento variáveis (agrupamento normalizado, exibição em título),
  descarta contraparte jurídica (LTDA, S/A, TECNOLOGIA, PAGAMENTOS...)
  e compra no débito não vira pessoa.
- **Falsos positivos de duplicidade (~90%)**: mesma recorrência só
  sinaliza na mesma competência; realizado+realizado exige mesmo valor,
  núcleo de descrição igual sem o prefixo bancário e no máximo 1 dia;
  previsto+realizado exige mesma competência, até 15 dias e categoria
  com núcleo igual ou datas a até 2 dias. Prefixo bancário é removido
  antes de comparar, então pessoas diferentes não se juntam pelo
  "Transferência enviada pelo Pix|". O aluguel triplicado de dezembro
  continua um grupo só, sem novembro/janeiro/fevereiro.
- **Salário virtual na Carteira**: conta principal agora é bancária
  ativa em reais, preferindo corrente/poupança, titular principal e
  conta mais usada — Nubank em uso vence Carteira e conta de seed,
  na tela e no MCP.

## Auditoria Gemini 27/12/2026 — 4ª rodada (15 ferramentas)

Verificado item a item; era real na maior parte. Corrigido no código,
sem mexer em dado real:

- **Hora extra sobreposta**: corte do adiantamento (15) × corte do
  salário (25) fazia extra de 16–25/01 entrar no salário de janeiro e
  de novo na base do adiantamento de fevereiro. Período do adiantamento
  agora começa no dia seguinte ao maior corte do mês anterior
  (26/01–15/02 no exemplo). Total da competência não muda; muda o
  fluxo (adiantamento não reantecipa extra já paga).
- **lancar_texto**: baixa prioriza o previsto aberto mais antigo
  (vencido/mês atual antes do futuro), conta padrão é a principal
  (Nubank, não Carteira de seed) e titular é herdado do previsto
  baixado/conta/titular principal.
- **Duplicidade realizado+realizado**: só mesmo dia, sem cadeia
  transitiva ±1 dia; motivo diz a verdade. **Auto-Pix** (contraparte =
  próprio titular) é detectado em `auto_transferencias` com sugestão
  de reclassificar como transferência.
- **Casal escopo tudo**: Pix entre titulares é repasse — sai do gasto
  e o líquido contribuído abate o acerto, classificado ou não
  (`repasses_entre_titulares`, `pago_liquido_apos_repasses`). Vale na
  tela Casal e família também. Limite: pressupõe um extrato só; se os
  dois extratos entrarem espelhados, o repasse pode contar duas vezes.
- **Livre por dia**: contrato explícito. `livre` fecha o dia da
  receita; `livre_antes_da_receita`/`livre_por_dia_antes_da_receita_seguro`
  são o dinheiro até a véspera dela.
- **Fôlego**: estresse não multiplica atrasada (boleto vencido de valor
  fixo); simulação em centavos inteiros com resto distribuído —
  necessidade sem receita menos receitas fecha ao centavo. Acerto/
  empréstimo classificado fora da média essencial, da sobra média e
  das previstas.
- **Orçamento**: `gasto_fora_do_orcamento` é só gasto realizado;
  `previsto_fora_do_orcamento` e `projetado_fora_do_orcamento` separados.
- **Vencimentos virtuais** com titular principal; `marcar_pago` e
  `editar_lancamento` com id negativo explicam que é estimativa do
  ponto, não conta real.
- **Nota de salário** com janela estendida: reajuste nos próximos 120
  dias estende `proximos_pagamentos` até cobrir a competência da virada.
- **editar_lancamento**: `conta_nome`, `conta_destino_nome`, `tipo` e
  `natureza` (acerto/emprestimo/devolucao/nenhuma, com `pessoa`);
  prévia antes/depois no mesmo formato completo.
- **listar_lancamentos**: somas realizadas/previstas separadas,
  `categoria_id`/`conta_id`/`conta_destino_id`/`natureza` por item e
  filtro `busca` por trecho da descrição sem acento/caixa.
- **bater_ponto**: prévia com batidas já registradas no dia e avisos
  de domingo, feriado, folga, batida repetida e saída sem entrada.
- **revisar_dados**: nota quando `saldos_com_pessoas` está vazio por
  falta de classificação; `estornos_pareados` detecta crédito e
  despesa do mesmo valor no mesmo dia.
- **Dívidas**: empréstimo familiar classificado entra no inventário
  pelo saldo líquido que a família deve para a pessoa, sem dupla
  contagem com devolução prevista vencida.

## Auditoria Gemini 27/12/2026 — 5ª rodada (3 microajustes)

- **casal_acerto, capitalização e perspectiva**: `pago_liquido_apos_repasses`
  preserva o nome do titular ("Nicole", não "nicole") — o normalizador
  trata esse mapa como mapa por pessoa. `repasses_entre_titulares` vem
  espelhado nos dois lados: `enviado_pelo_titular`/`recebido_pelo_titular`
  (e os equivalentes `recebido_do_titular`/`enviado_para_o_titular`),
  líquidos opostos somando zero, sem titular zerado nem leitura
  invertida. Quem consome (tela e MCP) soma o líquido de cada um, sem
  subtrair do outro de novo; o acerto não muda de valor.
- **livre_por_dia, divisor de dias**: mesma convenção nos dois
  contratos — dias restantes depois de hoje, incluindo o dia final.
  Hoje 27/12 e receita 08/01 ⇒ `dias` 12 (fechando o dia da receita,
  como a tela já mostra) e `dias_antes_da_receita` 11 (até a véspera),
  mínimo 1 com receita hoje/amanhã.
- **editar_lancamento, prévia**: antes/depois mostram `pessoa` junto da
  natureza, para conferir quem foi vinculado. Virar `transferencia`
  limpa a categoria herdada na prévia e no PATCH (igual ao app), e
  `listar_lancamentos` não exibe nem filtra transferência por
  categoria. Relatórios por categoria (DRE, gastos por categoria,
  fechamento, orçamento) já ignoravam transferência por tipo — agora
  com teste cobrindo categoria herdada ("Outras Despesas").

## Auditoria Gemini 27/12/2026 — pós-limpeza (revisar_dados)

- **ja_marcados conta qualquer natureza**: acerto, empréstimo e
  devolução são classificação feita. Contar só acerto fazia Celia e
  Aline, já classificadas como empréstimo/devolução na limpeza,
  voltarem com `ja_marcados: 0`.
- **total_achados só pendente real**: `pix_entre_pessoas` expõe
  `pendentes` e `resolvido`; pessoa totalmente classificada continua
  na lista para conferência (`resolvido: true`, `pendentes: 0`), mas
  não incrementa `total_achados` nem oferece botão na tela Revisão de
  dados. No cenário pós-limpeza sobram 2 achados: os dois Pix de
  R$ 50 no mesmo dia e o estorno pareado de R$ 19,99.
