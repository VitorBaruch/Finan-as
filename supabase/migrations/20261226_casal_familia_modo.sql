-- ============================================================================
-- Casal e família: modo de gestão compartilhado (2026-12-26)
--
-- O modo de gestão da casa (tudo junto / cada um com acerto / híbrido)
-- mora em preferencias_usuario, chave 'casal-familia'. As demais chaves
-- (segurança, apresentação) são pessoais e continuam só do dono; esta
-- é o combinado da família, então membros podem ver e quem pode lançar
-- pode alterar — todo mundo enxerga o mesmo modo.
--
-- NÃO aplicada automaticamente: aplicar com backup antes, como as
-- demais migrações, junto da publicação da tela "Casal e família".
-- Sem ela, o modo salva e sincroniza para o dono; o membro ainda não
-- lê a escolha do dono (cai no padrão híbrido no aparelho dele).
-- ============================================================================

begin;

drop policy if exists preferencias_usuario_select on public.preferencias_usuario;
create policy preferencias_usuario_select on public.preferencias_usuario
  for select to authenticated
  using (
    user_id = auth.uid()
    or (chave = 'casal-familia' and public.familia_pode_ver(user_id))
  );

drop policy if exists preferencias_usuario_insert on public.preferencias_usuario;
create policy preferencias_usuario_insert on public.preferencias_usuario
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or (chave = 'casal-familia' and public.familia_pode_escrever(user_id))
  );

drop policy if exists preferencias_usuario_update on public.preferencias_usuario;
create policy preferencias_usuario_update on public.preferencias_usuario
  for update to authenticated
  using (
    user_id = auth.uid()
    or (chave = 'casal-familia' and public.familia_pode_escrever(user_id))
  )
  with check (
    user_id = auth.uid()
    or (chave = 'casal-familia' and public.familia_pode_escrever(user_id))
  );

drop policy if exists preferencias_usuario_delete on public.preferencias_usuario;
create policy preferencias_usuario_delete on public.preferencias_usuario
  for delete to authenticated
  using (
    user_id = auth.uid()
    or (chave = 'casal-familia' and public.familia_pode_escrever(user_id))
  );

commit;
