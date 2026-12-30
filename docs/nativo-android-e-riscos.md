# Android Nativo — Arquitetura, Push FCM, Notificações Bancárias e Riscos Play Store

> **Decisão do dono (29/12/2026): loja fica para depois, sem previsão.**
> Os riscos de revisão abaixo são registro para uma decisão futura,
> não promessa de envio próximo. Sem aplicativo para iPhone.

Documentação técnica da camada nativa Android (`com.vitorbaruch.financasfamilia`) gerada com Capacitor 9, sem alterar regras de cálculo, categorização, textos jurídicos ou esquema do Supabase.

## 1. Permissões declaradas em `AndroidManifest.xml`

| Permissão / Serviço | Finalidade | Observação |
|---|---|---|
| `INTERNET` | Sincronização Supabase e banco conectado (Pluggy) | Mínima obrigatória |
| `RECORD_AUDIO` | Lançamento por voz (somente ao tocar no microfone) | Runtime permission |
| `POST_NOTIFICATIONS` | Avisos de vencimento, reunião e lembrete de ponto | Android 13+, opt-in |
| `USE_BIOMETRIC` | Trava biométrica opcional de abertura/retorno | Opt-in em Configurações |
| `BankNotificationService` (`BIND_NOTIFICATION_LISTENER_SERVICE`) | Leitura opcional de alertas de apps bancários escolhidos pelo usuário | Opt-in estrito, desligado por padrão |
| `SCHEDULE_EXACT_ALARM` | **Removida** (`tools:node="remove"`) | Evita restrição da Play Store |

Segurança de manifesto: `android:allowBackup="false"` e `android:usesCleartextTraffic="false"`.

## 2. Push nativo (Firebase Cloud Messaging — FCM)

- **Sem alterar esquema do Supabase**: o token FCM do aparelho é salvo na tabela já existente `push_subscriptions` (RLS dono-apenas) com:
  - `endpoint = "fcm://android/<token>"`
  - `p256dh = "fcm-native"`
  - `auth = "android"`
  - `aparelho = "App Android (FCM)"`
- **Sem duplicar Web Push**: no app instalado (`Capacitor.isNativePlatform()`), `src/pwa/avisosPush.ts` delega para `src/nativo/pushNativo.ts` e o Service Worker não é registrado (`src/main.tsx`). Na web/PWA, nada muda.
- **Backend (`supabase/functions/avisos-vencimento/index.ts`)**: linhas `https://...` continuam usando Web Push (VAPID); linhas `fcm://android/...` usam **FCM HTTP v1** autenticado por OAuth2 RS256 via WebCrypto.
- **Lembretes de reunião e ponto**: agendados localmente via `@capacitor/local-notifications` com agendamento inexato (sem `SCHEDULE_EXACT_ALARM`) nos canais `vencimentos` e `lembretes`, abrindo `/#/vencimentos`, `/#/casal` ou `/#/meu-trabalho` ao tocar.

### Segredos fora do repositório (como ativar FCM em produção)
1. No Firebase Console, crie/selecione o projeto Android com pacote `com.vitorbaruch.financasfamilia`.
2. Baixe `google-services.json` e salve localmente em `android/app/google-services.json` (**nunca commitar** — listado no `.gitignore`). O `android/app/build.gradle` aplica `com.google.gms.google-services` automaticamente quando o arquivo existe, e compila normalmente sem ele.
   - **Obrigatório junto:** definir `VITE_FCM_CONFIGURADO=true` no ambiente do build web que vai para o Android (ex.: `.env.local`). Sem o `google-services.json`, chamar `PushNotifications.register()` fecha o app com exceção nativa (FirebaseApp não inicializado) — foi o bug do APK 1.1.0 ao tocar em "Ativar avisos". Por isso `src/nativo/pushNativo.ts` só aciona o plugin com a flag ligada; sem ela, o estado é `indisponivel` e a tela explica, sem fechar. Nunca ligar a flag num build sem o arquivo.
3. No Firebase Console → Contas de serviço, gere uma chave JSON de conta de serviço e salve como secret no Supabase:
   ```bash
   supabase secrets set FCM_SERVICE_ACCOUNT_JSON='<conteudo-do-json-em-uma-linha>'
   ```
4. Re-implante a Edge Function `avisos-vencimento`.

## 3. Leitura de notificações de banco (`NotificationListenerService`) — Risco de Revisão Play Store

### Garantias técnicas implementadas
- **Desligado por padrão** (`enabled = false`, lista de bancos vazia).
- **Permissão explícita**: o usuário precisa abrir manualmente *Acesso a notificações* do Android e autorizar o app.
- **Allowlist fixa no Java** (`BankNotificationPolicy.ALLOWED_BANK_PACKAGES`, 17 bancos/fintechs): o serviço só captura pacote dessa lista **e** marcado pela pessoa. A tela/JavaScript não consegue ampliar a lista — `setConfig`/`getConfig` filtram qualquer pacote fora dela, e preferência antiga/adulterada é limpa ao ler. Espelho da lista em `src/nativo/notificacoesBanco.ts` (`BANCOS_SUPORTADOS`): banco novo entra nos dois lugares.
- **Bloqueio fixo (hardcoded) de mensageiros pessoais**: WhatsApp, WhatsApp Business, Telegram, Signal, Instagram, Messenger, Discord, SMS, Gmail, Outlook, Slack, Teams etc. são descartados na primeira linha antes de ler título ou texto.
- **Filtro monetário**: só captura notificações contendo valor em reais (`R$ ...`); resumo de grupo (`FLAG_GROUP_SUMMARY`) é ignorado para não duplicar o aviso individual.
- **Mínimo guardado, com prazo**: pendente fica só no aparelho, título até 120 e texto até 240 caracteres, com CPF/CNPJ, e-mail, final de cartão e sequências longas de dígitos mascarados antes de gravar (valor e contraparte ficam, são o que a tela usa). No máximo 50 pendentes, **expirando em 7 dias** — vencido é apagado ao listar, ao capturar outro e ao mudar a configuração. Desligar o opt-in apaga todos os pendentes; desmarcar um banco apaga os pendentes dele. A assinatura de dedupe em memória é hash SHA-256, não o texto.
- **Teste da política**: `android/app/src/test/java/com/vitorbaruch/financasfamilia/BankNotificationPolicyTest.java` (allowlist, bloqueio, expiração, mascaramento) — rodar `cd android && ./gradlew testDebugUnitTest` no build do APK (Antigravity).
- **Processamento local**: extrai valor, tipo (despesa/receita), meio (Pix/crédito/débito) e contraparte (loja ou quem enviou o Pix) no aparelho e entrega ao motor existente `sugerirCategoriaComConfianca` (`src/domain/categorizacao.ts`), sempre aguardando toque em **Lançar provisório** ou **Ignorar**. Saldo, limite, fatura e Pix agendado não viram lançamento.
- **Complemento do Pluggy, não alternativa**: confirmado, o lançamento nasce **provisório já realizado** (tags `notificacao-banco` + `provisorio-aguardando-pluggy`, conta conferida/sugerida pelo banco+meio), adiantando o até-1-dia do Pluggy. Quando a sincronização trouxer a mesma transação, concilia por valor/data/contraparte/conta/tipo e troca a tag de estado por `banco-conectado` — sem duplicar saldo nem acerto (desenho completo em `docs/banco-conectado-pluggy.md`). Confirmar depois que o Pluggy já lançou também não duplica (dedupe reverso no cliente).

### Limites por plataforma (dito na tela)

| Onde | Leitura de notificação do banco | Por quê |
|---|---|---|
| App Android instalado | Sim, opt-in | `NotificationListenerService` com permissão explícita "Acesso a notificações" + bancos marcados |
| Web / PWA (navegador, tela inicial) | **Não** | Navegador não permite ler notificação de outro aplicativo; o card explica e o Pluggy segue valendo |
| iOS (web/PWA ou app) | **Não** | iOS não expõe leitura de notificações de outros apps |

Mesmo no Android: sem a permissão do sistema, sem marcar o banco, ou com o aviso desligado/silenciado no app do banco, nada é capturado; e nada entra sem a pessoa confirmar cada lançamento.

### Risco de revisão na Google Play Store (LEIA ANTES DE PUBLICAR)
> **Atenção:** A declaração de `BIND_NOTIFICATION_LISTENER_SERVICE` costuma disparar revisão manual rigorosa na Google Play Store (Política de Permissões Sensíveis / Dados do Usuário).

- O Google Play pode **rejeitar** o envio se considerar que a leitura de notificações de outros apps não é uma funcionalidade principal claramente demonstrada, ou pode exigir:
  1. Vídeo demonstrando o fluxo opt-in, a explicação clara antes de abrir as configurações do sistema e o uso exclusivamente para finanças.
  2. Declaração explícita na Política de Privacidade e na seção *Data safety* informando que o acesso é opcional, processado no aparelho e não coleta mensagens pessoais.
- **Estratégia recomendada para publicação segura na loja:**
  - Para uso próprio (APK debug / distribuição direta): manter o `BankNotificationService` ativo.
  - Se a Play Store questionar ou rejeitar na revisão: remover o bloco `<service android:name=".BankNotificationService" ... />` do `AndroidManifest.xml` em um *build flavor* `playStore` (o app continua funcionando 100% com Open Finance/Pluggy, voz, OCR e OFX/CSV).

## 4. Biometria e Armazenamento Seguro de Sessão

- **Biometria opcional**: trava na abertura (`iniciarNativo()`) e retrava ao voltar do segundo plano após 60 segundos (`appStateChange`).
- **Sessão cifrada (`SecureStoragePlugin.java` + `src/nativo/sessaoSegura.ts`)**: tokens de sessão do Supabase (`sb-*`) são cifrados com **AES-256-GCM via Android Keystore** (chave gerada no hardware do aparelho, nunca exportável) e migrados automaticamente do `localStorage` na primeira abertura nativa.

## 5. Comandos de build

```bash
# 1. Testes unitários e build web
npm test
npm run build

# 2. Sincronizar web -> Android
npx cap sync android

# 3. APK debug instalável
cd android
./gradlew assembleDebug
# Saída: android/app/build/outputs/apk/debug/app-debug.apk

# 4. AAB release unsigned (para assinatura posterior fora do repo)
./gradlew bundleRelease
# Saída: android/app/build/outputs/bundle/release/app-release.aab
```
