-- Chave primaria composta (user_id, id) nas 8 tabelas sincronizadas.
--
-- Antes: PK so em `id` (bigint vindo do Dexie) => ids globais entre
-- usuarios; o segundo usuario colidia com o primeiro (seed com id baixo)
-- e o sync precisava de remap. Depois: cada dono tem seu espaco de ids;
-- id local continua igual ao remoto. FKs viram compostas
-- (user_id, x_id) -> mae (user_id, id), o que tambem impede apontar para
-- linha de outro dono. RLS nao muda (ja era auth.uid() = user_id).
--
-- ATENCAO ao publicar: o app precisa subir JUNTO (upsert com
-- onConflict 'user_id,id' em src/cloud/sync.ts). App antigo em aba aberta
-- mostra erro de sincronizacao ate recarregar; dado local nao se perde.
-- Rollback: caminho inverso, viavel enquanto nao existirem ids repetidos
-- entre donos diferentes. Ver docs/familia.md.
--
-- Rodar uma unica vez. Testado antes com begin; ...; rollback;

begin;

-- 1. Reparo de referencias cruzadas pre-existentes (regras apontando para
--    categoria de outro dono, resto da colisao de ids do seed):
--    a) apaga a regra cruzada se ja existe regra igual (mesma palavra) do
--       mesmo dono apontando para categoria propria (duplicata);
--    b) senao, reaponta para categoria propria de mesmo nome/tipo;
--    c) se sobrar qualquer referencia cruzada, aborta (rollback total).
delete from public.regras_categorizacao r
using public.categorias c
where c.id = r.categoria_id
  and c.user_id <> r.user_id
  and exists (
    select 1
    from public.regras_categorizacao r2
    join public.categorias c2 on c2.id = r2.categoria_id and c2.user_id = r2.user_id
    where r2.user_id = r.user_id
      and lower(trim(r2.palavra_chave)) = lower(trim(r.palavra_chave))
  );

update public.regras_categorizacao r
set categoria_id = propria.id
from public.categorias alheia, public.categorias propria
where alheia.id = r.categoria_id
  and alheia.user_id <> r.user_id
  and propria.user_id = r.user_id
  and lower(trim(propria.nome)) = lower(trim(alheia.nome))
  and propria.tipo = alheia.tipo;

do $$
declare cruzadas integer;
begin
  select
    (select count(*) from public.lancamentos l join public.categorias c on c.id = l.categoria_id where c.user_id <> l.user_id)
    + (select count(*) from public.lancamentos l join public.contas c on c.id = l.conta_id where c.user_id <> l.user_id)
    + (select count(*) from public.lancamentos l join public.contas c on c.id = l.conta_destino_id where c.user_id <> l.user_id)
    + (select count(*) from public.recorrentes r join public.categorias c on c.id = r.categoria_id where c.user_id <> r.user_id)
    + (select count(*) from public.recorrentes r join public.contas c on c.id = r.conta_id where c.user_id <> r.user_id)
    + (select count(*) from public.orcamentos o join public.categorias c on c.id = o.categoria_id where c.user_id <> o.user_id)
    + (select count(*) from public.metas m join public.contas c on c.id = m.conta_id where c.user_id <> m.user_id)
    + (select count(*) from public.regras_categorizacao r join public.categorias c on c.id = r.categoria_id where c.user_id <> r.user_id)
  into cruzadas;
  if cruzadas > 0 then
    raise exception 'Ainda existem % referencias para linha de outro dono; migracao abortada', cruzadas;
  end if;
end $$;

-- 2. Derruba as FKs simples entre as 8 tabelas (nomes conferidos no banco
--    em 2026-12-25). FKs para auth.users ficam como estao.
alter table public.lancamentos          drop constraint lancamentos_categoria_id_fkey;
alter table public.lancamentos          drop constraint lancamentos_conta_id_fkey;
alter table public.lancamentos          drop constraint lancamentos_conta_destino_id_fkey;
alter table public.recorrentes          drop constraint recorrentes_categoria_id_fkey;
alter table public.recorrentes          drop constraint recorrentes_conta_id_fkey;
alter table public.orcamentos           drop constraint orcamentos_categoria_id_fkey;
alter table public.metas                drop constraint metas_conta_id_fkey;
alter table public.regras_categorizacao drop constraint regras_categorizacao_categoria_id_fkey;

-- 3. PK (id) -> (user_id, id). Identity BY DEFAULT continua.
alter table public.categorias          drop constraint categorias_pkey,          add primary key (user_id, id);
alter table public.contas              drop constraint contas_pkey,              add primary key (user_id, id);
alter table public.recorrentes         drop constraint recorrentes_pkey,         add primary key (user_id, id);
alter table public.lancamentos         drop constraint lancamentos_pkey,         add primary key (user_id, id);
alter table public.orcamentos          drop constraint orcamentos_pkey,          add primary key (user_id, id);
alter table public.metas               drop constraint metas_pkey,               add primary key (user_id, id);
alter table public.regras_categorizacao drop constraint regras_categorizacao_pkey, add primary key (user_id, id);
alter table public.itens_patrimoniais  drop constraint itens_patrimoniais_pkey,  add primary key (user_id, id);

-- 4. FKs compostas, mesmos nomes e mesmos ON DELETE de antes.
--    SET NULL precisa nomear a coluna (Postgres 15+; projeto e 17):
--    sem isso anularia tambem user_id, que e NOT NULL.
alter table public.lancamentos
  add constraint lancamentos_categoria_id_fkey
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete set null (categoria_id);
alter table public.lancamentos
  add constraint lancamentos_conta_id_fkey
  foreign key (user_id, conta_id) references public.contas (user_id, id)
  on delete cascade;
alter table public.lancamentos
  add constraint lancamentos_conta_destino_id_fkey
  foreign key (user_id, conta_destino_id) references public.contas (user_id, id)
  on delete set null (conta_destino_id);
alter table public.recorrentes
  add constraint recorrentes_categoria_id_fkey
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete cascade;
alter table public.recorrentes
  add constraint recorrentes_conta_id_fkey
  foreign key (user_id, conta_id) references public.contas (user_id, id)
  on delete cascade;
alter table public.orcamentos
  add constraint orcamentos_categoria_id_fkey
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete cascade;
alter table public.metas
  add constraint metas_conta_id_fkey
  foreign key (user_id, conta_id) references public.contas (user_id, id)
  on delete cascade;
alter table public.regras_categorizacao
  add constraint regras_categorizacao_categoria_id_fkey
  foreign key (user_id, categoria_id) references public.categorias (user_id, id)
  on delete cascade;

commit;
