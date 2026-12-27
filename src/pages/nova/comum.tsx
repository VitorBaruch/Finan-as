import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../../db/db'
import { BotaoAjudaTela } from '../../components/AjudaContextual'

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
    <header data-tour="titulo-tela" className="titulo-pergunta animar-subir mb-5">
      <div className="flex items-start gap-2">
        <h2 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">{pergunta}</h2>
        <span className="mt-1.5 sm:mt-2">
          <BotaoAjudaTela />
        </span>
      </div>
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

import { Card } from '../../components/ui'

export type TomHero = 'good' | 'warn' | 'bad' | 'neutro'

/**
 * Hero dos relatórios: mesma cara da tela Hoje — bloco de cor forte por tom no
 * Colorido, card comum com número colorido no Essencial. A conta aberta vai
 * em `contas` (rótulo + valor já formatado) e vira caixas translúcidas.
 */
export function HeroRelatorio({
  tom,
  rotulo,
  valor,
  frase,
  selo,
  contas,
}: {
  tom: TomHero
  rotulo: string
  valor: string
  frase?: React.ReactNode
  selo?: string
  contas?: { rotulo: string; valor: string }[]
}) {
  const corNumero =
    tom === 'bad'
      ? 'text-[var(--c-bad)]'
      : tom === 'warn'
        ? 'text-[var(--c-warn)]'
        : tom === 'good'
          ? 'text-[var(--c-good)]'
          : 'text-ink'
  return (
    <Card className="hero-relatorio animar-subir animar-subir-1 mb-6" data-tom={tom === 'neutro' ? 'good' : tom}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-secondary">{rotulo}</p>
          <p className={clsx('numero-grande mt-1 text-5xl font-extrabold sm:text-6xl', corNumero)}>{valor}</p>
          {frase && <p className="mt-2 max-w-xl text-sm text-ink-secondary">{frase}</p>}
        </div>
        {selo && <Selo tom={tom}>{selo}</Selo>}
      </div>
      {contas && contas.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          {contas.map((c) => (
            <div key={c.rotulo} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
              <dt className="text-xs text-ink-secondary">{c.rotulo}</dt>
              <dd className="numero-grande mt-0.5 text-lg font-bold text-ink">{c.valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}

/** Aviso padrão de conta em moeda estrangeira fora do relatório. */
export function AvisoMoeda({ texto }: { texto: string }) {
  return (
    <div className="animar-subir mb-6 rounded-3xl border border-[var(--c-accent)]/30 bg-[var(--c-accent-soft)] px-4 py-3 text-sm text-ink">
      {texto}
    </div>
  )
}

/** Barra proporcional com cor de significado (0–100%). */
export function Barra({ percentual, tom = 'neutro' }: { percentual: number; tom?: TomHero }) {
  const cor =
    tom === 'bad'
      ? 'var(--c-bad)'
      : tom === 'warn'
        ? 'var(--c-warn)'
        : tom === 'good'
          ? 'var(--c-good)'
          : 'var(--c-accent)'
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
      <div
        className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: `${Math.min(100, Math.max(0, percentual))}%`, background: cor }}
      />
    </div>
  )
}
