# Segurança

Frente de 2026-12-26. Sem deploy nesta frente: o que é servidor já está
ativo; o que é app entra no próximo deploy aprovado.

## Conta e senha

- Configurações → **Segurança** (`src/components/SegurancaCard.tsx`):
  trocar a senha logado (senha atual conferida com novo login antes de
  gravar a nova), medidor de força + checklist da regra
  (`src/domain/senhaForte.ts`), sessão deste aparelho e
  **"Sair de todos os aparelhos"** (`signOut({ scope: 'global' })`).
- O supabase-js **não lista sessões/aparelhos** da conta (só a API
  administrativa com chave de servidor, que nunca vai ao navegador).
  Por isso a tela mostra esta sessão e oferece encerrar todas.
- Regra no servidor (Supabase Auth, conferida via Management API):
  mínimo 8, minúscula + maiúscula + número + símbolo. Já estava assim.
- Proteção contra senha vazada (HaveIBeenPwned): tentada em
  2026-12-26, recusada com 402 — **só no plano Pro**. Continua desligada.
- Aviso por e-mail quando a senha muda: **ativado**
  (`mailer_notifications_password_changed_enabled`).
- Rate limits de auth: mantidos nos padrões do Supabase
  (verify/otp 30, token_refresh 150, anônimos 30 por janela/IP;
  e-mail 2/hora é o limite do serviço de e-mail padrão, sem SMTP
  próprio). Baixar mais travaria o uso legítimo atrás de NAT/IP
  compartilhado sem ganho real nesta escala.
- Cadastro anônimo desligado; confirmação de e-mail exigida.

## RLS

- Auditoria em 2026-12-26: 37 tabelas, todas com RLS ligado; família e
  consultor (tabelas novas) sem política direta — acesso só por RPC
  `security definer` e pelas funções `familia_pode_ver/escrever` e
  `consultor_pode_ver/escrever` (exigem vínculo/membro ativo e nível).
- Simulação em transação com rollback (17 casos): estranho não lê nem
  escreve; membro `so_ver` lê e não escreve/atualiza; consultor
  revogado não lê nem escreve; dono lê/escreve; dono não forja
  assinatura/plano; anon não lê. Todos corretos, antes e depois.
- Endurecimento aplicado (`supabase/migrations/20261226_seguranca_rls.sql`,
  backup das políticas/grants em `backups/` fora do repo): revogados os
  grants de `anon` nas tabelas antigas, removidas 6 políticas legadas
  "Consultor aceito ve..." (caminho paralelo ao vínculo revogável) e
  academia do consultor só insere/edita como autor de si mesmo.
  Políticas: 189 → 183.

## Repo e headers

- Scan de segredos: nenhuma chave `service_role`, token ou senha no
  código. Só a chave publishable (`sb_publishable_...`, pública por
  desenho) e a chave pública VAPID em `.env.production`.
- `vercel.json`: CSP (script só do próprio site + hash do script
  inline do tema; connect só Supabase + Frankfurter; fontes do Google;
  `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy`, `X-Frame-Options: DENY`, HSTS e
  `Permissions-Policy`. `/sw.js` com `max-age=0, must-revalidate`
  para o PWA pegar versão nova. Vale no próximo deploy.
  - Logo externa do consultor (white-label) continua exibindo
    (`img-src https:`), mas o fetch da logo para o PDF só funciona se
    ela estiver no Supabase/próprio site — senão o PDF sai sem logo
    (fallback que já existia).

## Limites e riscos restantes

- Sem HIBP no plano atual: senha vazada de outro site só é barrada
  pela regra de força. Trocar a senha por uma única continua sendo o
  passo que depende do dono.
- Sem 2FA na tela (o Auth suporta TOTP; não foi pedido nesta frente).
- A trava de senha local do painel do consultor
  (`src/domain/senhaLocal.ts`) é só um freio no navegador, não
  autenticação — já documentado no próprio arquivo.
- Fluxo legado `consultor_clientes` continua existindo para o app
  antigo; ele não dá mais leitura de dados, mas convites antigos
  seguem lá (1 registro, nenhum aceito em 2026-12-26).

## Avisos de segurança de vez em quando (26/12/2026)

- Card discreto na tela **Hoje**: no máximo uma dica por vez, próxima
  só ~30 dias depois de dispensar, rotação entre os 4 riscos (senha
  fraca/repetida; celular desbloqueado e e-mail como chave; golpe de
  link falso — o app nunca pede senha do banco; vazamento nas
  empresas — só leitura no banco, backup, revogar acesso).
- **Entendi** volta no próximo ciclo; **Não mostrar de novo** tira da
  rotação para sempre. Nunca bloqueia o uso.
- **Checklist de proteção** em Configurações → Segurança, sem inventar
  estado: senha trocada pelo app (registrado ao trocar), push ativo
  neste aparelho, cópia de segurança baixada (registrado ao baixar),
  banco só leitura; bloqueio de tela e e-mail protegido são marcação
  manual da pessoa.
- Preferências sincronizam (`preferencias_usuario`, chave
  `seguranca`, RLS só do dono): dispensar num aparelho vale nos outros.
- E-mail de segurança **no máximo mensal**, só quando o SMTP estiver
  ativo, desligável em Configurações → Segurança. Template pt-BR em
  `supabase/templates/seguranca_mensal.html`; a regra de quando pode
  sair é `emailSegurancaDevido` em `src/domain/segurancaDicas.ts`
  (o envio em si entra com o SMTP — hoje não sai nenhum).

## Endurecimento 2026-12-27

- **Authenticator TOTP opcional** em Configurações → Segurança
  (`src/components/MfaCard.tsx`): QR/chave manual, confirmação por código,
  segundo fator de reserva, desativar. No login, sessão `aal1` com fator
  verificado não sincroniza nem libera a conta até virar `aal2`
  (`src/cloud/AuthContext.tsx`). Biometria continua só trava de abertura
  no app instalado; authenticator vale web + app.
- Supabase TOTP não gera códigos de reserva: orientar segundo
  authenticator em outro aparelho/gerenciador.
- Senha nova/trocada: mínimo **12** no cliente e no servidor (backup da
  config anterior fora do repo), mantendo maiúscula/minúscula/número/símbolo.
  Senhas atuais continuam entrando; a regra vale ao criar/trocar.
- Alertas por e-mail ativados: senha alterada (já), e-mail alterado,
  authenticator adicionado/removido e identidade vinculada/desvinculada.
  Entrega real depende do SMTP/Brevo.
- Rate limits Supabase conferidos e mantidos (verify/otp 30, refresh 150,
  anônimos 30); captcha continua desligado porque exige conta/chaves
  hCaptcha ou Turnstile do dono + widget no login — ativar sem isso
  quebraria cadastro/login. Honeypot e espera de reenvio já existiam.
- Headers conferidos; `Permissions-Policy` liberou câmera/microfone só
  para o próprio site (foto/voz), demais sensores fechados.
- Auditoria sem ataque a produção: sem `dangerouslySetInnerHTML`, sem
  segredo no cliente, enumeração genérica no cadastro/recuperação/login,
  convites com hash/validade/uso único, MCP com chave hash/revogável e
  OAuth, Pluggy só leitura com credencial no servidor, RLS já auditado.
- Residual: nenhum sistema é 100%. Riscos restantes: e-mail/celular
  comprometido, golpe de link, senha reutilizada (HIBP só Pro), SMTP
  pendente, captcha pendente de chaves, perda de todos os authenticators,
  fornecedores (Supabase/Vercel/Pluggy) e aparelho desbloqueado.
