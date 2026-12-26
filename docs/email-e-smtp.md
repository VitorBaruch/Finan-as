# E-mail do app: templates, SMTP próprio e limites

Estado em 26/12/2026, conferido na config do Supabase Auth (Management API):

- **Sem SMTP próprio.** O Supabase usa o provedor padrão dele, que é só para
  teste: **2 e-mails por hora no projeto inteiro** e entrega apenas para
  endereços da equipe do projeto. Cadastro/confirmação/recuperação para
  usuários de verdade **não funciona direito assim** — é o gargalo nº 1.
- **Templates pt-BR prontos** em `supabase/templates/` (confirmação,
  recuperação, convite, magic link e troca de e-mail), na identidade
  Colorido. **Mas ainda não aplicados**: no plano free, o Supabase bloqueia
  editar template enquanto o provedor padrão estiver ativo (erro
  `entitlement_required` da Management API, confirmado na prática).
  Assim que o SMTP próprio existir, um comando aplica tudo:
  `python3 scripts/aplicar-templates-email.py`
- **Regra de senha já está forte no servidor**: mínimo 8 caracteres com
  minúscula + maiúscula + número + símbolo. O app agora explica essa regra
  antes e traduz os erros (ver `src/cloud/errosAuth.ts`).

## A verdade sobre "sem domínio próprio"

Não existe remetente bonito e livre sem domínio. As opções reais:

| Caminho | Custo | Sem domínio? | Limite grátis | Remetente que a pessoa vê |
|---|---|---|---|---|
| **Brevo** (recomendado para começar hoje) | R$ 0 | **Sim**, com remetente verificado por código | 300 e-mails/dia | Nome certo, mas o Brevo **troca o domínio por `@brevosend.com`** (ex.: `algo@5000001.brevosend.com`) porque Gmail/Hotmail não podem ser autenticados |
| Resend | R$ 0 | Não para usuários reais: sem domínio verificado, só envia de `onboarding@resend.dev` **para o seu próprio e-mail** | 3.000/mês, teto de 100/dia | Com domínio: `nao-responda@seudominio` (o ideal) |
| Supabase padrão (hoje) | R$ 0 | — | 2/hora, só equipe do projeto | Remetente do Supabase, templates em inglês travados |

Ou seja, com todas as letras: **hoje, sem domínio, o Brevo resolve o
funcionamento** (confirmação e recuperação chegam para qualquer pessoa,
300/dia), mas o endereço do remetente fica feio e menos confiável.
**O menor passo para resolver de vez é comprar um domínio** (um `.com.br`
ou `.com` custa na ordem de dezenas de reais por ano; confira o preço na
hora no Registro.br ou num registrar) e autenticá-lo no Brevo ou no Resend
com os registros DNS que eles mostram (DKIM/SPF/DMARC). Aí o remetente vira
`Finanças da Família <nao-responda@seudominio>` e some o `@brevosend.com`.
Nenhuma troca de código é necessária depois: é só repetir o comando de
configuração com o novo remetente.

## Passo a passo — Brevo (sem domínio, hoje)

Você cria a conta e a chave; ninguém deve criar em seu nome nem receber a
chave por chat. Guarde a chave no seu gerenciador de senhas.

1. Crie a conta gratuita no Brevo (plano Free, sem cartão). Se o envio
   transacional pedir ativação/aprovação da conta, conclua o que a tela
   pedir — conta nova pode precisar dessa liberação antes de enviar.
2. **Verifique o remetente**: `Settings > Senders, Domains, IPs > Senders >
   Add a sender`. From name: `Finanças da Família`. From email: o seu
   e-mail (o que você lê). Salve e digite o **código de 6 dígitos** que
   chega nesse e-mail, depois `Verify sender`.
   (Guia oficial: https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email)
3. **Pegue o login e a chave SMTP**: `Settings > SMTP & API`, aba **SMTP**.
   Anote o **login SMTP** mostrado ali (contas novas: algo como
   `xxxx@smtp-brevo.com`; não é o remetente). Clique em
   **Generate SMTP key** e copie a **chave SMTP** — atenção: é a chave
   SMTP, **não** a API key (são credenciais diferentes e o relay só aceita
   a SMTP). Cole direto no passo 4, sem passar por chat/arquivo.
   (Guia oficial Brevo+Supabase: https://developers.brevo.com/docs/supabase-smtp-integration)
4. **Aplique no Supabase** — escolha um dos dois jeitos:

   **Jeito A (script pronto, a chave não aparece na tela nem no histórico):**
   ```bash
   cd codigo
   python3 scripts/configurar-smtp.py --provedor brevo \
       --remetente-email SEU_EMAIL_VERIFICADO \
       --smtp-usuario LOGIN_SMTP_DA_ABA_SMTP \
       --aplicar-templates
   ```
   O script pede a chave com entrada oculta, grava host
   `smtp-relay.brevo.com`, porta 587, remetente, limite de 30 e-mails/hora
   (`rate_limit_email_sent`) e em seguida aplica os templates pt-BR,
   conferindo tudo relendo a config sem imprimir a senha.

   **Jeito B (Dashboard do Supabase, colando você mesmo):**
   `Authentication > Emails > SMTP Settings` → Enable custom SMTP →
   Sender name `Finanças da Família`, Sender email = seu e-mail verificado,
   Host `smtp-relay.brevo.com`, Port `587`, Username = login SMTP,
   Password = chave SMTP → Save. Depois `Authentication > Rate Limits` e
   confirme o limite de e-mails (ao ativar pelo Dashboard ele sobe para
   30/hora). Por fim rode `python3 scripts/aplicar-templates-email.py`
   (ou peça para rodarem) para gravar os templates pt-BR.
5. **Teste de verdade**: crie uma conta com outro e-mail seu, confirme pelo
   link, saia, use "Esqueci minha senha" e confira remetente, assunto em
   português e caixa de spam. Se cair em spam no começo, é o preço do
   remetente sem domínio — some quando autenticar um domínio.

Limites do Brevo Free: **300 e-mails/dia** (transacionais contam junto),
sem cartão; o limite do Supabase fica em 30/hora por nossa configuração,
bem abaixo disso. Sem domínio autenticado, o Brevo substitui o domínio do
remetente por `@brevosend.com` para manter a entrega no Gmail/Yahoo
(https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication).

## Passo a passo — Resend (quando tiver domínio)

1. Conta gratuita no Resend: **3.000 e-mails/mês, teto de 100/dia**
   (https://resend.com/pricing).
2. `Domains > Add Domain`: informe seu domínio e crie no DNS os registros
   que o Resend mostrar (DKIM/SPF); aguarde o status **Verified**.
3. `API Keys > Create API Key`: permissão só de envio, restrita ao domínio.
   Essa API key é a "senha" do SMTP.
4. Aplique:
   ```bash
   python3 scripts/configurar-smtp.py --provedor resend \
       --remetente-email nao-responda@SEU_DOMINIO \
       --aplicar-templates
   ```
   (Host `smtp.resend.com`, porta 465, usuário fixo `resend`, senha = API
   key. Guia oficial: https://resend.com/docs/send-with-supabase-smtp)
5. Sem domínio verificado o Resend **não** serve para usuários reais:
   `onboarding@resend.dev` só entrega para o e-mail da sua conta Resend.

## Depois que o SMTP estiver ativo

- Rode `python3 scripts/aplicar-templates-email.py` se ainda não rodou:
  grava os 5 templates pt-BR e relê a config conferindo assunto e link.
- O limite de envio deixa de ser 2/hora; fica o que configurarmos
  (padrão do script: 30/hora, teto do provedor por cima). Referência:
  https://supabase.com/docs/guides/auth/auth-smtp
- Se um dia trocar de provedor/domínio, repita o script com os novos
  valores; templates e app não mudam.
- **Nunca** coloque a chave SMTP/API em código, `.env` do front, repo ou
  chat. Ela vive só no gerenciador de senhas e na config do Supabase Auth.
