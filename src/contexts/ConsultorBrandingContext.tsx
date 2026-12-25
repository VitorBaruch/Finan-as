import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { ConfiguracaoConsultoria } from '../domain/types'

/**
 * Aplica a marca (white-label) do consultor — nome, logo e cor de destaque — na interface deste navegador quando
 * o "modo consultor" está ativo. IMPORTANTE: isso reskina só quem ativou o modo neste navegador; não existe
 * servidor pra propagar a marca pro navegador de outras famílias.
 */
const CHAVE_MODO_ATIVO = 'financas-familiares:modo-consultor-ativo'

function lerModoSalvo(): boolean {
  return localStorage.getItem(CHAVE_MODO_ATIVO) === '1'
}

/**
 * Decide se o texto sobre a cor de destaque deve ser claro ou escuro, pela luminância aproximada da cor (fórmula
 * YIQ) — sem isso, um consultor escolhendo uma cor de destaque clara (ex: um creme ou amarelo pastel) deixaria o
 * texto branco fixo dos botões ilegível sobre o próprio fundo claro.
 */
function corDeTextoLegivel(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#ffffff'
  const valor = m[1]
  const r = parseInt(valor.slice(0, 2), 16)
  const g = parseInt(valor.slice(2, 4), 16)
  const b = parseInt(valor.slice(4, 6), 16)
  const luminancia = (r * 299 + g * 587 + b * 114) / 1000 / 255
  return luminancia > 0.6 ? '#2b241d' : '#ffffff'
}

interface ContextoConsultorBranding {
  modoAtivo: boolean
  definirModoAtivo: (ativo: boolean) => void
  config: ConfiguracaoConsultoria | undefined
}

const ConsultorBrandingContext = createContext<ContextoConsultorBranding | null>(null)

export function ConsultorBrandingProvider({ children }: PropsWithChildren) {
  const [modoAtivo, setModoAtivoState] = useState<boolean>(lerModoSalvo)
  const config = useLiveQuery(() => db.consultorConfig.toCollection().first(), [])

  useEffect(() => {
    const raiz = document.documentElement
    if (modoAtivo && config?.corPrimaria) {
      raiz.style.setProperty('--c-accent', config.corPrimaria)
      raiz.style.setProperty('--c-accent-ink', corDeTextoLegivel(config.corPrimaria))
    } else {
      raiz.style.removeProperty('--c-accent')
      raiz.style.removeProperty('--c-accent-ink')
    }
  }, [modoAtivo, config?.corPrimaria])

  function definirModoAtivo(ativo: boolean) {
    setModoAtivoState(ativo)
    localStorage.setItem(CHAVE_MODO_ATIVO, ativo ? '1' : '0')
  }

  const valor = useMemo(() => ({ modoAtivo, definirModoAtivo, config }), [modoAtivo, config])

  return <ConsultorBrandingContext.Provider value={valor}>{children}</ConsultorBrandingContext.Provider>
}

export function useConsultorBranding(): ContextoConsultorBranding {
  const ctx = useContext(ConsultorBrandingContext)
  if (!ctx) throw new Error('useConsultorBranding precisa estar dentro de um ConsultorBrandingProvider')
  return ctx
}
