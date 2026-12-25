-- Painel do consultor de verdade: quem presta gestao financeira atende
-- MULTIPLAS familias, com consentimento, sem virar membro da familia
-- (familia_membros e unico por pessoa; consultor e vinculo separado).
--
-- * Consultor gera codigo de convite; o dono da familia aceita no app
--   dele escolhendo 'so_ver' ou 'pode_lancar'. So entao o vinculo fica
--   'ativo' e as politicas RLS adicionais liberam leitura (e escrita,
--   se consentido) nas 8 tabelas de dados da familia (user_id = dono).
-- * Revogar (consultor ou familia) corta o acesso na hora pelo banco.
-- * Tarefas, plano de acao, reunioes, honorarios, notas e marca ficam
--   em tabelas proprias, acessiveis so pelas funcoes consultor_*.
-- * Auditoria: acoes do consultor nas RPCs e escritas dele nos dados
--   da familia (trigger) ficam em consultor_auditoria.
-- * As tabelas antigas consultor_clientes/config/metas ficam intactas
--   (historico); o painel novo nao depende delas.
--
-- Idempotente o bastante para rodar de novo.

begin;

create table if not exists public.consultor_perfis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome_empresa text not null default '',
  nome_consultor text not null default '',
  logo_url text not null default '',
  cor_primaria text not null default '#7c3aed',
  telefone text not null default '',
  atualizado_em timestamptz not null default now()
);

create table if not exists public.consultor_vinculos (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  dono_user_id uuid references auth.users (id) on delete cascade,
  familia_id uuid references public.familias (id) on delete set null,
  nome_familia text not null default '',
  status text not null default 'convidado' check (status in ('convidado', 'ativo', 'revogado')),
  acesso text not null default 'so_ver' check (acesso in ('so_ver', 'pode_lancar')),
  codigo_hash text unique,
  expira_em timestamptz,
  consentido_em timestamptz,
  revogado_em timestamptz,
  honorario_mensal numeric,
  criado_em timestamptz not null default now()
);
create index if not exists consultor_vinculos_consultor_idx
  on public.consultor_vinculos (consultor_user_id, status);
create index if not exists consultor_vinculos_dono_idx
  on public.consultor_vinculos (dono_user_id, status);

create table if not exists public.consultor_tarefas (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid references public.consultor_vinculos (id) on delete cascade,
  titulo text not null,
  descricao text not null default '',
  prazo date,
  status text not null default 'aberta' check (status in ('aberta', 'concluida', 'adiada')),
  origem text not null default 'manual',
  alerta_chave text,
  criado_em timestamptz not null default now(),
  concluido_em timestamptz
);

create table if not exists public.consultor_plano_acao (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  titulo text not null,
  descricao text not null default '',
  categoria_nome text not null default '',
  teto_valor numeric,
  prazo date,
  status text not null default 'combinado'
    check (status in ('combinado', 'cumprido', 'atrasado', 'cancelado')),
  criado_em timestamptz not null default now()
);

create table if not exists public.consultor_reunioes (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  quando timestamptz not null,
  pauta text not null default '',
  decisoes text not null default '',
  proxima_data date,
  status text not null default 'agendada'
    check (status in ('agendada', 'realizada', 'cancelada')),
  criado_em timestamptz not null default now()
);

create table if not exists public.consultor_honorarios (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  competencia text not null,
  valor numeric not null,
  vencimento date not null,
  pago_em date,
  criado_em timestamptz not null default now()
);

create table if not exists public.consultor_notas (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  texto text not null,
  visivel_familia boolean not null default false,
  criado_em timestamptz not null default now()
);

create table if not exists public.consultor_auditoria (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null,
  dono_user_id uuid,
  entidade text not null,
  entidade_id text,
  acao text not null,
  detalhe jsonb,
  criado_em timestamptz not null default now()
);

alter table public.consultor_perfis enable row level security;
alter table public.consultor_vinculos enable row level security;
alter table public.consultor_tarefas enable row level security;
alter table public.consultor_plano_acao enable row level security;
alter table public.consultor_reunioes enable row level security;
alter table public.consultor_honorarios enable row level security;
alter table public.consultor_notas enable row level security;
alter table public.consultor_auditoria enable row level security;
revoke all on public.consultor_perfis, public.consultor_vinculos,
  public.consultor_tarefas, public.consultor_plano_acao,
  public.consultor_reunioes, public.consultor_honorarios,
  public.consultor_notas, public.consultor_auditoria
  from anon, authenticated;

-- Consultor com vinculo ATIVO pode ver os dados deste dono?
create or replace function public.consultor_pode_ver(p_dono uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.consultor_vinculos v
    where v.dono_user_id = p_dono and v.consultor_user_id = auth.uid()
      and v.status = 'ativo'
  )
$$;

create or replace function public.consultor_pode_escrever(p_dono uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.consultor_vinculos v
    where v.dono_user_id = p_dono and v.consultor_user_id = auth.uid()
      and v.status = 'ativo' and v.acesso = 'pode_lancar'
  )
$$;

create or replace function public.consultor_auditar(
  p_dono uuid, p_entidade text, p_entidade_id text, p_acao text, p_detalhe jsonb default null
) returns void language sql security definer set search_path = public as $$
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (auth.uid(), p_dono, p_entidade, p_entidade_id, p_acao, p_detalhe)
$$;

-- Painel completo do consultor (so os registros dele).
create or replace function public.consultor_painel()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  return jsonb_build_object(
    'perfil', coalesce((
      select to_jsonb(p) from public.consultor_perfis p where p.user_id = v_uid
    ), jsonb_build_object('nome_empresa','','nome_consultor','','logo_url','',
                          'cor_primaria','#7c3aed','telefone','')),
    'vinculos', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.criado_em)
      from public.consultor_vinculos v where v.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'tarefas', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.criado_em)
      from public.consultor_tarefas t where t.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'plano', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.criado_em)
      from public.consultor_plano_acao p where p.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'reunioes', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.quando)
      from public.consultor_reunioes r where r.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'honorarios', coalesce((
      select jsonb_agg(to_jsonb(h) order by h.vencimento)
      from public.consultor_honorarios h where h.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'notas', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.criado_em desc)
      from public.consultor_notas n where n.consultor_user_id = v_uid
    ), '[]'::jsonb)
  );
end $$;

-- Consultor gera codigo para uma familia aceitar (7 dias, uso unico).
create or replace function public.consultor_criar_convite(p_codigo text, p_nome_familia text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if length(upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'))) < 8 then
    raise exception 'Código de convite inválido. Gere um novo.';
  end if;
  insert into public.consultor_vinculos
    (consultor_user_id, nome_familia, status, codigo_hash, expira_em)
  values (v_uid, coalesce(trim(p_nome_familia),''), 'convidado',
          public.familia_hash_codigo(p_codigo), now() + interval '7 days')
  returning id into v_id;
  perform public.consultor_auditar(null, 'vinculo', v_id::text, 'convite_criado');
  return jsonb_build_object('id', v_id);
end $$;

-- Familia (dono dos dados) aceita o codigo e escolhe o acesso.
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
  if not found or v_vinculo.status <> 'convidado'
     or (v_vinculo.expira_em is not null and v_vinculo.expira_em <= now()) then
    raise exception 'Esse código não vale mais. Peça um código novo ao consultor.';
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
      acesso = p_acesso, consentido_em = now(), codigo_hash = null,
      nome_familia = coalesce(nullif(trim(p_nome_familia),''), nome_familia)
  where id = v_vinculo.id;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (v_vinculo.consultor_user_id, v_uid, 'vinculo', v_vinculo.id::text,
          'consentimento', jsonb_build_object('acesso', p_acesso));
  return jsonb_build_object('id', v_vinculo.id, 'status', 'ativo');
end $$;

-- Cancelar convite pendente ou revogar acesso (consultor ou familia).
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
    delete from public.consultor_vinculos where id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'cancelado');
  end if;
  update public.consultor_vinculos
  set status = 'revogado', revogado_em = now(), codigo_hash = null
  where id = p_id;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao)
  values (v_vinculo.consultor_user_id, v_vinculo.dono_user_id,
          'vinculo', p_id::text, 'revogado');
  return jsonb_build_object('id', p_id, 'status', 'revogado');
end $$;

-- Lado da familia: quem acompanha a gente, plano combinado e reunioes.
create or replace function public.consultor_meu()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  return jsonb_build_object(
    'vinculos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'status', v.status, 'acesso', v.acesso,
        'nome_familia', v.nome_familia, 'consentido_em', v.consentido_em,
        'consultor', coalesce((
          select jsonb_build_object(
            'nome_empresa', p.nome_empresa, 'nome_consultor', p.nome_consultor,
            'logo_url', p.logo_url, 'cor_primaria', p.cor_primaria,
            'telefone', p.telefone)
          from public.consultor_perfis p where p.user_id = v.consultor_user_id
        ), '{}'::jsonb)
      ) order by v.criado_em)
      from public.consultor_vinculos v
      where v.dono_user_id = v_uid and v.status = 'ativo'
    ), '[]'::jsonb),
    'plano', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.criado_em)
      from public.consultor_plano_acao p
      join public.consultor_vinculos v on v.id = p.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo' and p.status <> 'cancelado'
    ), '[]'::jsonb),
    'reunioes', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.quando)
      from public.consultor_reunioes r
      join public.consultor_vinculos v on v.id = r.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo' and r.status <> 'cancelada'
    ), '[]'::jsonb),
    'notas', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.criado_em desc)
      from public.consultor_notas n
      join public.consultor_vinculos v on v.id = n.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo' and n.visivel_familia
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.consultor_salvar_perfil(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  insert into public.consultor_perfis
    (user_id, nome_empresa, nome_consultor, logo_url, cor_primaria, telefone, atualizado_em)
  values (v_uid, coalesce(p->>'nome_empresa',''), coalesce(p->>'nome_consultor',''),
          coalesce(p->>'logo_url',''), coalesce(nullif(p->>'cor_primaria',''),'#7c3aed'),
          coalesce(p->>'telefone',''), now())
  on conflict (user_id) do update set
    nome_empresa = excluded.nome_empresa, nome_consultor = excluded.nome_consultor,
    logo_url = excluded.logo_url, cor_primaria = excluded.cor_primaria,
    telefone = excluded.telefone, atualizado_em = now();
  return public.consultor_painel();
end $$;

-- Salvar (criar/editar) tarefa, plano, reuniao, honorario ou nota.
-- O vinculo precisa ser do consultor; tarefa pode nao ter vinculo.
create or replace function public.consultor_salvar_registro(p_tipo text, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p->>'id','')::uuid;
  v_vinculo uuid := nullif(p->>'vinculo_id','')::uuid;
  v_dono uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if v_vinculo is not null then
    select v.dono_user_id into v_dono from public.consultor_vinculos v
    where v.id = v_vinculo and v.consultor_user_id = v_uid;
    if not found then raise exception 'Família não encontrada na sua carteira.'; end if;
  end if;

  if p_tipo = 'tarefa' then
    if v_id is null then
      insert into public.consultor_tarefas
        (consultor_user_id, vinculo_id, titulo, descricao, prazo, status, origem, alerta_chave)
      values (v_uid, v_vinculo, coalesce(nullif(trim(p->>'titulo'),''),'Tarefa'),
              coalesce(p->>'descricao',''), nullif(p->>'prazo','')::date,
              coalesce(nullif(p->>'status',''),'aberta'),
              coalesce(nullif(p->>'origem',''),'manual'), nullif(p->>'alerta_chave',''))
      returning id into v_id;
    else
      update public.consultor_tarefas set
        vinculo_id = v_vinculo, titulo = coalesce(nullif(trim(p->>'titulo'),''), titulo),
        descricao = coalesce(p->>'descricao', descricao),
        prazo = nullif(p->>'prazo','')::date,
        status = coalesce(nullif(p->>'status',''), status),
        concluido_em = case when p->>'status' = 'concluida' then now() else concluido_em end
      where id = v_id and consultor_user_id = v_uid;
      if not found then raise exception 'Tarefa não encontrada.'; end if;
    end if;
  elsif p_tipo = 'plano' then
    if v_vinculo is null then raise exception 'Escolha a família do combinado.'; end if;
    if v_id is null then
      insert into public.consultor_plano_acao
        (consultor_user_id, vinculo_id, titulo, descricao, categoria_nome, teto_valor, prazo, status)
      values (v_uid, v_vinculo, coalesce(nullif(trim(p->>'titulo'),''),'Combinado'),
              coalesce(p->>'descricao',''), coalesce(p->>'categoria_nome',''),
              nullif(p->>'teto_valor','')::numeric, nullif(p->>'prazo','')::date,
              coalesce(nullif(p->>'status',''),'combinado'))
      returning id into v_id;
    else
      update public.consultor_plano_acao set
        titulo = coalesce(nullif(trim(p->>'titulo'),''), titulo),
        descricao = coalesce(p->>'descricao', descricao),
        categoria_nome = coalesce(p->>'categoria_nome', categoria_nome),
        teto_valor = nullif(p->>'teto_valor','')::numeric,
        prazo = nullif(p->>'prazo','')::date,
        status = coalesce(nullif(p->>'status',''), status)
      where id = v_id and consultor_user_id = v_uid;
      if not found then raise exception 'Combinado não encontrado.'; end if;
    end if;
  elsif p_tipo = 'reuniao' then
    if v_vinculo is null then raise exception 'Escolha a família da reunião.'; end if;
    if v_id is null then
      insert into public.consultor_reunioes
        (consultor_user_id, vinculo_id, quando, pauta, decisoes, proxima_data, status)
      values (v_uid, v_vinculo, (p->>'quando')::timestamptz,
              coalesce(p->>'pauta',''), coalesce(p->>'decisoes',''),
              nullif(p->>'proxima_data','')::date,
              coalesce(nullif(p->>'status',''),'agendada'))
      returning id into v_id;
    else
      update public.consultor_reunioes set
        quando = coalesce(nullif(p->>'quando','')::timestamptz, quando),
        pauta = coalesce(p->>'pauta', pauta),
        decisoes = coalesce(p->>'decisoes', decisoes),
        proxima_data = nullif(p->>'proxima_data','')::date,
        status = coalesce(nullif(p->>'status',''), status)
      where id = v_id and consultor_user_id = v_uid;
      if not found then raise exception 'Reunião não encontrada.'; end if;
    end if;
  elsif p_tipo = 'honorario' then
    if v_vinculo is null then raise exception 'Escolha a família do honorário.'; end if;
    if v_id is null then
      insert into public.consultor_honorarios
        (consultor_user_id, vinculo_id, competencia, valor, vencimento, pago_em)
      values (v_uid, v_vinculo, coalesce(p->>'competencia',''),
              coalesce(nullif(p->>'valor','')::numeric, 0),
              (p->>'vencimento')::date, nullif(p->>'pago_em','')::date)
      returning id into v_id;
    else
      update public.consultor_honorarios set
        competencia = coalesce(p->>'competencia', competencia),
        valor = coalesce(nullif(p->>'valor','')::numeric, valor),
        vencimento = coalesce(nullif(p->>'vencimento','')::date, vencimento),
        pago_em = nullif(p->>'pago_em','')::date
      where id = v_id and consultor_user_id = v_uid;
      if not found then raise exception 'Honorário não encontrado.'; end if;
    end if;
  elsif p_tipo = 'nota' then
    if v_vinculo is null then raise exception 'Escolha a família da orientação.'; end if;
    if v_id is null then
      insert into public.consultor_notas
        (consultor_user_id, vinculo_id, texto, visivel_familia)
      values (v_uid, v_vinculo, coalesce(p->>'texto',''),
              coalesce((p->>'visivel_familia')::boolean, false))
      returning id into v_id;
    else
      update public.consultor_notas set
        texto = coalesce(p->>'texto', texto),
        visivel_familia = coalesce((p->>'visivel_familia')::boolean, visivel_familia)
      where id = v_id and consultor_user_id = v_uid;
      if not found then raise exception 'Orientação não encontrada.'; end if;
    end if;
  else
    raise exception 'Tipo de registro desconhecido.';
  end if;

  perform public.consultor_auditar(v_dono, p_tipo, v_id::text, 'salvar');
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.consultor_excluir_registro(p_tipo text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_apagados int;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_tipo = 'tarefa' then
    delete from public.consultor_tarefas where id = p_id and consultor_user_id = v_uid;
  elsif p_tipo = 'plano' then
    delete from public.consultor_plano_acao where id = p_id and consultor_user_id = v_uid;
  elsif p_tipo = 'reuniao' then
    delete from public.consultor_reunioes where id = p_id and consultor_user_id = v_uid;
  elsif p_tipo = 'honorario' then
    delete from public.consultor_honorarios where id = p_id and consultor_user_id = v_uid;
  elsif p_tipo = 'nota' then
    delete from public.consultor_notas where id = p_id and consultor_user_id = v_uid;
  else
    raise exception 'Tipo de registro desconhecido.';
  end if;
  get diagnostics v_apagados = row_count;
  if v_apagados = 0 then raise exception 'Registro não encontrado.'; end if;
  perform public.consultor_auditar(null, p_tipo, p_id::text, 'excluir');
  return jsonb_build_object('id', p_id, 'excluido', true);
end $$;

revoke execute on function
  public.consultor_pode_ver(uuid), public.consultor_pode_escrever(uuid),
  public.consultor_auditar(uuid, text, text, text, jsonb),
  public.consultor_painel(), public.consultor_criar_convite(text, text),
  public.consultor_aceitar(text, text, text), public.consultor_revogar(uuid),
  public.consultor_meu(), public.consultor_salvar_perfil(jsonb),
  public.consultor_salvar_registro(text, jsonb),
  public.consultor_excluir_registro(text, uuid)
from public, anon;
grant execute on function
  public.consultor_pode_ver(uuid), public.consultor_pode_escrever(uuid),
  public.consultor_painel(), public.consultor_criar_convite(text, text),
  public.consultor_aceitar(text, text, text), public.consultor_revogar(uuid),
  public.consultor_meu(), public.consultor_salvar_perfil(jsonb),
  public.consultor_salvar_registro(text, jsonb),
  public.consultor_excluir_registro(text, uuid)
to authenticated;

-- Politicas adicionais nas 8 tabelas (as atuais ficam intactas).
do $$
declare t text;
begin
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos',
    'orcamentos', 'metas', 'regras_categorizacao', 'itens_patrimoniais'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', 'Consultor ve os dados', t);
    execute format('drop policy if exists %I on public.%I', 'Consultor que pode lancar insere', t);
    execute format('drop policy if exists %I on public.%I', 'Consultor que pode lancar edita', t);
    execute format('drop policy if exists %I on public.%I', 'Consultor que pode lancar exclui', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.consultor_pode_ver(user_id))',
      'Consultor ve os dados', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.consultor_pode_escrever(user_id))',
      'Consultor que pode lancar insere', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.consultor_pode_escrever(user_id)) with check (public.consultor_pode_escrever(user_id))',
      'Consultor que pode lancar edita', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.consultor_pode_escrever(user_id))',
      'Consultor que pode lancar exclui', t);
  end loop;
end $$;

-- Auditoria das escritas do consultor nos dados da familia.
create or replace function public.consultor_auditar_escrita()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_dono uuid; v_id text;
begin
  v_dono := coalesce(new.user_id, old.user_id);
  if auth.uid() is not null and auth.uid() <> v_dono
     and public.consultor_pode_escrever(v_dono) then
    v_id := coalesce(new.id, old.id)::text;
    insert into public.consultor_auditoria
      (consultor_user_id, dono_user_id, entidade, entidade_id, acao)
    values (auth.uid(), v_dono, tg_table_name, v_id, lower(tg_op));
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos',
    'orcamentos', 'metas', 'regras_categorizacao', 'itens_patrimoniais'
  ]
  loop
    execute format('drop trigger if exists consultor_auditoria_trg on public.%I', t);
    execute format(
      'create trigger consultor_auditoria_trg after insert or update or delete on public.%I '
      'for each row execute function public.consultor_auditar_escrita()', t);
  end loop;
end $$;

commit;
