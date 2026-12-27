-- ============================================================================
-- Usuário avançado (2026-12-27)
--
-- Estado único da frente avançada (investimentos manuais, aposentadoria,
-- IRPF, proteção/sucessão, cenários, envelopes e alertas) em `dados` jsonb,
-- uma linha por dono — ver src/domain/avancadoEstado.ts e
-- src/cloud/avancado.ts (localStorage como cache + upsert quando logado).
-- Nunca guarda senha nem número completo de conta/apólice.
--
-- RLS: dono e família, como casal_prosperar — quem pode ver lê, quem pode
-- lançar (familia_pode_escrever) escreve.
-- ============================================================================

begin;

create table if not exists public.avancado_estado (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  dados         jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

alter table public.avancado_estado enable row level security;

revoke all on public.avancado_estado from public, anon;
grant select, insert, update, delete on public.avancado_estado to authenticated;

drop policy if exists avancado_estado_select on public.avancado_estado;
create policy avancado_estado_select on public.avancado_estado
  for select to authenticated
  using (user_id = auth.uid() or public.familia_pode_ver(user_id));

drop policy if exists avancado_estado_insert on public.avancado_estado;
create policy avancado_estado_insert on public.avancado_estado
  for insert to authenticated
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

drop policy if exists avancado_estado_update on public.avancado_estado;
create policy avancado_estado_update on public.avancado_estado
  for update to authenticated
  using (user_id = auth.uid() or public.familia_pode_escrever(user_id))
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

drop policy if exists avancado_estado_delete on public.avancado_estado;
create policy avancado_estado_delete on public.avancado_estado
  for delete to authenticated
  using (user_id = auth.uid() or public.familia_pode_escrever(user_id));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'avancado_estado'
  ) then
    alter publication supabase_realtime add table public.avancado_estado;
  end if;
end $$;

commit;
