-- Idempotência do webhook do Stripe (hyper-action / stripe-webhook).
-- Auditoria 2026-12-29: a função legada não deduplicava eventos; o
-- Stripe reenvia o mesmo event id em retry e pode entregar fora de
-- ordem. Esta tabela registra cada event id processado.
--
-- NÃO APLICADA automaticamente: aplicar antes de republicar o webhook
-- com STRIPE_COBRANCA_ATIVA=true. Com a cobrança desligada, o webhook
-- confirma os eventos sem tocar nesta tabela.
--
-- Acesso: só service_role (a Edge Function). RLS ligado e nenhuma
-- policy = anon/authenticated não leem nem escrevem.

create table if not exists public.stripe_eventos_processados (
  event_id     text primary key,
  tipo         text not null,
  concluido    boolean not null default false,
  criado_em    timestamptz not null default now(),
  concluido_em timestamptz
);

alter table public.stripe_eventos_processados enable row level security;

revoke all on public.stripe_eventos_processados from anon, authenticated;
