-- ============================================================================
-- Banco conectado ampliado (Pluggy Passport) — 2026-12-27
--
-- Amplia a sincronização de 20261226_banco_conectado_pluggy.sql, sem mexer
-- no que já existe (só tabelas/colunas novas, tudo aditivo):
-- * banco_investimentos: posição (snapshot) de GET /v2/investments?itemId=
--   — fundos, ações, ETFs, renda fixa, COE, previdência (SECURITY) etc.
--   Saldo líquido (balance), bruto (amount), lucro (amountProfit),
--   quantidade, preço (value), impostos (taxes) e status. Dedup por
--   (user_id, pluggy_investment_id); posição que some do banco vira
--   presente=false, nunca é apagada na marra.
-- * banco_investimento_movimentos: GET /v2/investments/{id}/transactions
--   (aplicações/resgates/rendimentos), dedup por id Pluggy.
--   REGRA DE OURO: investimento NÃO vira lançamento de receita/despesa.
--   O dinheiro que saiu da conta para aplicar já entrou como transação da
--   conta; transformar a posição/movimento em lançamento contaria duas
--   vezes. Aqui é só patrimônio/posição, para a tela mostrar.
-- * banco_faturas: GET /bills?accountId= do cartão (vencimento, total,
--   mínimo, encargos, pagamentos, paga ou não), dedup por id Pluggy.
--   Fatura também não vira lançamento: as compras já são transações do
--   cartão e o pagamento já é transação da conta.
-- * banco_emprestimos: GET /loans?itemId= (saldo devedor, CET, parcelas).
--   O Passport pessoal promete saldos/transações/cartões/investimentos;
--   empréstimo NÃO está prometido no gratuito — a Edge Function tenta e,
--   se o endpoint recusar, registra aviso e segue (falha graciosa).
-- * Consentimento: GET /consents?itemId= quando responder — status e
--   expiração guardados em banco_conexoes para avisar antes de vencer
--   (consentimento do Open Finance vale 12 meses).
-- * Cartão: creditData da conta CREDIT (limite, disponível, mínimo,
--   fechamento, vencimento) guardado em banco_contas.
-- * Identidade, categorização da Pluggy e Pix ficam FORA: não são do
--   Passport gratuito e não foram construídos.
--
-- RLS igual às tabelas de 26/12: dono da conexão ou família do dono dos
-- dados lê (familia_pode_ver); escrita pelo cliente, nenhuma — só a Edge
-- Function (service_role) escreve.
--
-- Rollback (se precisar desfazer): drop table banco_investimento_movimentos,
-- banco_investimentos, banco_faturas, banco_emprestimos; e drop das colunas
-- novas de banco_conexoes/banco_contas/banco_sincronizacoes. Nada do que
-- existia antes é tocado.
-- ============================================================================

begin;

-- Posição de investimento (snapshot da última sincronização).
create table if not exists public.banco_investimentos (
  id                    uuid primary key default gen_random_uuid(),
  conexao_id            uuid not null references public.banco_conexoes (id) on delete cascade,
  user_id               uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id    uuid not null references auth.users (id) on delete cascade,
  pluggy_investment_id  text not null,
  nome                  text not null default '',
  -- MUTUAL_FUND | EQUITY | ETF | FIXED_INCOME | COE | SECURITY (previdência) | OTHER
  tipo_pluggy           text not null default '',
  subtipo_pluggy        text not null default '',
  codigo                text, -- ticker/código quando a Pluggy manda
  emissor               text,
  saldo_liquido         numeric, -- balance: o que vale hoje, líquido
  valor_bruto           numeric, -- amount
  lucro                 numeric, -- amountProfit
  quantidade            numeric, -- quantity (cotas/ações)
  preco_unitario        numeric, -- value
  impostos              numeric, -- taxes
  moeda                 text not null default 'BRL',
  status_pluggy         text not null default '',
  data_contratacao      date,
  data_vencimento       date,
  -- false quando a posição sumiu da resposta do banco (resgatada/encerrada);
  -- a linha fica para histórico, a tela soma só presente=true.
  presente              boolean not null default true,
  detalhes              jsonb not null default '{}'::jsonb,
  criada_em             timestamptz not null default now(),
  atualizada_em         timestamptz not null default now(),
  unique (user_id, pluggy_investment_id)
);

create index if not exists banco_investimentos_conexao_idx
  on public.banco_investimentos (conexao_id, presente);

-- Movimentos do investimento (aplicação, resgate, rendimento...).
-- Nunca viram lançamento: ver regra de ouro no cabeçalho.
create table if not exists public.banco_investimento_movimentos (
  id                      uuid primary key default gen_random_uuid(),
  investimento_id         uuid not null references public.banco_investimentos (id) on delete cascade,
  conexao_id              uuid not null references public.banco_conexoes (id) on delete cascade,
  user_id                 uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id      uuid not null references auth.users (id) on delete cascade,
  pluggy_transaction_id   text not null,
  data                    date not null,
  descricao               text not null default '',
  tipo_pluggy             text not null default '',
  valor                   numeric,
  quantidade              numeric,
  preco_unitario          numeric,
  moeda                   text not null default 'BRL',
  detalhes                jsonb not null default '{}'::jsonb,
  criada_em               timestamptz not null default now(),
  atualizada_em           timestamptz not null default now(),
  unique (user_id, pluggy_transaction_id)
);

create index if not exists banco_inv_mov_investimento_idx
  on public.banco_investimento_movimentos (investimento_id, data desc);

-- Fatura do cartão de crédito (GET /bills?accountId=).
create table if not exists public.banco_faturas (
  id                  uuid primary key default gen_random_uuid(),
  conexao_id          uuid not null references public.banco_conexoes (id) on delete cascade,
  banco_conta_id      uuid not null references public.banco_contas (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id  uuid not null references auth.users (id) on delete cascade,
  pluggy_bill_id      text not null,
  vencimento          date,
  fechamento          date,
  total               numeric,
  minimo              numeric,
  encargos            numeric, -- soma de financeCharges
  pagamentos          numeric, -- soma de payments
  paga                boolean not null default false,
  -- derivada na sincronização: paga | vencida | aberta
  status              text not null default 'aberta'
                        check (status in ('aberta', 'vencida', 'paga')),
  status_pluggy       text not null default '',
  moeda               text not null default 'BRL',
  detalhes            jsonb not null default '{}'::jsonb,
  criada_em           timestamptz not null default now(),
  atualizada_em       timestamptz not null default now(),
  unique (user_id, pluggy_bill_id)
);

create index if not exists banco_faturas_conta_vencimento_idx
  on public.banco_faturas (banco_conta_id, vencimento desc);

-- Empréstimo/financiamento (GET /loans?itemId=, se o plano liberar).
create table if not exists public.banco_emprestimos (
  id                    uuid primary key default gen_random_uuid(),
  conexao_id            uuid not null references public.banco_conexoes (id) on delete cascade,
  user_id               uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id    uuid not null references auth.users (id) on delete cascade,
  pluggy_loan_id        text not null,
  nome                  text not null default '',
  tipo_pluggy           text not null default '',
  subtipo_pluggy        text not null default '',
  saldo_devedor         numeric,
  valor_contratado      numeric,
  cet_anual             numeric, -- custo efetivo total, quando a Pluggy manda
  taxa_juros            numeric,
  parcelas_total        integer,
  parcelas_pagas        integer,
  parcelas_restantes    integer,
  valor_parcela         numeric,
  proximo_vencimento    date,
  data_contratacao      date,
  data_vencimento_final date,
  status_pluggy         text not null default '',
  moeda                 text not null default 'BRL',
  presente              boolean not null default true,
  detalhes              jsonb not null default '{}'::jsonb,
  criada_em             timestamptz not null default now(),
  atualizada_em         timestamptz not null default now(),
  unique (user_id, pluggy_loan_id)
);

create index if not exists banco_emprestimos_conexao_idx
  on public.banco_emprestimos (conexao_id, presente);

-- Consentimento do Open Finance (GET /consents?itemId=, se responder).
alter table public.banco_conexoes
  add column if not exists consentimento_status text,
  add column if not exists consentimento_expira_em timestamptz,
  add column if not exists consentimento_atualizado_em timestamptz;

-- creditData do cartão (conta CREDIT): limite/disponível/mínimo/datas.
alter table public.banco_contas
  add column if not exists limite_credito numeric,
  add column if not exists limite_disponivel numeric,
  add column if not exists pagamento_minimo numeric,
  add column if not exists fechamento_em date,
  add column if not exists vencimento_em date;

-- Contadores da parte ampliada + avisos (endpoint opcional recusado etc.).
-- Aviso não é erro: a sincronização principal segue valendo.
alter table public.banco_sincronizacoes
  add column if not exists investimentos integer not null default 0,
  add column if not exists faturas integer not null default 0,
  add column if not exists emprestimos integer not null default 0,
  add column if not exists avisos text;

alter table public.banco_investimentos enable row level security;
alter table public.banco_investimento_movimentos enable row level security;
alter table public.banco_faturas enable row level security;
alter table public.banco_emprestimos enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'banco_investimentos', 'banco_investimento_movimentos',
    'banco_faturas', 'banco_emprestimos'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', 'Banco conectado: dono ou familia ve', t);
    execute format(
      'create policy %I on public.%I for select to authenticated '
      'using (auth.uid() = user_id or public.familia_pode_ver(dono_dados_user_id))',
      'Banco conectado: dono ou familia ve', t);
  end loop;
end $$;

revoke all on public.banco_investimentos, public.banco_investimento_movimentos,
  public.banco_faturas, public.banco_emprestimos from anon, authenticated;
grant select on public.banco_investimentos, public.banco_investimento_movimentos,
  public.banco_faturas, public.banco_emprestimos to authenticated;

commit;
