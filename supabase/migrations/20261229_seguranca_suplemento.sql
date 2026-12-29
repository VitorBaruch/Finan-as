-- Suplemento da auditoria de segurança de 29/12/2026.
-- A migração 20261229_seguranca_auditoria.sql já estava aplicada; este
-- suplemento pequeno e idempotente fecha os resíduos conferidos no
-- catálogo ao vivo antes de aplicar (63/63 RLS, 233 policies
-- authenticated, 0 grant anon em tabelas):
-- 1) anon tinha SELECT/UPDATE/USAGE nas 28 sequences existentes
--    (a migração anterior só mexeu no default de sequences futuras).
-- 2) authenticated tinha UPDATE (setval) nas sequences e o default ACL
--    de tabelas futuras (dono postgres) ainda incluía
--    TRUNCATE/REFERENCES/TRIGGER/MAINTAIN, que não passam por RLS.
-- 3) Default ACL de funções futuras (dono postgres) concedia EXECUTE a
--    anon; funções de trigger e tem_premium/tem_consultor tinham
--    EXECUTE para public/anon. As prévias de convite
--    (familia/consultor_convite_previa) mantêm anon de propósito: quem
--    abre o link ainda não tem conta (20261226_convite_link.sql).
--
-- Resíduo que NÃO dá para fechar daqui: o default ACL do papel
-- supabase_admin em public ainda concede tudo a anon/authenticated.
-- Sonda transacional com rollback em 29/12/2026 devolveu
-- "42501: permission denied to change default privileges" — o papel
-- postgres da Management API não é membro de supabase_admin. Mitigação:
-- toda migração deste repo cria objetos como postgres e revoga
-- explicitamente de anon/authenticated; tabela criada pelo painel
-- (supabase_admin) precisa de revoke manual conferido no catálogo.
-- Nenhuma exceção é engolida aqui: se algo falhar, a transação inteira
-- volta e o erro aparece para quem aplica.

begin;

-- 1) Sequences existentes: anon fora; authenticated sem setval.
revoke all on all sequences in schema public from anon;
revoke update on all sequences in schema public from authenticated;

-- 2) Objetos futuros criados por postgres (migrações deste repo).
alter default privileges in schema public
  revoke all on tables from anon;
alter default privileges in schema public
  revoke truncate, references, trigger, maintain on tables from authenticated;
alter default privileges in schema public
  revoke all on sequences from anon;
alter default privileges in schema public
  revoke update on sequences from authenticated;
alter default privileges in schema public
  revoke execute on functions from anon;

-- 3) Funções de trigger não são chamáveis por cliente: o gatilho roda
--    pelo mecanismo do Postgres, sem precisar de EXECUTE do usuário.
revoke execute on function
  public.academia_auditar_escrita_consultor(),
  public.checar_limite_lancamentos(),
  public.checar_limite_linhas(),
  public.consultor_auditar_escrita(),
  public.mcp_chave_revogacao_terminal(),
  public.registrar_auditoria()
from public, anon, authenticated;

-- Helpers de policy: authenticated mantém (avaliação de RLS), anon não.
revoke execute on function
  public.tem_premium(uuid),
  public.tem_consultor(uuid)
from public, anon;

commit;
