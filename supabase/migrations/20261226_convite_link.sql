-- Convite por link com codigo automatico (2026-12-26)
--
-- O link e /#/convite/CODIGO (familia) ou /#/convite-consultor/CODIGO.
-- O codigo continua o mesmo de sempre: 8 caracteres, 7 dias, uso unico,
-- revogavel, e no banco fica so o SHA-256. O que muda:
--
-- * Funcoes de PREVIA chamaveis sem login (anon): quem abre o link ve
--   quem convidou e o acesso antes de criar conta. Devolvem so o minimo
--   (nome de quem convidou, nome/relacao do convidado, acesso, validade
--   e o estado do convite). O codigo tem 31^8 combinacoes; sem o codigo
--   certo a previa nao revela nada.
-- * Erros honestos e separados ao aceitar: expirado, ja usado,
--   cancelado/inexistente e ja e membro (antes era uma mensagem so).
-- * Consultor: o hash NAO e mais apagado ao aceitar/revogar, para a
--   previa conseguir dizer "ja usado"/"revogado" em vez de "nao existe".
--   Hash de codigo usado nao serve para entrar: o aceite exige status
--   'convidado' e validade.
--
-- Idempotente: create or replace + revoke/grant repetiveis.

begin;

-- ---------- Previa do convite de familia (sem login) ----------
create or replace function public.familia_convite_previa(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_convite public.familia_convites;
  v_nome_dono text;
  v_estado text;
begin
  select c.* into v_convite
  from public.familia_convites c
  where c.codigo_hash = public.familia_hash_codigo(p_codigo);
  if not found then
    return jsonb_build_object('estado', 'inexistente');
  end if;

  if v_convite.usado_em is not null then
    v_estado := 'usado';
  elsif v_convite.expira_em <= now() then
    v_estado := 'expirado';
  else
    v_estado := 'valido';
  end if;

  select m.nome into v_nome_dono
  from public.familia_membros m
  where m.familia_id = v_convite.familia_id and m.acesso = 'dono';

  return jsonb_build_object(
    'estado', v_estado,
    'nome_dono', coalesce(v_nome_dono, ''),
    'nome_convidado', v_convite.nome_convidado,
    'relacao', v_convite.relacao,
    'acesso', v_convite.acesso,
    'expira_em', v_convite.expira_em
  );
end;
$$;

-- ---------- Previa do convite do consultor (sem login) ----------
create or replace function public.consultor_convite_previa(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_vinculo public.consultor_vinculos;
  v_perfil public.consultor_perfis;
  v_estado text;
begin
  select v.* into v_vinculo
  from public.consultor_vinculos v
  where v.codigo_hash = public.familia_hash_codigo(p_codigo);
  if not found then
    return jsonb_build_object('estado', 'inexistente');
  end if;

  if v_vinculo.status = 'ativo' then
    v_estado := 'usado';
  elsif v_vinculo.status = 'revogado' then
    v_estado := 'revogado';
  elsif v_vinculo.expira_em is not null and v_vinculo.expira_em <= now() then
    v_estado := 'expirado';
  else
    v_estado := 'valido';
  end if;

  select p.* into v_perfil
  from public.consultor_perfis p
  where p.user_id = v_vinculo.consultor_user_id;

  return jsonb_build_object(
    'estado', v_estado,
    'nome_consultor', coalesce(v_perfil.nome_consultor, ''),
    'nome_empresa', coalesce(v_perfil.nome_empresa, ''),
    'nome_familia', v_vinculo.nome_familia,
    'expira_em', v_vinculo.expira_em
  );
end;
$$;

-- ---------- Familia: aceitar com erros separados ----------
create or replace function public.familia_entrar(p_codigo text, p_nome text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_convite public.familia_convites;
  v_meu public.familia_membros;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if found then
    raise exception 'Você já faz parte de uma família. Saia dela antes de entrar em outra.';
  end if;

  select c.* into v_convite
  from public.familia_convites c
  where c.codigo_hash = public.familia_hash_codigo(p_codigo)
  for update;
  if not found then
    raise exception 'Esse convite não existe mais: pode ter sido cancelado. Peça um link novo para quem te convidou.';
  end if;
  if v_convite.usado_em is not null then
    raise exception 'Esse convite já foi usado. Cada link vale para uma pessoa só; peça um link novo para quem te convidou.';
  end if;
  if v_convite.expira_em <= now() then
    raise exception 'Esse convite expirou (vale por 7 dias). Peça um link novo para quem te convidou.';
  end if;

  insert into public.familia_membros (familia_id, user_id, nome, relacao, acesso)
  values (
    v_convite.familia_id,
    v_uid,
    coalesce(nullif(trim(p_nome), ''), v_convite.nome_convidado),
    v_convite.relacao,
    v_convite.acesso
  );
  update public.familia_convites
  set usado_em = now(), usado_por = v_uid
  where id = v_convite.id;

  return public.familia_minha();
end;
$$;

-- ---------- Consultor: aceitar/revogar mantendo o hash p/ previa ----------
create or replace function public.consultor_aceitar(
  p_codigo text, p_acesso text, p_nome_familia text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_vinculo public.consultor_vinculos; v_familia_id uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_acesso not in ('so_ver','pode_lancar') then
    raise exception 'Escolha se o consultor só vê ou também pode lançar.';
  end if;
  select v.* into v_vinculo from public.consultor_vinculos v
  where v.codigo_hash = public.familia_hash_codigo(p_codigo) for update;
  if not found then
    raise exception 'Esse convite não existe mais: pode ter sido cancelado. Peça um link novo ao consultor.';
  end if;
  if v_vinculo.status = 'ativo' then
    raise exception 'Esse convite já foi usado. Cada link vale para uma família só; peça um link novo ao consultor.';
  end if;
  if v_vinculo.status = 'revogado' then
    raise exception 'Esse convite foi cancelado pelo consultor. Peça um link novo se ainda fizer sentido.';
  end if;
  if v_vinculo.expira_em is not null and v_vinculo.expira_em <= now() then
    raise exception 'Esse convite expirou (vale por 7 dias). Peça um link novo ao consultor.';
  end if;
  if exists (
    select 1 from public.consultor_vinculos v
    where v.consultor_user_id = v_vinculo.consultor_user_id
      and v.dono_user_id = v_uid and v.status = 'ativo'
  ) then
    raise exception 'Esse consultor já acompanha sua família.';
  end if;
  select f.id into v_familia_id from public.familias f where f.dono_user_id = v_uid;
  update public.consultor_vinculos
  set dono_user_id = v_uid, familia_id = v_familia_id, status = 'ativo',
      acesso = p_acesso, consentido_em = now(),
      nome_familia = coalesce(nullif(trim(p_nome_familia),''), nome_familia)
  where id = v_vinculo.id;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (v_vinculo.consultor_user_id, v_uid, 'vinculo', v_vinculo.id::text,
          'consentimento', jsonb_build_object('acesso', p_acesso));
  return jsonb_build_object('id', v_vinculo.id, 'status', 'ativo');
end $$;

create or replace function public.consultor_revogar(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_vinculo public.consultor_vinculos;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select v.* into v_vinculo from public.consultor_vinculos v where v.id = p_id for update;
  if not found or (v_vinculo.consultor_user_id <> v_uid and v_vinculo.dono_user_id <> v_uid) then
    raise exception 'Vínculo não encontrado.';
  end if;
  if v_vinculo.status = 'convidado' and v_vinculo.consultor_user_id = v_uid then
    -- Cancelar convite pendente: marca revogado (mantem o hash) para o
    -- link aberto depois dizer "cancelado", nao "nao existe".
    update public.consultor_vinculos
    set status = 'revogado', revogado_em = now()
    where id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'cancelado');
  end if;
  update public.consultor_vinculos
  set status = 'revogado', revogado_em = now()
  where id = p_id;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao)
  values (v_vinculo.consultor_user_id, v_vinculo.dono_user_id,
          'vinculo', p_id::text, 'revogado');
  return jsonb_build_object('id', p_id, 'status', 'revogado');
end $$;

-- Previas: anon pode (quem abre o link ainda nao tem conta).
revoke execute on function
  public.familia_convite_previa(text),
  public.consultor_convite_previa(text)
from public;
grant execute on function
  public.familia_convite_previa(text),
  public.consultor_convite_previa(text)
to anon, authenticated;

commit;
