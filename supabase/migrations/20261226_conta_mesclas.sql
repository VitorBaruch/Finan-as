-- ============================================================================
-- Mesclar contas duplicadas (2026-12-26)
--
-- Caso real: a conta "Nubank" (manual) e a "MeuPluggy (Pluggy)" criada
-- pela conexão do banco são a mesma conta. Mesclar move lançamentos,
-- recorrentes e metas para a conta que fica, soma o saldo inicial,
-- aponta a conexão do Pluggy para ela e apaga a duplicada — sem apagar
-- lançamento nem duplicar saldo.
--
-- `conta_mesclas` é a marca anti-ressurreição (mesmo desenho de
-- conta_limpezas/titular_migracoes): aparelho com a conta duplicada no
-- Dexie, ao sincronizar, move as referências locais para a conta que
-- ficou e apaga a duplicada local antes de mesclar/subir; linha que
-- sobe apontando para a conta mesclada é reescrita para o destino.
-- Sem policy de delete: a marca não se apaga pelo cliente.
-- ============================================================================

begin;

create table if not exists public.conta_mesclas (
  user_id    uuid not null references auth.users (id) on delete cascade,
  de_id      bigint not null,
  para_id    bigint not null,
  mesclada_em timestamptz not null default now(),
  primary key (user_id, de_id),
  constraint conta_mesclas_destino_diferente check (de_id <> para_id)
);

alter table public.conta_mesclas enable row level security;

revoke all on public.conta_mesclas from public, anon;
grant select, insert, update on public.conta_mesclas to authenticated;

drop policy if exists conta_mesclas_select on public.conta_mesclas;
create policy conta_mesclas_select on public.conta_mesclas
  for select to authenticated
  using (user_id = auth.uid() or public.familia_pode_ver(user_id));

drop policy if exists conta_mesclas_insert on public.conta_mesclas;
create policy conta_mesclas_insert on public.conta_mesclas
  for insert to authenticated
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

drop policy if exists conta_mesclas_update on public.conta_mesclas;
create policy conta_mesclas_update on public.conta_mesclas
  for update to authenticated
  using (user_id = auth.uid() or public.familia_pode_escrever(user_id))
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

commit;
