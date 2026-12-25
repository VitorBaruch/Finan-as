import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'

export type PreferenciaTema = 'light' | 'dark' | 'system'
export type TemaResolvido = 'light' | 'dark'

const CHAVE_STORAGE = 'financas-familiares:tema'

function lerPreferenciaSalva(): PreferenciaTema {
  const salvo = localStorage.getItem(CHAVE_STORAGE)
  return salvo === 'light' || salvo === 'dark' || salvo === 'system' ? salvo : 'system'
}

function sistemaPrefereEscuro(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

interface ContextoTema {
  preferencia: PreferenciaTema
  resolvido: TemaResolvido
  definirPreferencia: (p: PreferenciaTema) => void
}

const ThemeContext = createContext<ContextoTema | null>(null)

export function ThemeProvider({ children }: PropsWithChildren) {
  const [preferencia, setPreferencia] = useState<PreferenciaTema>(lerPreferenciaSalva)
  const [sistemaEscuro, setSistemaEscuro] = useState(sistemaPrefereEscuro)

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const ouvir = (e: MediaQueryListEvent) => setSistemaEscuro(e.matches)
    mql.addEventListener('change', ouvir)
    return () => mql.removeEventListener('change', ouvir)
  }, [])

  const resolvido: TemaResolvido = preferencia === 'system' ? (sistemaEscuro ? 'dark' : 'light') : preferencia

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvido === 'dark')
  }, [resolvido])

  function definirPreferencia(p: PreferenciaTema) {
    setPreferencia(p)
    localStorage.setItem(CHAVE_STORAGE, p)
  }

  const valor = useMemo(() => ({ preferencia, resolvido, definirPreferencia }), [preferencia, resolvido])

  return <ThemeContext.Provider value={valor}>{children}</ThemeContext.Provider>
}

export function useTema(): ContextoTema {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTema precisa estar dentro de um ThemeProvider')
  return ctx
}
