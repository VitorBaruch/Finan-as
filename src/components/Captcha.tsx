import { useEffect, useRef } from 'react'
import { captchaConfigurado, URL_SCRIPT_CAPTCHA } from '../cloud/captcha'

/**
 * Widget de captcha (Turnstile ou hCaptcha) — só existe quando o
 * build traz VITE_CAPTCHA_SITE_KEY; sem chave, renderiza nada e
 * nenhum script de terceiro é pedido (src/cloud/captcha.ts).
 *
 * `aoMudarToken` recebe o token (ou null quando expira/falha).
 * `reiniciar` é um contador do pai: incrementar depois de cada
 * tentativa de login/cadastro, porque o token é de uso único.
 */

interface ApiCaptcha {
  render: (el: HTMLElement, opcoes: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove?: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: ApiCaptcha
    hcaptcha?: ApiCaptcha
  }
}

let scriptPedido: Promise<void> | null = null

function carregarScript(url: string): Promise<void> {
  if (!scriptPedido) {
    scriptPedido = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = url
      script.async = true
      script.defer = true
      script.onload = () => resolve()
      script.onerror = () => {
        scriptPedido = null
        reject(new Error('script do captcha não carregou'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPedido
}

export function Captcha({
  aoMudarToken,
  reiniciar = 0,
}: {
  aoMudarToken: (token: string | null) => void
  reiniciar?: number
}) {
  const caixaRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<string | null>(null)
  const callbackRef = useRef(aoMudarToken)
  useEffect(() => {
    callbackRef.current = aoMudarToken
  }, [aoMudarToken])

  useEffect(() => {
    const config = captchaConfigurado
    const caixa = caixaRef.current
    if (!config || !caixa) return
    let vivo = true
    carregarScript(URL_SCRIPT_CAPTCHA[config.provedor])
      .then(() => {
        if (!vivo) return
        const api = config.provedor === 'turnstile' ? window.turnstile : window.hcaptcha
        if (!api) return
        widgetRef.current = api.render(caixa, {
          sitekey: config.siteKey,
          theme: 'auto',
          callback: (token: string) => callbackRef.current(token),
          'expired-callback': () => callbackRef.current(null),
          'error-callback': () => callbackRef.current(null),
        })
      })
      .catch(() => {
        // Sem o widget não há token: o pai barra o envio com a
        // mensagem de verificação, em vez de mandar sem captcha
        // para um servidor que passou a exigi-lo.
        if (vivo) callbackRef.current(null)
      })
    return () => {
      vivo = false
      const api = config.provedor === 'turnstile' ? window.turnstile : window.hcaptcha
      if (widgetRef.current && api?.remove) {
        try { api.remove(widgetRef.current) } catch { /* segue */ }
      }
      widgetRef.current = null
    }
  }, [])

  useEffect(() => {
    if (reiniciar === 0 || !captchaConfigurado) return
    const api = captchaConfigurado.provedor === 'turnstile' ? window.turnstile : window.hcaptcha
    if (api && widgetRef.current) {
      try { api.reset(widgetRef.current) } catch { /* segue */ }
    }
    callbackRef.current(null)
  }, [reiniciar])

  if (!captchaConfigurado) return null
  return <div ref={caixaRef} className="flex justify-center" aria-label="Verificação anti-robô" />
}
