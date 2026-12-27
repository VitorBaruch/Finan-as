# Consultor Pro e usuário avançado (2026-12-27)

Consultor: perfil/escopo com trava de recomendação (só consultor CVM, tela e banco), proposta/contrato com aceite registrado, cobrança recorrente manual e recibo PDF (não é nota fiscal), CRM de captação, agenda com link/confirmação (lembrete no app, sem push de reunião), evolução 3/6/12 realizado×planejado, preparação de reunião revisável. Registro CVM autodeclarado.

Investimentos virou aba própria no menu principal (`/investimentos`): posição do banco conectado (Pluggy, só leitura) + cadastro manual como complemento sem duplicar, faturas/empréstimos do banco como resumo. Avançado (menu Avançado): aposentadoria INSS/PGBL/VGBL, IRPF simplificada×completa/ganho de capital/carnê-leão, proteção/sucessão, cenários de vida, alertas/envelopes/exportação xlsx. Estimativas com premissas visíveis; não é contador nem recomendação.

Migrações aplicadas: 20261227_consultor_pro.sql, 20261227_avancado.sql (RLS, rollback testado, backups antes).
