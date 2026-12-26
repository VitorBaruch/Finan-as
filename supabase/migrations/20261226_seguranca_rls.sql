-- ============================================================================
-- Segurança (2026-12-26): fecha caminhos paralelos de acesso achados na
-- auditoria de RLS. A simulação (estranho / membro só-ver / consultor
-- revogado / dono / anon, em transação com rollback) já passava; isto é
-- defesa em profundidade, sem mudar o comportamento do app:
--
-- 1. As 17 tabelas antigas tinham GRANT total para `anon`. As políticas
--    já barravam (auth.uid() nulo nunca casa), mas o app não lê nada sem
--    login — revogar tira a superfície inteira.
-- 2. Seis políticas legadas "Consultor aceito ve ..." (fluxo antigo
--    consultor_clientes) davam SELECT ao consultor por fora do vínculo
--    novo (consultor_vinculos): revogar o vínculo não cortaria esse
--    caminho. O caminho atual (consultor_pode_ver, status='ativo') já
--    cobre essas tabelas. Nenhum vínculo legado estava 'aceito'.
-- 3. Na academia, o consultor que pode lançar podia inserir com
--    user_id de outra pessoa (forjar o autor). O app sempre grava o
--    próprio user_id; a política agora exige isso também do consultor.
-- ============================================================================

-- 1. anon não lê nem escreve em nenhuma tabela do app.
revoke all on public.assinaturas from anon;
revoke all on public.auditoria from anon;
revoke all on public.categorias from anon;
revoke all on public.cfo_aulas from anon;
revoke all on public.cfo_diagnosticos from anon;
revoke all on public.cfo_simulacoes from anon;
revoke all on public.configuracoes_impostos from anon;
revoke all on public.consultor_clientes from anon;
revoke all on public.consultor_config from anon;
revoke all on public.consultor_metas from anon;
revoke all on public.contas from anon;
revoke all on public.cotacoes from anon;
revoke all on public.itens_patrimoniais from anon;
revoke all on public.lancamentos from anon;
revoke all on public.metas from anon;
revoke all on public.orcamentos from anon;
revoke all on public.perfil_onboarding from anon;
revoke all on public.recorrentes from anon;
revoke all on public.regras_categorizacao from anon;

-- 2. Políticas legadas de leitura do consultor (fluxo consultor_clientes).
drop policy if exists "Consultor aceito ve categorias do cliente" on public.categorias;
drop policy if exists "Consultor aceito ve contas do cliente" on public.contas;
drop policy if exists "Consultor aceito ve cotacoes do cliente" on public.cotacoes;
drop policy if exists "Consultor aceito ve itens patrimoniais do cliente" on public.itens_patrimoniais;
drop policy if exists "Consultor aceito ve lancamentos do cliente" on public.lancamentos;
drop policy if exists "Consultor aceito ve metas do cliente" on public.metas;

-- 3. Academia: consultor insere/edita só como autor de si mesmo.
drop policy if exists "Academia: consultor que pode lancar insere" on public.academia_progresso;
create policy "Academia: consultor que pode lancar insere"
  on public.academia_progresso for insert
  to authenticated
  with check (auth.uid() = user_id and consultor_pode_escrever(dono_user_id));

drop policy if exists "Academia: consultor que pode lancar edita" on public.academia_progresso;
create policy "Academia: consultor que pode lancar edita"
  on public.academia_progresso for update
  to authenticated
  using (auth.uid() = user_id and consultor_pode_escrever(dono_user_id))
  with check (auth.uid() = user_id and consultor_pode_escrever(dono_user_id));

drop policy if exists "Academia: consultor que pode lancar insere" on public.academia_diagnosticos;
create policy "Academia: consultor que pode lancar insere"
  on public.academia_diagnosticos for insert
  to authenticated
  with check (auth.uid() = user_id and consultor_pode_escrever(dono_user_id));

drop policy if exists "Academia: consultor que pode lancar edita" on public.academia_diagnosticos;
create policy "Academia: consultor que pode lancar edita"
  on public.academia_diagnosticos for update
  to authenticated
  using (auth.uid() = user_id and consultor_pode_escrever(dono_user_id))
  with check (auth.uid() = user_id and consultor_pode_escrever(dono_user_id));
