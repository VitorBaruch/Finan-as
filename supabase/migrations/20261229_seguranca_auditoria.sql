-- Auditoria de segurança de 29/12/2026 (ver docs/seguranca.md).
-- NÃO aplicar sem backup e aprovação: pacote aguardando publicação.
-- 1) Tabela futura não nasce com grant total para anon.
-- 2) authenticated perde TRUNCATE/REFERENCES/TRIGGER/MAINTAIN (não passa por RLS).
-- 3) Policies "to public" viram "to authenticated" (defesa em profundidade).
-- 4) consultor_auditar exige vínculo real (não forja auditoria de outro dono).
-- 5) Chave MCP nasce só leitura, ganha expiração opcional e revogação terminal.
-- 6) Excluir conta: apaga linhas privadas do membro em qualquer espaço
--    (senão privado_de viraria null e o privado abriria para a família),
--    apaga a credencial Pluggy do Vault e preserva aceites anonimizados
--    (user_id vira null pela FK), como a Privacidade promete.

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
do $$
begin
  execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from anon';
exception when others then
  raise notice 'default privileges de supabase_admin não alterados: %', sqlerrm;
end $$;

revoke truncate, references, trigger, maintain on all tables in schema public from anon, authenticated;

do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public' and roles = '{public}'
  loop
    execute format('alter policy %I on %I.%I to authenticated', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

create or replace function public.consultor_auditar(
  p_dono uuid, p_entidade text, p_entidade_id text, p_acao text, p_detalhe jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_dono is not null and p_dono <> auth.uid() and not public.consultor_pode_ver(p_dono) then
    raise exception 'Sem vínculo com esta família.';
  end if;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (auth.uid(), p_dono, p_entidade, p_entidade_id, p_acao, p_detalhe);
end $$;

alter table public.mcp_chaves alter column escopos set default array['leitura'];
alter table public.mcp_chaves add column if not exists expira_em timestamptz;

create or replace function public.mcp_chave_revogacao_terminal()
returns trigger language plpgsql as $$
begin
  if old.revogada_em is not null and new.revogada_em is null then
    raise exception 'Chave revogada não volta: gere uma nova.';
  end if;
  return new;
end $$;
drop trigger if exists mcp_chaves_revogacao_terminal on public.mcp_chaves;
create trigger mcp_chaves_revogacao_terminal
  before update on public.mcp_chaves
  for each row execute function public.mcp_chave_revogacao_terminal();

create or replace function public.excluir_minha_conta(p_confirmacao text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if upper(coalesce(p_confirmacao,'')) <> 'EXCLUIR' then
    raise exception 'Confirmação inválida.';
  end if;
  -- Privado do membro em espaço de outra pessoa some com ele.
  delete from public.lancamentos where privado_de = v_uid;
  delete from public.contas where privado_de = v_uid;
  -- Credencial Pluggy do Vault não fica órfã.
  perform public.banco_apagar_credencial(v_uid);
  delete from public.consultor_auditoria where consultor_user_id = v_uid or dono_user_id = v_uid;
  delete from public.consultor_vinculos where consultor_user_id = v_uid or dono_user_id = v_uid;
  delete from public.familias where dono_user_id = v_uid;
  for r in
    select table_name from information_schema.columns
     where table_schema='public' and column_name='user_id'
       and table_name not in ('consultor_vinculos','familias','aceites')
  loop
    execute format('delete from public.%I where user_id = $1', r.table_name) using v_uid;
  end loop;
  -- aceites: FK on delete set null preserva a prova anonimizada.
  delete from auth.users where id = v_uid;
end $$;

revoke all on function public.excluir_minha_conta(text) from public, anon;
grant execute on function public.excluir_minha_conta(text) to authenticated;
