-- Transferencia de propriedade da familia + retencao de auditoria/logs
-- (2026-12-29). NAO aplicar sem backup e aprovacao do dono; nada aqui
-- agenda cron nem apaga nada ao ser aplicado (a limpeza e uma funcao
-- service_role com dry-run, chamada manualmente ate o dono decidir).
--
-- TRANSFERENCIA — desenho e por que assim:
-- * Os dados da familia moram no user_id de quem criou (PK (user_id,id),
--   FKs compostas, RLS familia_pode_ver/escrever(user_id), sync baixa
--   eq user_id = dono). Transferir de verdade = mover esse espaco para
--   o novo dono, na mesma transacao, preservando os ids: assim a copia
--   local de quem era dono continua casando linha a linha, quem recebe
--   limpa e baixa o espaco novo, e apagar a conta antiga depois nao
--   leva os dados da familia junto (cascade em auth.users).
-- * Tabelas com FK composta (categorias/contas e filhas) sao copiadas
--   para o novo user_id e as linhas antigas apagadas, na ordem das
--   FKs — sem alterar deferrability de FK nem remapear ids (remapear
--   duplicaria tudo no aparelho de quem era dono, que nao limpa a
--   copia ao virar membro). As demais tabelas do espaco so trocam o
--   user_id. privado_de e preservado: privado de quem era dono continua
--   so dele (agora como membro pode_lancar); o novo dono nao passa a
--   ver o privado alheio.
-- * BLOQUEIO SEGURO (sem gambiarra): se quem recebe ja tem linhas
--   proprias no espaco dele (ex.: sincronizou antes de entrar na
--   familia), a transferencia ABORTA com o motivo. Mesclar espacos
--   exporia dado pessoal antigo para a familia e colidiria ids.
--   familia_transferencia_previa mostra os bloqueios antes.
-- * Vao junto: 16 tabelas sincronizadas do espaco (preferencias_usuario
--   NAO: e pessoal, RLS so do dono), conta_limpezas (marca mais
--   recente), titular_migracoes, conta_mesclas, avancado_estado,
--   academia (dono_user_id), banco_* (dono_dados_user_id; a conexao
--   continua de quem conectou), consultor_vinculos e
--   consultor_auditoria (dono_user_id). Convite de familia nao usado e
--   cancelado (o novo dono gera o dele).
-- * NAO transfere (pessoal): preferencias, push, plano/assinatura,
--   chaves MCP e auditoria MCP, aceites, credencial Pluggy de cada um,
--   perfil de consultor. Quem era dono vira 'pode_lancar' e pode ser
--   removido depois pelo novo dono (ai perde tambem o acesso direto,
--   porque as linhas ja nao tem o user_id dele).
-- * Operacao: transferir com o app fechado nos outros aparelhos e
--   reabrir depois. Aparelho aberto com a familia antiga em memoria
--   baixa o espaco antigo (ja vazio) e esvazia a copia local ate a
--   proxima sincronizacao completa — a nuvem nao perde nada, mas a
--   tela assusta. Quem transfere ressincroniza na hora pela tela.
--
-- RETENCAO — prazos em docs/retencao-e-auditoria.md. Aceites legais e
-- familia_transferencias NUNCA sao apagados pela limpeza.

begin;

-- Historico de propriedade: prova de quem era dono e quando mudou.
create table if not exists public.familia_transferencias (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid references public.familias (id) on delete set null,
  de_user_id uuid not null,
  para_user_id uuid not null,
  linhas_migradas jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
alter table public.familia_transferencias enable row level security;
revoke all on public.familia_transferencias from anon, authenticated;

-- Bloqueios da transferencia (uso interno das funcoes abaixo).
create or replace function public.familia_transferencia_bloqueios(p_de uuid, p_para uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t text;
  n bigint;
  v_total bigint := 0;
  v_detalhes jsonb := '{}'::jsonb;
  v_motivos text[] := '{}';
begin
  -- Espaco proprio de quem recebe precisa estar vazio nas tabelas do
  -- espaco da familia (senao colide id e expoe dado pessoal antigo).
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos', 'orcamentos',
    'metas', 'regras_categorizacao', 'itens_patrimoniais', 'titulares',
    'empresas_trabalho', 'ajustes_trabalho', 'ponto_registros',
    'freelances', 'ponto_pagamentos', 'plano_dividas', 'casal_prosperar'
  ]
  loop
    execute format('select count(*) from public.%I where user_id = $1', t)
      into n using p_para;
    if n > 0 then
      v_total := v_total + n;
      v_detalhes := v_detalhes || jsonb_build_object(t, n);
    end if;
  end loop;
  if v_total > 0 then
    v_motivos := v_motivos || format(
      'Quem recebe ainda tem %s linha(s) proprias sincronizadas de antes da familia. '
      || 'A transferencia nao mistura os dois espacos: e preciso esvaziar o espaco '
      || 'proprio dessa conta antes (com backup), ou manter a propriedade como esta.',
      v_total);
  end if;

  -- Marcas do espaco: destino com marca propria tambem bloqueia.
  select count(*) into n from public.titular_migracoes where user_id = p_para;
  if n > 0 then
    v_motivos := v_motivos || 'Quem recebe tem migracoes de titular proprias registradas.';
  end if;
  select count(*) into n from public.conta_mesclas where user_id = p_para;
  if n > 0 then
    v_motivos := v_motivos || 'Quem recebe tem mesclas de conta proprias registradas.';
  end if;
  if exists (select 1 from public.avancado_estado where user_id = p_de)
     and exists (select 1 from public.avancado_estado where user_id = p_para) then
    v_motivos := v_motivos || 'Os dois tem estado do modo avancado salvo; nao da para juntar sozinho.';
  end if;

  -- Academia/banco/consultor apontando para o espaco proprio de quem
  -- recebe viraria visivel para a familia apos a transferencia.
  select (select count(*) from public.academia_progresso where dono_user_id = p_para)
       + (select count(*) from public.academia_diagnosticos where dono_user_id = p_para)
    into n;
  if n > 0 then
    v_motivos := v_motivos || 'Quem recebe tem progresso da Academia no espaco proprio.';
  end if;
  foreach t in array array[
    'banco_credenciais', 'banco_conexoes', 'banco_contas', 'banco_transacoes',
    'banco_investimentos', 'banco_investimento_movimentos', 'banco_faturas',
    'banco_emprestimos'
  ]
  loop
    execute format('select count(*) from public.%I where dono_dados_user_id = $1', t)
      into n using p_para;
    if n > 0 then
      v_motivos := v_motivos || 'Quem recebe tem banco conectado apontando para o espaco proprio.';
      exit;
    end if;
  end loop;
  select count(*) into n from public.consultor_vinculos
   where dono_user_id = p_para and status in ('ativo', 'convidado');
  if n > 0 then
    v_motivos := v_motivos || 'Quem recebe tem consultor vinculado ao espaco proprio.';
  end if;

  return jsonb_build_object(
    'pode_transferir', coalesce(array_length(v_motivos, 1), 0) = 0,
    'motivos', to_jsonb(v_motivos),
    'linhas_proprias_destino', v_total,
    'detalhes', v_detalhes
  );
end;
$$;

-- Previa para a tela: so o dono atual, destino membro que pode lancar.
create or replace function public.familia_transferencia_previa(p_destino uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
  v_destino public.familia_membros;
  v_total bigint := 0;
  t text;
  n bigint;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  select m.* into v_meu from public.familia_membros m where m.user_id = v_uid;
  if not found or v_meu.acesso <> 'dono' then
    raise exception 'So quem criou a familia pode transferir a propriedade.';
  end if;
  select m.* into v_destino from public.familia_membros m where m.user_id = p_destino;
  if not found or v_destino.familia_id <> v_meu.familia_id then
    raise exception 'Essa pessoa nao esta na sua familia.';
  end if;
  if v_destino.acesso <> 'pode_lancar' then
    raise exception 'So da para transferir para quem ja pode lancar. Mude o acesso antes.';
  end if;
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos', 'orcamentos',
    'metas', 'regras_categorizacao', 'itens_patrimoniais', 'titulares',
    'empresas_trabalho', 'ajustes_trabalho', 'ponto_registros',
    'freelances', 'ponto_pagamentos', 'plano_dividas', 'casal_prosperar'
  ]
  loop
    execute format('select count(*) from public.%I where user_id = $1', t)
      into n using v_uid;
    v_total := v_total + n;
  end loop;
  return public.familia_transferencia_bloqueios(v_uid, p_destino)
    || jsonb_build_object(
      'destino_nome', v_destino.nome,
      'total_linhas_familia', v_total
    );
end;
$$;

-- Transferencia em si: uma transacao, travas de escrita nas tabelas do
-- espaco (membro lancando no meio nao fica orfao), auditoria no fim.
create or replace function public.familia_transferir_propriedade(
  p_destino uuid,
  p_confirmacao text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meu public.familia_membros;
  v_destino public.familia_membros;
  v_bloqueios jsonb;
  v_contagens jsonb := '{}'::jsonb;
  t text;
  n bigint;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta primeiro.';
  end if;
  if upper(coalesce(p_confirmacao, '')) <> 'TRANSFERIR' then
    raise exception 'Confirmacao invalida: digite TRANSFERIR.';
  end if;
  if p_destino is null or p_destino = v_uid then
    raise exception 'Escolha outra pessoa da familia para receber a propriedade.';
  end if;

  select m.* into v_meu from public.familia_membros m
   where m.user_id = v_uid for update;
  if not found or v_meu.acesso <> 'dono' then
    raise exception 'So quem criou a familia pode transferir a propriedade.';
  end if;
  select m.* into v_destino from public.familia_membros m
   where m.user_id = p_destino for update;
  if not found or v_destino.familia_id <> v_meu.familia_id then
    raise exception 'Essa pessoa nao esta na sua familia.';
  end if;
  if v_destino.acesso <> 'pode_lancar' then
    raise exception 'So da para transferir para quem ja pode lancar. Mude o acesso antes.';
  end if;
  perform 1 from public.familias f where f.id = v_meu.familia_id for update;

  -- Ninguem escreve no espaco durante a mudanca (trava curta).
  lock table public.categorias, public.contas, public.recorrentes,
    public.lancamentos, public.orcamentos, public.metas,
    public.regras_categorizacao, public.itens_patrimoniais,
    public.titulares, public.empresas_trabalho, public.ajustes_trabalho,
    public.ponto_registros, public.freelances, public.ponto_pagamentos,
    public.plano_dividas, public.casal_prosperar, public.conta_limpezas,
    public.titular_migracoes, public.conta_mesclas, public.avancado_estado,
    public.academia_progresso, public.academia_diagnosticos,
    public.banco_credenciais, public.banco_conexoes, public.banco_contas,
    public.banco_transacoes, public.banco_investimentos,
    public.banco_investimento_movimentos, public.banco_faturas,
    public.banco_emprestimos, public.consultor_vinculos,
    public.consultor_auditoria, public.familia_convites
    in share row exclusive mode;

  v_bloqueios := public.familia_transferencia_bloqueios(v_uid, p_destino);
  if not (v_bloqueios ->> 'pode_transferir')::boolean then
    raise exception '%', (v_bloqueios -> 'motivos' ->> 0);
  end if;

  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos', 'orcamentos',
    'metas', 'regras_categorizacao', 'itens_patrimoniais', 'titulares',
    'empresas_trabalho', 'ajustes_trabalho', 'ponto_registros',
    'freelances', 'ponto_pagamentos', 'plano_dividas', 'casal_prosperar'
  ]
  loop
    execute format('select count(*) from public.%I where user_id = $1', t)
      into n using v_uid;
    v_contagens := v_contagens || jsonb_build_object(t, n);
  end loop;

  -- Tabelas com FK composta: copia para o novo dono (ids preservados,
  -- privado_de preservado) na ordem das FKs e apaga as antigas depois.
  foreach t in array array[
    'categorias', 'contas', 'recorrentes', 'lancamentos', 'orcamentos',
    'metas', 'regras_categorizacao', 'itens_patrimoniais'
  ]
  loop
    execute format(
      'insert into public.%I select * from jsonb_populate_recordset('
      || 'null::public.%I, coalesce((select jsonb_agg('
      || 'to_jsonb(x) || jsonb_build_object(''user_id'', $1::uuid)) '
      || 'from public.%I x where x.user_id = $2), ''[]''::jsonb))', t, t, t)
      using p_destino, v_uid;
  end loop;
  foreach t in array array[
    'lancamentos', 'recorrentes', 'orcamentos', 'metas',
    'regras_categorizacao', 'itens_patrimoniais', 'contas', 'categorias'
  ]
  loop
    execute format('delete from public.%I where user_id = $1', t) using v_uid;
  end loop;

  -- Restante do espaco sincronizado: troca direta do user_id.
  foreach t in array array[
    'titulares', 'empresas_trabalho', 'ajustes_trabalho', 'ponto_registros',
    'freelances', 'ponto_pagamentos', 'plano_dividas', 'casal_prosperar',
    'titular_migracoes', 'conta_mesclas'
  ]
  loop
    execute format('update public.%I set user_id = $1 where user_id = $2', t)
      using p_destino, v_uid;
  end loop;

  -- Marca de limpeza: fica a mais recente dos dois espacos.
  insert into public.conta_limpezas (user_id, limpeza_em, motivo)
  select p_destino, limpeza_em, motivo from public.conta_limpezas
   where user_id = v_uid
  on conflict (user_id) do update
    set limpeza_em = greatest(public.conta_limpezas.limpeza_em, excluded.limpeza_em);
  delete from public.conta_limpezas where user_id = v_uid;

  -- Avancado: se so o antigo tinha, vai junto; se so o novo, fica.
  update public.avancado_estado set user_id = p_destino where user_id = v_uid;

  -- Ponteiros para o espaco: academia, banco conectado e consultor.
  update public.academia_progresso set dono_user_id = p_destino where dono_user_id = v_uid;
  update public.academia_diagnosticos set dono_user_id = p_destino where dono_user_id = v_uid;
  foreach t in array array[
    'banco_credenciais', 'banco_conexoes', 'banco_contas', 'banco_transacoes',
    'banco_investimentos', 'banco_investimento_movimentos', 'banco_faturas',
    'banco_emprestimos'
  ]
  loop
    execute format('update public.%I set dono_dados_user_id = $1 where dono_dados_user_id = $2', t)
      using p_destino, v_uid;
  end loop;
  update public.consultor_vinculos set dono_user_id = p_destino where dono_user_id = v_uid;
  update public.consultor_auditoria set dono_user_id = p_destino where dono_user_id = v_uid;

  -- Convite nao usado morre: o novo dono gera o dele.
  delete from public.familia_convites
   where familia_id = v_meu.familia_id and usado_em is null;

  update public.familia_membros set acesso = 'dono' where user_id = p_destino;
  update public.familia_membros set acesso = 'pode_lancar' where user_id = v_uid;
  update public.familias set dono_user_id = p_destino where id = v_meu.familia_id;

  insert into public.familia_transferencias
    (familia_id, de_user_id, para_user_id, linhas_migradas)
  values (v_meu.familia_id, v_uid, p_destino, v_contagens);

  return public.familia_minha();
end;
$$;

revoke execute on function public.familia_transferencia_bloqueios(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function
  public.familia_transferencia_previa(uuid),
  public.familia_transferir_propriedade(uuid, text)
from public, anon;
grant execute on function
  public.familia_transferencia_previa(uuid),
  public.familia_transferir_propriedade(uuid, text)
to authenticated;

-- ---------------------------------------------------------------------
-- Retencao: limpeza agendavel, so service_role, dry-run por padrao.
-- Prazos e justificativas em docs/retencao-e-auditoria.md.
-- NUNCA apaga: aceites (prova legal anonimizada) e
-- familia_transferencias (prova de propriedade).
-- ---------------------------------------------------------------------
create index if not exists consultor_auditoria_criado_em_idx
  on public.consultor_auditoria (criado_em);
create index if not exists mcp_auditoria_criado_em_idx
  on public.mcp_auditoria (criado_em);
create index if not exists familia_convites_usado_em_idx
  on public.familia_convites (usado_em);

create or replace function public.retencao_limpeza(
  p_dry_run boolean default true,
  p_referencia timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dry boolean := coalesce(p_dry_run, true);
  v_ref timestamptz := coalesce(p_referencia, now());
  v_contagens jsonb := '{}'::jsonb;
  n bigint;
begin
  -- Auditoria MCP (ferramenta/sucesso, sem conteudo): 180 dias.
  select count(*) into n from public.mcp_auditoria
   where criado_em < v_ref - interval '180 days';
  v_contagens := v_contagens || jsonb_build_object('mcp_auditoria_180d', n);
  if not v_dry then
    delete from public.mcp_auditoria where criado_em < v_ref - interval '180 days';
  end if;

  -- Auditoria do consultor (prova de quem mexeu nos dados): 5 anos.
  select count(*) into n from public.consultor_auditoria
   where criado_em < v_ref - interval '5 years';
  v_contagens := v_contagens || jsonb_build_object('consultor_auditoria_5anos', n);
  if not v_dry then
    delete from public.consultor_auditoria where criado_em < v_ref - interval '5 years';
  end if;

  -- Convite de familia usado ou vencido (so o hash fica): 90 dias.
  select count(*) into n from public.familia_convites
   where coalesce(usado_em, expira_em) < v_ref - interval '90 days';
  v_contagens := v_contagens || jsonb_build_object('familia_convites_90d', n);
  if not v_dry then
    delete from public.familia_convites
     where coalesce(usado_em, expira_em) < v_ref - interval '90 days';
  end if;

  -- Convite de consultor expirado sem aceite: 90 dias. Vinculo revogado
  -- e prova do consentimento e da revogacao: 5 anos apos revogar.
  select count(*) into n from public.consultor_vinculos
   where status = 'convidado' and expira_em is not null
     and expira_em < v_ref - interval '90 days';
  v_contagens := v_contagens || jsonb_build_object('consultor_convites_expirados_90d', n);
  if not v_dry then
    delete from public.consultor_vinculos
     where status = 'convidado' and expira_em is not null
       and expira_em < v_ref - interval '90 days';
  end if;
  select count(*) into n from public.consultor_vinculos
   where status = 'revogado' and revogado_em is not null
     and revogado_em < v_ref - interval '5 years';
  v_contagens := v_contagens || jsonb_build_object('consultor_vinculos_revogados_5anos', n);
  if not v_dry then
    delete from public.consultor_vinculos
     where status = 'revogado' and revogado_em is not null
       and revogado_em < v_ref - interval '5 years';
  end if;

  -- Chave MCP revogada/expirada: 180 dias (a auditoria dela ja saiu ou
  -- fica com chave_id nulo). Chave ativa nunca e apagada por idade.
  -- expira_em existe a partir de 20261229_seguranca_auditoria.sql.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'mcp_chaves'
       and column_name = 'expira_em'
  ) then
    execute 'select count(*) from public.mcp_chaves '
         || 'where (revogada_em is not null and revogada_em < $1 - interval ''180 days'') '
         || 'or (expira_em is not null and expira_em < $1 - interval ''180 days'')'
      into n using v_ref;
    v_contagens := v_contagens || jsonb_build_object('mcp_chaves_mortas_180d', n);
    if not v_dry then
      execute 'delete from public.mcp_chaves '
           || 'where (revogada_em is not null and revogada_em < $1 - interval ''180 days'') '
           || 'or (expira_em is not null and expira_em < $1 - interval ''180 days'')'
        using v_ref;
    end if;
  else
    select count(*) into n from public.mcp_chaves
     where revogada_em is not null and revogada_em < v_ref - interval '180 days';
    v_contagens := v_contagens || jsonb_build_object('mcp_chaves_mortas_180d', n);
    if not v_dry then
      delete from public.mcp_chaves
       where revogada_em is not null and revogada_em < v_ref - interval '180 days';
    end if;
  end if;

  -- Log de sincronizacao do banco conectado: 180 dias.
  select count(*) into n from public.banco_sincronizacoes
   where iniciada_em < v_ref - interval '180 days';
  v_contagens := v_contagens || jsonb_build_object('banco_sincronizacoes_180d', n);
  if not v_dry then
    delete from public.banco_sincronizacoes
     where iniciada_em < v_ref - interval '180 days';
  end if;

  -- Registro de execucoes de backup: 1 ano. Os arquivos tem retencao
  -- propria na Edge Function (14 diarios + 8 semanais).
  select count(*) into n from public.backup_execucoes
   where executado_em < v_ref - interval '1 year';
  v_contagens := v_contagens || jsonb_build_object('backup_execucoes_1ano', n);
  if not v_dry then
    delete from public.backup_execucoes
     where executado_em < v_ref - interval '1 year';
  end if;

  return jsonb_build_object(
    'dry_run', v_dry,
    'referencia', v_ref,
    'contagens', v_contagens,
    'total', (
      select coalesce(sum(valor::bigint), 0)
        from jsonb_each_text(v_contagens) as c(chave, valor)
    )
  );
end;
$$;

revoke execute on function public.retencao_limpeza(boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function public.retencao_limpeza(boolean, timestamptz)
  to service_role;

commit;
