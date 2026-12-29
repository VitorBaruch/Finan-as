/*
 * Service worker do Finanças da Família (PWA).
 *
 * Dois trabalhos:
 * 1. Cache do app shell para abrir rápido/offline, sem prender a
 *    versão velha: a versão abaixo é carimbada no build
 *    (vite.config.ts troca __VERSAO_BUILD__ pelo hash dos arquivos
 *    gerados), então todo deploy muda os bytes do sw.js, o
 *    navegador percebe a versão nova e o cache troca sozinho.
 *    Antes o nome do cache era manual (v3) e o sw.js não mudava
 *    entre deploys — a tela nova não aparecia.
 * 2. Receber o aviso de vencimento que o servidor manda toda manhã
 *    (Web Push, evento `push` abaixo) e mostrar a notificação mesmo
 *    com o app fechado — para aparelhos onde a pessoa ativou os
 *    avisos (src/pwa/avisosPush.ts). Sem ativar, nada chega; os
 *    avisos locais de src/pwa/notificacoes.ts seguem como reserva
 *    com o app aberto.
 *
 * Estratégia de cache:
 * - Navegação (HTML): rede primeiro, ignorando o cache HTTP
 *   (cache: 'no-store'), para nunca servir index velho apontando
 *   para chunk apagado. Offline, cai para o index em cache.
 * - /assets/ (JS/CSS com hash no nome): cache primeiro — o nome
 *   muda a cada versão, então cache nunca está desatualizado.
 *   Se o chunk sumiu do servidor e não está em cache, avisa a
 *   página para recarregar uma vez e pegar o index novo.
 * - Demais estáticos (ícones, manifest): stale-while-revalidate.
 * - O activate mantém o cache atual e o anterior: uma aba aberta
 *   na versão velha ainda acha os chunks dela enquanto a pessoa
 *   não toca em "Atualizar".
 *
 * Segurança:
 * - Só intercepta GET same-origin, mais o POST /compartilhar do
 *   share target (abaixo). Qualquer outro domínio (Supabase, APIs,
 *   fontes, etc.) passa direto para a rede, sem cache.
 * - Nunca cacheia respostas de API nem dados do usuário: só arquivos
 *   estáticos do próprio app (HTML, JS/CSS com hash, manifest, ícones).
 *   Única exceção: o conteúdo que a própria pessoa compartilhou para
 *   o app fica num cache separado DESTE aparelho, só até ela confirmar
 *   ou descartar na prévia (src/nativo/compartilhamento.ts apaga).
 */

const VERSAO = '__VERSAO_BUILD__'
const CACHE = `financas-familia-${VERSAO}`
// Compartilhamento pendente (share target): sobrevive à troca de
// versão do SW para não perder o que a pessoa acabou de compartilhar.
const CACHE_COMPARTILHADO = 'financas-familia-compartilhado-v1'
// OCR local (/ocr/v7/): worker + núcleo WASM + idioma, baixados só na
// primeira foto e guardados aqui para as próximas funcionarem offline.
// Cache próprio e versionado: sobrevive à troca de versão do app e só
// muda quando a pasta do OCR muda (scripts/preparar-ocr.mjs). Nunca
// entra no precache — quem nunca usa a foto não baixa esses MB.
const CACHE_OCR = 'financas-familia-ocr-v7'
const TAMANHO_MAXIMO_COMPARTILHADO = 10 * 1024 * 1024

// App shell: o mínimo para abrir offline. Os JS/CSS com hash do build
// entram no cache em tempo de uso (cache-first em /assets/ abaixo).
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
      // cache: 'reload' ignora o cache HTTP: o shell guardado é o
      // do deploy novo, não uma cópia velha do navegador.
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            fetch(url, { cache: 'reload' }).then((resposta) => {
              if (resposta.ok) return cache.put(url, resposta)
              return undefined
            }),
          ),
        ),
      )
      // Ativa já a versão nova sem esperar todas as abas fecharem.
      // Seguro aqui porque o cache é versionado e só guarda
      // estáticos; dados do usuário vivem no IndexedDB, fora do
      // SW. A página aberta não recarrega sozinha: ela recebe o
      // aviso "nova versão disponível" e a pessoa toca para
      // atualizar (src/pwa/registrarSw.ts).
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nomes) => {
        // Mantém o cache atual e o anterior (chunks da aba ainda
        // aberta na versão velha); apaga os mais antigos.
        const nossos = nomes.filter((nome) => nome.startsWith('financas-familia-'))
        const manter = new Set([CACHE, CACHE_COMPARTILHADO, CACHE_OCR, nossos[nossos.length - 1], nossos[nossos.length - 2]])
        return Promise.all(
          nomes.filter((nome) => !manter.has(nome)).map((nome) => caches.delete(nome)),
        )
      })
      // Assume o controle das abas abertas sem exigir recarregar.
      .then(() => self.clients.claim()),
  )
})

// A página pede para a versão em espera assumir (botão Atualizar).
self.addEventListener('message', (event) => {
  if (event.data && event.data.tipo === 'SKIP_WAITING') self.skipWaiting()
})

function avisarChunkAusente() {
  return self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((abas) => abas.forEach((aba) => aba.postMessage({ tipo: 'chunk-ausente' })))
}

// Share target do PWA instalado: outro app compartilha texto/link/
// arquivo para cá (POST multipart). Guardamos no aparelho e
// redirecionamos para a prévia — nada é lançado sem confirmação.
async function receberCompartilhado(request) {
  try {
    const formulario = await request.formData()
    const arquivos = []
    const cache = await caches.open(CACHE_COMPARTILHADO)
    // Um pendente por vez: o novo substitui o anterior não confirmado.
    for (const chave of await cache.keys()) await cache.delete(chave)
    let indice = 0
    for (const arquivo of formulario.getAll('arquivos')) {
      if (!arquivo || typeof arquivo === 'string' || indice >= 5) continue
      if (arquivo.size > TAMANHO_MAXIMO_COMPARTILHADO) {
        arquivos.push({ nome: arquivo.name || 'arquivo', tipoMime: arquivo.type || '', tamanho: arquivo.size })
        indice++
        continue
      }
      await cache.put(
        `/compartilhado/arquivo-${indice}`,
        new Response(arquivo, { headers: { 'Content-Type': arquivo.type || 'application/octet-stream' } }),
      )
      arquivos.push({ nome: arquivo.name || 'arquivo-compartilhado', tipoMime: arquivo.type || '', tamanho: arquivo.size })
      indice++
    }
    const meta = {
      titulo: String(formulario.get('titulo') || '').slice(0, 300),
      texto: String(formulario.get('texto') || '').slice(0, 20000),
      url: String(formulario.get('url') || '').slice(0, 2000),
      arquivos,
      recebidoEm: new Date().toISOString(),
    }
    await cache.put(
      '/compartilhado/meta.json',
      new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }),
    )
  } catch {
    // Se guardar falhar, a pessoa cai na tela de entrada e pode colar
    // o conteúdo manualmente — nunca num erro cru do navegador.
  }
  return Response.redirect('/#/entrada-semana', 303)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const urlRequisicao = new URL(request.url)

  if (
    request.method === 'POST' &&
    urlRequisicao.origin === self.location.origin &&
    urlRequisicao.pathname === '/compartilhar'
  ) {
    event.respondWith(receberCompartilhado(request))
    return
  }

  // Só GET same-origin entra no cache. POST/PUT/etc. e qualquer outro
  // domínio (incl. *.supabase.co) vão direto para a rede, sem tocar
  // no cache — nem leitura, nem escrita.
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Navegação (abrir/recarregar o app): rede primeiro e sem cache
  // HTTP, para pegar o index do deploy novo; offline, cai para o
  // index.html em cache (o app usa HashRouter, uma página só
  // resolve tudo).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((resposta) => {
          if (resposta.ok) {
            const copia = resposta.clone()
            caches.open(CACHE).then((cache) => cache.put('/index.html', copia))
          }
          return resposta
        })
        .catch(() => caches.match('/index.html')),
    )
    return
  }

  // JS/CSS com hash no nome: cache primeiro (em qualquer geração
  // de cache mantida). Nome novo = arquivo novo, então nunca serve
  // código velho para a versão nova; e a aba velha continua
  // achando os chunks dela no cache anterior.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((emCache) => {
        if (emCache) return emCache
        return fetch(request).then(
          (resposta) => {
            if (resposta.ok) {
              const copia = resposta.clone()
              caches.open(CACHE).then((cache) => cache.put(request, copia))
              return resposta
            }
            // Chunk apagado no deploy novo: avisa a página para
            // recarregar uma vez e pegar o index novo, em vez de
            // deixar a tela quebrada.
            event.waitUntil(avisarChunkAusente())
            return resposta
          },
          (erro) => {
            event.waitUntil(avisarChunkAusente())
            throw erro
          },
        )
      }),
    )
    return
  }

  // OCR local: cache primeiro, para sempre (pasta versionada; arquivo
  // novo só com pasta nova). Primeira foto baixa da rede e guarda;
  // depois lê offline. Falha de rede sem cache propaga: a tela da foto
  // explica e oferece escrever o texto à mão.
  if (url.pathname.startsWith('/ocr/')) {
    event.respondWith(
      caches.open(CACHE_OCR).then((cache) =>
        cache.match(request).then((emCache) => {
          if (emCache) return emCache
          return fetch(request).then((resposta) => {
            if (resposta.ok) cache.put(request, resposta.clone())
            return resposta
          })
        }),
      ),
    )
    return
  }

  // Demais estáticos same-origin (ícones, manifest, favicon):
  // stale-while-revalidate — responde do cache na hora e atualiza
  // em segundo plano para a próxima abertura.
  event.respondWith(
    caches.match(request).then((emCache) => {
      const daRede = fetch(request, { cache: 'no-cache' })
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
  const url = typeof dados.url === 'string' && dados.url.startsWith('/') && !dados.url.startsWith('//') ? dados.url : '/#/vencimentos'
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
