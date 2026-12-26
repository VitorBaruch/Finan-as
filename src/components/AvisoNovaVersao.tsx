import { useEffect, useState } from 'react'
import { EVENTO_NOVA_VERSAO } from '../pwa/atualizacao'
import { aplicarNovaVersao, temNovaVersaoPronta } from '../pwa/registrarSw'
import { Button } from './ui'

/**
 * Aviso discreto de nova versão do app, acima da barra inferior no
 * celular. Não recarrega sozinho: a pessoa toca em "Atualizar"
 * quando quiser (nunca no meio de um formulário sem avisar), ou
 * dispensa e segue na versão atual até fechar o app.
 */
export function AvisoNovaVersao() {
  const [visivel, setVisivel] = useState(() => temNovaVersaoPronta())
  const [dispensado, setDispensado] = useState(false)

  useEffect(() => {
    const mostrar = () => setVisivel(true)
    window.addEventListener(EVENTO_NOVA_VERSAO, mostrar)
    return () => window.removeEventListener(EVENTO_NOVA_VERSAO, mostrar)
  }, [])

  if (!visivel || dispensado) return null

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.5rem)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-3xl border border-hairline bg-surface/95 px-4 py-3 shadow-[0_18px_40px_-12px_rgb(15_23_42/0.35)] backdrop-blur-xl lg:inset-x-auto lg:right-5 lg:bottom-5"
    >
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
        <strong className="font-semibold">Nova versão disponível.</strong>{' '}
        <span className="text-ink-secondary">Toque para atualizar quando puder.</span>
      </p>
      <Button onClick={aplicarNovaVersao}>Atualizar</Button>
      <Button variant="secondary" onClick={() => setDispensado(true)} aria-label="Agora não">
        Depois
      </Button>
    </div>
  )
}
