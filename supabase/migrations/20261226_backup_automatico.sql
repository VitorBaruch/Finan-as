-- ============================================================================
-- Backup automático diário: bucket privado + registro de execuções +
-- agendamento (pg_cron + pg_net chamando a Edge Function
-- backup-automatico, mesmo desenho dos avisos de vencimento).
--
-- O que a função faz todo dia às 03:30 de São Paulo (06:30 UTC):
-- exporta TODAS as tabelas públicas (sem segredos: endpoint/chaves de
-- push e codigo_hash de convites ficam de fora) num JSON único para o
-- bucket privado `backups-automaticos`, poda os antigos (diários:
-- últimos 14; semanais de domingo: últimos 8) e registra a execução
-- em `backup_execucoes` — é esse registro que Configurações mostra.
--
-- Quem pode ver/baixar: só usuários listados em
-- `backup_administradores`. O arquivo contém os dados de TODOS os
-- usuários do projeto, então não existe leitura para usuário comum:
-- o bucket não tem policy nenhuma em storage.objects (só a
-- service_role da Edge Function acessa) e o download sai por URL
-- assinada de 5 minutos, gerada pela função após conferir o login
-- contra `backup_administradores`.
--
-- Limite honesto: bucket no mesmo projeto protege contra apagar ou
-- estragar dados, NÃO contra perder a conta/projeto Supabase. A cópia
-- fora é o download manual em Configurações ("Baixar cópia") guardado
-- em outro lugar (ex.: Google Drive).
--
-- Pré-requisitos (feitos fora deste arquivo, sem segredo no repo):
--   1. Secret da Edge Function: BACKUP_CRON_SECRET.
--   2. O mesmo valor guardado no Vault com o nome
--      'backup_cron_secret' — é dele que o cron lê o cabeçalho abaixo.
--      (select vault.create_secret('<valor>', 'backup_cron_secret');)
--   3. O dono na lista de administradores, uma vez:
--      insert into public.backup_administradores (user_id)
--      select id from auth.users where email = '<email do dono>'
--      on conflict do nothing;
-- ============================================================================

-- Bucket privado (public = false e nenhuma policy em storage.objects:
-- só service_role lê/escreve). Limite de 50 MB por arquivo, só JSON.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups-automaticos', 'backups-automaticos', false, 52428800, array['application/json'])
on conflict (id) do update set public = false;

-- Quem pode ver o registro e baixar cópia (o dono do projeto).
create table if not exists public.backup_administradores (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

-- Uma linha por execução (sucesso ou erro): o "último backup" da tela.
create table if not exists public.backup_execucoes (
  id            uuid primary key default gen_random_uuid(),
  executado_em  timestamptz not null default now(),
  origem        text not null check (origem in ('agendado', 'manual')),
  status        text not null check (status in ('sucesso', 'erro')),
  arquivo       text,
  tamanho_bytes bigint,
  total_tabelas integer,
  total_linhas  integer,
  tabelas       jsonb,
  erro          text
);

create index if not exists backup_execucoes_executado_em_idx
  on public.backup_execucoes (executado_em desc);

alter table public.backup_administradores enable row level security;
alter table public.backup_execucoes enable row level security;

-- Administrador enxerga a própria linha (é assim que o app sabe que
-- pode mostrar o card); ninguém escreve pelo app — só service_role.
drop policy if exists "backup_administradores: vê a própria linha" on public.backup_administradores;
create policy "backup_administradores: vê a própria linha"
  on public.backup_administradores for select
  to authenticated
  using (auth.uid() = user_id);

-- Registro de execuções: só administrador lê.
drop policy if exists "backup_execucoes: administrador lê" on public.backup_execucoes;
create policy "backup_execucoes: administrador lê"
  on public.backup_execucoes for select
  to authenticated
  using (
    exists (
      select 1 from public.backup_administradores a
      where a.user_id = auth.uid()
    )
  );

revoke all on public.backup_administradores from anon, authenticated;
revoke all on public.backup_execucoes from anon, authenticated;
grant select on public.backup_administradores to authenticated;
grant select on public.backup_execucoes to authenticated;

-- Agendamento diário 03:30 America/Sao_Paulo = 06:30 UTC.
create extension if not exists pg_net;
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'backup-automatico-diario') then
    perform cron.unschedule('backup-automatico-diario');
  end if;
end
$$;

select cron.schedule(
  'backup-automatico-diario',
  '30 6 * * *',
  $$
  select net.http_post(
    url := 'https://wkeychngjcotkplkzwbq.supabase.co/functions/v1/backup-automatico',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-backup-secret',
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'backup_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
