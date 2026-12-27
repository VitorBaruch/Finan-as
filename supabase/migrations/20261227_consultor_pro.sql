-- Consultor profissional (2026-12-27): perfil/escopo com trava CVM,
-- proposta/contrato com aceite registrado, CRM de interessados,
-- agenda com link de video + confirmacao da familia, preparacao de
-- reuniao salva e recomendacao de investimento (so consultor CVM).
--
-- Mesmo padrao de 20261225_consultor.sql: tabelas consultor_* com RLS
-- ligado e sem grant para anon/authenticated; tudo passa pelas
-- funcoes consultor_pro_* (security definer), que conferem dono do
-- vinculo dos dois lados (consultor e familia). A trava CVM e
-- conferida de novo aqui, nao so na tela.
--
-- Idempotente o bastante para rodar de novo.

begin;

-- 1) Perfil/escopo do consultor (visivel para a familia).
alter table public.consultor_perfis
  add column if not exists tipo_atuacao text not null default 'planejador'
    check (tipo_atuacao in ('educador', 'planejador', 'consultor_cvm', 'assessor')),
  add column if not exists registro_cvm text not null default '',
  add column if not exists escopo text not null default '',
  add column if not exists remuneracao text not null default '',
  add column if not exists conflitos text not null default '';

-- 2) Proposta/contrato por familia, com aceite registrado (data/versao).
create table if not exists public.consultor_propostas (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  escopo text not null default '',
  valor numeric not null check (valor > 0),
  periodicidade text not null default 'mensal'
    check (periodicidade in ('mensal', 'trimestral', 'semestral', 'anual', 'unica')),
  dia_vencimento int not null default 10 check (dia_vencimento between 1 and 28),
  versao int not null default 1,
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviada', 'aceita', 'recusada', 'cancelada')),
  aceito_em timestamptz,
  aceito_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists consultor_propostas_vinculo_idx
  on public.consultor_propostas (vinculo_id, status);

-- Cobranca gerada a partir da proposta aponta para ela (recibo/auditoria).
alter table public.consultor_honorarios
  add column if not exists proposta_id uuid
    references public.consultor_propostas (id) on delete set null;

-- 3) CRM de captacao: interessados antes de virarem familia.
create table if not exists public.consultor_interessados (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  contato text not null default '',
  origem text not null default 'Outro',
  etapa text not null default 'novo'
    check (etapa in ('novo', 'contatado', 'diagnostico', 'proposta', 'cliente', 'perdido')),
  diagnostico_em timestamptz,
  observacao text not null default '',
  vinculo_id uuid references public.consultor_vinculos (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists consultor_interessados_consultor_idx
  on public.consultor_interessados (consultor_user_id, etapa);

-- 4) Agenda: link de video, confirmacao da familia, preparacao salva.
alter table public.consultor_reunioes
  add column if not exists link_video text not null default '',
  add column if not exists confirmacao text not null default 'pendente'
    check (confirmacao in ('pendente', 'confirmada', 'recusada')),
  add column if not exists confirmada_em timestamptz,
  add column if not exists preparacao text not null default '',
  add column if not exists preparacao_em timestamptz;

-- 5) Recomendacao individualizada de investimento (so consultor CVM).
create table if not exists public.consultor_recomendacoes (
  id uuid primary key default gen_random_uuid(),
  consultor_user_id uuid not null references auth.users (id) on delete cascade,
  vinculo_id uuid not null references public.consultor_vinculos (id) on delete cascade,
  texto text not null,
  registro_cvm text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists consultor_recomendacoes_vinculo_idx
  on public.consultor_recomendacoes (vinculo_id, criado_em desc);

alter table public.consultor_propostas enable row level security;
alter table public.consultor_interessados enable row level security;
alter table public.consultor_recomendacoes enable row level security;
revoke all on public.consultor_propostas, public.consultor_interessados,
  public.consultor_recomendacoes from anon, authenticated;

-- Painel pro do consultor (so os registros dele).
create or replace function public.consultor_pro_painel()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  return jsonb_build_object(
    'perfil', coalesce((
      select jsonb_build_object(
        'tipo_atuacao', p.tipo_atuacao, 'registro_cvm', p.registro_cvm,
        'escopo', p.escopo, 'remuneracao', p.remuneracao, 'conflitos', p.conflitos)
      from public.consultor_perfis p where p.user_id = v_uid
    ), jsonb_build_object('tipo_atuacao','planejador','registro_cvm','',
                          'escopo','','remuneracao','','conflitos','')),
    'propostas', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.criado_em desc)
      from public.consultor_propostas p where p.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'interessados', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.atualizado_em desc)
      from public.consultor_interessados i where i.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'recomendacoes', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.criado_em desc)
      from public.consultor_recomendacoes r where r.consultor_user_id = v_uid
    ), '[]'::jsonb),
    'reunioes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'vinculo_id', r.vinculo_id, 'link_video', r.link_video,
        'confirmacao', r.confirmacao, 'confirmada_em', r.confirmada_em,
        'preparacao', r.preparacao, 'preparacao_em', r.preparacao_em)
        order by r.quando)
      from public.consultor_reunioes r where r.consultor_user_id = v_uid
    ), '[]'::jsonb)
  );
end $$;

-- Lado da familia: quem e o consultor (tipo/registro/escopo/remuneracao/
-- conflitos), proposta esperando aceite, reunioes com link/confirmacao
-- e recomendacoes registradas.
create or replace function public.consultor_pro_meu()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  return jsonb_build_object(
    'vinculos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'nome_familia', v.nome_familia,
        'consultor', coalesce((
          select jsonb_build_object(
            'nome_empresa', p.nome_empresa, 'nome_consultor', p.nome_consultor,
            'telefone', p.telefone, 'tipo_atuacao', p.tipo_atuacao,
            'registro_cvm', p.registro_cvm, 'escopo', p.escopo,
            'remuneracao', p.remuneracao, 'conflitos', p.conflitos)
          from public.consultor_perfis p where p.user_id = v.consultor_user_id
        ), '{}'::jsonb)
      ) order by v.criado_em)
      from public.consultor_vinculos v
      where v.dono_user_id = v_uid and v.status = 'ativo'
    ), '[]'::jsonb),
    'propostas', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.criado_em desc)
      from public.consultor_propostas p
      join public.consultor_vinculos v on v.id = p.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo'
        and p.status in ('enviada', 'aceita', 'recusada')
    ), '[]'::jsonb),
    'reunioes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'vinculo_id', r.vinculo_id, 'quando', r.quando,
        'pauta', r.pauta, 'status', r.status, 'link_video', r.link_video,
        'confirmacao', r.confirmacao, 'confirmada_em', r.confirmada_em)
        order by r.quando)
      from public.consultor_reunioes r
      join public.consultor_vinculos v on v.id = r.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo' and r.status <> 'cancelada'
    ), '[]'::jsonb),
    'recomendacoes', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.criado_em desc)
      from public.consultor_recomendacoes r
      join public.consultor_vinculos v on v.id = r.vinculo_id
      where v.dono_user_id = v_uid and v.status = 'ativo'
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.consultor_pro_salvar_perfil(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_tipo text := coalesce(nullif(p->>'tipo_atuacao',''), 'planejador');
  v_registro text := coalesce(trim(p->>'registro_cvm'), '');
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if v_tipo not in ('educador','planejador','consultor_cvm','assessor') then
    raise exception 'Escolha como você atua: educador, planejador, consultor CVM ou assessor.';
  end if;
  if v_tipo = 'consultor_cvm' and length(v_registro) < 3 then
    raise exception 'Consultor CVM precisa informar o número do registro — a família vê esse número.';
  end if;
  if v_tipo <> 'consultor_cvm' then v_registro := ''; end if;
  if coalesce(trim(p->>'escopo'), '') = '' then
    raise exception 'Escreva o escopo: o que você faz (e o que não faz) pela família.';
  end if;
  if coalesce(trim(p->>'remuneracao'), '') = '' then
    raise exception 'Escreva como você é remunerado. A família vê esse texto.';
  end if;
  insert into public.consultor_perfis
    (user_id, tipo_atuacao, registro_cvm, escopo, remuneracao, conflitos, atualizado_em)
  values (v_uid, v_tipo, v_registro, trim(p->>'escopo'), trim(p->>'remuneracao'),
          coalesce(trim(p->>'conflitos'), ''), now())
  on conflict (user_id) do update set
    tipo_atuacao = excluded.tipo_atuacao, registro_cvm = excluded.registro_cvm,
    escopo = excluded.escopo, remuneracao = excluded.remuneracao,
    conflitos = excluded.conflitos, atualizado_em = now();
  perform public.consultor_auditar(null, 'perfil_pro', v_uid::text, 'salvar',
    jsonb_build_object('tipo_atuacao', v_tipo));
  return public.consultor_pro_painel();
end $$;

-- Criar/editar proposta. Mudou escopo/valor/periodicidade de proposta
-- ja aceita: sobe a versao, volta para 'enviada' e limpa o aceite
-- (a familia precisa aceitar a versao nova).
create or replace function public.consultor_pro_salvar_proposta(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p->>'id','')::uuid;
  v_vinculo uuid := nullif(p->>'vinculo_id','')::uuid;
  v_status text := coalesce(nullif(p->>'status',''), 'rascunho');
  v_atual public.consultor_propostas;
  v_mudou boolean;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if v_status not in ('rascunho','enviada','cancelada') then
    raise exception 'Situação da proposta inválida.';
  end if;
  if coalesce(nullif(p->>'valor','')::numeric, 0) <= 0 then
    raise exception 'Informe o valor da proposta, maior que zero.';
  end if;
  if coalesce(trim(p->>'escopo'), '') = '' then
    raise exception 'Escreva o escopo da proposta: o que está incluído.';
  end if;
  if v_vinculo is null or not exists (
    select 1 from public.consultor_vinculos v
    where v.id = v_vinculo and v.consultor_user_id = v_uid
  ) then
    raise exception 'Família não encontrada na sua carteira.';
  end if;

  if v_id is null then
    insert into public.consultor_propostas
      (consultor_user_id, vinculo_id, escopo, valor, periodicidade, dia_vencimento, status)
    values (v_uid, v_vinculo, trim(p->>'escopo'), (p->>'valor')::numeric,
            coalesce(nullif(p->>'periodicidade',''), 'mensal'),
            least(28, greatest(1, coalesce(nullif(p->>'dia_vencimento','')::int, 10))),
            v_status)
    returning id into v_id;
  else
    select * into v_atual from public.consultor_propostas
    where id = v_id and consultor_user_id = v_uid for update;
    if not found then raise exception 'Proposta não encontrada.'; end if;
    v_mudou := v_atual.escopo <> trim(p->>'escopo')
      or v_atual.valor <> (p->>'valor')::numeric
      or v_atual.periodicidade <> coalesce(nullif(p->>'periodicidade',''), v_atual.periodicidade);
    update public.consultor_propostas set
      escopo = trim(p->>'escopo'),
      valor = (p->>'valor')::numeric,
      periodicidade = coalesce(nullif(p->>'periodicidade',''), periodicidade),
      dia_vencimento = least(28, greatest(1,
        coalesce(nullif(p->>'dia_vencimento','')::int, dia_vencimento))),
      versao = case when v_mudou and v_atual.status = 'aceita' then versao + 1 else versao end,
      status = case when v_mudou and v_atual.status = 'aceita' then 'enviada' else v_status end,
      aceito_em = case when v_mudou and v_atual.status = 'aceita' then null else aceito_em end,
      aceito_por = case when v_mudou and v_atual.status = 'aceita' then null else aceito_por end,
      atualizado_em = now()
    where id = v_id;
  end if;
  perform public.consultor_auditar(null, 'proposta', v_id::text, 'salvar',
    jsonb_build_object('status', v_status));
  return jsonb_build_object('id', v_id);
end $$;

-- Familia aceita/recusa a versao que esta vendo (data + versao ficam).
create or replace function public.consultor_pro_responder_proposta(
  p_id uuid, p_versao int, p_resposta text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_proposta public.consultor_propostas;
  v_vinculo public.consultor_vinculos;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_resposta not in ('aceita', 'recusada') then
    raise exception 'Resposta inválida.';
  end if;
  select p.* into v_proposta from public.consultor_propostas p where p.id = p_id for update;
  if not found then raise exception 'Proposta não encontrada.'; end if;
  select v.* into v_vinculo from public.consultor_vinculos v where v.id = v_proposta.vinculo_id;
  if v_vinculo.dono_user_id <> v_uid or v_vinculo.status <> 'ativo' then
    raise exception 'Proposta não encontrada.';
  end if;
  if v_proposta.status <> 'enviada' then
    raise exception 'Essa proposta não está esperando resposta.';
  end if;
  if v_proposta.versao <> p_versao then
    raise exception 'A proposta mudou (versão nova). Leia a versão atual antes de responder.';
  end if;
  update public.consultor_propostas set
    status = p_resposta,
    aceito_em = case when p_resposta = 'aceita' then now() else null end,
    aceito_por = case when p_resposta = 'aceita' then v_uid else null end,
    atualizado_em = now()
  where id = p_id;
  if p_resposta = 'aceita' and v_proposta.periodicidade = 'mensal' then
    update public.consultor_vinculos set honorario_mensal = v_proposta.valor
    where id = v_proposta.vinculo_id;
  end if;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (v_proposta.consultor_user_id, v_uid, 'proposta', p_id::text,
          'resposta_familia', jsonb_build_object('resposta', p_resposta, 'versao', p_versao));
  return jsonb_build_object('id', p_id, 'status', p_resposta);
end $$;

-- Cobranca recorrente MANUAL: um toque gera as proximas competencias
-- nos honorarios existentes, pulando mes que ja tem honorario (nada
-- cobra sozinho, nada duplica).
create or replace function public.consultor_pro_gerar_cobrancas(
  p_proposta_id uuid, p_quantidade int default 3
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_proposta public.consultor_propostas;
  v_passo int;
  v_limite int;
  v_criadas int := 0;
  v_i int;
  v_competencia text;
  v_vencimento date;
  v_base date := date_trunc('month', current_date)::date;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select p.* into v_proposta from public.consultor_propostas p
  where p.id = p_proposta_id and p.consultor_user_id = v_uid;
  if not found then raise exception 'Proposta não encontrada.'; end if;
  if v_proposta.status <> 'aceita' then
    raise exception 'Só gero cobrança de proposta aceita pela família.';
  end if;
  v_passo := case v_proposta.periodicidade
    when 'mensal' then 1 when 'trimestral' then 3
    when 'semestral' then 6 when 'anual' then 12 else 0 end;
  v_limite := case when v_proposta.periodicidade = 'unica' then 1
    else least(12, greatest(1, coalesce(p_quantidade, 3))) end;

  for v_i in 0..35 loop
    exit when v_criadas >= v_limite;
    v_vencimento := (v_base + (v_i * greatest(1, v_passo)) * interval '1 month')::date
      + (v_proposta.dia_vencimento - 1);
    v_competencia := to_char(v_vencimento, 'YYYY-MM');
    if v_i = 0 and v_vencimento < current_date then continue; end if;
    if exists (
      select 1 from public.consultor_honorarios h
      where h.vinculo_id = v_proposta.vinculo_id and h.competencia = v_competencia
    ) then
      if v_proposta.periodicidade = 'unica' then exit; end if;
      continue;
    end if;
    insert into public.consultor_honorarios
      (consultor_user_id, vinculo_id, competencia, valor, vencimento, proposta_id)
    values (v_uid, v_proposta.vinculo_id, v_competencia, v_proposta.valor,
            v_vencimento, v_proposta.id);
    v_criadas := v_criadas + 1;
    if v_proposta.periodicidade = 'unica' then exit; end if;
  end loop;
  perform public.consultor_auditar(null, 'proposta', p_proposta_id::text,
    'gerar_cobrancas', jsonb_build_object('criadas', v_criadas));
  return jsonb_build_object('criadas', v_criadas);
end $$;

create or replace function public.consultor_pro_salvar_interessado(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p->>'id','')::uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if coalesce(trim(p->>'nome'), '') = '' then
    raise exception 'Informe o nome da pessoa ou família interessada.';
  end if;
  if v_id is null then
    insert into public.consultor_interessados
      (consultor_user_id, nome, contato, origem, etapa, diagnostico_em, observacao)
    values (v_uid, trim(p->>'nome'), coalesce(trim(p->>'contato'), ''),
            coalesce(nullif(trim(p->>'origem'), ''), 'Outro'),
            coalesce(nullif(p->>'etapa',''), 'novo'),
            nullif(p->>'diagnostico_em','')::timestamptz,
            coalesce(p->>'observacao', ''))
    returning id into v_id;
  else
    update public.consultor_interessados set
      nome = trim(p->>'nome'),
      contato = coalesce(trim(p->>'contato'), contato),
      origem = coalesce(nullif(trim(p->>'origem'), ''), origem),
      etapa = coalesce(nullif(p->>'etapa',''), etapa),
      diagnostico_em = nullif(p->>'diagnostico_em','')::timestamptz,
      observacao = coalesce(p->>'observacao', observacao),
      atualizado_em = now()
    where id = v_id and consultor_user_id = v_uid;
    if not found then raise exception 'Interessado não encontrado.'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Converter interessado em convite: mesmo fluxo de convite existente
-- (codigo de 7 dias, uso unico, familia aceita e escolhe o acesso).
create or replace function public.consultor_pro_converter_interessado(
  p_id uuid, p_codigo text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_interessado public.consultor_interessados;
  v_vinculo uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if length(upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'))) < 8 then
    raise exception 'Código de convite inválido. Gere um novo.';
  end if;
  select i.* into v_interessado from public.consultor_interessados i
  where i.id = p_id and i.consultor_user_id = v_uid for update;
  if not found then raise exception 'Interessado não encontrado.'; end if;
  if v_interessado.etapa = 'perdido' then
    raise exception 'Esse interessado está marcado como perdido. Reabra a etapa antes de convidar.';
  end if;
  insert into public.consultor_vinculos
    (consultor_user_id, nome_familia, status, codigo_hash, expira_em)
  values (v_uid, v_interessado.nome, 'convidado',
          public.familia_hash_codigo(p_codigo), now() + interval '7 days')
  returning id into v_vinculo;
  update public.consultor_interessados set
    vinculo_id = v_vinculo,
    etapa = case when etapa = 'cliente' then etapa else 'proposta' end,
    atualizado_em = now()
  where id = p_id;
  perform public.consultor_auditar(null, 'interessado', p_id::text, 'convite_criado',
    jsonb_build_object('vinculo_id', v_vinculo));
  return jsonb_build_object('id', p_id, 'vinculo_id', v_vinculo);
end $$;

-- Agendar/editar reuniao com link de video. Mudou o horario: a
-- confirmacao da familia volta para pendente.
create or replace function public.consultor_pro_salvar_reuniao(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p->>'id','')::uuid;
  v_vinculo uuid := nullif(p->>'vinculo_id','')::uuid;
  v_link text := coalesce(trim(p->>'link_video'), '');
  v_atual public.consultor_reunioes;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if v_link <> '' and v_link !~ '^https://[^[:space:]]+\.[^[:space:]]+$' then
    raise exception 'O link de vídeo precisa começar com https:// (cole o link da chamada).';
  end if;
  if v_vinculo is null or not exists (
    select 1 from public.consultor_vinculos v
    where v.id = v_vinculo and v.consultor_user_id = v_uid
  ) then
    raise exception 'Família não encontrada na sua carteira.';
  end if;
  if v_id is null then
    insert into public.consultor_reunioes
      (consultor_user_id, vinculo_id, quando, pauta, decisoes, proxima_data, status, link_video)
    values (v_uid, v_vinculo, (p->>'quando')::timestamptz,
            coalesce(p->>'pauta',''), coalesce(p->>'decisoes',''),
            nullif(p->>'proxima_data','')::date,
            coalesce(nullif(p->>'status',''), 'agendada'), v_link)
    returning id into v_id;
  else
    select * into v_atual from public.consultor_reunioes
    where id = v_id and consultor_user_id = v_uid for update;
    if not found then raise exception 'Reunião não encontrada.'; end if;
    update public.consultor_reunioes set
      quando = coalesce(nullif(p->>'quando','')::timestamptz, quando),
      pauta = coalesce(p->>'pauta', pauta),
      decisoes = coalesce(p->>'decisoes', decisoes),
      proxima_data = nullif(p->>'proxima_data','')::date,
      status = coalesce(nullif(p->>'status',''), status),
      link_video = v_link,
      confirmacao = case
        when nullif(p->>'quando','')::timestamptz is distinct from v_atual.quando
        then 'pendente' else confirmacao end,
      confirmada_em = case
        when nullif(p->>'quando','')::timestamptz is distinct from v_atual.quando
        then null else confirmada_em end
    where id = v_id;
  end if;
  perform public.consultor_auditar(null, 'reuniao', v_id::text, 'salvar_pro');
  return jsonb_build_object('id', v_id);
end $$;

-- Familia confirma (ou diz que nao pode) a reuniao.
create or replace function public.consultor_pro_confirmar_reuniao(
  p_id uuid, p_resposta text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_reuniao public.consultor_reunioes;
  v_vinculo public.consultor_vinculos;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_resposta not in ('confirmada', 'recusada') then
    raise exception 'Resposta inválida.';
  end if;
  select r.* into v_reuniao from public.consultor_reunioes r where r.id = p_id for update;
  if not found then raise exception 'Reunião não encontrada.'; end if;
  select v.* into v_vinculo from public.consultor_vinculos v where v.id = v_reuniao.vinculo_id;
  if v_vinculo.dono_user_id <> v_uid or v_vinculo.status <> 'ativo' then
    raise exception 'Reunião não encontrada.';
  end if;
  if v_reuniao.status <> 'agendada' then
    raise exception 'Essa reunião não está mais agendada.';
  end if;
  update public.consultor_reunioes set
    confirmacao = p_resposta, confirmada_em = now()
  where id = p_id;
  insert into public.consultor_auditoria
    (consultor_user_id, dono_user_id, entidade, entidade_id, acao, detalhe)
  values (v_reuniao.consultor_user_id, v_uid, 'reuniao', p_id::text,
          'confirmacao_familia', jsonb_build_object('resposta', p_resposta));
  return jsonb_build_object('id', p_id, 'confirmacao', p_resposta);
end $$;

-- Preparacao revisada pelo consultor fica salva na reuniao (e a pauta
-- editada pode ir junto).
create or replace function public.consultor_pro_salvar_preparacao(
  p_reuniao_id uuid, p_preparacao text, p_pauta text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  update public.consultor_reunioes set
    preparacao = coalesce(p_preparacao, ''),
    preparacao_em = now(),
    pauta = coalesce(p_pauta, pauta)
  where id = p_reuniao_id and consultor_user_id = v_uid;
  if not found then raise exception 'Reunião não encontrada.'; end if;
  perform public.consultor_auditar(null, 'reuniao', p_reuniao_id::text, 'preparacao');
  return jsonb_build_object('id', p_reuniao_id);
end $$;

-- Recomendacao individualizada: trava CVM conferida no banco.
create or replace function public.consultor_pro_salvar_recomendacao(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_vinculo uuid := nullif(p->>'vinculo_id','')::uuid;
  v_perfil public.consultor_perfis;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select * into v_perfil from public.consultor_perfis where user_id = v_uid;
  if not found or v_perfil.tipo_atuacao <> 'consultor_cvm'
     or length(trim(v_perfil.registro_cvm)) < 3 then
    raise exception 'Recomendação individualizada de investimento é só para consultor de valores mobiliários registrado na CVM, com o registro informado no perfil.';
  end if;
  if coalesce(trim(p->>'texto'), '') = '' then
    raise exception 'Escreva a recomendação.';
  end if;
  if v_vinculo is null or not exists (
    select 1 from public.consultor_vinculos v
    where v.id = v_vinculo and v.consultor_user_id = v_uid and v.status = 'ativo'
  ) then
    raise exception 'Família não encontrada na sua carteira.';
  end if;
  insert into public.consultor_recomendacoes
    (consultor_user_id, vinculo_id, texto, registro_cvm)
  values (v_uid, v_vinculo, trim(p->>'texto'), v_perfil.registro_cvm)
  returning id into v_id;
  perform public.consultor_auditar(null, 'recomendacao', v_id::text, 'salvar',
    jsonb_build_object('registro_cvm', v_perfil.registro_cvm));
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.consultor_pro_excluir(p_tipo text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_apagados int;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_tipo = 'interessado' then
    delete from public.consultor_interessados
    where id = p_id and consultor_user_id = v_uid;
  elsif p_tipo = 'proposta' then
    delete from public.consultor_propostas
    where id = p_id and consultor_user_id = v_uid and status <> 'aceita';
    get diagnostics v_apagados = row_count;
    if v_apagados = 0 then
      raise exception 'Proposta aceita não se exclui: cancele ou envie uma versão nova.';
    end if;
    perform public.consultor_auditar(null, p_tipo, p_id::text, 'excluir');
    return jsonb_build_object('id', p_id, 'excluido', true);
  elsif p_tipo = 'recomendacao' then
    delete from public.consultor_recomendacoes
    where id = p_id and consultor_user_id = v_uid;
  else
    raise exception 'Tipo de registro desconhecido.';
  end if;
  get diagnostics v_apagados = row_count;
  if v_apagados = 0 then raise exception 'Registro não encontrado.'; end if;
  perform public.consultor_auditar(null, p_tipo, p_id::text, 'excluir');
  return jsonb_build_object('id', p_id, 'excluido', true);
end $$;

revoke execute on function
  public.consultor_pro_painel(), public.consultor_pro_meu(),
  public.consultor_pro_salvar_perfil(jsonb),
  public.consultor_pro_salvar_proposta(jsonb),
  public.consultor_pro_responder_proposta(uuid, int, text),
  public.consultor_pro_gerar_cobrancas(uuid, int),
  public.consultor_pro_salvar_interessado(jsonb),
  public.consultor_pro_converter_interessado(uuid, text),
  public.consultor_pro_salvar_reuniao(jsonb),
  public.consultor_pro_confirmar_reuniao(uuid, text),
  public.consultor_pro_salvar_preparacao(uuid, text, text),
  public.consultor_pro_salvar_recomendacao(jsonb),
  public.consultor_pro_excluir(text, uuid)
from public, anon;
grant execute on function
  public.consultor_pro_painel(), public.consultor_pro_meu(),
  public.consultor_pro_salvar_perfil(jsonb),
  public.consultor_pro_salvar_proposta(jsonb),
  public.consultor_pro_responder_proposta(uuid, int, text),
  public.consultor_pro_gerar_cobrancas(uuid, int),
  public.consultor_pro_salvar_interessado(jsonb),
  public.consultor_pro_converter_interessado(uuid, text),
  public.consultor_pro_salvar_reuniao(jsonb),
  public.consultor_pro_confirmar_reuniao(uuid, text),
  public.consultor_pro_salvar_preparacao(uuid, text, text),
  public.consultor_pro_salvar_recomendacao(jsonb),
  public.consultor_pro_excluir(text, uuid)
to authenticated;

commit;
