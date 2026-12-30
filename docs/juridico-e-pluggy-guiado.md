# Pacote jurídico + Pluggy guiado (27/12/2026)

- Versões constantes em `src/domain/juridico.ts` (Termos/Privacidade: 2026-12-29.2; consentimento do banco: 2026-12-27). Mudou o texto de forma importante: sobe a versão e o app pede novo aceite, sem bloquear os dados.
- Aceite no cadastro (tela de entrada, menu e convite embutido) com checkbox 18+; se o cadastro pedir confirmação de e-mail, o aceite fica guardado no aparelho e é registrado ao entrar. Quem já tinha conta vê pedido de aceite sem bloqueio dos dados, adiável.
- Tabela `aceites` (migração `20261227_aceites_juridico.sql`, aplicada após teste em rollback): tipo, versões, origem, data/hora; RLS só do dono, sem update/delete pelo cliente; ao excluir a conta, `user_id` vira nulo e o registro de aceite permanece sem lançamentos.
- Consentimento do banco separado, antes de conectar, registrado como tipo `banco-conectado`.
- Pluggy guiado em 4 passos com progresso e retomada neste aparelho; validação de formato com erro claro; teste de conexão é a primeira sincronização. Passport é pessoal/gratuito por CPF; conexão direta de terceiros exige plano comercial da Pluggy, fora deste recurso.
- Aviso padrão de estimativa em Hoje, Planejador de Dívidas, Simulador e Academia (Fôlego e Meu trabalho já tinham).

## O que ainda falta fora do código
- Revisão de advogado antes de abrir ao público e antes de cobrar.
- CNPJ, nota fiscal, política de reembolso/cancelamento e checkout: tudo para depois, sem previsão (decisão do dono, 29/12/2026). Hoje não há plano pago à venda, fila de aviso, aplicativo para iPhone nem conexão bancária comercial; WhatsApp oficial é só ideia futura separada.
- Domínio próprio e e-mail institucional para o canal de dados (hoje o e-mail pessoal do responsável, rotulado nos textos).
- Brevo/SMTP para e-mails de confirmação confiáveis e senha única do dono (pendências já conhecidas).
