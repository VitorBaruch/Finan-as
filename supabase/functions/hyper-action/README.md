# hyper-action (stripe-webhook)

Slug real: `hyper-action` · nome no painel: `stripe-webhook` ·
`verify_jwt = false` (quem autentica é a assinatura HMAC do Stripe).
Atualiza `public.assinaturas` a partir dos eventos do Stripe.

Recuperada do bundle deployado (v9) em 2026-12-29 e auditada; ver
`docs/seguranca.md`, seção Stripe. **Cobrança desligada por padrão**:
sem `STRIPE_COBRANCA_ATIVA=true`, confere a assinatura e confirma o
evento sem alterar nada.

Antes de ligar a cobrança: aplicar a migração
`supabase/migrations/20261229_stripe_eventos.sql` (idempotência por
event id) e configurar o endpoint no Stripe apontando para esta função.

Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`STRIPE_COBRANCA_ATIVA` e os mesmos `STRIPE_PRICE_*` do checkout
(o plano é derivado do price_id, nunca de metadata).
