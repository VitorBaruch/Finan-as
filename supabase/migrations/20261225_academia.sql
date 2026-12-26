-- Academia CFO na nuvem: progresso das aulas (modos 'casa' e 'zero') e
-- historico de diagnosticos, para a familia ver o progresso um do outro
-- e o consultor acompanhar (e atribuir aula pelo plano de acao).
--
-- Desenho, seguindo as tabelas novas do consultor (uuid) com acesso
-- direto do cliente como nas tabelas do ponto:
--
-- * academia_progresso: uma linha por pessoa + modo + aula
--   (unique (user_id, modo, aula_slug) -> upsert idempotente no cliente).
--   user_id e QUEM fez a aula; dono_user_id e o dono dos dados da
--   familia (igual a user_id quando a pessoa nao tem familia), e
--   familia_id guarda a familia quando existe. Assim cada membro tem o
--   proprio progresso (membro_nome diz de quem e) sem um apagar o outro.
-- * academia_diagnosticos: historico (uma linha por diagnostico feito,
--   nunca editado), com nota/faixa/motivos/proximo passo.
-- * RLS no padrao existente: dono e membros da familia leem
--   (familia_pode_ver); escreve quem e dono ou membro 'pode_lancar'
--   (familia_pode_escrever) -- membro 'so_ver' so le, como nas 8
--   tabelas. Consultor com vinculo ativo le o progresso da familia
--   atendida (consultor_pode_ver) e so escreve com consentimento
--   'pode_lancar' (consultor_pode_escrever), igual aos dados financeiros.
-- * Escritas do consultor aqui entram em consultor_auditoria (trigger
--   proprio, porque o dono dos dados e dono_user_id, nao user_id).
-- * Realtime: as duas tabelas entram na publicacao supabase_realtime,
--   como as 8 e as do ponto (o Realtime respeita o RLS do assinante).
--
-- Aditiva: nao altera nenhuma tabela existente; as antigas cfo_aulas /
-- cfo_diagnosticos ficam intactas. Rodar depois de
-- 20261225_familia.sql e 20261225_consultor.sql (usa as funcoes
-- familia_pode_* e consultor_pode_*). Idempotente o bastante para rodar
-- de novo (create if not exists / drop policy if exists).

begin;

create table if not exists public.academia_progresso (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dono_user_id uuid not null references auth.users (id) on delete cascade,
  familia_id uuid references public.familias (id) on delete set null,
  modo text not null check (modo in ('casa', 'zero')),
  aula_slug text not null check (char_length(aula_slug) between 1 and 120),
  status text not null default 'em-andamento'
    check (status in ('em-andamento', 'concluida', 'missao-concluida')),
  xp integer not null default 0 check (xp >= 0),
  quiz_pontos integer check (quiz_pontos is null or quiz_pontos >= 0),
  missao_status text check (missao_status is null or char_length(missao_status) <= 60),
  membro_nome text check (membro_nome is null or char_length(membro_nome) <= 80),
  concluida_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, modo, aula_slug)
);
create index if not exists academia_progresso_dono_idx
  on public.academia_progresso (dono_user_id, modo);

create table if not exists public.academia_diagnosticos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dono_user_id uuid not null references auth.users (id) on delete cascade,
  familia_id uuid references public.familias (id) on delete set null,
  nota numeric check (nota is null or (nota >= 0 and nota <= 1000)),
  faixa text not null default '' check (char_length(faixa) <= 60),
  motivos jsonb not null default '[]'::jsonb check (jsonb_typeof(motivos) = 'array'),
  proximo_passo text not null default '' check (char_length(proximo_passo) <= 500),
  criado_em timestamptz not null default now()
);
create index if not exists academia_diagnosticos_dono_idx
  on public.academia_diagnosticos (dono_user_id, criado_em desc);

alter table public.academia_progresso enable row level security;
alter table public.academia_diagnosticos enable row level security;

revoke all on public.academia_progresso, public.academia_diagnosticos from anon;
grant select, insert, update, delete
  on public.academia_progresso, public.academia_diagnosticos to authenticated;

-- Quem pode ler: o autor, o dono, qualquer membro da familia do dono e o
-- consultor com vinculo ativo com essa familia.
-- Quem pode escrever: o autor (se for o dono ou membro que pode lancar)
-- e o consultor com consentimento 'pode_lancar'.
do $$
declare t text;
begin
  foreach t in array array['academia_progresso', 'academia_diagnosticos']
  loop
    execute format('drop policy if exists %I on public.%I', 'Academia: autor, familia e consultor veem', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: autor que pode lancar insere', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: autor que pode lancar edita', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: autor ou dono exclui', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: consultor que pode lancar insere', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: consultor que pode lancar edita', t);
    execute format('drop policy if exists %I on public.%I', 'Academia: consultor que pode lancar exclui', t);

    execute format(
      'create policy %I on public.%I for select to authenticated using ('
      'auth.uid() = user_id or auth.uid() = dono_user_id '
      'or public.familia_pode_ver(dono_user_id) '
      'or public.consultor_pode_ver(dono_user_id))',
      'Academia: autor, familia e consultor veem', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ('
      'auth.uid() = user_id and (dono_user_id = auth.uid() '
      'or public.familia_pode_escrever(dono_user_id)))',
      'Academia: autor que pode lancar insere', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ('
      'auth.uid() = user_id and (dono_user_id = auth.uid() '
      'or public.familia_pode_escrever(dono_user_id))) with check ('
      'auth.uid() = user_id and (dono_user_id = auth.uid() '
      'or public.familia_pode_escrever(dono_user_id)))',
      'Academia: autor que pode lancar edita', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ('
      'auth.uid() = user_id or auth.uid() = dono_user_id)',
      'Academia: autor ou dono exclui', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ('
      'public.consultor_pode_escrever(dono_user_id))',
      'Academia: consultor que pode lancar insere', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ('
      'public.consultor_pode_escrever(dono_user_id)) with check ('
      'public.consultor_pode_escrever(dono_user_id))',
      'Academia: consultor que pode lancar edita', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ('
      'public.consultor_pode_escrever(dono_user_id))',
      'Academia: consultor que pode lancar exclui', t);
  end loop;
end $$;

-- Auditoria das escritas do consultor na Academia da familia atendida
-- (mesmo destino das escritas dele nos dados financeiros).
create or replace function public.academia_auditar_escrita_consultor()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_dono uuid; v_id text;
begin
  v_dono := coalesce(new.dono_user_id, old.dono_user_id);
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
  foreach t in array array['academia_progresso', 'academia_diagnosticos']
  loop
    execute format('drop trigger if exists academia_auditoria_consultor_trg on public.%I', t);
    execute format(
      'create trigger academia_auditoria_consultor_trg after insert or update or delete on public.%I '
      'for each row execute function public.academia_auditar_escrita_consultor()', t);
  end loop;
end $$;

-- Tempo real (o Realtime respeita o RLS de cada assinante).
do $$
declare t text;
begin
  foreach t in array array['academia_progresso', 'academia_diagnosticos']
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
