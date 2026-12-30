# Versão instalável e Play Store

Estado em 27/12/2026: projeto Android empacotado com Capacitor a partir do
mesmo código web, para o Vitor usar como aplicativo real no celular dele.
**Nada foi publicado em loja e nada foi comprado.**
**Decisão do dono (29/12/2026): Play Store/CNPJ/cobrança ficam para
depois, sem previsão, e não há aplicativo para iPhone.** Este doc é
registro técnico guardado, não promessa de publicação próxima. A web
pode servir como acesso eventual pelo navegador.

## Como está montado

- `capacitor.config.ts` — app `com.vitorbaruch.financasfamilia`, nome
  "Finanças da Família", `webDir: dist`, sem URL remota: os arquivos vão
  empacotados e o modo local funciona offline; conta/sincronização e banco
  conectado usam a rede como no site.
- `android/` — projeto Android gerado pelo Capacitor 9 (minSdk 26,
  compile/target conforme `android/variables.gradle`).
- `src/nativo/capacitor.ts` — ponte nativa: splash, barra de status, botão
  voltar do Android, deep link de convite e trava biométrica opcional.
  No navegador/PWA é no-op.
- `src/nativo/deepLink.ts` (+ teste) — aceita
  `financasfamilia://convite/CODIGO`, `.../convite-consultor/CODIGO` e o link
  https do site; recusa host estranho.
- `src/main.tsx` — no app instalável não registra service worker (arquivo já
  vai empacotado; atualização vem pela loja/APK novo). PWA/Vercel intactos.
- Configurações → **Segurança do aparelho** (só no app instalado): ativa a
  trava por digital/rosto/PIN. É trava de abertura, não criptografa o banco
  local nem substitui a senha da conta — dito na tela.
- Ícones adaptativos/legados/redondos e splash em todas as densidades,
  gerados do logo casa-coração por `scripts/gerar-icones-android.py`
  (rode de novo se o logo mudar). O mesmo script gera `loja/icone-512.png`
  e `loja/grafico-destaque-1024x500.png`.
- Pacote da loja em `loja/`: descrições, declaração de segurança de dados,
  conta de teste e checklist em `loja/textos-e-declaracoes.md`; telas reais
  780×1688 com família fictícia em `loja/telas/`.
- Demonstração interna (29/12/2026): Configurações → “Ver demonstração”
  abre a família fictícia isolada, sem senha/internet e sem sincronizar
  (ver `docs/demonstracao.md`). Ajuda revisor e divulgação a ver o app cheio,
  mas **não substitui** a conta de teste do revisor para validar login.

## Permissões (mínimas e justificadas)

Declaradas em `android/app/src/main/AndroidManifest.xml`, cada uma ligada a
uma função visível:

| Permissão | Para quê |
|---|---|
| `INTERNET` | Conta/sincronização (Supabase) e banco conectado (Pluggy) |
| `RECORD_AUDIO` | Lançamento por voz, só quando a pessoa toca no microfone |
| `POST_NOTIFICATIONS` | Avisos de vencimento, só se a pessoa ativar |
| `USE_BIOMETRIC` | Trava opcional de abertura |
| `BIND_NOTIFICATION_LISTENER_SERVICE` (serviço `BankNotificationService`) | Leitura opt-in, desligada por padrão, só das notificações dos bancos que a pessoa marcar; mensageiros bloqueados antes de qualquer leitura |

O plugin de notificações locais também traz `RECEIVE_BOOT_COMPLETED` e
`WAKE_LOCK` (reagendar aviso após reiniciar). `SCHEDULE_EXACT_ALARM`, que ele
pede por padrão, foi **removida de propósito** no manifesto: aviso de
vencimento não precisa de alarme exato e a Play Store restringe essa
permissão. Sem câmera (foto pelo seletor do sistema), sem localização,
sem contatos. A leitura de notificações é só do serviço acima, opt-in e
restrita aos bancos marcados — permissão sensível na Play: declarar com
vídeo de revisão ou publicar flavor sem o serviço (decisão do dono,
ver `docs/nativo-android-e-riscos.md`). `allowBackup=false` e tráfego em
claro desligado.

Limites honestos desta versão:

- Voz dentro da WebView Android pode não ter o reconhecimento do Chrome;
  onde não tiver, o app já oferece digitar o mesmo texto. Testar no aparelho.
- Aviso com app fechado no Android instalado ainda depende da integração
  nativa de notificações; o push web atual é do PWA. Não prometer na loja
  antes de testar no aparelho.
- Link https de convite abre o app pela intent, mas sem `autoVerify` até
  publicar `assetlinks.json` no domínio com a impressão digital da chave de
  assinatura. O esquema `financasfamilia://` funciona sem isso.
- Biometria é trava de abertura; dados locais não são criptografados por ela.

Tentativa em 27/12/2026 neste ambiente: JDK 21 e Android SDK 37 foram
baixados e o projeto sincronizou, mas o ambiente bloqueia a comunicação do
cliente Gradle com o daemon (`Could not dispatch a message to the daemon`),
então **o APK ainda não foi gerado aqui**. No PC do Vitor, com Android
Studio, o comando abaixo é o caminho normal.

## Gerar o APK de teste (debug)

Pré-requisitos no PC: Node 20+, JDK 21 e Android SDK (o caminho mais fácil é
instalar o Android Studio, que traz os dois; aceite as licenças do SDK).

```bash
cd codigo
npm install
npm run android:apk
```

Isso faz build web, `cap sync android` e `./gradlew assembleDebug`.
APK gerado em:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Instalar no celular (depuração USB ligada ou transferindo o arquivo e
permitindo instalar desta fonte):

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

APK debug é só para uso próprio/teste: não vai para a loja e não deve ser
distribuído como versão oficial.

## Gerar o pacote da loja (AAB release), quando decidir publicar

1. Criar a chave de assinatura **uma única vez** e guardar fora do
   repositório, com backup seguro — perder a chave pode impedir atualizar o
   app na loja. Arquivos `.jks`/`.keystore` estão no `.gitignore`.
2. Configurar `signingConfigs.release` em `android/app/build.gradle` lendo
   senhas de variáveis de ambiente ou `keystore.properties` local ignorado
   pelo git — nunca senha no código.
3. Subir `versionCode`/`versionName` a cada envio.
4. `npm run android:aab` gera
   `android/app/build/outputs/bundle/release/app-release.aab`.
5. Enviar primeiro para **teste interno/fechado** no Play Console, com a
   conta de teste e o checklist de `loja/textos-e-declaracoes.md` cumpridos.

## Custos e o que o Vitor precisa fazer

- **Google Play:** conta de desenvolvedor **US$ 25, uma vez** (valor conhecido
  da taxa de registro; conferir no cadastro, pode variar por país/imposto).
- **iPhone:** fora do produto por decisão do dono (29/12/2026) — sem
  aplicativo nem widgets de iPhone. Acesso eventual é pela web.
- No PC: instalar Android Studio (JDK+SDK), gerar o APK debug, instalar no
  celular e usar uma semana como app real.
- Antes de divulgar/publicar: Brevo/SMTP funcionando, senha única trocada,
  conta de teste do revisor separada, checklist financeiro cumprido e
  revisão de advogado. Cobrar um dia exige CNPJ/nota/reembolso — hoje o app
  é gratuito e não coleta dado de pagamento.
