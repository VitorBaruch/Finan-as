# dynamic-action (criar-checkout)

Slug real: `dynamic-action` · nome no painel: `criar-checkout` ·
`verify_jwt = true`. Cria a sessão de Checkout do Stripe e devolve a URL.

Recuperada do bundle deployado (v10) em 2026-12-29 e auditada; ver
`docs/seguranca.md`, seção Stripe. **Cobrança desligada por padrão**:
sem o secret `STRIPE_COBRANCA_ATIVA=true`, responde 503.

Secrets: `STRIPE_SECRET_KEY`, `STRIPE_COBRANCA_ATIVA`,
`STRIPE_PRICE_PREMIUM_MENSAL`, `STRIPE_PRICE_PREMIUM_ANUAL`,
`STRIPE_PRICE_CONSULTOR_MENSAL`, `STRIPE_PRICE_CONSULTOR_ANUAL`,
opcional `STRIPE_ALLOWED_ORIGINS` (vírgula; padrão: domínio atual do app).

Pedido: `POST { "plano": "premium"|"consultor", "ciclo": "mensal"|"anual" }`
com JWT do usuário. Resposta: `{ "url": "https://checkout.stripe.com/..." }`.
