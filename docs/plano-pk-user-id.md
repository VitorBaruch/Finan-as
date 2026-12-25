# Plano: migrar a chave primária para (user_id, id) — ou UUID

> **Isto é um plano, não uma migração executada.** Nada aqui foi rodado no
> banco. Os SQLs são esboços para revisão quando chegar a hora — conferir
> nomes reais de constraints no painel antes de qualquer execução.

## O problema, em uma frase

Hoje a chave primária das 8 tabelas sincronizadas é só `id` (bigint), e o id
vem do Dexie do aparelho (1, 2, 3…). Ou seja: **os ids são globais entre
usuários**. Se um segundo usuário criar a primeira categoria dele, ela nasce
com `id = 1` — e colide com a categoria `id = 1` do primeiro usuário. O
`upsert` do sync (`onConflict: 'id'` em `src/cloud/sync.ts`) então ou falha
ou, pior, tenta atualizar a linha do outro (o RLS barra a escrita, mas o
resultado prático é erro de sincronização e dado que não sobe).

Hoje isso não morde porque há **um usuário real**. No dia em que uma segunda
pessoa usar o app logada, morde — provavelmente na primeira sincronização
dela, porque o seed de categorias/contas usa ids pequenos e iguais para todo
mundo.

Detalhe do desenho atual: id local = id remoto, sem tabela de
correspondência, e as referências (`categoria_id`, `conta_id`,
`conta_destino_id`, `recorrente_id`) valem nos dois lados. É simples e
funciona para um usuário. As duas saídas abaixo preservam ou trocam essa
propriedade.

## As duas opções

### Opção A — PK composta (user_id, id) ✅ recomendada para este app

A chave vira o par (dono, id). Cada usuário tem seu próprio espaço de ids
numéricos; `id = 1` do Vitor e `id = 1` de outra pessoa coexistem. O id
local continua igual ao remoto, o Dexie não muda, o mapping quase não muda.

Custo: as FKs entre tabelas precisam virar compostas também — uma FK para
`categorias` passa a ser `(user_id, categoria_id) → categorias (user_id,
id)`. Isso é até uma melhoria de segurança: hoje, em tese, um lançamento
poderia apontar para a categoria de outro usuário (o RLS impede ler, mas a
FK simples não impede referenciar); com FK composta, o banco garante que a
referência é do mesmo dono.

### Opção B — UUID gerado no cliente

Cada linha ganha um `uuid` único global (ex.: `crypto.randomUUID()`), e o
Dexie passa a usar uuid como chave. Elimina colisão para sempre e é o padrão
mais comum em apps multiusuário.

Custo: bem maior. Todas as tabelas locais mudam de tipo de chave, todas as
referências mudam, backups antigos (JSON com ids numéricos) precisam de
conversão na restauração, e o código inteiro que assume `id: number` (tipos,
telas, importação, divisão de despesas…) precisa ser revisado. É a opção
"certa" para um produto grande, mas desproporcional para o estágio atual.

**Recomendação:** Opção A agora (quando for abrir para terceiros), Opção B só
se um dia o app virar produto com muitos usuários e valer a reescrita.

## Pré-requisitos (antes de qualquer SQL)

1. **Backup completo e testado** — JSON pelo app + `pg_dump` (ver
   `docs/backup-e-restauracao.md`). Sem isso, não começa.
2. **Inventário real das constraints**: a auditoria de 2026-12-25 não listou
   as FKs/PKs existentes (a consulta de FKs voltou vazia). Antes de migrar,
   listar no painel/SQL editor: PKs, FKs (nome, colunas, ON DELETE) e
   índices das 8 tabelas + das tabelas que apontam para elas fora do sync
   (ex.: `auditoria`, `consultor_metas` podem referenciar categorias/contas —
   conferir; se referenciam, entram no plano ou a migração quebra).
3. **Conferir duplicidades**: com PK só em `id`, não pode existir
   `(user_id, id)` duplicado — mas conferir mesmo assim, e conferir linhas
   órfãs (FK apontando para id de outro usuário, se houver).
4. **Janela de manutenção combinada** (abaixo) e app publicado com o sync já
   adaptado, pronto para virar a chave junto com o banco.
5. **Testar num projeto Supabase descartável** com uma cópia dos dados e
   dois usuários de teste sincronizando ao mesmo tempo. Só depois, produção.

## Passos SQL (Opção A) — ordem

Tudo numa transação só, por tabela-mãe antes das filhas. Esboço para
`categorias` + uma filha; repetir o padrão nas 8 tabelas:

```sql
begin;

-- 1. Derrubar as FKs simples que apontam para as tabelas-mãe
--    (nomes reais a confirmar no inventário — os abaixo são exemplos)
alter table public.recorrentes        drop constraint recorrentes_categoria_id_fkey;
alter table public.recorrentes        drop constraint recorrentes_conta_id_fkey;
alter table public.lancamentos        drop constraint lancamentos_categoria_id_fkey;
alter table public.lancamentos        drop constraint lancamentos_conta_id_fkey;
alter table public.lancamentos        drop constraint lancamentos_conta_destino_id_fkey;
alter table public.lancamentos        drop constraint lancamentos_recorrente_id_fkey;
alter table public.orcamentos         drop constraint orcamentos_categoria_id_fkey;
alter table public.metas              drop constraint metas_conta_id_fkey;
alter table public.regras_categorizacao drop constraint regras_categorizacao_categoria_id_fkey;
-- + FKs de tabelas fora do sync que apontem para estas (auditoria etc.)

-- 2. Trocar as PKs: (id) -> (user_id, id)
alter table public.categorias          drop constraint categorias_pkey,
                                       add primary key (user_id, id);
alter table public.contas              drop constraint contas_pkey,
                                       add primary key (user_id, id);
alter table public.recorrentes         drop constraint recorrentes_pkey,
                                       add primary key (user_id, id);
alter table public.lancamentos         drop constraint lancamentos_pkey,
                                       add primary key (user_id, id);
alter table public.orcamentos          drop constraint orcamentos_pkey,
                                       add primary key (user_id, id);
alter table public.metas               drop constraint metas_pkey,
                                       add primary key (user_id, id);
alter table public.regras_categorizacao drop constraint regras_categorizacao_pkey,
                                       add primary key (user_id, id);
alter table public.itens_patrimoniais  drop constraint itens_patrimoniais_pkey,
                                       add primary key (user_id, id);

-- 3. Recriar as FKs compostas (user_id junto), mantendo os ON DELETE atuais
alter table public.recorrentes
  add constraint recorrentes_categoria_fk
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete cascade;
alter table public.recorrentes
  add constraint recorrentes_conta_fk
  foreign key (user_id, conta_id) references public.contas (user_id, id)
  on delete cascade;
alter table public.lancamentos
  add constraint lancamentos_categoria_fk
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete set null;  -- ATENÇÃO: SET NULL numa FK composta anula as DUAS
                       -- colunas, inclusive user_id (que é NOT NULL) -> erro.
                       -- Usar "on delete set null (categoria_id)" (Postgres 15+)
                       -- para anular só a coluna da referência.
-- ... idem para conta_id (cascade), conta_destino_id (set null só a coluna),
--     recorrente_id (set null só a coluna), orcamentos, metas, regras.

commit;
```

Pontos que o esboço já deixa visíveis:

- **`ON DELETE SET NULL` em FK composta é a armadilha clássica**: sem a
  sintaxe `set null (coluna)` (Postgres 15+; o Supabase atual é 15+,
  confirmar a versão do projeto), apagar uma categoria tentaria anular
  também o `user_id` do lançamento e falharia. Alternativa: trocar para
  `cascade` ou tratar no app — decisão a tomar no inventário, conforme o
  comportamento atual de cada FK.
- **`categorias_permitidas_ids` (array em contas) não tem FK** — continua
  sem garantia do banco, como hoje. Com PK composta, os ids do array passam
  a significar "ids dentro do espaço do dono da conta", que é exatamente o
  que o app já assume.
- **Identity continua**: `id` segue `generated by default as identity`. A
  sequência é global (não por usuário), o que é inofensivo: quem manda o id
  é o cliente; a sequência só é usada se algum insert vier sem id.
- **RLS não muda**: as políticas já são `auth.uid() = user_id`.
- **Índices**: a PK composta já indexa `(user_id, id)`; o índice
  `(user_id, data)` de lancamentos continua valendo. Índices só em
  `categoria_id`/`conta_id` podem virar `(user_id, categoria_id)` etc.

## Impacto no sync (código)

Pequeno, que é a graça da Opção A:

- `src/cloud/sync.ts`: o upsert muda de `onConflict: 'id'` para
  `onConflict: 'user_id,id'`. O delete já filtra `id` + `user_id` — continua
  certo.
- `src/cloud/mapping.ts`: nenhuma mudança de campos (já envia `id` e
  `user_id`); só atualizar o comentário que descreve a colisão.
- Dexie, telas, backup JSON: **nada muda**. Backup antigo restaura igual.
- Publicar o app novo **junto** com a migração: app velho com
  `onConflict: 'id'` contra PK composta falha no upsert (não existe mais
  constraint única só em `id`). Como o app é web (Vercel), basta publicar e
  pedir para recarregar; quem estiver com a aba aberta antiga vai ver "erro
  de sincronização" até recarregar — os dados locais não se perdem, a fila
  reenvia depois.

## Janela de manutenção e rollback

- **Janela:** com um usuário e tabelas pequenas (centenas de linhas), a
  transação roda em segundos. Mesmo assim, fazer fora do horário de uso,
  com o app "congelado" por alguns minutos: ninguém sincronizando durante a
  troca. Avisar qualquer usuário existente antes.
- **Rollback:** se algo der errado **dentro** da transação, `rollback`
  desfaz tudo e nada muda. Depois do `commit`, voltar atrás é rodar o
  caminho inverso (derrubar FKs compostas, PK de volta para `(id)`,
  recriar FKs simples) — viável **enquanto não existirem ids repetidos
  entre usuários**; depois que o segundo usuário sincronizar com ids
  próprios, a PK simples não pode mais voltar sem renumerar dados. Por isso
  o teste em projeto descartável e o backup de antes são inegociáveis: o
  rollback de verdade, no pior caso, é restaurar o `pg_dump`.

## Quando fazer (critério)

- **Antes de abrir para qualquer outra pessoa** — convidar a esposa com login
  próprio, um cliente do modo consultor, ou cadastro público. Esse é o
  gatilho; não é "quando der problema", porque o problema aparece na
  primeira sincronização do segundo usuário e a correção com dados dos dois
  já misturados é muito mais chata.
- Enquanto for só o Vitor (um login, vários aparelhos), **não precisa**:
  aparelhos do mesmo usuário compartilham o mesmo espaço de ids via nuvem, e
  a mescla atual já trata isso. Migrar "por precaução" sem necessidade só
  adiciona risco.
- Se um dia houver plano de produto com muitos usuários, reavaliar a Opção B
  (UUID) antes de investir mais na A — mas sabendo que a A não fecha essa
  porta: dá para migrar de (user_id, id) para UUID depois.

## Riscos, honestamente

- Nomes e ON DELETE reais das FKs **não foram auditados** (a consulta voltou
  vazia); o inventário do pré-requisito 2 pode revelar FKs de tabelas fora
  do sync (auditoria, consultor) que também precisam ser refeitas — ou
  gatilhos (limites, auditoria) que assumem PK simples.
- A armadilha do `SET NULL` composto acima.
- App antigo em aba aberta gerando erro de sync até recarregar (sem perda de
  dados locais, mas assusta).
- Depois de aberta para terceiros, não há volta simples (ver rollback).
- Nada disso resolve conflito de edição simultânea (último que escreve
  vence) — é outro problema, documentado em `docs/sincronizacao.md`.
