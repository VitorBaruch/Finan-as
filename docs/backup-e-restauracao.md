# Backup e restauração

Seus dados vivem em dois lugares: **no aparelho** (Dexie/IndexedDB do
navegador) e, quando você está logado, **no Supabase** (sincronizado). Backup
bom é ter cópia fora dos dois. Este guia mostra as três formas, da mais
simples para a mais completa.

> ⚠️ **O plano gratuito do Supabase não tem backup automático** e **pausa o
> projeto por inatividade** (foi o que aconteceu em 2026: o projeto pausou e
> precisou ser restaurado manualmente pelo painel). Ou seja: se algo apagar
> dados no banco, não existe "voltar para ontem" no plano grátis. O backup
> que vale é o que você mesmo baixa e guarda. Backup automático diário é
> recurso do plano pago (Pro).

## Rotina sugerida (simples e suficiente para uso pessoal)

| Quando | O quê | Leva |
| --- | --- | --- |
| Toda semana (ex.: domingo) | Baixar o backup JSON pelo app (forma 1) | 1 minuto |
| Todo mês | Exportar o banco pelo painel ou `pg_dump` (formas 2 ou 3) | 5 minutos |
| Antes de qualquer mudança grande (migração, importar extrato em massa, apagar dados) | Backup JSON + export do banco, na hora | — |

**Onde guardar:** uma pasta no Google Drive (você já tem o Google One) chamada
`Finanças da Família — backups`, fora do aparelho. Não guarde só no celular
nem só no computador: se o aparelho quebrar, o backup vai junto. Mantenha
pelo menos os últimos 4 semanais e os últimos 3 mensais; apague os mais
velhos para não confundir na hora de restaurar.

**Teste de vez em quando:** um backup que nunca foi testado é uma esperança,
não um backup. A cada 2–3 meses, abra o JSON mais recente e confira se tem
`lancamentos` com conteúdo, ou restaure numa janela anônima do navegador
(modo local, sem login) e veja se os dados aparecem.

---

## Forma 1 — Backup pelo app (a do dia a dia)

É o backup que o app já oferece, em **Configurações → Backup → Baixar
backup**. Baixa um arquivo `financas-familiares-backup-AAAA-MM-DD.json`.

**O que ele contém:** contas, categorias, lançamentos, metas, itens
patrimoniais, recorrentes, orçamentos, regras de categorização, cotações,
configurações de impostos e **anexos** (comprovantes, embutidos no arquivo).
É mais completo que a nuvem: anexos, cotações e impostos **não sincronizam**
com o Supabase, então este JSON é a única cópia deles fora do aparelho.

**O que ele não contém:** a trilha de auditoria local (de propósito) e nada
da conta Supabase (login, assinatura, dados que só existam na nuvem e nunca
tenham baixado para este aparelho). Por isso: faça o backup num aparelho que
esteja logado e sincronizado, para o JSON refletir também o que está na
nuvem.

Na mesma tela existe **Baixar planilha (.xlsx)** — ótima para olhar no Excel
ou compartilhar, mas **não serve para restaurar**. Não confunda os dois.

### Restaurar pelo app

**Configurações → Restaurar backup → Escolher arquivo e restaurar**, escolha
o `.json` e confirme.

- A restauração **substitui todos os dados atuais do aparelho** pelos do
  arquivo (ele avisa e pede confirmação). Não mistura: é trocar tudo.
- Os IDs originais são preservados, então os vínculos (lançamento → conta,
  categoria etc.) continuam certos.
- Detalhe: se o backup for antigo e não tiver alguma tabela opcional
  (recorrentes, orçamentos, regras, cotações, impostos) ou ela estiver
  vazia, o app **mantém o que já está no aparelho** naquela tabela em vez de
  apagá-la. Anexos são sempre substituídos.
- ⚠️ **Se você estiver logado, cuidado:** restaurar um backup antigo e depois
  sincronizar pode subir dados velhos para a nuvem e sobrescrever os novos
  (na mescla, a nuvem vence em ids iguais, mas linhas só locais sobem). Para
  restaurar com segurança: saia da conta antes, restaure, confira os dados,
  e só então entre de novo — sabendo que a mescla vai acontecer. Em caso de
  desastre de verdade (dados apagados dos dois lados), o caminho é restaurar
  o JSON logado e deixar o sync subir tudo de volta.

## Forma 2 — Export pelo painel do Supabase (CSV por tabela)

Serve como cópia do que está **na nuvem**, incluindo tabelas que o app não
sincroniza (assinaturas, auditoria, consultor, CFO etc.).

1. Entre em [supabase.com](https://supabase.com) → seu projeto → **Table
   Editor**.
2. Abra uma tabela (comece por `lancamentos`, `contas`, `categorias`).
3. No menu da tabela, use **Export → Export as CSV** (o rótulo exato pode
   variar um pouco conforme a versão do painel).
4. Repita para as tabelas que importam e guarde os CSVs numa pasta com a
   data, ex.: `supabase-2026-12-25/lancamentos.csv`.

Limites honestos: é manual, tabela por tabela; CSV perde tipos (arrays e
JSON viram texto) e não guarda o esquema, as políticas de segurança (RLS) nem
os usuários de login. É uma cópia de emergência dos dados, não uma
restauração de um clique. Para recriar o esquema do zero existe
`supabase/migrations/20260925_esquema_inicial.sql` (referência versionada —
não rode contra o banco de produção).

## Forma 3 — `pg_dump` (backup completo do banco)

É a forma mais completa: esquema + dados de todas as tabelas públicas num
arquivo só. Precisa do PostgreSQL instalado no computador (o comando
`pg_dump`) e da **connection string** do projeto.

1. No painel do Supabase: **Project Settings → Database → Connection
   string** (aba URI). Ela contém a senha do banco.
2. 🔒 **Trate essa string como senha:** não cole em chat, e-mail, documento
   nem no repositório. Use direto no terminal e, se for guardar, guarde no
   cofre de senhas.
3. No terminal, trocando `<CONNECTION_STRING>` pela sua:

```sh
pg_dump "<CONNECTION_STRING>" \
  --schema=public \
  --no-owner --no-privileges \
  --file=financas-supabase-2026-12-25.sql
```

Isso gera um `.sql` com as 19 tabelas públicas (estrutura e dados). Guarde
junto dos outros backups. O esquema `auth` (usuários e senhas de login) não
vai nesse dump — num desastre total, os logins teriam que ser recriados e os
`user_id` remapeados; para o seu uso pessoal, o backup JSON do app (forma 1)
é o que restaura a vida prática sem esse trabalho.

---

## Como restaurar o banco (formas 2 e 3)

Restauração de banco é operação de emergência e técnica. A ordem importa por
causa das chaves estrangeiras (um lançamento aponta para conta e categoria;
elas precisam existir antes).

**Ordem de inserção das tabelas sincronizadas** (a mesma do sync,
`ORDEM_TABELAS` em `src/cloud/mapping.ts`):

1. `categorias`
2. `contas`
3. `recorrentes` (aponta para categorias e contas)
4. `lancamentos` (aponta para contas, categorias e recorrentes)
5. `orcamentos` (aponta para categorias)
6. `metas` (aponta para contas)
7. `regras_categorizacao` (aponta para categorias)
8. `itens_patrimoniais`
9. `assinaturas` (independente das anteriores; aponta só para o usuário)

E antes de tudo: os usuários precisam existir em `auth.users`, porque toda
tabela tem `user_id` apontando para lá (apagar o usuário apaga tudo dele em
cascata).

- **Do `pg_dump` (forma 3):** num projeto Supabase novo e vazio, rode o
  arquivo no SQL Editor ou com `psql "<CONNECTION_STRING_DO_PROJETO_NOVO>" -f
  financas-supabase-AAAA-MM-DD.sql`. O dump já traz as tabelas na ordem
  certa. Depois, recrie os logins e confira se os `user_id` batem.
- **Dos CSVs (forma 2):** crie o esquema com
  `supabase/migrations/20260925_esquema_inicial.sql` num projeto novo e
  importe cada CSV pelo Table Editor (**Insert → Import data from CSV**),
  na ordem acima. Arrays (`tags`, `categorias_permitidas_ids`) e JSON
  (`divisao_personalizada`) podem precisar de ajuste manual no CSV.
- **Nunca restaure por cima do banco de produção sem antes tirar um backup
  do estado atual** — mesmo que o estado atual esteja quebrado, ele pode ser
  a única cópia de algo.

## Resumo de bolso

- Semanal: JSON pelo app → Google Drive.
- Mensal: export do Supabase (CSV das tabelas principais ou `pg_dump`).
- Plano grátis do Supabase: sem backup automático e pausa por inatividade —
  quem faz backup é você.
- Planilha .xlsx é para olhar, JSON é para restaurar.
- Antes de mexer em algo grande: backup primeiro, sempre.
