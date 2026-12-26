import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { titularesDisponiveis, VISAO_CASAL } from '../domain/reports'

export { VISAO_CASAL }
const CHAVE_VISAO = 'financas-familiares:visao'

interface VisaoContextValue {
  /** "casal" (tudo, sem filtro) ou o nome exato de um titular. */
  visao: string
  setVisao: (visao: string) => void
  /** Titulares em uso agora, pra popular o seletor — muda conforme contas/lançamentos são cadastrados. */
  titulares: string[]
}

const VisaoContext = createContext<VisaoContextValue | null>(null)

/**
 * Visão global de "quem" está sendo analisado: a família toda (Casal) ou só um titular específico. Persiste em
 * localStorage — se o titular salvo deixar de existir (foi removido), volta pra "Casal" automaticamente.
 */
export function VisaoProvider({ children }: { children: ReactNode }) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const cadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const titulares = titularesDisponiveis(contas ?? [], lancamentos ?? [], cadastrados ?? [])

  const [visao, setVisaoState] = useState<string>(() => localStorage.getItem(CHAVE_VISAO) || VISAO_CASAL)

  function setVisao(novaVisao: string) {
    setVisaoState(novaVisao)
    localStorage.setItem(CHAVE_VISAO, novaVisao)
  }

  // Só reage depois que contas/lançamentos já carregaram (useLiveQuery devolve undefined antes disso) — checar
  // "titulares.length > 0" no lugar disso faria o filtro ficar preso num titular removido quando ele era o
  // ÚLTIMO titular em uso (titulares vira [], e a condição nunca dispararia o reset pra "Casal").
  useEffect(() => {
    if (contas === undefined || lancamentos === undefined) return
    if (visao !== VISAO_CASAL && !titulares.includes(visao)) {
      setVisao(VISAO_CASAL)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contas, lancamentos, titulares.join('|')])

  return <VisaoContext.Provider value={{ visao, setVisao, titulares }}>{children}</VisaoContext.Provider>
}

export function useVisao(): VisaoContextValue {
  const ctx = useContext(VisaoContext)
  if (!ctx) throw new Error('useVisao precisa ser usado dentro de <VisaoProvider>.')
  return ctx
}
