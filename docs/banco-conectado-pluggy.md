# Banco conectado (Pluggy Passport)

Lançamentos do banco entrando sozinhos, todo dia, pelo **Pluggy
Passport** — gratuito para uso pessoal, só leitura, até 5 conexões do
próprio titular. Implementado em 2026-12-26, pronto para ativar:
falta só o dono criar o Passport, conectar os bancos e colar a
credencial em Configurações → Banco conectado.

> **Fora do escopo, de propósito:** banco de cliente da consultoria.
> O Passport gratuito é só para os dados do próprio titular; dados de
> terceiros ou uso comercial exigem plano pago da Pluggy. A tela diz
> isso explicitamente.

## Passo a passo exato de ativação (para o dono)

1. Entre em <https://passport.pluggy.ai>, crie a conta gratuita e
   confirme o CPF conectando um banco seu (a verificação é feita
   aprovando no app/site do banco, pelo Open Finance — o Passport
   nunca pede a senha do banco).
2. Na aba **Carteira**, clique em "Conectar minha conta" para cada
   banco (conta corrente, cartão etc.) e aprove no app do próprio
   banco. Limites do gratuito: **até 5 conexões ativas, todas do
   mesmo titular** (1 conta Passport por CPF). O consentimento do
   Open Finance vale 12 meses e depois precisa ser renovado.
3. Na aba **Acesso via API**, crie um time pessoal (ou escolha um do
   qual você é proprietário), selecione as conexões que quer
   compartilhar e clique em "Criar acesso". Guarde o **Client ID** e
   o **Client Secret** — o secret só aparece uma vez e vale **180
   dias**; quando expirar, gere outro e cole de novo no app.
4. Em **Conexões na API**, espere cada banco aparecer como
   "Disponível na API" e copie o **itemId** logo abaixo do nome do
   banco. Esse código é necessário porque, no acesso pessoal, a
   Pluggy não lista as conexões pela API (`GET /v2/items` retorna
   vazio; listar itens é recurso de plano pago).
5. No Finanças da Família, logado na nuvem, abra **Configurações →
   Banco conectado**, cole Client ID, Client Secret e um itemId por
   linha, confira o nome do titular e toque em **Conectar e
   sincronizar**. A credencial é testada na Pluggy e guardada no
   cofre do servidor; a primeira sincronização roda na hora (últimos
   90 dias).
6. Confira as contas criadas/vinculadas no card. Se uma conta do
   banco caiu numa conta nova "(Pluggy)" e você já tinha a conta no
   app, use "Lançamentos caem em" para vincular — os lançamentos
   importados são movidos e a conta automática é arquivada.

Para a **Nicole** (ou outro membro da família): ela cria o Passport
dela, com o CPF dela, conecta os bancos dela e cola a credencial
dela logada com o login dela. A conexão é dela (titular pelo
membro), os lançamentos caem nos dados da família com o nome dela
como titular, e a família vê o status conforme o nível de acesso
(quem é "só vê" vê, mas não conecta/sincroniza/desconecta a conexão
de outra pessoa).

## Como funciona

- **Tela:** Configurações → Banco conectado (passo a passo, campo
  seguro, status por banco, última sincronização, erro honesto,
  "Sincronizar agora", vincular conta, desconectar) e um card
  enxuto na **Hoje** quando há banco conectado, pendente ou com
  erro.
- **Edge Function `banco-conectado`**
  (`supabase/functions/banco-conectado/index.ts`): ações `conectar`,
  `sincronizar`, `desconectar`, `vincular-conta` (usuário logado,
  só na própria conexão) e `sincronizar-todos` (cron). Chama a API
  da Pluggy só no servidor: `POST /auth` (clientId/clientSecret →
  apiKey de 2h), `GET /items/{id}`, `GET /accounts?itemId=` e
  `GET /v2/transactions?accountId=&dateFrom=` seguindo a paginação
  por cursor (`next`) até `null`.
- **Agendamento:** pg_cron + pg_net todo dia às 09:00 de São Paulo
  (job `banco-conectado-diario`), mesmo desenho de
  avisos-vencimento/backup-automatico: cabeçalho `x-banco-secret`
  lido do Vault (`banco_cron_secret`) e conferido contra o secret
  `BANCO_CRON_SECRET` da função. `verify_jwt` desligado porque o
  cron não tem JWT; a proteção é o segredo ou o login conferido
  dentro da função.
- **Tabelas novas** (migração
  `supabase/migrations/20261226_banco_conectado_pluggy.sql`,
  aditivas): `banco_credenciais` (só metadados),
  `banco_conexoes`, `banco_contas`, `banco_transacoes`,
  `banco_sincronizacoes`. RLS: dono da conexão ou família do dono
  dos dados lê (`familia_pode_ver`); pelo cliente não há escrita —
  só a Edge Function (service_role) escreve. As tabelas entraram
  em `TABELAS_BACKUP` do backup automático.
- **Credencial:** JSON `{clientId, clientSecret, itemIds}` no
  **Supabase Vault** (criptografado em repouso), nome
  `pluggy_passport_<user_id>`, pelas funções
  `banco_guardar_credencial` / `banco_ler_credencial` /
  `banco_apagar_credencial`, executáveis **só pela service_role**.
  Nunca fica no Dexie, no repo, em log ou de volta no navegador. O
  backup automático **não** inclui a credencial (ela vive no
  Vault): restaurar backup não restaura o acesso ao banco — é só
  conectar de novo.
- **Dedup:** unique `(user_id, pluggy_transaction_id)` em
  `banco_transacoes`; sincronizar de novo não duplica. Transação
  pendente que compensa atualiza o lançamento para realizado.
- **Conciliação:** transação com lançamento existente na **mesma
  conta**, mesmo tipo/valor, data a até 3 dias e **contraparte
  parecida** (loja ou quem enviou/recebeu o Pix) é marcada conciliada
  em vez de duplicar. Sem contraparte reconhecível (descrição genérica
  do banco), só casa candidato único a até 1 dia. Cada lançamento
  concilia uma vez — dois Pix iguais casam um a um.
- **Categorização:** regras do usuário (`regras_categorizacao`),
  mesma lógica da importação OFX/CSV; sem regra, "Outras
  Despesas"/"Outras Receitas". Regra de tipo trocado é ignorada.
- **Lançamento criado:** no espaço do dono dos dados da família,
  PK `(user_id, id)` de sempre, titular = quem conectou, tag
  `banco-conectado` e observação com a instituição e o id da
  transação. O sync existente (Dexie ↔ nuvem, tempo real) traz
  para o aparelho.
- **Conta do banco:** tenta vincular a uma conta existente do app
  com o nome da instituição (só se for candidata única); senão
  cria `"<Banco> (Pluggy)"` com saldo inicial ajustado para o
  saldo do app bater com o do banco (no cartão, com a fatura em
  aberto). Conta que já existia nunca tem o saldo mexido.
- **Janela de leitura:** primeira sincronização lê 90 dias; as
  seguintes, desde a última menos 7 dias de sobreposição (o dedup
  segura a repetição e captura correções/compensações).

## Coexistência com a leitura de notificações (Android): complemento que adianta

A leitura opt-in de notificações bancárias do app Android
(`src/nativo/notificacoesBanco.ts`, `docs/nativo-android-e-riscos.md`)
**não é alternativa ao Pluggy — é complemento**: o Pluggy atualiza uma
vez por dia (transação pode levar até 1 dia); a notificação adianta o
lançamento para o momento em que o banco avisa.

Fluxo, sem duplicar saldo nem acerto em nenhum passo:

1. Banco avisa compra/Pix → app Android (só com permissão explícita e
   bancos marcados) extrai valor, tipo, meio (Pix/crédito/débito) e
   contraparte, sugere categoria e conta (nome do banco + meio; na
   dúvida a pessoa escolhe — nunca cai na primeira conta sozinho).
2. Pessoa confirma → nasce lançamento **provisório já realizado** (o
   dinheiro se moveu: saldo, orçamento e acerto contam na hora, uma
   vez), com tags `notificacao-banco` (origem, permanente) e
   `provisorio-aguardando-pluggy` (estado), observação com o id da
   notificação e titular herdado da conta escolhida. Confirmar a mesma
   notificação de novo, ou confirmar depois que o Pluggy já lançou,
   não cria outro (dedupe reverso no cliente,
   `encontrarJaLancadoNotificacao`).
3. Sincronização do Pluggy traz a mesma transação → `encontrarConciliacao`
   casa por **valor, data (até 3 dias), contraparte, conta e tipo**
   (Pix recebido nunca casa com Pix enviado), com o provisório tendo
   preferência sobre previsto/manual. Em vez de criar lançamento novo,
   marca conciliado em `banco_transacoes`, troca a tag de estado por
   `banco-conectado` e anota a referência na observação. Data, valor,
   descrição, categoria e titular do provisório **não mudam** — o mês
   do acerto não anda. Se o provisório foi confirmado em outra conta e
   é o único candidato forte, concilia e a conta é corrigida para a do
   banco. Transação ainda `PENDING` no Pluggy também concilia; quando
   compensar, só o estado provisório é limpo.
4. Sem Pluggy (ou transação que o Pluggy nunca traz), o provisório
   confirmado continua valendo como lançamento normal — a tag só
   registra a origem. Desconectar o Pluggy apagando importados não
   apaga provisório conciliado (ele é lançamento da pessoa).

Limites honestos da coexistência:

- **Só Android instalado.** Na web/PWA o navegador não permite ler
  notificação de outro app; no iOS também não há esse acesso. O card
  explica isso em vez de sumir, e o Pluggy funciona nos dois.
- **Permissão e aviso do banco mandam.** Sem liberar "Acesso a
  notificações" no Android, sem marcar o banco, ou com aviso desligado/
  silenciado no app do banco, nada é capturado. Notificação de saldo,
  limite, fatura ou Pix agendado não vira lançamento.
- **Confirmação humana sempre.** Nada entra sozinho; provisório só
  nasce no toque da pessoa, na conta que ela conferiu. Conta errada
  com concorrente de mesmo valor pode não conciliar e duplicar — por
  isso a tela pede a conta do mesmo banco/vinculada ao Pluggy.
- **Provisório precisa chegar à nuvem antes do sync** para o servidor
  enxergar e conciliar (o sync do app envia ao confirmar, logado e
  online). Confirmado offline e o Pluggy sincronizar antes de o app
  reconectar, os dois podem coexistir até a pessoa apagar um — o
  dedupe reverso cobre o caminho inverso (confirmar depois do Pluggy).

## Ampliado em 2026-12-27: investimentos, faturas, empréstimos, consentimento

A mesma sincronização (manual e diária das 09:00) também lê a **posição**
do banco, quando o Passport liberar. Migração
`supabase/migrations/20261227_banco_conectado_ampliado.sql` (aditiva,
testada com rollback e aplicada em 27/12; backup prévio tirado antes) e
Edge Function publicada na versão 3 (`verify_jwt` desligado, como antes).

- **Investimentos** — `GET /v2/investments?itemId=` (fundos
  `MUTUAL_FUND`, ações `EQUITY`, `ETF`, renda fixa `FIXED_INCOME`, `COE`,
  previdência `SECURITY`, `OTHER`): snapshot da posição em
  `banco_investimentos` com saldo líquido (`balance`), bruto (`amount`),
  lucro (`amountProfit`), quantidade, preço (`value`), impostos
  (`taxes`) e status; dedup por id Pluggy; posição que some do banco
  vira `presente=false` (histórico fica, a soma usa só presentes).
  Movimentos (`GET /v2/investments/{id}/transactions`) vão para
  `banco_investimento_movimentos`, também com dedup.
- **Faturas do cartão** — `GET /bills?accountId=` em `banco_faturas`:
  vencimento, fechamento, total, mínimo, encargos
  (`financeCharges`), pagamentos (`payments`) e se está paga (pagamentos
  cobrem o total, ou o banco diz paga); status derivada
  aberta/vencida/paga. O `creditData` da conta `CREDIT` (limite,
  disponível, mínimo, fechamento, vencimento) fica em `banco_contas`.
- **Empréstimos** — `GET /loans?itemId=` em `banco_emprestimos` (saldo
  devedor, valor contratado, CET, taxa, parcelas total/pagas/restantes,
  valor da parcela, próximo vencimento), **se o endpoint responder**: o
  Passport pessoal gratuito promete saldos/transações/cartões/
  investimentos/webhooks — empréstimo não está prometido. Se recusar,
  vira **aviso** registrado em `banco_sincronizacoes.avisos` e a
  sincronização principal segue (falha graciosa, vale para todos os
  endpoints ampliados).
- **Consentimento** — `GET /consents?itemId=`, se responder: status e
  expiração em `banco_conexoes` (`consentimento_status`,
  `consentimento_expira_em`); faltando 30 dias ou menos (ou já expirado)
  a sincronização registra aviso pedindo renovar no Passport.
- **Dupla contagem proibida:** investimento, fatura e empréstimo são
  posição (patrimônio/dívida) e **nunca viram lançamento** de
  receita/despesa — a aplicação já saiu da conta como transação, a
  compra já é transação do cartão e o pagamento da fatura já é
  transação da conta.
- **RLS** igual às tabelas de 26/12: dono da conexão ou família do dono
  dos dados lê (`familia_pode_ver`); escrita só pela Edge Function.
- **No app** (`src/cloud/bancoConectado.ts`): `buscarBancoAmpliado()`
  devolve investimentos/movimentos/faturas/empréstimos (tabela ausente =
  listas vazias), com `rotuloTipoInvestimento`, `totalInvestidoBanco`,
  `totalEmprestimosBanco`, `faturaPendenteBanco` e
  `diasConsentimentoBanco`; `buscarEstadoBanco()` passou a trazer
  consentimento, `creditData` e os contadores/avisos da última
  sincronização, com leitura de reserva no formato antigo. A tela é a aba
  **Investimentos** (menu principal, rota `/investimentos`; a antiga
  `/avancado/investimentos` segue valendo): posições do banco agrupadas por
  tipo/instituição/objetivo anotado à mão, total líquido/bruto/lucro,
  alocação, vencimentos, movimentos recentes, manual como complemento com
  aviso de possível duplicidade (fora do total até remover ou marcar como
  diferente), faturas próximas e empréstimos como cartões-resumo ligando a
  Vencimentos/Planejador, consentimento só-leitura visível e botão
  "Sincronizar agora". Lógica pura em
  `src/pages/avancado/investimentosBanco.ts` (testada); objetivo da posição
  do banco e pares marcados como diferentes moram em
  `avancado_estado.dados.investimentosBanco` (sem migração nova).
- **Fora, de propósito:** identidade, categorização da Pluggy e Pix —
  não são do Passport gratuito e não foram construídos.
- **Limite:** as tabelas novas nascem vazias e só enchem na próxima
  sincronização (botão "Sincronizar agora" ou o agendamento das 09:00);
  quais endpoints o Passport dele realmente libera só se confirma nessa
  primeira rodada — o que recusar aparece como aviso, sem quebrar nada.
  As tabelas novas ainda **não** entraram no `TABELAS_BACKUP` do backup
  automático (arquivo fora do escopo desta frente); incluir na próxima
  mexida na função de backup.

## Limites honestos

- **Atraso de até 1 dia:** o Passport/banco atualiza uma vez por
  dia. Uma transação pode levar até 1 dia para aparecer. O botão
  "Sincronizar agora" relê o que a Pluggy já tem; não força o
  banco (e a Pluggy desaconselha forçar atualização em rotina).
- **Uso pessoal:** até 5 conexões, 1 conta Passport por CPF, só
  contas do próprio titular, só leitura. Clientes da consultoria
  ficam fora (plano pago).
- **Secret expira em 180 dias:** quando expirar, a sincronização
  mostra o erro e pede gerar outro em Acesso via API e colar de
  novo em "Trocar credencial / bancos".
- **Consentimento de 12 meses:** vencido ou revogado no banco, a
  conexão entra em erro pedindo nova autorização no Passport.
- **Desconectar aqui** apaga a credencial do cofre e para a
  sincronização (lançamentos já importados ficam). A revogação
  completa é encerrar a autorização também no Passport
  (Passaporte/Carteira) e, se quiser, no app do banco (Open
  Finance → compartilhamentos). A tela orienta os dois passos.

## Bug "cole o Client ID" com campo preenchido (27/12/2026)

Relato: a Nicole colava Client ID, Client Secret e itemId, escolhia o
titular dela e ao conectar aparecia "cole o Client ID" mesmo preenchido.
Causa provável: preenchimento automático do celular/gerenciador de
senhas (e algumas colagens no Android) escreve direto no campo sem
avisar o React — a pessoa vê o código, o estado continua vazio.
Correção: no clique, o valor na tela vence o estado
(`valorCampoBanco` + refs); colagem suja é limpa no cliente e no
servidor (`limparValorPluggy`: caractere invisível, aspas, rótulo junto;
UUID extraído do texto); erro aparece embaixo do campo certo, com foco
nele, e campo válido mostra "✓ reconhecido" sem expor o segredo.
Vizinho corrigido junto: titular padrão é quem está logado — membro da
família conectando o próprio banco não cai no titular principal.

## Fontes consultadas (26/12/2026)

- Guia de acesso via API do Passport:
  <https://passport.pluggy.ai/api-guide> (time pessoal, Client
  ID/Secret, itemId por conexão, `GET /v2/items` vazio no acesso
  pessoal, gratuito para uso pessoal).
- Pluggy sobre o Passport:
  <https://www.pluggy.ai/blog/como-conectar-banco-claude-chatgpt-ia>
  (Carteira, até 5 conexões, mesmo titular, só leitura,
  consentimento de 12 meses, revogação).
- Autenticação: <https://docs.pluggy.ai/pt/docs/authentication>
  (`POST /auth`, apiKey de 2h, secret `pluggy_sk_` válido por 180
  dias, `CLIENT_SECRET_EXPIRED`).
- Transações/contas: referência da API em docs.pluggy.ai
  (`GET /v2/transactions` com cursor `next`, páginas de 500,
  `dateFrom`; sinal do cartão invertido e `type` DEBIT/CREDIT;
  conta BANK/CREDIT com `balance` = disponível ou fatura em
  aberto).
