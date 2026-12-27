-- Lançamento de conta privada também é privado (2026-12-27).
--
-- A migração 20261227_privacidade_conta_lancamento.sql esconde a conta
-- privada e o lançamento marcado privado, mas um lançamento comum numa
-- conta privada continuava visível para a família/consultor (descrição,
-- valor e data), porque o privado_de dele era nulo. O cliente agora
-- grava privado_de em cascata (Contas/Lançamentos/entrada rápida/
-- recorrência); esta migração fecha a porta no banco para qualquer
-- caminho de escrita (importação, banco conectado, cliente antigo):
-- lançamento cuja conta de origem ou destino é privada de outra pessoa
-- não é lido, criado, editado nem apagado por ela. Consultor não vê
-- lançamento de conta privada de ninguém.
--
-- Aplicar junto da publicação do cliente, com backup antes. Idempotente:
-- recria só as políticas de lancamentos, nos mesmos nomes.

begin;

-- Conta (origem/destino) privada de outra pessoa bloqueia a linha.
-- Sem conta correspondente (não deveria acontecer, há FK), não bloqueia.
create or replace function public.lancamento_conta_privada_de_outro(
  p_user_id uuid,
  p_conta_id bigint,
  p_conta_destino_id bigint
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.contas c
    where c.user_id = p_user_id
      and c.id in (p_conta_id, p_conta_destino_id)
      and c.privado_de is not null
      and c.privado_de <> auth.uid()
  )
$$;

create or replace function public.lancamento_conta_privada(
  p_user_id uuid,
  p_conta_id bigint,
  p_conta_destino_id bigint
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.contas c
    where c.user_id = p_user_id
      and c.id in (p_conta_id, p_conta_destino_id)
      and c.privado_de is not null
  )
$$;

revoke all on function public.lancamento_conta_privada_de_outro(uuid, bigint, bigint) from public, anon;
revoke all on function public.lancamento_conta_privada(uuid, bigint, bigint) from public, anon;
grant execute on function public.lancamento_conta_privada_de_outro(uuid, bigint, bigint) to authenticated;
grant execute on function public.lancamento_conta_privada(uuid, bigint, bigint) to authenticated;

drop policy if exists "Usuarios veem so os proprios lancamentos" on public.lancamentos;
create policy "Usuarios veem so os proprios lancamentos" on public.lancamentos
  for select using (
    auth.uid() = user_id
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Familia ve os dados" on public.lancamentos;
create policy "Familia ve os dados" on public.lancamentos
  for select using (
    familia_pode_ver(user_id)
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Consultor ve os dados" on public.lancamentos;
create policy "Consultor ve os dados" on public.lancamentos
  for select using (
    consultor_pode_ver(user_id)
    and privado_de is null
    and not public.lancamento_conta_privada(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Usuarios inserem lancamentos so pra si mesmos" on public.lancamentos;
create policy "Usuarios inserem lancamentos so pra si mesmos" on public.lancamentos
  for insert with check (
    auth.uid() = user_id
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Familia que pode lancar insere" on public.lancamentos;
create policy "Familia que pode lancar insere" on public.lancamentos
  for insert with check (
    familia_pode_escrever(user_id)
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Consultor que pode lancar insere" on public.lancamentos;
create policy "Consultor que pode lancar insere" on public.lancamentos
  for insert with check (
    consultor_pode_escrever(user_id)
    and privado_de is null
    and not public.lancamento_conta_privada(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Usuarios editam so os proprios lancamentos" on public.lancamentos;
create policy "Usuarios editam so os proprios lancamentos" on public.lancamentos
  for update
  using (
    auth.uid() = user_id
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  )
  with check (
    auth.uid() = user_id
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Familia que pode lancar edita" on public.lancamentos;
create policy "Familia que pode lancar edita" on public.lancamentos
  for update
  using (
    familia_pode_escrever(user_id)
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  )
  with check (
    familia_pode_escrever(user_id)
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Consultor que pode lancar edita" on public.lancamentos;
create policy "Consultor que pode lancar edita" on public.lancamentos
  for update
  using (
    consultor_pode_escrever(user_id)
    and privado_de is null
    and not public.lancamento_conta_privada(user_id, conta_id, conta_destino_id)
  )
  with check (
    consultor_pode_escrever(user_id)
    and privado_de is null
    and not public.lancamento_conta_privada(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Usuarios excluem so os proprios lancamentos" on public.lancamentos;
create policy "Usuarios excluem so os proprios lancamentos" on public.lancamentos
  for delete using (
    auth.uid() = user_id
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Familia que pode lancar exclui" on public.lancamentos;
create policy "Familia que pode lancar exclui" on public.lancamentos
  for delete using (
    familia_pode_escrever(user_id)
    and (privado_de is null or privado_de = auth.uid())
    and not public.lancamento_conta_privada_de_outro(user_id, conta_id, conta_destino_id)
  );

drop policy if exists "Consultor que pode lancar exclui" on public.lancamentos;
create policy "Consultor que pode lancar exclui" on public.lancamentos
  for delete using (
    consultor_pode_escrever(user_id)
    and privado_de is null
    and not public.lancamento_conta_privada(user_id, conta_id, conta_destino_id)
  );

commit;
