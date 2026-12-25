/*
 * Service worker do Finanças da Família (PWA).
 *
 * SEM servidor de push: este SW NÃO recebe Web Push. Ele só guarda o app
 * shell em cache para abrir rápido/offline. Os avisos de vencimento são
 * gerados localmente pela página (src/pwa/notificacoes.ts) quando o app
 * está aberto — com o app fechado, nada acorda o celular.
 *
 * Segurança:
 * - Só intercepta GET same-origin. Qualquer outro domínio (Supabase,
 *   APIs, fontes, etc.) passa direto para a rede, sem cache.
 * - Nunca cacheia respostas de API nem dados do usuário: só arquivos
 *   estáticos do próprio app (HTML, JS/CSS com hash, manifest, ícones).
 * - Ao subir uma versão nova, aumente o sufixo de CACHE (v1 -> v2):
 *   o activate apaga os caches antigos.
 */

const CACHE = 'financas-familia-v1'

// App shell: o mínimo para abrir offline. Os JS/CSS com hash do build
// entram no cache em tempo de uso (stale-while-revalidate abaixo).
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon.svg',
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

// Clique numa notificação local de vencimento: foca a aba do app se
// ela existir; senão abre o app. (Sem push, a notificação só existe
// porque a página a criou com o app aberto/recente.)
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((abas) => {
        for (const aba of abas) {
          if (new URL(aba.url).origin === self.location.origin && 'focus' in aba) {
            return aba.focus()
          }
        }
        return self.clients.openWindow('/')
      }),
  )
})
