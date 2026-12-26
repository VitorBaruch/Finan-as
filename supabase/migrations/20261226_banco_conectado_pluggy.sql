-- ============================================================================
-- Banco conectado (Pluggy Passport) — 2026-12-26
--
-- Desenho (completo em docs/banco-conectado-pluggy.md):
-- * Uso PESSOAL e gratuito do Pluggy Passport: até 5 conexões do próprio
--   titular, só leitura. Dados de clientes da consultoria NÃO entram aqui
--   (isso exige plano pago da Pluggy e está fora do produto).
-- * A credencial (clientId/clientSecret/itemIds) NUNCA fica em tabela do
--   app, no Dexie, no repo ou em log: a Edge Function `banco-conectado`
--   grava um JSON no Supabase Vault (criptografado em repouso) com o nome
--   pluggy_passport_<user_id>, pelas funções banco_*_credencial abaixo,
--   executáveis SÓ pela service_role. O navegador envia uma vez e nunca
--   recebe de volta.
-- * Tabelas novas são aditivas: banco_credenciais (só metadados, sem
--   segredo), banco_conexoes (um item Pluggy = um banco), banco_contas
--   (conta/cartão do item e a conta do app vinculada), banco_transacoes
--   (dedup por id da transação Pluggy) e banco_sincronizacoes (registro
--   de execuções/erros).
-- * Titular: quem conecta é o dono da conexão (user_id). A Nicole conecta
--   com o CPF/Passport dela = conexão dela. Os lançamentos criados caem no
--   espaço do dono dos dados da família (dono_dados_user_id, PK
--   (user_id,id) de sempre) com titular = nome do membro. A família vê
--   status/contas/transações conforme o nível (familia_pode_ver); agir
--   (conectar/sincronizar/desconectar) é só do dono da conexão, imposto
--   na Edge Function — pelo cliente não há escrita nessas tabelas.
-- * Agendamento diário pg_cron + pg_net (09:00 de São Paulo = 12:00 UTC),
--   mesmo desenho de avisos-vencimento/backup-automatico: cabeçalho
--   x-banco-secret lido do Vault ('banco_cron_secret'), conferido contra
--   o secret BANCO_CRON_SECRET da Edge Function.
--
-- Pré-requisitos fora deste arquivo (sem segredo no repo):
--   1. Secret da Edge Function: BANCO_CRON_SECRET.
--   2. O mesmo valor no Vault com o nome 'banco_cron_secret'.
--   3. Edge Function `banco-conectado` publicada (verify_jwt desligado,
--      como as outras duas; a proteção é login do usuário ou o segredo
--      do cron, conferidos dentro da função).
-- ============================================================================

begin;

-- Metadados da credencial (o segredo em si vive só no Vault).
create table if not exists public.banco_credenciais (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  dono_dados_user_id  uuid not null references auth.users (id) on delete cascade,
  titular_nome        text not null default '',
  ativa               boolean not null default true,
  criada_em           timestamptz not null default now(),
  atualizada_em       timestamptz not null default now()
);

-- Um item Pluggy = uma conexão bancária do titular.
create table if not exists public.banco_conexoes (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id    uuid not null references auth.users (id) on delete cascade,
  pluggy_item_id        text not null,
  instituicao_nome      text not null default '',
  titular_nome          text not null default '',
  status                text not null default 'pendente'
                          check (status in ('pendente', 'conectado', 'erro', 'desconectado')),
  status_pluggy         text,
  ultima_sincronizacao  timestamptz,
  ultimo_erro           text,
  criada_em             timestamptz not null default now(),
  atualizada_em         timestamptz not null default now(),
  unique (user_id, pluggy_item_id)
);

-- Conta/cartão dentro da conexão e a conta do app vinculada a ela.
create table if not exists public.banco_contas (
  id                  uuid primary key default gen_random_uuid(),
  conexao_id          uuid not null references public.banco_conexoes (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id  uuid not null references auth.users (id) on delete cascade,
  pluggy_account_id   text not null,
  nome                text not null default '',
  tipo_pluggy         text not null default '',
  subtipo_pluggy      text not null default '',
  numero_mascarado    text,
  saldo               numeric,
  moeda               text not null default 'BRL',
  -- Conta do app (espaço do dono dos dados) que recebe os lançamentos.
  conta_local_id      bigint,
  criada_em           timestamptz not null default now(),
  atualizada_em       timestamptz not null default now(),
  unique (user_id, pluggy_account_id)
);

-- Transação lida do banco. Dedup pela unique (user_id, pluggy_transaction_id):
-- sincronizar de novo nunca duplica. lancamento_id aponta para o lançamento
-- criado ou conciliado no espaço do dono dos dados.
create table if not exists public.banco_transacoes (
  id                    uuid primary key default gen_random_uuid(),
  conexao_id            uuid not null references public.banco_conexoes (id) on delete cascade,
  banco_conta_id        uuid not null references public.banco_contas (id) on delete cascade,
  user_id               uuid not null references auth.users (id) on delete cascade,
  dono_dados_user_id    uuid not null references auth.users (id) on delete cascade,
  pluggy_transaction_id text not null,
  data                  date not null,
  descricao             text not null default '',
  valor                 numeric not null, -- com sinal: positivo entra, negativo sai
  tipo_pluggy           text not null default '',
  status_pluggy         text not null default '',
  categoria_pluggy      text,
  lancamento_id         bigint,
  conciliado            boolean not null default false,
  criada_em             timestamptz not null default now(),
  atualizada_em         timestamptz not null default now(),
  unique (user_id, pluggy_transaction_id)
);

create index if not exists banco_transacoes_conexao_data_idx
  on public.banco_transacoes (conexao_id, data desc);
create index if not exists banco_conexoes_dono_dados_idx
  on public.banco_conexoes (dono_dados_user_id);

-- Uma linha por sincronização (manual, ao conectar ou agendada).
create table if not exists public.banco_sincronizacoes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references auth.users (id) on delete cascade,
  origem        text not null check (origem in ('conexao', 'manual', 'agendado')),
  status        text not null check (status in ('sucesso', 'parcial', 'erro')),
  novas         integer not null default 0,
  conciliadas   integer not null default 0,
  atualizadas   integer not null default 0,
  ignoradas     integer not null default 0,
  erro          text,
  iniciada_em   timestamptz not null default now(),
  finalizada_em timestamptz
);

create index if not exists banco_sincronizacoes_user_idx
  on public.banco_sincronizacoes (user_id, iniciada_em desc);

alter table public.banco_credenciais enable row level security;
alter table public.banco_conexoes enable row level security;
alter table public.banco_contas enable row level security;
alter table public.banco_transacoes enable row level security;
alter table public.banco_sincronizacoes enable row level security;

-- Leitura: dono da conexão ou família do dono dos dados (qualquer nível,
-- inclusive 'so_ver' — ver não é agir). Escrita pelo cliente: nenhuma;
-- só a Edge Function com service_role escreve.
do $$
declare t text;
begin
  foreach t in array array['banco_conexoes', 'banco_contas', 'banco_transacoes']
  loop
    execute format('drop policy if exists %I on public.%I', 'Banco conectado: dono ou familia ve', t);
    execute format(
      'create policy %I on public.%I for select to authenticated '
      'using (auth.uid() = user_id or public.familia_pode_ver(dono_dados_user_id))',
      'Banco conectado: dono ou familia ve', t);
  end loop;
end $$;

drop policy if exists "Banco conectado: so o dono ve a credencial" on public.banco_credenciais;
create policy "Banco conectado: so o dono ve a credencial"
  on public.banco_credenciais for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Banco conectado: dono ou familia ve sincronizacoes" on public.banco_sincronizacoes;
create policy "Banco conectado: dono ou familia ve sincronizacoes"
  on public.banco_sincronizacoes for select
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.banco_conexoes c
      where c.user_id = banco_sincronizacoes.user_id
        and public.familia_pode_ver(c.dono_dados_user_id)
    )
  );

revoke all on public.banco_credenciais, public.banco_conexoes, public.banco_contas,
  public.banco_transacoes, public.banco_sincronizacoes from anon, authenticated;
grant select on public.banco_credenciais, public.banco_conexoes, public.banco_contas,
  public.banco_transacoes, public.banco_sincronizacoes to authenticated;

-- ----------------------------------------------------------------------------
-- Credencial no Vault: só a service_role (Edge Function) chama.
-- ----------------------------------------------------------------------------

create or replace function public.banco_guardar_credencial(p_user_id uuid, p_segredo text)
returns uuid
language plpgsql
security definer
set search_path = public, vault
as $$
declare
  v_nome text := 'pluggy_passport_' || p_user_id::text;
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = v_nome;
  if v_id is null then
    v_id := vault.create_secret(p_segredo, v_nome, 'Pluggy Passport (uso pessoal) do usuario');
  else
    perform vault.update_secret(v_id, p_segredo, v_nome, 'Pluggy Passport (uso pessoal) do usuario');
  end if;
  return v_id;
end;
$$;

create or replace function public.banco_ler_credencial(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'pluggy_passport_' || p_user_id::text
$$;

create or replace function public.banco_apagar_credencial(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, vault
as $$
declare v_apagadas integer;
begin
  delete from vault.secrets where name = 'pluggy_passport_' || p_user_id::text;
  get diagnostics v_apagadas = row_count;
  return v_apagadas > 0;
end;
$$;

revoke execute on function
  public.banco_guardar_credencial(uuid, text),
  public.banco_ler_credencial(uuid),
  public.banco_apagar_credencial(uuid)
from public, anon, authenticated;
grant execute on function
  public.banco_guardar_credencial(uuid, text),
  public.banco_ler_credencial(uuid),
  public.banco_apagar_credencial(uuid)
to service_role;

-- ----------------------------------------------------------------------------
-- Agendamento diário 09:00 America/Sao_Paulo = 12:00 UTC.
-- ----------------------------------------------------------------------------
create extension if not exists pg_net;
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'banco-conectado-diario') then
    perform cron.unschedule('banco-conectado-diario');
  end if;
end
$$;

select cron.schedule(
  'banco-conectado-diario',
  '0 12 * * *',
  $$
  select net.http_post(
    url := 'https://wkeychngjcotkplkzwbq.supabase.co/functions/v1/banco-conectado',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-banco-secret',
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'banco_cron_secret')
    ),
    body := '{"acao":"sincronizar-todos"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

commit;
