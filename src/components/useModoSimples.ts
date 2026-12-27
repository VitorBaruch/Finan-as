import { useCallback, useEffect, useState } from 'react'
import {
  CHAVE_MODO_SIMPLES,
  EVENTO_MODO_SIMPLES,
  interpretarModoSimples,
  valorModoSimples,
} from '../domain/modoSimples'

function lerModoSimples(): boolean {
  try {
    return interpretarModoSimples(localStorage.getItem(CHAVE_MODO_SIMPLES))
  } catch {
    return true
  }
}

/** Liga/desliga neste aparelho e avisa as outras telas na hora. */
export function definirModoSimples(simples: boolean) {
  try {
    localStorage.setItem(CHAVE_MODO_SIMPLES, valorModoSimples(simples))
  } catch {
    // sem persistência, vale só nesta visita (o evento ainda avisa)
  }
  window.dispatchEvent(new CustomEvent(EVENTO_MODO_SIMPLES, { detail: simples }))
}

/** [modoSimples, definir] — padrão ligado; ver domain/modoSimples. */
export function useModoSimples(): [boolean, (simples: boolean) => void] {
  const [simples, setSimples] = useState<boolean>(lerModoSimples)

  useEffect(() => {
    function aoMudar(e: Event) {
      const detalhe = (e as CustomEvent<boolean>).detail
      setSimples(typeof detalhe === 'boolean' ? detalhe : lerModoSimples())
    }
    function aoMudarOutraAba(e: StorageEvent) {
      if (e.key === CHAVE_MODO_SIMPLES) setSimples(interpretarModoSimples(e.newValue))
    }
    window.addEventListener(EVENTO_MODO_SIMPLES, aoMudar)
    window.addEventListener('storage', aoMudarOutraAba)
    return () => {
      window.removeEventListener(EVENTO_MODO_SIMPLES, aoMudar)
      window.removeEventListener('storage', aoMudarOutraAba)
    }
  }, [])

  const definir = useCallback((valor: boolean) => {
    setSimples(valor)
    definirModoSimples(valor)
  }, [])

  return [simples, definir]
}
