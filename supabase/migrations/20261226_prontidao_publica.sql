-- Prontidão para compartilhar publicamente (uso gratuito, sem checkout).
-- 1) Limite de lançamentos: 30/mês inviabilizava conta nova com banco
--    conectado/importação (90 dias passa de 200). Uso gratuito atual:
--    teto de segurança generoso por mês e total, sem promessa de Premium.
-- 2) Excluir minha conta: RPC só do próprio usuário, confirmação textual.

create or replace function public.checar_limite_lancamentos()
returns trigger language plpgsql as $$
declare total_no_mes integer; total_geral integer;
begin
  select count(*) into total_geral from public.lancamentos where user_id = new.user_id;
  if total_geral >= 200000 then
    raise exception 'Limite de segurança de lançamentos atingido nesta conta.';
  end if;
  select count(*) into total_no_mes from public.lancamentos
   where user_id = new.user_id
     and date_trunc('month', data) = date_trunc('month', new.data);
  if total_no_mes >= 5000 then
    raise exception 'Limite de segurança de 5000 lançamentos neste mês atingido nesta conta.';
  end if;
  return new;
end $$;

create or replace function public.excluir_minha_conta(p_confirmacao text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if upper(coalesce(p_confirmacao,'')) <> 'EXCLUIR' then
    raise exception 'Confirmação inválida.';
  end if;
  -- Tabelas do consultor/família (vínculos dos dois lados)
  delete from public.consultor_auditoria where consultor_user_id = v_uid or dono_user_id = v_uid;
  delete from public.consultor_vinculos where consultor_user_id = v_uid or dono_user_id = v_uid;
  delete from public.familias where dono_user_id = v_uid;
  -- Qualquer tabela pública com user_id (presente e futura)
  for r in
    select table_name from information_schema.columns
     where table_schema='public' and column_name='user_id'
       and table_name not in ('consultor_vinculos','familias')
  loop
    execute format('delete from public.%I where user_id = $1', r.table_name) using v_uid;
  end loop;
  delete from auth.users where id = v_uid;
end $$;

revoke all on function public.excluir_minha_conta(text) from public, anon;
grant execute on function public.excluir_minha_conta(text) to authenticated;
