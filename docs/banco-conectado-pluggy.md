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
  conta**, mesmo tipo/valor e data a até 3 dias é marcada
  conciliada (previsto vira realizado) em vez de duplicar.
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
