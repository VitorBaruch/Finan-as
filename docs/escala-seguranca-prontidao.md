# Escala e segurança sem custo — o que foi preparado e o que falta decidir

Rodada de 29/12/2026. Regra da rodada: **nenhum serviço externo foi
ativado, nenhum segredo entrou no código, nada foi publicado**. Tudo
abaixo ou já funciona local/grátis, ou está pronto atrás de flag
desligada esperando conta/decisão do dono. Offline, demonstração e
privacidade foram preservados (na demo, diagnóstico e backup externo
não gravam nem exportam nada real).

## 1. OCR local empacotado (feito, sem custo)

Antes: worker, núcleo WASM e idioma português vinham de CDN na
primeira foto (internet obrigatória, terceiro no caminho e CSP de
produção tendendo a bloquear na web). Agora os arquivos vão na mesma
origem, copiados no build do `node_modules`
(`scripts/preparar-ocr.mjs`, roda em `prebuild`/`predev`;
`public/ocr/` é gerado e está no `.gitignore`):

| Peça | Tamanho cru | Quando baixa |
|---|---:|---|
| `worker.min.js` | 111 KB | primeira foto |
| núcleo SIMD-LSTM **ou** LSTM (fallback) | 3,9 MB cada | primeira foto (só uma variante) |
| `por.traineddata.gz` (4.0.0_best_int, mesmo modelo do CDN) | 1,4 MB | primeira foto |
| **Total no APK/AAB** | **8,9 MB crus (~4,3 MB comprimidos)** | vai no pacote |
| **Primeira foto na web** | **~5,4 MB crus (~2,9 MB com gzip)** | depois fica no cache do SW, offline |
| Carregamento inicial do app | **0** | import dinâmico + `/ocr/` fora do precache |

Decisões: só as duas variantes LSTM entram (o pacote inteiro do
`tesseract.js-core` tem 44 MB); `src/ocr/motorOcr.ts` sonda SIMD e
aponta o `corePath` direto ao arquivo, então a variante
relaxed-simd — não empacotada — nunca é pedida. `workerBlobURL:
false` + `'wasm-unsafe-eval'` na CSP (`vercel.json`) são o que
permite o worker/WASM locais sem abrir `unsafe-eval`. Licenças
Apache-2.0 acompanham os binários. Ao subir a versão maior do
Tesseract, trocar o `v7` no script, em `motorOcr.ts` e no cache do
`public/sw.js`.

Verificado: build gera `dist/ocr/v7/` completo; o idioma empacotado
leu uma imagem de teste ("Mercado 150,00 / Aluguel 1000,00") em
Node com os mesmos bytes. **Falta** o teste da foto real no
navegador e no APK (worker do navegador não roda em Node) — fazer
antes de divulgar a função, junto do teste no aparelho do checklist
de ativação. Limite que continua: letra cursiva livre erra; a tela
já mostra confiança e texto editável.

## 2. Captcha pronto, desligado sem chave

`src/cloud/captcha.ts` + `src/components/Captcha.tsx`: Turnstile ou
hCaptcha, widget e `options.captchaToken` já ligados em entrar,
cadastrar, recuperar senha, reenviar confirmação **e** nas
reautenticações (trocar senha, excluir conta) — sem isso, ligar o
captcha no servidor quebraria essas duas telas. Sem
`VITE_CAPTCHA_SITE_KEY` no build: nenhum script de terceiro é
pedido, nenhum widget aparece, comportamento idêntico ao de hoje.
A CSP já libera os domínios dos dois provedores para a ativação não
exigir outro deploy de header.

Para ligar (conta grátis do dono; segredo só no painel):
1. Criar conta no provedor e widget para o domínio do app.
2. Definir `VITE_CAPTCHA_PROVEDOR` + `VITE_CAPTCHA_SITE_KEY`
   (chave pública) no build e **publicar primeiro**.
3. Conferir o widget aparecendo e o login funcionando.
4. Só então ativar o captcha no Supabase Auth com o segredo.
Inverter 2 e 4 tranca o login de todo mundo. Testar cadastro e
recuperação com conta descartável depois de ligar.

## 3. Monitoramento de erros sem dado pessoal

`src/infra/monitoramento.ts` + tela de erro (`LimiteErro`): erros de
janela, promessas rejeitadas e quebra de tela são **sanitizados**
(e-mail, CPF/CNPJ/telefone, UUID, JWT/token, URL com query, valores em R$ e
sequências longas viram marcadores; rota sem query/ids; mensagem
truncada) e guardados só neste aparelho (últimos 50, com
deduplicação). Em Configurações → Backup → Diagnóstico de erros a
pessoa baixa o JSON e manda a quem for ajudar. **Nada sai do
aparelho por padrão.**

Pronto para depois: `VITE_MONITORAMENTO_ENDPOINT` (só https) faz o
mesmo payload sanitizado ser enviado (sendBeacon, máx. 20 por
abertura). Antes de apontar para um serviço de verdade (ex.:
Sentry, que tem camada gratuita — conferir limites atuais):
- [ ] Scrubbing no servidor também (a sanitização daqui é a 1ª camada).
- [ ] Sem replay de sessão, sem anexo de tela, sem `sendDefaultPii`.
- [ ] Retenção curta definida e acesso só do dono.
- [ ] Atualizar Privacidade/Data Safety antes de ligar.

## 4. Backup externo agendado local

Configurações → Backup → "Cópia fora do app, com lembrete"
(`src/db/backupAgendado.ts`): frequência semanal/mensal, aviso na
tela Hoje quando vence (só para quem ligou o lembrete;
`src/components/LembreteBackupExterno.tsx`), **salvar em pasta** (File System Access, Chrome/Edge
no computador) ou **compartilhar cópia** (menu do celular: Drive,
e-mail para si). Baixar backup pelo botão de sempre também conta
como cópia feita. Limite honesto, dito na tela: com o app fechado
nada exporta sozinho — navegador não escreve em pasta externa sem a
pessoa escolher. O backup automático diário do servidor continua;
esta é a cópia que sai do projeto (protege contra perder a conta).

## 5. Passkeys: suporte real, atrás de flag desligada

O supabase-js instalado já traz a cerimônia completa
(`signInWithPasskey`, `registerPasskey`, listar/excluir) —
`src/cloud/passkeys.ts` + botão na tela de login + seção em
Configurações → Segurança, **só aparecem com
`VITE_PASSKEYS_ATIVAS=true`** e aparelho com WebAuthn. Desligado por
padrão porque falta o lado do servidor: configurar RP ID/origens no
Supabase Auth para o domínio do app e testar. No Android empacotado
a origem é `https://localhost`, que não casa com o RP ID do domínio
web — lá passkey exige integração nativa (Credential Manager +
Digital Asset Links), frente do Antigravity; o botão nem aparece no
app instalado. Checklist para ligar:
- [ ] Configurar passkeys no painel do Supabase (RP ID = domínio).
- [ ] Testar em staging com conta descartável: cadastrar, sair,
      entrar, excluir; confirmar que quem tem TOTP continua caindo
      na regra de MFA.
- [ ] Manter senha + authenticator como caminho de volta e avisar
      na tela (já está no texto do card).
- [ ] Só então `VITE_PASSKEYS_ATIVAS=true` no build web.

## 6. Checklists do que exige conta/custo/decisão (nada ativado)

Preços citados são os levantados em 26/12/2026
(`docs/capacidade-e-escala.md`) — conferir antes de pagar.

### Staging (antes de beta aberto)
- [ ] Segundo projeto Supabase só de teste (camada gratuita serve
      para começar; conferir o limite de projetos da organização) —
      branching do Supabase é recurso pago, não assumir.
- [ ] Migrações aplicadas nele a cada mudança de esquema; dados
      fictícios, nunca cópia de produção com dado real.
- [ ] Build de preview na Vercel apontando para o staging
      (variáveis separadas por ambiente; chave de produção nunca no
      preview).
- [ ] Roteiro mínimo: cadastro+confirmação, login+MFA, sync A/B,
      família só-ver/pode-lançar, backup/restaurar, excluir conta,
      OCR, captcha e passkey quando ligarem.

### Supabase Pro / PITR (quando o Free apertar)
Gatilhos: banco perto de 500 MB, egress estourando, pausa por
inatividade virando risco, ou gente de verdade dependendo do app.
- [ ] Pro (US$ 25/mês em 26/12): sem pausa, disco/egress maiores,
      backup diário de 7 dias, HIBP (senha vazada) disponível.
- [ ] PITR é add-on pago sobre o Pro, preço por janela de retenção
      — conferir no painel na hora; só faz sentido com receita ou
      muitos usuários, e **não substitui** a cópia fora do projeto
      (seção 4).
- [ ] Ligar HIBP e revisar rate limits ao subir de plano.

### WAF / borda
Hoje: headers + CSP na Vercel, rate limits do Supabase Auth,
honeypot e espera de e-mail no login. Antes de milhares:
- [ ] Captcha ligado (seção 2) — é a primeira barreira de abuso.
- [ ] Avaliar Cloudflare na frente do domínio (camada gratuita tem
      regras básicas; exige domínio próprio e mexer no DNS) ou o
      firewall da Vercel no plano pago — decidir com o domínio
      definitivo, não antes.
- [ ] Alertas de uso do Supabase/Vercel ligados (egress, invocações)
      para abuso aparecer como número, não como fatura.

### Pentest / revisão de segurança externa
- [ ] Escopo mínimo: IDOR/RLS entre contas A/B (família, consultor,
      privado), MCP/OAuth, convites, upload/anexo, rate limit de
      auth, headers/CSP, APK (exported components, deep links).
- [ ] Fazer contra **staging**, com contas descartáveis e janela
      combinada; nunca contra produção sem aviso.
- [ ] Orçamento é externo e variável — pedir proposta com escopo
      fechado; corrigir e retestar os achados críticos antes de
      abrir para estranhos.

### Play Integrity (Android)
A API em si é gratuita, mas exige trabalho nativo + servidor:
- [ ] Plugin nativo (Antigravity) pedindo o token de integridade
      com nonce do servidor; verificação numa Edge Function com a
      chave da conta de serviço (secret, nunca no app).
- [ ] Usar como sinal de risco (ex.: exigir captcha/reauth), nunca
      como trava única — aparelho sem Play Services e uso offline
      precisam continuar funcionando.
- [ ] Só depois da conta de desenvolvedor Play (custo único do
      dono, US$ 25 conhecidos) e do app publicado; antes disso é
      cerimônia sem onde verificar.

## Resumo de custos futuros (ordem provável)
1. R$ 0: captcha (conta grátis), staging em projeto free, diagnóstico
   local, backup externo agendado, OCR local — prontos nesta rodada.
2. Brevo grátis → Starter (~US$ 9/mês) quando o e-mail apertar.
3. Supabase Pro (~US$ 25/mês) + Vercel Pro (~US$ 20/mês) quando
   virar produto/comercial ou o Free apertar; PITR por cima, se
   fizer sentido.
4. Pontuais: conta Play (~US$ 25 uma vez), domínio próprio,
   pentest com escopo fechado.
