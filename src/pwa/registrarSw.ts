/**
 * Registra o service worker (public/sw.js) só em produção.
 *
 * Em dev o SW atrapalha (cache de módulos antigos do Vite), então
 * `import.meta.env.PROD` barra o registro. Falha de registro nunca
 * pode quebrar o app: o PWA é melhoria progressiva, o app funciona
 * igual sem ele — por isso o catch só registra no console.
 */
export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return

  // Espera a página terminar de carregar para não competir com o
  // primeiro render/rede do app.
  const registrar = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((erro: unknown) => {
      console.warn('Service worker não registrado (app segue sem cache offline):', erro)
    })
  }

  if (document.readyState === 'complete') {
    registrar()
  } else {
    window.addEventListener('load', registrar, { once: true })
  }
}
