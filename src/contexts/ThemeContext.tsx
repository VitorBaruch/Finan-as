import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'

export type PreferenciaTema = 'light' | 'dark' | 'system'
export type TemaResolvido = 'light' | 'dark'
/** Família visual: 'colorido' é o protótipo aprovado (padrão); 'essencial' é a opção anterior, sem cores. */
export type Aparencia = 'colorido' | 'essencial' | 'rock'

const CHAVE_STORAGE = 'financas-familiares:tema'
const CHAVE_APARENCIA = 'financas-familiares:aparencia'

export function resolverAparencia(salvo: string | null): Aparencia {
  return salvo === 'essencial' || salvo === 'rock' ? salvo : 'colorido'
}

/** Ciclo do Shift+T: Colorido → Essencial → Rock → Colorido. */
export function proximaAparencia(atual: Aparencia): Aparencia {
  return atual === 'colorido' ? 'essencial' : atual === 'essencial' ? 'rock' : 'colorido'
}

export const NOME_APARENCIA: Record<Aparencia, string> = {
  colorido: 'Colorido',
  essencial: 'Essencial',
  rock: 'Rock',
}

export function resolverTema(preferencia: PreferenciaTema, sistemaEscuro: boolean): TemaResolvido {
  return preferencia === 'system' ? (sistemaEscuro ? 'dark' : 'light') : preferencia
}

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
  aparencia: Aparencia
  definirAparencia: (a: Aparencia) => void
}

const ThemeContext = createContext<ContextoTema | null>(null)

export function ThemeProvider({ children }: PropsWithChildren) {
  const [preferencia, setPreferencia] = useState<PreferenciaTema>(lerPreferenciaSalva)
  const [aparencia, setAparencia] = useState<Aparencia>(() => resolverAparencia(localStorage.getItem(CHAVE_APARENCIA)))
  const [sistemaEscuro, setSistemaEscuro] = useState(sistemaPrefereEscuro)

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const ouvir = (e: MediaQueryListEvent) => setSistemaEscuro(e.matches)
    mql.addEventListener('change', ouvir)
    return () => mql.removeEventListener('change', ouvir)
  }, [])

  const resolvido: TemaResolvido = resolverTema(preferencia, sistemaEscuro)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvido === 'dark')
  }, [resolvido])

  useEffect(() => {
    document.documentElement.dataset.aparencia = aparencia
  }, [aparencia])

  function definirPreferencia(p: PreferenciaTema) {
    setPreferencia(p)
    localStorage.setItem(CHAVE_STORAGE, p)
  }

  function definirAparencia(a: Aparencia) {
    setAparencia(a)
    localStorage.setItem(CHAVE_APARENCIA, a)
  }

  const valor = useMemo(
    () => ({ preferencia, resolvido, definirPreferencia, aparencia, definirAparencia }),
    [preferencia, resolvido, aparencia],
  )

  return <ThemeContext.Provider value={valor}>{children}</ThemeContext.Provider>
}

export function useTema(): ContextoTema {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTema precisa estar dentro de um ThemeProvider')
  return ctx
}
