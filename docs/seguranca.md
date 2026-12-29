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
  inline do tema; connect só Supabase + Frankfurter; fontes só do sistema (Google Fonts removido em 2026-12-28);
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

## Auditoria para responder à Nicole (2026-12-27)

- Front: só `VITE_SUPABASE_URL`, chave publishable/anon, VAPID pública e
  flag FCM. Pluggy Client Secret e service_role só em Edge Function/Vault.
- Supabase ao vivo: 63/63 tabelas públicas com RLS, 0 grant para `anon`,
  nenhuma policy `USING(true)`. Policies legadas com role `public` exigem
  `auth.uid()`/vínculo, então anon não lê.
- Cadastro aberto continua ligado de propósito (convite/família e produto
  futuro), com confirmação de e-mail, senha 12+, rate limit e RLS: conta
  nova nasce isolada, sem ver família nenhuma. Fechar cadastro quebraria
  convite da Nicole; decisão do dono se virar só casal.
- Pluggy: não é widget/connectToken. Cada pessoa cria o próprio Passport
  (CPF dela), conecta no fluxo da Pluggy/banco e cola Client ID/Secret/
  itemId; segredo vai para Vault via Edge Function autenticada e só há
  GET de leitura (auth POST). Nenhum código de Pix/pagamento.
- Categorização: regras locais + memória + dicionário + dica da Pluggy.
  Nenhum LLM externo categoriza extrato. IA externa só recebe dado quando
  a pessoa usa o MCP (Gemini/Claude/Muse) e pergunta.
- Logs: Edge Functions sem console.log de payload/token; auditoria MCP
  guarda ferramenta/sucesso, sem conteúdo financeiro.
- Saída limpa nova: desconectar pode excluir item na Pluggy
  (`DELETE /items/{id}`) e apagar importados não conciliados + tabelas
  banco_*; manual conciliado fica. Outro aparelho com cópia local antiga
  pode reenviar ao sincronizar — apagar também nele se sair de vez.
- Privacidade nova: conta privada na tela + migração
  `20261227_privacidade_conta_lancamento.sql` (aplicar antes de publicar);
  MCP nunca devolve privado de outra pessoa, tem modo só totais e esconder
  titular em Configurações → Conectar IA (vale para IA de qualquer membro).
- Chave MCP colada em chat: não revogada nesta auditoria por ordem do
  dono; recomendação continua revogar e gerar outra, ou usar OAuth.


## Atualização 2026-12-28: acesso offline seguro

Autorização offline de 30 dias no armazenamento seguro (Keystore no
Android), sem guardar senha, vinculada a usuário/dono/família e ao nível
de MFA já concluído; MFA pendente nunca é contornado. Logout, expiração,
revogação ao reconectar e troca de usuário apagam sessão, autorização e
cópia financeira local. Ações sensíveis exigem internet e sessão real.
Biometria/PIN opt-in nunca é contornada offline. Android:
`allowBackup=false`, cleartext desligado, `debuggable=false` e
privacidade em recentes (Android 13+) sem `FLAG_SECURE`. Dexie não é
cifrado campo a campo — sandbox + criptografia do aparelho + Keystore
para sessão/autorização; aparelho desbloqueado/root continua risco.
Detalhe completo em `docs/offline-seguro.md`.

## Auditoria completa 2026-12-29 (lista externa trazida pelo dono)

Verificação ao vivo (somente metadados): 63/63 tabelas públicas com RLS,
0 grant para anon, nenhuma policy `true`, nenhuma view pública, funções
SECURITY DEFINER com search_path fixo, bucket de backup privado. Webhook
Pluggy não existe (polling manual + cron). IDs bigint sequenciais no núcleo
são mitigados por RLS + PK composta (user_id,id) + FK composta; UUID já é
usado nas tabelas banco_*/mcp/consultor. Migrar o núcleo para UUID é
mudança arquitetural sem ganho proporcional hoje — não fazer sem plano.

Corrigido no código e publicado nesta rodada (29/12/2026, com backup
de metadados antes de cada DDL e aprovação do dono):
MCP exige aal2 de quem tem authenticator; privacidade MCP fail-closed e
cobrindo investimentos/empresa/patrimônio; descrição de Pix/banco sai
sanitizada/truncada com aviso de dado não confiável; destructiveHint
honesto em editar/bater ponto; rate limit e teto de corpo no MCP;
auditoria MCP sem mensagem crua e com ferramenta validada; chave MCP
nasce só leitura; banco-conectado barra membro só-ver nas escritas,
filtra privado_de de outra pessoa e valida host do `next` da Pluggy,
com cooldown de sincronizar/conectar; push de vencimento respeita
privado_de; backup automático cobre as tabelas novas e pagina com ordem
estável; deep link malformado não derruba a inicialização; await nas
travas de ação sensível; consentimento OAuth valida destino https e
mostra o host; Privacidade e Data Safety declaram IA/MCP, notificações
bancárias, FCM/push, voz e câmbio. Migração
`20261229_seguranca_auditoria.sql` (aplicada): default ACL sem anon,
revoga TRUNCATE etc., policies to authenticated, consultor_auditar com
vínculo, chave MCP só-leitura/expiração/revogação terminal e exclusão de
conta apagando privado do membro + credencial do Vault e preservando
aceites anonimizados. Suplemento `20261229_seguranca_suplemento.sql`
(aplicado na conclusão, idempotente): anon fora das 28 sequences
existentes, authenticated sem UPDATE/setval em sequence, default ACL de
tabelas futuras sem TRUNCATE/REFERENCES/TRIGGER/MAINTAIN para
authenticated, default de funções futuras sem EXECUTE para anon e
EXECUTE revogado de public/anon nas funções de trigger e em
tem_premium/tem_consultor (prévias de convite mantêm anon de propósito).
Resíduo conhecido: o default ACL do papel `supabase_admin` ainda concede
tudo a anon/authenticated e o papel `postgres` da Management API não
pode alterá-lo (sonda com rollback: 42501). Mitigação: migrações deste
repo criam como postgres e revogam explicitamente; tabela criada pelo
painel exige revoke manual conferido no catálogo.

Lacunas 1–5 fechadas na conclusão de 29/12/2026: (1) Stripe versionado,
auditado e republicado com a migração de idempotência aplicada, mas
cobrança continua desligada (`STRIPE_COBRANCA_ATIVA` não definida) —
falta decisão do dono e conta/preços live antes de cobrar qualquer
coisa; (2) escrita MCP nasce como pedido pendente aprovado no app
(`confirmar=true` sozinho não executa); (3) OAuth nasce só leitura, com
lista/revogação de concessões na UI (ressalva: o claim `client_id`/`azp`
do token OAuth ainda não foi confirmado em token real — sem ele, o
fail-safe é só leitura); (4) exportação completa gerada no servidor
(`meus-dados`, verify_jwt=true, fail-closed, incluindo
`familia_transferencias` e `consultor_auditoria` de quem é parte);
(5) exclusão de conta reautentica com senha (token ≤ 5 min) e chama
DELETE /items na Pluggy antes da cascata. Restam: (6) sem captcha, staging, PITR, Sentry,
WAF, Play Integrity/App Attest, passkeys, iOS nativo nem pentest —
dependem de conta/custo/decisão do dono; (7) OCR baixa leitor de CDN
(empacotar local antes da loja); (8) leitura de notificação bancária
precisa allowlist no Java, expiração/limpeza de pendentes e decisão de
flavor para a Play; (9) dono da família não transfere propriedade nem
sai; histórico fica com o dono; (10) retenção de auditoria/logs sem prazo
definido. Antes de beta aberto: itens 1–5 + Brevo + senha única +
authenticator. Antes de milhares/lojas: captcha, staging, PITR/backup
offsite, monitoramento com scrubbing, jurídico, pentest IDOR/RLS.

### Stripe (checkout e webhook)

As funções legadas fora do repo foram identificadas pela Management API
e recuperadas do bundle deployado em 2026-12-29: slug `dynamic-action`
(nome no painel `criar-checkout`, v10, verify_jwt ligado) e slug
`hyper-action` (nome `stripe-webhook`, v9, verify_jwt desligado). O
código auditado vive em `supabase/functions/dynamic-action/` e
`supabase/functions/hyper-action/`, com entradas no `config.toml`
(checkout `verify_jwt = true`; webhook `false`, autenticado pela
assinatura HMAC do Stripe). Republicadas na conclusão de 29/12/2026
(checkout v11 verify_jwt=true; webhook v10 verify_jwt=false), com a
cobrança desligada e teste sem auth: checkout exige JWT (401) e webhook
com assinatura inválida recusa (400) sem gravar evento nem conceder plano.

**Cobrança desligada por padrão.** Sem o secret
`STRIPE_COBRANCA_ATIVA=true`, o checkout responde 503 sem falar com o
Stripe e o webhook confere a assinatura e confirma o evento sem alterar
`assinaturas` (evento de teste nunca concede plano). Não ligar sem
decisão do dono: conta Stripe live/CNPJ, preços de produção, termos e
política de reembolso/cancelamento publicados.

Riscos da versão legada corrigidos no código: success/cancel_url usavam
o header Origin cru (agora só origem da allowlist
`STRIPE_ALLOWED_ORIGINS`, padrão = domínio atual do app; CORS sem `*`);
price IDs de teste hardcoded (agora só secrets `STRIPE_PRICE_*`, plano/
ciclo em allowlist fechada); webhook confiava em `metadata.plano` com
padrão premium e gravava `ativa` sem conferir pagamento (agora o plano
é derivado do price_id da assinatura contra a allowlist do servidor,
status/período vêm de GET na API do Stripe, price desconhecido não
concede nada); sem idempotência (agora event id durável em
`stripe_eventos_processados`, migração `20261229_stripe_eventos.sql`,
aplicada em 29/12/2026); assinatura sem tolerância explícita (agora
HMAC sobre corpo cru, janela de 5 min, tempo constante); erros do banco
eram engolidos com 200 (agora 500 para o Stripe reenviar); sem teto de
corpo/rate limit; mensagens de erro e log com detalhe interno (agora
genéricos, log só com código/tipo). Checkout não usa service_role
(checagem de assinatura existente via RLS com o JWT do usuário,
bloqueia checkout duplicado, Idempotency-Key por usuário/plano/hora);
webhook usa service_role só em `assinaturas` e
`stripe_eventos_processados`, valida UUID e cruza o dono existente, e
rejeita evento cujo livemode diverge do modo da chave secreta.

Para cobrar um dia, nesta ordem: (1) migração de idempotência já
aplicada; (2) criar produtos/preços live no Stripe e gravar os
secrets `STRIPE_SECRET_KEY` (live), `STRIPE_WEBHOOK_SECRET` e os quatro
`STRIPE_PRICE_*`; (3) apontar o endpoint de webhook do Stripe para a
função `hyper-action` (eventos checkout.session.completed e
customer.subscription.updated/deleted); (4) funções já republicadas
preservando verify_jwt do `config.toml` (republicar de novo se o código
mudar); (5) testar em modo teste com a
flag ligada só em ambiente controlado; (6) ligar
`STRIPE_COBRANCA_ATIVA=true` e atualizar a página de Planos/termos.
Republicar com a flag desligada é seguro mesmo antes da migração.

### Runbook mínimo de incidente
1. Conter: revogar chaves MCP e sessões (Sair de todos), desativar
   credenciais Pluggy afetadas, rotacionar segredos de cron e, se houver
   suspeita no service_role, rotacionar no painel Supabase e republicar
   as funções. 2. Preservar: baixar backup mais recente e logs da
   plataforma sem apagar nada. 3. Avaliar: quais usuários/dados, desde
   quando, com evidência. 4. Comunicar: titulares afetados e ANPD nos
   prazos da LGPD, com texto simples do que houve e o que fazer (trocar
   senha, revogar banco/IA). 5. Corrigir, testar isolamento A/B e só
   reabrir depois da causa fechada. Manutenção programada: avisar no app
   e por e-mail quando o SMTP estiver ativo.
