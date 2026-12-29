# Checklist de ativação — passos do dono no PC

Criado em 29/12/2026. **Nada desta lista foi feito ainda** — são os
passos que dependem de conta, senha ou aparelho do Vitor. Nenhuma
chave/senha vai para chat, código ou arquivo do repositório: segredo
mora no gerenciador de senhas e no painel do serviço. Detalhes em
`docs/email-e-smtp.md`, `docs/nativo-android-e-riscos.md`,
`docs/seguranca.md` e `docs/loja-play-store.md`.

## 1. Brevo / SMTP (e-mail de confirmação e recuperação)

Hoje o Supabase usa o provedor padrão de teste (2 e-mails/hora, só
equipe do projeto): cadastro de pessoa de verdade não funciona direito
sem isso. Brevo Free resolve sem domínio e sem custo (300 e-mails/dia;
remetente sai com `@brevosend.com` até autenticar um domínio próprio).

- [ ] Criar conta gratuita no Brevo (sem cartão) e concluir a ativação
      que a tela pedir, se pedir.
- [ ] Verificar o remetente: `Settings > Senders, Domains, IPs >
      Senders > Add a sender` — From name `Finanças da Família`, From
      email o seu e-mail; digitar o código de 6 dígitos que chega nele.
- [ ] Pegar login e chave SMTP: `Settings > SMTP & API`, aba **SMTP**
      (login tipo `xxxx@smtp-brevo.com`); **Generate SMTP key** e
      guardar a chave SMTP no gerenciador de senhas. É a chave SMTP,
      não a API key.
- [ ] Aplicar no Supabase pelo script (pede a chave com entrada oculta
      e já aplica os templates pt-BR):
      `python3 scripts/configurar-smtp.py --provedor brevo --remetente-email SEU_EMAIL_VERIFICADO --smtp-usuario LOGIN_SMTP --aplicar-templates`
- [ ] Testar de verdade: criar conta com outro e-mail seu, confirmar
      pelo link, sair, usar "Esqueci minha senha" e conferir remetente,
      assunto em português e caixa de spam.

## 2. Firebase / push com o app fechado (FCM)

Sem isso, aviso com o app Android fechado não chega (o app explica e
não fecha). Projeto Firebase é gratuito para este uso.

- [ ] Criar/selecionar o projeto no Firebase Console e registrar o app
      Android com o pacote `com.vitorbaruch.financasfamilia`.
- [ ] Baixar `google-services.json` e salvar **só localmente** em
      `android/app/google-services.json` (nunca commitar; já está no
      `.gitignore`).
- [ ] Só com o arquivo presente, definir `VITE_FCM_CONFIGURADO=true`
      no ambiente do build web que vai para o Android. **Nunca** ligar
      a flag num build sem o arquivo: foi o bug do APK 1.1.0 (app
      fechava ao tocar em "Ativar avisos").
- [ ] Gerar a chave JSON da conta de serviço (Firebase Console →
      Contas de serviço) e salvar como secret no Supabase:
      `supabase secrets set FCM_SERVICE_ACCOUNT_JSON='<json em uma linha>'`
      (colar direto no terminal, sem passar por chat/arquivo).
- [ ] Reimplantar a Edge Function `avisos-vencimento` (com aprovação).
- [ ] Testar no aparelho: ativar avisos, fechar o app, disparar um
      vencimento de teste e conferir que chega.

## 3. Senha única da conta

- [ ] Criar no gerenciador de senhas uma senha nova, única, com 12+
      caracteres (maiúscula, minúscula, número e símbolo) — diferente
      de e-mail, banco e qualquer outro serviço.
- [ ] Trocar em Configurações → Segurança e usar **Sair de todos os
      aparelhos** em seguida; entrar de novo só onde usa.
- [ ] Conferir que o e-mail da conta também tem senha única e
      verificação em duas etapas: quem controla o e-mail redefine a
      senha do app.

## 4. Authenticator (segundo fator TOTP)

- [ ] Em Configurações → Segurança, adicionar o authenticator (QR ou
      chave manual) e confirmar com o código de 6 dígitos.
- [ ] Adicionar um **segundo** authenticator de reserva (outro aparelho
      ou o gerenciador de senhas): o Supabase não gera códigos de
      reserva, e perder o único aparelho tranca a conta.
- [ ] Testar sair e entrar: com authenticator ativo, a conta só
      sincroniza depois do código (aal2), na web e no app.
- [ ] Repetir para a conta da Nicole, no aparelho dela.

## 5. APK / app no celular (Antigravity compila, dono testa)

- [ ] Antigravity compila em branch separada, com `versionCode`/
      `versionName` novos, sem `google-services.json`, keystore ou
      segredo no repositório; rodar também
      `cd android && ./gradlew testDebugUnitTest` (política de
      notificações bancárias).
- [ ] Instalar no celular e testar como app real: entrar (com
      authenticator), sincronizar, modo avião abrindo a cópia offline,
      lançamento offline subindo ao voltar a internet, demonstração em
      Configurações sem tocar nos dados reais.
- [ ] Testar a leitura de notificações bancárias: ligar o opt-in,
      marcar só o seu banco, fazer uma compra/Pix pequeno e conferir
      que o provisório aparece para confirmar; desligar e conferir que
      os pendentes somem. WhatsApp nunca pode aparecer ali.
- [ ] Decidir o destino da leitura de notificações na Play Store
      (manter, vídeo de demonstração para a revisão, ou flavor sem o
      serviço) antes de qualquer envio à loja. Conta de desenvolvedor
      Play é custo único do dono (US$ 25 conhecidos; conferir no
      cadastro) — nada foi comprado.

## 6. Nicole (família e banco dela)

- [ ] Confirmar que ela entrou na família com o login dela (nunca
      senha compartilhada) e o nível de acesso certo (pode lançar /
      só ver) em Configurações → Minha família.
- [ ] Banco dela: cada pessoa cria o próprio Pluggy Passport com o CPF
      dela e cola a credencial na conta dela; conferir se a conexão
      aparece e sincroniza, marcando também o cartão no consentimento
      se quiser fatura/limite (sem isso o Pluggy não traz cartão).
- [ ] Conferir nos dois aparelhos: lançamento de um aparece no outro,
      conta privada de um não aparece para o outro.
- [ ] Se um dia for transferir a propriedade da família para ela:
      sincronizar tudo antes, fechar o app nos outros aparelhos e usar
      Configurações → Minha família → Transferir a propriedade. Se a
      prévia bloquear por dados próprios antigos dela, não forçar —
      resolver com backup antes (ver `docs/retencao-e-auditoria.md`).

## 7. Antes de divulgar (resumo das dependências)

- [ ] Brevo funcionando (item 1) + senha única (3) + authenticator (4).
- [x] Migrações de 29/12/2026 aplicadas com backup e aprovação
      (suplemento de segurança, Stripe, meus-dados, MCP/OAuth e
      `20261229_familia_transferencia_retencao.sql`) e Edge Functions
      republicadas; rota pública `/excluir-conta` integrada.
- [x] Retenção: `select public.retencao_limpeza(true)` rodado em
      29/12/2026 — nada vencido (total 0). Agendar a limpeza real
      continua decisão do dono; nenhum cron foi criado.
- [x] OCR local empacotado (29/12/2026; ver
      `docs/escala-seguranca-prontidao.md`) — falta testar a foto
      real no navegador e no APK antes de divulgar a função.
- [ ] Conta de teste do revisor separada, declarações da loja e
      revisão jurídica — custo/decisão do dono, fora deste pacote.

## 8. Escala/segurança preparada, desligada (decisão sua para ligar)

Detalhe e ordem segura em `docs/escala-seguranca-prontidao.md`.
Nada disto foi ativado; nenhum segredo vai para o código.

- [ ] Captcha: criar conta grátis (Turnstile ou hCaptcha), publicar
      o build com a chave pública e só depois exigir no Supabase.
- [ ] Passkeys: configurar RP ID/origens no Supabase, testar em
      staging, só então ligar a flag no build web.
- [ ] Staging: segundo projeto Supabase de teste + preview na
      Vercel antes de beta aberto.
- [ ] Quando o Free apertar: Supabase Pro (e PITR só se fizer
      sentido), Vercel Pro se virar comercial.
- [ ] Antes de milhares/lojas: WAF/borda, pentest em staging com
      escopo fechado e Play Integrity com verificação no servidor.
