-- ============================================================================
-- Agendamento do aviso diário de vencimento: todo dia às 08:00 de
-- São Paulo (11:00 UTC; o Brasil não tem mais horário de verão),
-- chama a Edge Function avisos-vencimento.
--
-- Pré-requisitos (feitos fora deste arquivo, sem segredo no repo):
--   1. Secrets da Edge Function: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
--      VAPID_SUBJECT e AVISOS_CRON_SECRET.
--   2. O mesmo AVISOS_CRON_SECRET guardado no Vault com o nome
--      'avisos_cron_secret' — é dele que o cron lê o cabeçalho abaixo.
--      (select vault.create_secret('<valor>', 'avisos_cron_secret');)
--
-- Se pg_cron/pg_net não puderem ser habilitados neste projeto, o
-- gatilho equivalente é qualquer agendador externo fazendo, todo dia
-- às 08:00 America/Sao_Paulo:
--   POST https://wkeychngjcotkplkzwbq.supabase.co/functions/v1/avisos-vencimento
--   cabeçalho x-avisos-secret: <AVISOS_CRON_SECRET>
--   corpo: {}
-- ============================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Reagendar sem duplicar: apaga o job anterior de mesmo nome, se houver.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'avisos-vencimento-diario') then
    perform cron.unschedule('avisos-vencimento-diario');
  end if;
end
$$;

select cron.schedule(
  'avisos-vencimento-diario',
  '0 11 * * *',
  $$
  select net.http_post(
    url := 'https://wkeychngjcotkplkzwbq.supabase.co/functions/v1/avisos-vencimento',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-avisos-secret',
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'avisos_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
