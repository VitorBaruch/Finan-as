/**
 * Registra o service worker (public/sw.js) só em produção e cuida
 * da atualização para a versão nova não ficar presa no cache:
 *
 * - Checa update ao registrar, ao voltar para a aba/app
 *   (visibilitychange/focus), ao reconectar e a cada 30 min com o
 *   app aberto. PWA retomado da tela inicial não faz navegação
 *   nova, então sem essa checagem ele rodava a versão velha para
 *   sempre.
 * - `updateViaCache: 'none'`: a checagem do sw.js ignora o cache
 *   HTTP, senão um sw.js velho em cache escondia o deploy novo.
 * - Versão nova pronta NÃO recarrega sozinha (pode haver formulário
 *   aberto): dispara EVENTO_NOVA_VERSAO e a tela mostra o aviso
 *   discreto "nova versão disponível — tocar para atualizar"
 *   (src/components/AvisoNovaVersao.tsx). Só o toque recarrega.
 * - Se um chunk com hash sumiu (index velho apontando para arquivo
 *   apagado no deploy), recarrega uma vez para pegar o index novo,
 *   com trava anti-loop. Dados locais (IndexedDB) e sessão não são
 *   tocados por nada disso.
 *
 * Em dev o SW atrapalha (cache de módulos antigos do Vite), então
 * `import.meta.env.PROD` barra o registro. Falha de registro nunca
 * pode quebrar o app: o PWA é melhoria progressiva, o app funciona
 * igual sem ele — por isso os catches só registram no console.
 */
import {
  EVENTO_NOVA_VERSAO,
  MSG_CHUNK_AUSENTE,
  deveAvisarNovaVersao,
  podeChecarAtualizacao,
  podeRecarregarPorChunkAusente,
} from './atualizacao'

const CHAVE_RECARGA = 'financas-familiares:recarga-chunk-ausente'

let novaVersaoPronta = false
let recarregando = false

/** Há uma versão nova esperando o toque para atualizar? */
export function temNovaVersaoPronta(): boolean {
  return novaVersaoPronta
}

function avisarNovaVersao(): void {
  if (novaVersaoPronta) return
  novaVersaoPronta = true
  window.dispatchEvent(new CustomEvent(EVENTO_NOVA_VERSAO))
}

/**
 * A pessoa tocou em "Atualizar": pede para o SW novo assumir (se
 * ainda estiver esperando) e recarrega. O reload busca o index
 * novo na rede (navegação network-first no SW), então a tela nova
 * aparece de verdade.
 */
export function aplicarNovaVersao(): void {
  if (recarregando) return
  recarregando = true
  const recarregar = () => window.location.reload()
  navigator.serviceWorker
    .getRegistration()
    .then((registro) => {
      const esperando = registro?.waiting
      if (!esperando) {
        recarregar()
        return
      }
      // Recarrega quando o SW novo assumir o controle; se algo
      // travar, recarrega mesmo assim depois de 1,5s.
      const limite = window.setTimeout(recarregar, 1500)
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          window.clearTimeout(limite)
          recarregar()
        },
        { once: true },
      )
      esperando.postMessage({ tipo: 'SKIP_WAITING' })
    })
    .catch(recarregar)
}

/** Recarrega uma vez (com trava) quando um chunk sumiu do servidor. */
function recarregarPorChunkAusente(): void {
  if (recarregando) return
  let ultima: number | null = null
  try {
    const bruto = sessionStorage.getItem(CHAVE_RECARGA)
    ultima = bruto ? Number(bruto) : null
  } catch {
    ultima = null
  }
  if (!podeRecarregarPorChunkAusente(ultima, Date.now())) return
  try {
    sessionStorage.setItem(CHAVE_RECARGA, String(Date.now()))
  } catch {
    // Sem sessionStorage a trava não persiste; ainda assim uma
    // recarga é melhor que a tela quebrada.
  }
  recarregando = true
  window.location.reload()
}

export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return

  // Se já havia SW controlando, uma troca de controlador = versão
  // nova assumiu. Na primeira instalação não há o que avisar.
  const tinhaControlador = Boolean(navigator.serviceWorker.controller)

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // O SW novo já assumiu (skipWaiting no install); a página aberta
    // continua com o código velho até recarregar — avisa, não força.
    if (tinhaControlador && !recarregando) avisarNovaVersao()
  })

  navigator.serviceWorker.addEventListener('message', (evento) => {
    if (evento.data?.tipo === MSG_CHUNK_AUSENTE) recarregarPorChunkAusente()
  })

  // Chunk lazy que falhou ao baixar (deploy trocou os hashes com o
  // app aberto): recarrega uma vez em vez de mostrar tela quebrada.
  window.addEventListener('vite:preloadError', (evento) => {
    evento.preventDefault()
    recarregarPorChunkAusente()
  })

  const registrar = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registro) => {
        // Versão nova já esperando de uma visita anterior.
        if (registro.waiting && tinhaControlador) avisarNovaVersao()

        registro.addEventListener('updatefound', () => {
          const novo = registro.installing
          if (!novo) return
          novo.addEventListener('statechange', () => {
            if (deveAvisarNovaVersao({ tinhaControlador, estadoNovo: novo.state })) {
              avisarNovaVersao()
            }
          })
        })

        let ultimaChecagem: number | null = null
        const checar = () => {
          if (!podeChecarAtualizacao(ultimaChecagem, Date.now())) return
          ultimaChecagem = Date.now()
          registro.update().catch(() => {
            // Offline ou servidor fora: tenta de novo na próxima volta.
          })
        }

        checar()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checar()
        })
        window.addEventListener('focus', checar)
        window.addEventListener('online', checar)
        window.setInterval(checar, 30 * 60_000)
      })
      .catch((erro: unknown) => {
        console.warn('Service worker não registrado (app segue sem cache offline):', erro)
      })
  }

  // Espera a página terminar de carregar para não competir com o
  // primeiro render/rede do app.
  if (document.readyState === 'complete') {
    registrar()
  } else {
    window.addEventListener('load', registrar, { once: true })
  }
}
