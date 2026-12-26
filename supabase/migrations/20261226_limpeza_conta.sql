-- ============================================================================
-- Começar do zero — marca de limpeza da conta (2026-12-26)
--
-- Apagar os dados financeiros só no servidor não basta: o Dexie no
-- aparelho guarda as linhas antigas e o sync inicial as reenvia como
-- "só locais" (ressuscitam). Esta tabela guarda a marca da última
-- limpeza por dono dos dados; o cliente (src/cloud/limpeza.ts +
-- sync.ts), ao logar/sincronizar, se a marca for mais nova que a já
-- aplicada no aparelho, apaga localmente os dados financeiros antigos
-- antes de mesclar/subir qualquer coisa.
--
-- Escopo fechado da limpeza (regra do Vitor, explícita): só dados
-- financeiros — lancamentos, recorrentes, orcamentos, metas,
-- itens_patrimoniais. Regras de categorização, categorias, contas e
-- ajustes NUNCA são apagados pela limpeza; estrutura só sai
-- manualmente, uma a uma, pelo usuário.
--
-- RLS: o dono (mesmo sem família) e a família veem a marca
-- (familia_pode_ver); só o dono ou quem pode escrever nos dados
-- registra/atualiza a marca (familia_pode_escrever).
-- Sem policy de delete: a marca não se apaga pelo cliente.
-- ============================================================================

begin;

create table if not exists public.conta_limpezas (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  limpeza_em  timestamptz not null default now(),
  motivo      text not null default 'comecar-do-zero'
);

alter table public.conta_limpezas enable row level security;

revoke all on public.conta_limpezas from public, anon;
grant select, insert, update on public.conta_limpezas to authenticated;

drop policy if exists conta_limpezas_select on public.conta_limpezas;
create policy conta_limpezas_select on public.conta_limpezas
  for select to authenticated
  using (user_id = auth.uid() or public.familia_pode_ver(user_id));

drop policy if exists conta_limpezas_insert on public.conta_limpezas;
create policy conta_limpezas_insert on public.conta_limpezas
  for insert to authenticated
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

drop policy if exists conta_limpezas_update on public.conta_limpezas;
create policy conta_limpezas_update on public.conta_limpezas
  for update to authenticated
  using (public.familia_pode_escrever(user_id))
  with check (user_id = auth.uid() or public.familia_pode_escrever(user_id));

commit;
