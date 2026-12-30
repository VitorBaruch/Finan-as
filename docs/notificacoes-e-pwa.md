# Avisos de vencimento e PWA — como funciona e os limites

O app é um **PWA** (tem `public/manifest.webmanifest`, pode ser instalado na
tela inicial do celular) e tem **dois caminhos de aviso**, que nunca rodam
juntos no mesmo aparelho:

1. **Aviso com o app fechado (Web Push)** — para quem tocou em "Ativar
   avisos neste aparelho" estando logado. É o caminho principal.
2. **Aviso local (reserva)** — para quem não ativou ou está sem login: o
   app avisa ao abrir e enquanto estiver aberto. Não acorda o celular
   fechado.

## Aviso com o app fechado

1. Em **Vencimentos** (no fim da tela), **Hoje** ou **Configurações**, a
   pessoa toca em **"Ativar avisos neste aparelho"** e aceita a permissão
   do navegador. Precisa estar **logada**: o aparelho fica guardado na
   conta (tabela `push_subscriptions`, RLS dono-apenas — cada usuário só
   vê os próprios aparelhos).
2. Todo dia às **08:00 (São Paulo)**, o agendamento no banco
   (`pg_cron` + `pg_net`, job `avisos-vencimento-diario`) chama a Edge
   Function **`avisos-vencimento`**.
3. A função lê, por usuário com aparelho ativado, as despesas previstas
   **vencidas** (últimos 30 dias — vencida antiga não apita para sempre),
   **vencendo hoje** e **vencendo amanhã**, monta **uma mensagem** em
   pt-BR e manda para cada aparelho. Sem nada para avisar, nenhum aviso
   sai.
4. O conteúdo vai **criptografado** (RFC 8291, aes128gcm): só aquele
   aparelho consegue ler. A identidade do app perante o serviço de push
   é a chave **VAPID** (RFC 8292): a pública vai no build
   (`VITE_VAPID_PUBLIC_KEY` no `.env.production`); a privada vive **só**
   como secret no Supabase (`VAPID_PRIVATE_KEY`), nunca no repositório.
5. O service worker (`public/sw.js`, evento `push`) mostra a notificação;
   tocar nela abre a tela de **Vencimentos** (`/#/vencimentos`).
   Aparelho que responde 404/410 (app desinstalado, permissão revogada)
   é apagado da tabela na hora.

Proteção da função: ela não usa JWT de usuário (o cron não tem um); exige
o cabeçalho `x-avisos-secret` igual ao secret `AVISOS_CRON_SECRET`, que
também está no Vault para o cron ler. Sem o segredo: 401. Com
`{"dryRun": true}` ela monta e conta sem enviar (a resposta só traz
contagens, nunca descrição de conta).

Para desativar: o mesmo card tem **"Desativar avisos neste aparelho"**
(apaga da conta e cancela a assinatura local). Outros aparelhos da mesma
conta não são afetados.

## Aviso local (reserva)

Sem ativar o push (ou sem login), vale o comportamento antigo: ao abrir o
app, a cada 6h com ele aberto e ao voltar para a aba, contas vencidas /
vencendo hoje / vencendo amanhã viram no máximo 3 notificações locais,
sem repetir o mesmo grupo no mesmo dia (`src/pwa/notificacoes.ts`).
Com o push ativo no aparelho, essa vigia não liga — senão avisaria duas
vezes.

## Limites reais (leia antes de confiar)

- **Precisa ativar em cada aparelho**, logado, e aceitar a permissão.
  Negou uma vez, o navegador não pergunta de novo: libera nas
  configurações do site/navegador e volta ao card (estado "bloqueado").
- **iPhone/iPad: sem aplicativo — acesso eventual pela web.** Nesse
  acesso, aviso com a página fechada só funciona com o atalho na tela
  inicial (iOS 16.4+): Safari → Compartilhar → **Adicionar à Tela de
  Início**, abrir pelo ícone e ativar lá. Na aba do Safari não existe
  aviso web. Widgets e leitura de notificações do banco são só do
  Android instalado.
- **Depende dos dados na nuvem.** O aviso da manhã lê os lançamentos
  sincronizados; conta lançada só no aparelho, sem sincronizar, não
  entra no aviso até sincronizar.
- **Entrega não é garantida no minuto.** O serviço de push do
  Google/Mozilla/Apple entrega quando o aparelho está alcançável; modo
  de economia de bateria e aparelho desligado atrasam. O aviso tem
  validade de 12h — depois disso é descartado em vez de chegar velho.
  Para conta que não pode atrasar de jeito nenhum, mantenha também um
  lembrete no calendário do celular.
- **Um aparelho, uma conta.** O mesmo navegador não recebe aviso de duas
  contas: para trocar de conta no mesmo aparelho, desative na conta
  anterior primeiro.
- **Privacidade:** para montar o aviso, o servidor lê descrição, valor e
  data das despesas previstas na janela (vencidas de 30 dias até amanhã)
  dos usuários com aparelho ativado. O envio é criptografado ponta a
  ponta até o aparelho; a notificação em si mostra descrição e valor na
  tela bloqueada, como qualquer notificação — quem não quer isso não
  ativa, ou esconde o conteúdo nas configurações do aparelho.
- **Service worker tem ciclo de vida próprio:** versão nova do app pode
  só assumir na próxima abertura. Notificação com texto de versão antiga
  se resolve fechando e reabrindo o app.

## Não confundir: aviso do app ≠ leitura de notificação do banco

Este documento é sobre o app **avisar** a pessoa (push/local). A
**leitura** das notificações que o app do banco mostra — complemento
que adianta o lançamento provisório antes de o Pluggy sincronizar —
só existe no **app Android instalado**, com permissão explícita do
Android e bancos marcados pela pessoa. Na web/PWA o navegador não
permite ler notificação de outro aplicativo (nem com o app na tela
inicial), e no iOS também não há esse acesso; nesses casos o card em
Configurações explica o limite e o Pluggy continua sendo o caminho
automático. Desenho e conciliação sem duplicar:
`docs/banco-conectado-pluggy.md` e `docs/nativo-android-e-riscos.md`.

## Arquivos

- `src/pwa/avisosPush.ts` — estados, ativação/desativação neste aparelho.
- `src/pwa/notificacoes.ts` — reserva local.
- `src/components/AlertasVencimento.tsx` — o card com o botão.
- `public/sw.js` — cache offline + eventos `push`/`notificationclick`.
- `supabase/functions/avisos-vencimento/index.ts` — montagem da mensagem,
  VAPID e criptografia (WebCrypto, sem biblioteca), envio e limpeza.
- `supabase/migrations/20261225_push_subscriptions.sql` — tabela + RLS.
- `supabase/migrations/20261225_avisos_agendamento.sql` — cron das 08:00
  (e o gatilho externo equivalente, se um dia o cron sair do banco).
