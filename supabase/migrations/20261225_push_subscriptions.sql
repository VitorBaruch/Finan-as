-- ============================================================================
-- Avisos de vencimento com o app fechado (Web Push).
--
-- Cada linha é um aparelho/navegador onde o usuário tocou em
-- "Ativar avisos neste aparelho": o endpoint do serviço de push e as
-- chaves públicas daquele aparelho (p256dh/auth). Sem essas chaves o
-- servidor não consegue criptografar o aviso; com elas, só aquele
-- aparelho lê o conteúdo.
--
-- RLS dono-apenas: cada usuário só vê/mexe nos próprios aparelhos.
-- A Edge Function avisos-vencimento lê com service_role (ignora RLS)
-- e apaga linhas cujo endpoint respondeu 404/410 (assinatura morta).
--
-- endpoint é único: o mesmo aparelho não recebe aviso de duas contas.
-- Se outra conta tentar ativar no mesmo navegador, o upsert é recusado
-- pelo RLS até a conta anterior desativar os avisos ali.
-- ============================================================================

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  endpoint      text not null unique
                  constraint push_subscriptions_endpoint_tamanho
                  check (char_length(endpoint) between 1 and 2048),
  p256dh        text not null
                  constraint push_subscriptions_p256dh_tamanho
                  check (char_length(p256dh) between 1 and 256),
  auth          text not null
                  constraint push_subscriptions_auth_tamanho
                  check (char_length(auth) between 1 and 256),
  aparelho      text
                  constraint push_subscriptions_aparelho_tamanho
                  check (aparelho is null or char_length(aparelho) <= 120),
  criada_em     timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions: dono lê" on public.push_subscriptions;
create policy "push_subscriptions: dono lê"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "push_subscriptions: dono cria" on public.push_subscriptions;
create policy "push_subscriptions: dono cria"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions: dono atualiza" on public.push_subscriptions;
create policy "push_subscriptions: dono atualiza"
  on public.push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions: dono apaga" on public.push_subscriptions;
create policy "push_subscriptions: dono apaga"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
