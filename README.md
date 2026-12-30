# Finanças da Família

Gestão financeira da família como uma empresa: lançamentos, contas a pagar e
receber, recorrências e parcelamentos, cartões com ciclo de fatura,
orçamento por categoria, fluxo de caixa, DRE pessoal, projeção, divisão de
despesas do casal, metas, patrimônio e importação de extrato (OFX/CSV) com
categorização automática por regras.

Uso atual gratuito, com tudo que existe liberado. Decisão do dono
(29/12/2026): cobrança/CNPJ/loja para depois, sem previsão; sem
aplicativo para iPhone (web é acesso eventual); conexão bancária
comercial fora do produto (banco conectado é o Pluggy Passport
pessoal de cada um); WhatsApp oficial só ideia futura separada.
Detalhe em [`docs/planos-e-confianca.md`](docs/planos-e-confianca.md).

## Como roda

- **Local-first:** os dados vivem no navegador (Dexie/IndexedDB). Sem conta,
  o app funciona 100% offline no aparelho.
- **Nuvem opcional (Supabase):** ao entrar com e-mail e senha, os dados
  baixam do Supabase e cada alteração sincroniza de volta automaticamente.
  Detalhes e regras de conflito em [`docs/sincronizacao.md`](docs/sincronizacao.md).

## Desenvolvimento

```sh
npm install
cp .env.example .env.local   # preencha URL e chave anon do Supabase (opcional)
npm run dev
```

Sem o `.env.local`, o app sobe em modo local.

## Testes e build

```sh
npm test        # regras de dinheiro: conciliação/importação, recorrência,
                # fatura de cartão, projeção, divisão, categorização, mapeamento nuvem
npm run build   # tsc + vite build
npm run lint
```

## Estrutura

- `src/domain/` — regras de negócio puras (dinheiro, cartão, recorrência,
  projeção, importação, conciliação, categorização…), cobertas por testes em
  `src/domain/__tests__/`.
- `src/db/` — Dexie: tabelas, seed inicial, backup e auditoria local.
- `src/cloud/` — Supabase: cliente, autenticação, mapeamento
  Dexie↔Postgres e motor de sincronização.
- `src/pages/` e `src/components/` — telas e componentes.

## Variáveis de ambiente

| Variável | Uso |
| --- | --- |
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Chave anon/publishable (pública; a proteção é o RLS) |

Nunca coloque `service_role` ou segredos do Stripe no front-end.

## Documentação

- [`docs/sincronizacao.md`](docs/sincronizacao.md) — como funciona o sync
  local-first com o Supabase, IDs e regras de conflito.
- [`docs/backup-e-restauracao.md`](docs/backup-e-restauracao.md) — rotina de
  backup (app, painel Supabase e `pg_dump`) e como restaurar.
- [`docs/plano-pk-user-id.md`](docs/plano-pk-user-id.md) — plano (não
  executado) para migrar a PK para `(user_id, id)` antes de abrir para
  outros usuários.
- [`docs/notificacoes-e-pwa.md`](docs/notificacoes-e-pwa.md) — notificações
  locais via service worker, limites reais e o desenho de um push futuro.
- [`supabase/migrations/`](supabase/migrations/) — esquema versionado:
  `20260925_esquema_inicial.sql` é a reconstrução de referência das tabelas
  sincronizadas + assinaturas (não rodar contra produção) e
  `20261225_ids_by_default.sql` é a alteração já aplicada dos ids.
