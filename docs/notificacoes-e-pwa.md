# Notificações e PWA — o que existe e o que não existe

O app é um **PWA** (tem `public/manifest.webmanifest`, pode ser instalado na
tela inicial do celular) e ganhou **notificações locais**: um service worker
(SW) registrado pelo app + a **Notification API** do navegador para avisar de
vencimentos e contas a pagar, a partir dos dados que já estão no aparelho.

Este documento existe para deixar os limites claros, porque "notificação"
passa a impressão de que funciona igual a um app de banco — e não funciona,
por um motivo simples: **não há servidor de push**. Ninguém acorda o app por
fora.

## Como funciona hoje (notificação local)

1. O usuário concede permissão de notificação no navegador.
2. Com o app aberto (ou em segundo plano recente, conforme o navegador), o
   app verifica os vencimentos próximos nos dados locais (Dexie) e dispara
   notificações pelo service worker (`registration.showNotification`), que
   aparecem na bandeja do sistema como qualquer notificação.
3. Tocar na notificação abre/foca o app.

Tudo acontece **no aparelho**: nenhum dado sai para servidor nenhum para
gerar o aviso, e funciona offline, coerente com o desenho local-first.

## Limites reais (leia antes de confiar)

- **App fechado = sem aviso.** Sem push de servidor, nada acorda o app
  fechado para lembrar de um vencimento. Se você não abrir o app por uma
  semana, nenhum lembrete chega nessa semana — e ao abrir, os avisos
  atrasados podem aparecer de uma vez ou já ter perdido o sentido. É um
  lembrete de conveniência, não um alarme garantido. Para conta que não pode
  atrasar de jeito nenhum, mantenha também um lembrete no calendário/agenda
  do celular.
- **Permissão é por navegador/aparelho.** Negou uma vez, o navegador não
  pergunta de novo sozinho: precisa liberar manualmente nas configurações do
  site. Cada aparelho/navegador onde o app é usado pede a permissão separada.
- **iPhone/iPad (iOS): só instalado na tela inicial, e iOS 16.4+.** No Safari
  comum (aba do navegador), notificação web **não existe**. O caminho é:
  Safari → Compartilhar → **Adicionar à Tela de Início**, abrir o app por
  esse ícone e só então aceitar a permissão. Em iOS anterior ao 16.4, nem
  assim. E mesmo instalado, vale o limite principal: sem push, app fechado
  não avisa.
- **Android/Chrome: funciona bem** — tanto na aba quanto instalado como PWA,
  com a permissão concedida. O Chrome pode adiar/limitar notificações de
  sites pouco usados, e o modo de economia de bateria do aparelho também
  interfere.
- **Desktop (Chrome/Edge/Firefox):** funciona com o navegador aberto; com o
  navegador totalmente fechado, não.
- **Service worker tem ciclo de vida próprio:** ele atualiza em segundo
  plano e uma versão nova do app pode só assumir na próxima abertura. Se uma
  notificação parecer "velha" (texto de versão antiga), fechar e reabrir o
  app resolve.

Resumo honesto: as notificações locais ajudam quem abre o app com frequência
a não deixar vencimento passar batido. Elas **não** substituem um lembrete
de verdade para quem fica dias sem abrir.

## Próximo passo, se um dia quiser push de verdade (só desenho)

Push real = um servidor manda a mensagem para o serviço de push do
navegador (Google/Mozilla/Apple), que acorda o service worker mesmo com o
app fechado. Para este app, o desenho seria:

1. **Chaves VAPID**: gerar um par de chaves (pública/privada) que identifica
   o app perante os serviços de push. A pública vai no front-end; a privada
   fica **só no servidor** (segredo da Edge Function), nunca no repositório
   nem no cliente.
2. **Assinatura no cliente**: com a permissão concedida, o SW faz
   `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`
   e recebe um *endpoint* único daquele aparelho/navegador.
3. **Tabela de subscriptions no Supabase**, ex.:
   `push_subscriptions (user_id, endpoint, chaves p256dh/auth, aparelho,
   created_at)`, com RLS `auth.uid() = user_id`, para o servidor saber para
   onde mandar. Endpoint que responder "expirado" (404/410) é apagado.
4. **Edge Function de envio** (Supabase): recebe o evento (ex.: "conta X
   vence amanhã"), busca as subscriptions do usuário e envia o push assinado
   com a chave VAPID privada. Precisa de uma biblioteca de Web Push ou de
   implementar o protocolo (VAPID + criptografia do payload) — não é só um
   `fetch`.
5. **Quem dispara**: uma rotina agendada (cron do Supabase/`pg_cron` ou
   agendamento externo) que varre os vencimentos de cada usuário e chama a
   Edge Function. Isso exige que os vencimentos estejam na nuvem — hoje as
   recorrências/lançamentos sincronizam, então dá; mas o servidor passa a
   "ler" os dados financeiros para decidir o aviso, o que muda o perfil de
   privacidade do app e pede consentimento explícito do usuário.
6. **No SW**: tratar o evento `push` mostrando a notificação, e
   `notificationclick` abrindo a tela certa.

Custos e cuidados desse passo: manter segredo VAPID, lidar com endpoints
expirados, respeitar que iOS continua exigindo PWA instalado na tela inicial
(16.4+) mesmo com push, e não virar spam (limite de avisos por dia,
horário silencioso). Só vale fazer quando houver usuários além do uso
pessoal pedindo lembrete com o app fechado — até lá, a notificação local +
agenda do celular cobrem o caso real sem servidor novo para manter.
