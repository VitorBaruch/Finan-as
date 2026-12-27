-- Conta/lançamento privado (2026-12-27): privado_de = auth.uid() de quem
-- pode ver. Família e consultor não veem linha privada de outra pessoa;
-- nem o dono do espaço familiar vê privado de um membro.
-- Aplicar ANTES de publicar a tela que marca privado (senão o sync recusa
-- a coluna). Limite: cópia local já baixada em outro aparelho não some
-- sozinha ao marcar privado depois; privado vale desde a criação.
begin;
alter table public.contas add column if not exists privado_de uuid references auth.users(id) on delete set null;
alter table public.lancamentos add column if not exists privado_de uuid references auth.users(id) on delete set null;

do $$
declare t text;
begin
  foreach t in array array['contas','lancamentos'] loop
    execute format('drop policy if exists "Usuarios veem so %s %s %s" on public.%I', case t when 'contas' then 'as' else 'os' end, case t when 'contas' then 'proprias' else 'proprios' end, case t when 'contas' then 'contas' else 'lancamentos' end, t);
    execute format('drop policy if exists "Familia ve os dados" on public.%I', t);
    execute format('drop policy if exists "Consultor ve os dados" on public.%I', t);
    execute format('create policy "Usuarios veem so %s %s %s" on public.%I for select using (auth.uid() = user_id and (privado_de is null or privado_de = auth.uid()))', case t when 'contas' then 'as' else 'os' end, case t when 'contas' then 'proprias' else 'proprios' end, case t when 'contas' then 'contas' else 'lancamentos' end, t);
    execute format('create policy "Familia ve os dados" on public.%I for select using (familia_pode_ver(user_id) and (privado_de is null or privado_de = auth.uid()))', t);
    execute format('create policy "Consultor ve os dados" on public.%I for select using (consultor_pode_ver(user_id) and privado_de is null)', t);
  end loop;
end $$;
commit;
-- Escrita: ninguém cria/edita/apaga linha privada de outra pessoa;
-- consultor não cria nem mexe em linha privada.
begin;
do $$
declare t text; proprio text; genero text; artigo text;
begin
  foreach t in array array['contas','lancamentos'] loop
    proprio := case t when 'contas' then 'contas' else 'lancamentos' end;
    genero := case t when 'contas' then 'proprias' else 'proprios' end;
    artigo := case t when 'contas' then 'as' else 'os' end;
    execute format('drop policy if exists "Usuarios inserem %s so pra si mesmos" on public.%I', proprio, t);
    execute format('drop policy if exists "Familia que pode lancar insere" on public.%I', t);
    execute format('drop policy if exists "Consultor que pode lancar insere" on public.%I', t);
    execute format('create policy "Usuarios inserem %s so pra si mesmos" on public.%I for insert with check (auth.uid() = user_id and (privado_de is null or privado_de = auth.uid()))', proprio, t);
    execute format('create policy "Familia que pode lancar insere" on public.%I for insert with check (familia_pode_escrever(user_id) and (privado_de is null or privado_de = auth.uid()))', t);
    execute format('create policy "Consultor que pode lancar insere" on public.%I for insert with check (consultor_pode_escrever(user_id) and privado_de is null)', t);
    execute format('drop policy if exists "Usuarios editam so %s %s %s" on public.%I', artigo, genero, proprio, t);
    execute format('drop policy if exists "Familia que pode lancar edita" on public.%I', t);
    execute format('drop policy if exists "Consultor que pode lancar edita" on public.%I', t);
    execute format('create policy "Usuarios editam so %s %s %s" on public.%I for update using (auth.uid() = user_id and (privado_de is null or privado_de = auth.uid())) with check (auth.uid() = user_id and (privado_de is null or privado_de = auth.uid()))', artigo, genero, proprio, t);
    execute format('create policy "Familia que pode lancar edita" on public.%I for update using (familia_pode_escrever(user_id) and (privado_de is null or privado_de = auth.uid())) with check (familia_pode_escrever(user_id) and (privado_de is null or privado_de = auth.uid()))', t);
    execute format('create policy "Consultor que pode lancar edita" on public.%I for update using (consultor_pode_escrever(user_id) and privado_de is null) with check (consultor_pode_escrever(user_id) and privado_de is null)', t);
    execute format('drop policy if exists "Usuarios excluem so %s %s %s" on public.%I', artigo, genero, proprio, t);
    execute format('drop policy if exists "Familia que pode lancar exclui" on public.%I', t);
    execute format('drop policy if exists "Consultor que pode lancar exclui" on public.%I', t);
    execute format('create policy "Usuarios excluem so %s %s %s" on public.%I for delete using (auth.uid() = user_id and (privado_de is null or privado_de = auth.uid()))', artigo, genero, proprio, t);
    execute format('create policy "Familia que pode lancar exclui" on public.%I for delete using (familia_pode_escrever(user_id) and (privado_de is null or privado_de = auth.uid()))', t);
    execute format('create policy "Consultor que pode lancar exclui" on public.%I for delete using (consultor_pode_escrever(user_id) and privado_de is null)', t);
  end loop;
end $$;
commit;
