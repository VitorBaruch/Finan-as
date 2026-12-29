-- MCP: aprovação de escrita dentro do app + escopo OAuth por concessão.
-- NÃO aplicar sem backup e aprovação (pacote aguardando publicação).
--
-- 1) mcp_pedidos_escrita: toda escrita via IA (chave pessoal ou OAuth)
--    nasce como pedido pendente; a pessoa aprova/recusa em
--    Configurações → Conectar IA; só então a IA executa, uma única vez,
--    com os mesmos argumentos (hash) e dentro da validade (~10 min).
--    confirmar=true sozinho não executa mais nada.
-- 2) mcp_concessoes_oauth: preferência de escopo da pessoa por cliente
--    OAuth (os escopos do Supabase Auth são só openid/email). Padrão
--    só leitura; escrita é opt-in na tela de consentimento. Sem registro
--    (concessão antiga) o MCP trata como só leitura até reconectar —
--    fail-safe que não trava a leitura do Gemini/Claude já conectado.
--
-- Cliente nunca escreve direto nas tabelas: leitura pela RLS do próprio
-- usuário e decisões só pelas RPCs security definer abaixo. A Edge
-- Function usa service role para criar/reivindicar pedidos e ler a
-- concessão. excluir_minha_conta já apaga tabelas com user_id; as FKs
-- em cascata cobrem dono_user_id.
begin;

create table if not exists public.mcp_pedidos_escrita (
  id uuid primary key default gen_random_uuid(),
  -- Quem pediu (dono da chave/concessão) e quem aprova no app.
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Dono dos dados da família onde a escrita aconteceria.
  dono_user_id uuid not null references auth.users(id) on delete cascade,
  chave_id uuid references public.mcp_chaves(id) on delete set null,
  origem text not null check (origem in ('oauth', 'chave')),
  client_id text check (client_id is null or char_length(client_id) between 1 and 200),
  ferramenta text not null check (ferramenta in ('lancar_texto', 'marcar_pago', 'editar_lancamento', 'bater_ponto')),
  -- Argumentos mínimos já resolvidos (sem confirmar/pedido_id) e a prévia
  -- exata mostrada para aprovação. Conteúdo financeiro mínimo, com
  -- validade curta; a Edge apaga pedidos encerrados com mais de 30 dias.
  argumentos jsonb not null check (jsonb_typeof(argumentos) = 'object' and pg_column_size(argumentos) <= 8192),
  previa jsonb not null check (jsonb_typeof(previa) = 'object' and pg_column_size(previa) <= 16384),
  hash_argumentos text not null check (hash_argumentos ~ '^[0-9a-f]{64}$'),
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'recusado', 'executando', 'executado', 'expirado', 'erro')),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default (now() + interval '10 minutes'),
  decidido_em timestamptz,
  executado_em timestamptz,
  erro_codigo text check (erro_codigo is null or char_length(erro_codigo) <= 80),
  check (expira_em > criado_em)
  -- Sem check origem×chave_id: apagar a chave zera chave_id (FK) e o
  -- pedido pendente precisa sobreviver para expirar/recusar no app.
);
create index if not exists mcp_pedidos_user_status_idx
  on public.mcp_pedidos_escrita(user_id, status, expira_em);
create index if not exists mcp_pedidos_user_criado_idx
  on public.mcp_pedidos_escrita(user_id, criado_em desc);

create table if not exists public.mcp_concessoes_oauth (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 200),
  -- Nome/host são autodeclarados pelo cliente no registro dinâmico:
  -- servem para a pessoa reconhecer, nunca como prova de identidade.
  nome_declarado text check (nome_declarado is null or char_length(nome_declarado) <= 120),
  host_declarado text check (host_declarado is null or char_length(host_declarado) <= 253),
  escopos text[] not null default array['leitura']
    check (escopos <@ array['leitura', 'escrita_confirmada'] and 'leitura' = any (escopos)),
  revogada_em timestamptz,
  ultimo_uso_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  unique (user_id, client_id)
);
create index if not exists mcp_concessoes_user_idx
  on public.mcp_concessoes_oauth(user_id, criada_em desc);

alter table public.mcp_pedidos_escrita enable row level security;
alter table public.mcp_concessoes_oauth enable row level security;

-- Só o solicitante vê os próprios pedidos/concessões. Sem insert/update/
-- delete pelo cliente: criar é da Edge (service role), decidir é RPC.
drop policy if exists mcp_pedidos_dono_select on public.mcp_pedidos_escrita;
create policy mcp_pedidos_dono_select on public.mcp_pedidos_escrita
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists mcp_concessoes_dono_select on public.mcp_concessoes_oauth;
create policy mcp_concessoes_dono_select on public.mcp_concessoes_oauth
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.mcp_pedidos_escrita, public.mcp_concessoes_oauth from anon, authenticated;
grant select on public.mcp_pedidos_escrita, public.mcp_concessoes_oauth to authenticated;

-- Aprovar: só o solicitante, só pendente e dentro da validade.
-- Devolve o status resultante ('aprovado', 'expirado', ou o atual).
create or replace function public.mcp_aprovar_pedido(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status text;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  update public.mcp_pedidos_escrita
     set status = 'aprovado', decidido_em = now()
   where id = p_id and user_id = v_uid and status = 'pendente' and expira_em > now()
  returning status into v_status;
  if v_status is not null then return v_status; end if;
  select status into v_status from public.mcp_pedidos_escrita
   where id = p_id and user_id = v_uid;
  if v_status is null then raise exception 'Pedido não encontrado.'; end if;
  if v_status = 'pendente' then
    update public.mcp_pedidos_escrita
       set status = 'expirado', decidido_em = now()
     where id = p_id and user_id = v_uid and status = 'pendente';
    return 'expirado';
  end if;
  return v_status;
end $$;

-- Recusar: pendente ou aprovado (antes de executar) vira recusado.
-- Executando/executado não volta — a IA já consumiu o pedido.
create or replace function public.mcp_recusar_pedido(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status text;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  update public.mcp_pedidos_escrita
     set status = 'recusado', decidido_em = now()
   where id = p_id and user_id = v_uid and status in ('pendente', 'aprovado')
  returning status into v_status;
  if v_status is not null then return v_status; end if;
  select status into v_status from public.mcp_pedidos_escrita
   where id = p_id and user_id = v_uid;
  if v_status is null then raise exception 'Pedido não encontrado.'; end if;
  return v_status;
end $$;

-- Registra/atualiza a preferência de escopo ao aprovar na tela de
-- consentimento. Reconectar depois de revogar limpa a revogação local
-- (a concessão do Auth também é refeita nesse fluxo).
create or replace function public.mcp_registrar_concessao_oauth(
  p_client_id text, p_nome_declarado text, p_host_declarado text, p_escrita boolean
) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_client_id is null or char_length(trim(p_client_id)) not between 1 and 200 then
    raise exception 'Cliente OAuth inválido.';
  end if;
  insert into public.mcp_concessoes_oauth
    (user_id, client_id, nome_declarado, host_declarado, escopos)
  values (
    v_uid, trim(p_client_id),
    nullif(left(trim(coalesce(p_nome_declarado, '')), 120), ''),
    nullif(left(trim(coalesce(p_host_declarado, '')), 253), ''),
    case when p_escrita then array['leitura', 'escrita_confirmada'] else array['leitura'] end
  )
  on conflict (user_id, client_id) do update set
    nome_declarado = coalesce(excluded.nome_declarado, mcp_concessoes_oauth.nome_declarado),
    host_declarado = coalesce(excluded.host_declarado, mcp_concessoes_oauth.host_declarado),
    escopos = excluded.escopos,
    revogada_em = null,
    atualizada_em = now();
end $$;

-- Troca só leitura ↔ leitura+escrita de uma concessão ativa (tela
-- Conectar IA). Não ressuscita concessão revogada: reconectar é pela
-- tela de consentimento, com aprovação nova no Auth.
create or replace function public.mcp_definir_escopo_oauth(p_client_id text, p_escrita boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_revogada timestamptz;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_client_id is null or char_length(trim(p_client_id)) not between 1 and 200 then
    raise exception 'Cliente OAuth inválido.';
  end if;
  select revogada_em into v_revogada from public.mcp_concessoes_oauth
   where user_id = v_uid and client_id = trim(p_client_id);
  if found and v_revogada is not null then
    raise exception 'Esta conexão foi revogada. Reconecte pela IA para aprovar de novo.';
  end if;
  insert into public.mcp_concessoes_oauth (user_id, client_id, escopos)
  values (v_uid, trim(p_client_id),
    case when p_escrita then array['leitura', 'escrita_confirmada'] else array['leitura'] end)
  on conflict (user_id, client_id) do update set
    escopos = excluded.escopos, atualizada_em = now();
end $$;

-- Marca a revogação local (o MCP nega na hora, mesmo se a revogação no
-- Auth falhar). Sem registro prévio (concessão legada), cria a lápide.
create or replace function public.mcp_revogar_concessao_oauth(p_client_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_client_id is null or char_length(trim(p_client_id)) not between 1 and 200 then
    raise exception 'Cliente OAuth inválido.';
  end if;
  insert into public.mcp_concessoes_oauth (user_id, client_id, escopos, revogada_em)
  values (v_uid, trim(p_client_id), array['leitura'], now())
  on conflict (user_id, client_id) do update set
    revogada_em = coalesce(mcp_concessoes_oauth.revogada_em, now()),
    escopos = array['leitura'],
    atualizada_em = now();
end $$;

revoke all on function public.mcp_aprovar_pedido(uuid) from public, anon;
revoke all on function public.mcp_recusar_pedido(uuid) from public, anon;
revoke all on function public.mcp_registrar_concessao_oauth(text, text, text, boolean) from public, anon;
revoke all on function public.mcp_definir_escopo_oauth(text, boolean) from public, anon;
revoke all on function public.mcp_revogar_concessao_oauth(text) from public, anon;
grant execute on function public.mcp_aprovar_pedido(uuid) to authenticated;
grant execute on function public.mcp_recusar_pedido(uuid) to authenticated;
grant execute on function public.mcp_registrar_concessao_oauth(text, text, text, boolean) to authenticated;
grant execute on function public.mcp_definir_escopo_oauth(text, boolean) to authenticated;
grant execute on function public.mcp_revogar_concessao_oauth(text) to authenticated;

commit;
