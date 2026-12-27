# Prontidão para compartilhar publicamente — riscos restantes

Rodada 26/12/2026. Veredito: **pode compartilhar com família e Instagram
como uso gratuito**, depois de publicar esta rodada e ativar o Brevo.
Sem isso, cadastro de estranho quebra no e-mail (2/hora).

## Feito nesta rodada
- Limite de 30 lançamentos/mês removido (inviabilizava banco conectado);
  tetos de segurança 5.000/mês e 200 mil total. Migração aplicada com
  backup antes (`backups/backup-2026-12-26-antes-rodada-5-8.json`).
- Excluir minha conta (RPC só do dono, confirmação EXCLUIR) + exportar
  dados em Configurações → Meus dados.
- RLS auditado: 211 políticas, 39 tabelas, nenhuma sem RLS. Simulação em
  transação com rollback: estranho vê 0; membro só-ver vê e não escreve;
  consultor só-ver vê e não escreve; pode-lançar escreve com auditoria;
  revogado vê 0.
- Login: espera de 60s entre e-mails, armadilha anti-robô, mensagens
  claras, reenviar confirmação. Rate limits do Supabase por IP por cima.
- Termos/Privacidade/Planos honestos: sem checkout, sem empresa/CNPJ
  inventados, Pluggy só leitura pessoal.
- Paginação do sync (antes truncava em 1.000 linhas).
- Capacidade simulada em `docs/capacidade-e-escala.md`.

## Riscos que continuam (dizer ao Vitor)
1. **Brevo não ativado** = cadastro/recuperação de estranho não funciona
   direito. É o passo dele, com chave dele.
2. **Senha dele fraca/conhecida** — trocar antes de divulgar.
3. **Supabase Free pausa** com ~7 dias de baixa atividade e banco de
   500 MB; com gente usando todo dia, não pausa, mas enche com o tempo.
4. **Sem suporte formal**: quem travar fala com ele. Termos dizem isso.
5. **Pluggy Passport é pessoal**: cada pessoa conecta o próprio banco com
   o próprio CPF; não serve para cliente de consultoria.
6. **Vercel Hobby é não comercial**: divulgar grátis ok; vender exige Pro.
7. Backup automático fica no mesmo projeto; cópia fora é baixar o arquivo.
8. Consultor lançando e OCR de foto não foram testados em aparelho real
   com contas reais nesta rodada.
