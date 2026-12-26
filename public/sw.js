/*
 * Service worker do Finanças da Família (PWA).
 *
 * Dois trabalhos:
 * 1. Cache do app shell para abrir rápido/offline.
 * 2. Receber o aviso de vencimento que o servidor manda toda manhã
 *    (Web Push, evento `push` abaixo) e mostrar a notificação mesmo
 *    com o app fechado — para aparelhos onde a pessoa ativou os
 *    avisos (src/pwa/avisosPush.ts). Sem ativar, nada chega; os
 *    avisos locais de src/pwa/notificacoes.ts seguem como reserva
 *    com o app aberto.
 *
 * Segurança:
 * - Só intercepta GET same-origin. Qualquer outro domínio (Supabase,
 *   APIs, fontes, etc.) passa direto para a rede, sem cache.
 * - Nunca cacheia respostas de API nem dados do usuário: só arquivos
 *   estáticos do próprio app (HTML, JS/CSS com hash, manifest, ícones).
 * - Ao subir uma versão nova, aumente o sufixo de CACHE (v1 -> v2):
 *   o activate apaga os caches antigos.
 */

const CACHE = 'financas-familia-v3'

// App shell: o mínimo para abrir offline. Os JS/CSS com hash do build
// entram no cache em tempo de uso (stale-while-revalidate abaixo).
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon.svg',
  '/icons/icon-maskable.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      // Ativa já a versão nova sem esperar todas as abas fecharem.
      // Seguro aqui porque o cache é versionado e só guarda estáticos;
      // dados do usuário vivem no IndexedDB, fora do SW.
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(nomes.filter((nome) => nome !== CACHE).map((nome) => caches.delete(nome))),
      )
      // Assume o controle das abas abertas sem exigir recarregar.
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event

  // Só GET same-origin entra no cache. POST/PUT/etc. e qualquer outro
  // domínio (incl. *.supabase.co) vão direto para a rede, sem tocar
  // no cache — nem leitura, nem escrita.
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Navegação (abrir/recarregar o app): rede primeiro para pegar a
  // versão nova do HTML; offline, cai para o index.html em cache
  // (o app usa HashRouter, então uma página só resolve tudo).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resposta) => {
          const copia = resposta.clone()
          caches.open(CACHE).then((cache) => cache.put('/index.html', copia))
          return resposta
        })
        .catch(() => caches.match('/index.html')),
    )
    return
  }

  // Demais estáticos same-origin (JS/CSS com hash, ícones, manifest):
  // stale-while-revalidate — responde do cache na hora e atualiza
  // em segundo plano para a próxima abertura.
  event.respondWith(
    caches.match(request).then((emCache) => {
      const daRede = fetch(request)
        .then((resposta) => {
          if (resposta.ok) {
            const copia = resposta.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copia))
          }
          return resposta
        })
        .catch(() => emCache)
      return emCache || daRede
    }),
  )
})

// Aviso que chegou do servidor com o app fechado: mostra a
// notificação. O conteúdo já vem pronto em pt-BR da Edge Function
// (título, corpo, tag e a tela para abrir ao tocar).
self.addEventListener('push', (event) => {
  let dados = {}
  try {
    dados = event.data ? event.data.json() : {}
  } catch {
    dados = {}
  }
  const titulo = typeof dados.titulo === 'string' && dados.titulo ? dados.titulo : 'Finanças da Família'
  const corpo =
    typeof dados.corpo === 'string' && dados.corpo
      ? dados.corpo
      : 'Você tem contas para olhar nos vencimentos.'
  const url = typeof dados.url === 'string' && dados.url.startsWith('/') ? dados.url : '/#/vencimentos'
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: corpo,
      tag: typeof dados.tag === 'string' && dados.tag ? dados.tag : 'vencimentos',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      lang: 'pt-BR',
      data: { url },
    }),
  )
})

// Toque na notificação (do servidor ou local): abre a tela de
// vencimentos — focando a aba do app se ela existir, senão abrindo
// uma nova já na tela certa (o app usa HashRouter: /#/vencimentos).
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/#/vencimentos'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((abas) => {
        for (const aba of abas) {
          if (new URL(aba.url).origin === self.location.origin && 'focus' in aba) {
            if ('navigate' in aba) {
              return aba.navigate(destino).then((navegada) => (navegada || aba).focus())
            }
            return aba.focus()
          }
        }
        return self.clients.openWindow(destino)
      }),
  )
})
