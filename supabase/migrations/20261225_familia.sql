-- Familia: esposa/mae/filho (ou qualquer pessoa) com login proprio vendo e
-- lancando nos MESMOS dados. Desenho minimo e seguro:
--
-- * Os dados continuam nas 8 tabelas com user_id = dono da familia.
--   Membro aceito ganha acesso por politicas RLS ADICIONAIS (as atuais
--   auth.uid() = user_id nao sao removidas nem alteradas). Quem nao tem
--   familia funciona exatamente como antes.
-- * Acesso por membro: 'dono' (administra convites/membros),
--   'pode_lancar' (ve e escreve) ou 'so_ver' (so le; o RLS barra a
--   escrita, nao e so a tela).
-- * Convite por codigo curto gerado no app (sem depender de e-mail):
--   no banco fica so o SHA-256 do codigo, validade de 7 dias, uso unico.
-- * Uma familia por pessoa (unique em familia_membros.user_id): simples
--   de entender e evita vazamento entre familias.
-- * As tabelas novas nao sao acessiveis direto pelo cliente (RLS ligado,
--   sem politica e sem grant); tudo passa pelas funcoes familia_* abaixo
--   (security definer, search_path fixo, execute so para authenticated).
-- * Realtime: as 8 tabelas entram na publicacao supabase_realtime. O
--   Realtime confere o RLS de cada assinante, entao membro so recebe o
--   que poderia ler; a PK (user_id, id) faz o DELETE carregar o user_id
--   para o filtro do cliente.
--
-- Rodar depois de 20261225_pk_user_id_id.sql. Idempotente o bastante para
-- rodar de novo sem quebrar (create if not exists / drop policy if exists).

begin;

create table if not exists public.familias (
  id uuid primary key default gen_random_uuid(),
  dono_user_id uuid not null unique references auth.users (id) on delete cascade,
  criada_em timestamptz not null default now()
);

create table if not exists public.familia_membros (
  familia_id uuid not null references public.familias (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  nome text not null default '',
  relacao text not null default '',
  acesso text not null check (acesso in ('dono', 'pode_lancar', 'so_ver')),
  entrou_em timestamptz not null default now(),
  primary key (familia_id, user_id)
);

create table if not exists public.familia_convites (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references public.familias (id) on delete cascade,
  codigo_hash text not null unique,
  nome_convidado text not null default '',
  relacao text not null default '',
  acesso text not null check (acesso in ('pode_lancar', 'so_ver')),
  criado_por uuid not null references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz,
  usado_por uuid references auth.users (id) on delete set null
);

alter table public.familias enable row level security;
alter table public.familia_membros enable row level security;
alter table public.familia_convites enable row level security;
revoke all on public.familias, public.familia_membros, public.familia_convites
  from anon, authenticated;

-- Hash do codigo normalizado (maiusculas, so letras/numeros): o codigo em
-- claro nunca fica gravado.
create or replace function public.familia_hash_codigo(p_codigo text)
returns text
language sql
immutable
set search_path = public
as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;

-- Quem chama e membro da familia cujo dono e p_dono? (o dono tambem e
-- membro, com acesso 'dono'). Usadas nas politicas das 8 tabelas.
create or replace function public.familia_pode_ver(p_dono uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.familias f
    join public.familia_membros m on m.familia_id = f.id
    where f.dono_user_id = p_dono
      and m.user_id = auth.uid()
  )
$$;

create or replace function public.familia_pode_escrever(p_dono uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.familias f
    join public.familia_membros m on m.familia_id = f.id
    where f.dono_user_id = p_dono
      and m.user_id = auth.uid()
      and m.acesso in ('dono', 'pode_lancar')
  )
$$;

-- Minha familia (ou null). Membros veem a lista; o convite ativo so o dono ve.
create or replace function public.familia_minha()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_familia public.familias;
  v_meu public.familia_membros;
  v_resultado jsonb;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if not found then
    return null;
  end if;
  select f.* into v_familia from public.familias f where f.id = v_meu.familia_id;
  select jsonb_build_object(
    'familia_id', v_familia.id,
    'dono_user_id', v_familia.dono_user_id,
    'meu_acesso', v_meu.acesso,
    'sou_dono', v_meu.acesso = 'dono',
    'membros', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'nome', m.nome,
        'relacao', m.relacao,
        'acesso', m.acesso,
        'eh_voce', m.user_id = v_uid,
        'entrou_em', m.entrou_em
      ) order by case m.acesso when 'dono' then 0 when 'pode_lancar' then 1 else 2 end, m.entrou_em)
      from public.familia_membros m
      where m.familia_id = v_familia.id
    ), '[]'::jsonb),
    'convite_ativo', case when v_meu.acesso = 'dono' then (
      select jsonb_build_object(
        'nome_convidado', c.nome_convidado,
        'relacao', c.relacao,
        'acesso', c.acesso,
        'expira_em', c.expira_em
      )
      from public.familia_convites c
      where c.familia_id = v_familia.id and c.usado_em is null and c.expira_em > now()
      order by c.criado_em desc
      limit 1
    ) else null end
  ) into v_resultado;
  return v_resultado;
end;
$$;

-- Dono gera convite (cria a familia na primeira vez). Um convite ativo por
-- vez: gerar outro cancela o anterior nao usado.
create or replace function public.familia_criar_convite(
  p_codigo text,
  p_acesso text,
  p_nome_convidado text default '',
  p_relacao text default '',
  p_nome_dono text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
  v_familia_id uuid;
  v_expira timestamptz := now() + interval '7 days';
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  if p_acesso not in ('pode_lancar', 'so_ver') then
    raise exception 'Escolha se a pessoa pode lançar ou só ver.';
  end if;
  if length(upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))) < 8 then
    raise exception 'Código de convite inválido. Gere um novo.';
  end if;

  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if found and v_meu.acesso <> 'dono' then
    raise exception 'Você já faz parte de uma família. Só quem criou a família pode convidar.';
  end if;
  if found then
    v_familia_id := v_meu.familia_id;
    if coalesce(trim(p_nome_dono), '') <> '' then
      update public.familia_membros set nome = trim(p_nome_dono) where user_id = v_uid;
    end if;
  else
    insert into public.familias (dono_user_id) values (v_uid) returning id into v_familia_id;
    insert into public.familia_membros (familia_id, user_id, nome, relacao, acesso)
    values (v_familia_id, v_uid, coalesce(trim(p_nome_dono), ''), '', 'dono');
  end if;

  delete from public.familia_convites
  where familia_id = v_familia_id and usado_em is null;

  insert into public.familia_convites
    (familia_id, codigo_hash, nome_convidado, relacao, acesso, criado_por, expira_em)
  values
    (v_familia_id, public.familia_hash_codigo(p_codigo),
     coalesce(trim(p_nome_convidado), ''), coalesce(trim(p_relacao), ''),
     p_acesso, v_uid, v_expira);

  return jsonb_build_object('familia_id', v_familia_id, 'expira_em', v_expira);
end;
$$;

-- Convidado entra com o codigo (uso unico, com validade).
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
  if not found or v_convite.usado_em is not null or v_convite.expira_em <= now() then
    raise exception 'Esse código não vale mais. Peça um código novo para quem te convidou.';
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

-- Dono muda acesso/nome/relacao de um membro; membro muda o proprio
-- nome/relacao. O acesso do dono nao muda.
create or replace function public.familia_atualizar_membro(
  p_user_id uuid,
  p_acesso text default null,
  p_nome text default null,
  p_relacao text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
  v_alvo public.familia_membros;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if not found then
    raise exception 'Você não faz parte de uma família.';
  end if;
  select m.* into v_alvo from public.familia_membros m where m.user_id = p_user_id;
  if not found or v_alvo.familia_id <> v_meu.familia_id then
    raise exception 'Essa pessoa não está na sua família.';
  end if;
  if v_meu.acesso <> 'dono' and p_user_id <> v_uid then
    raise exception 'Só quem criou a família pode mudar os membros.';
  end if;
  if p_acesso is not null then
    if v_meu.acesso <> 'dono' then
      raise exception 'Só quem criou a família pode mudar o acesso.';
    end if;
    if v_alvo.acesso = 'dono' or p_acesso not in ('pode_lancar', 'so_ver') then
      raise exception 'Esse acesso não pode ser mudado assim.';
    end if;
  end if;
  update public.familia_membros
  set acesso = coalesce(p_acesso, acesso),
      nome = coalesce(nullif(trim(p_nome), ''), nome),
      relacao = coalesce(p_relacao, relacao)
  where user_id = p_user_id;
  return public.familia_minha();
end;
$$;

-- Dono remove um membro; membro sai por conta propria. O dono nao sai
-- (apagar a familia inteira fica fora desta frente).
create or replace function public.familia_remover_membro(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
  v_alvo public.familia_membros;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if not found then
    raise exception 'Você não faz parte de uma família.';
  end if;
  select m.* into v_alvo from public.familia_membros m where m.user_id = p_user_id;
  if not found or v_alvo.familia_id <> v_meu.familia_id then
    raise exception 'Essa pessoa não está na sua família.';
  end if;
  if v_alvo.acesso = 'dono' then
    raise exception 'Quem criou a família não pode ser removido.';
  end if;
  if v_meu.acesso <> 'dono' and p_user_id <> v_uid then
    raise exception 'Só quem criou a família pode remover membros.';
  end if;
  delete from public.familia_membros where user_id = p_user_id;
  if p_user_id = v_uid then
    return null;
  end if;
  return public.familia_minha();
end;
$$;

create or replace function public.familia_cancelar_convite()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if not found or v_meu.acesso <> 'dono' then
    raise exception 'Só quem criou a família pode cancelar o convite.';
  end if;
  delete from public.familia_convites
  where familia_id = v_meu.familia_id and usado_em is null;
  return public.familia_minha();
end;
$$;

revoke execute on function
  public.familia_hash_codigo(text),
  public.familia_pode_ver(uuid),
  public.familia_pode_escrever(uuid),
  public.familia_minha(),
  public.familia_criar_convite(text, text, text, text, text),
  public.familia_entrar(text, text),
  public.familia_atualizar_membro(uuid, text, text, text),
  public.familia_remover_membro(uuid),
  public.familia_cancelar_convite()
from public, anon;
grant execute on function
  public.familia_pode_ver(uuid),
  public.familia_pode_escrever(uuid),
  public.familia_minha(),
  public.familia_criar_convite(text, text, text, text, text),
  public.familia_entrar(text, text),
  public.familia_atualizar_membro(uuid, text, text, text),
  public.familia_remover_membro(uuid),
  public.familia_cancelar_convite()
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
    execute format('drop policy if exists %I on public.%I', 'Familia ve os dados', t);
    execute format('drop policy if exists %I on public.%I', 'Familia que pode lancar insere', t);
    execute format('drop policy if exists %I on public.%I', 'Familia que pode lancar edita', t);
    execute format('drop policy if exists %I on public.%I', 'Familia que pode lancar exclui', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.familia_pode_ver(user_id))',
      'Familia ve os dados', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.familia_pode_escrever(user_id))',
      'Familia que pode lancar insere', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.familia_pode_escrever(user_id)) with check (public.familia_pode_escrever(user_id))',
      'Familia que pode lancar edita', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.familia_pode_escrever(user_id))',
      'Familia que pode lancar exclui', t);
  end loop;
end $$;

-- Tempo real nas 8 tabelas (o Realtime respeita o RLS de cada assinante).
do $$
declare t text;
begin
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos',
    'orcamentos', 'metas', 'regras_categorizacao', 'itens_patrimoniais'
  ]
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;
