import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../../db/db'

/** Dados reais do aparelho (Dexie, sincronizados com a nuvem quando logado). */
export function useDados() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const carregando = !contas || !categorias || !lancamentos
  return {
    contas: contas ?? [],
    categorias: categorias ?? [],
    lancamentos: lancamentos ?? [],
    orcamentos: orcamentos ?? [],
    metas: metas ?? [],
    carregando,
  }
}

export function TituloPergunta({ pergunta, apoio }: { pergunta: string; apoio?: string }) {
  return (
    <header className="titulo-pergunta animar-subir mb-5">
      <h2 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">{pergunta}</h2>
      {apoio && <p className="mt-1 max-w-xl text-sm text-ink-secondary">{apoio}</p>}
    </header>
  )
}

export function EstadoVazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: React.ReactNode }) {
  return (
    <div className="animar-subir rounded-3xl border border-dashed border-hairline-strong bg-white/50 p-6 text-center dark:bg-white/5">
      <p className="font-display text-lg font-semibold text-ink">{titulo}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{texto}</p>
      {acao && <div className="mt-4 flex justify-center">{acao}</div>}
    </div>
  )
}

export function Selo({
  tom,
  children,
}: {
  tom: 'good' | 'warn' | 'bad' | 'neutro'
  children: React.ReactNode
}) {
  const classes = {
    good: 'bg-[var(--c-good-soft)] text-[var(--c-good)]',
    warn: 'bg-[var(--c-warn-soft)] text-[var(--c-warn)]',
    bad: 'bg-[var(--c-bad-soft)] text-[var(--c-bad)]',
    neutro: 'bg-surface-2 text-ink-secondary',
  }
  return (
    <span className={clsx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', classes[tom])}>
      {children}
    </span>
  )
}
