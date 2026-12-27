import { useState, type ReactNode } from 'react'
import { AVISO_ESTIMATIVA } from '../../domain/avancadoEstado'
import { HeroRelatorio, Selo } from '../nova/comum'
import { btn } from './estilos'

export { HeroRelatorio, Selo }

const classeCampo =
  'mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm text-ink dark:bg-white/5'

/**
 * Título com ajuda no "?" (mesmo padrão das outras telas), sem faixa no
 * topo: o hero continua sendo a primeira coisa com número.
 */
export function CabecalhoAvancado({
  pergunta,
  apoio,
  ajuda,
  primeiroPasso,
}: {
  pergunta: string
  apoio: string
  ajuda: string
  primeiroPasso: string
}) {
  const [aberta, setAberta] = useState(false)
  return (
    <header className="animar-subir mb-5">
      <div className="flex items-start gap-2">
        <h2 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          {pergunta}
        </h2>
        <button
          type="button"
          onClick={() => setAberta(true)}
          aria-label={`Ajuda: o que é a tela ${pergunta}`}
          title="O que é esta tela?"
          className="mt-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline-strong text-sm font-bold text-ink-muted transition hover:border-accent hover:text-accent sm:mt-2"
        >
          ?
        </button>
      </div>
      <p className="mt-1 max-w-xl text-sm text-ink-secondary">{apoio}</p>
      {aberta && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Ajuda: ${pergunta}`}
        >
          <button
            type="button"
            aria-label="Fechar ajuda"
            className="absolute inset-0 bg-black/40"
            onClick={() => setAberta(false)}
          />
          <div className="animar-subir relative w-full max-w-md rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Ajuda da tela
            </p>
            <h3 className="mt-1 font-display text-xl font-semibold text-ink">{pergunta}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{ajuda}</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              <strong className="font-semibold text-ink">Primeiro passo:</strong> {primeiroPasso}
            </p>
            <button type="button" onClick={() => setAberta(false)} className={`${btn} mt-4 w-full py-3`}>
              Entendi, fechar
            </button>
          </div>
        </div>
      )}
    </header>
  )
}

export function AvisoEstimativa({ texto = AVISO_ESTIMATIVA }: { texto?: string }) {
  return <p className="mt-4 text-xs leading-relaxed text-ink-muted">{texto}</p>
}

export function Secao({
  titulo,
  apoio,
  children,
  aberta,
}: {
  titulo: string
  apoio?: string
  children: ReactNode
  aberta?: boolean
}) {
  return (
    <details
      open={aberta}
      className="animar-subir rounded-3xl border border-hairline bg-surface p-4 shadow-sm sm:p-5"
    >
      <summary className="cursor-pointer list-none">
        <span className="font-display text-lg font-semibold text-ink">{titulo}</span>
        {apoio && <span className="mt-0.5 block text-sm text-ink-secondary">{apoio}</span>}
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  )
}

export function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  passo = 'any',
}: {
  rotulo: string
  valor: number
  aoMudar: (n: number) => void
  passo?: string
}) {
  return (
    <label className="block text-xs font-medium text-ink-secondary">
      {rotulo}
      <input
        type="number"
        inputMode="decimal"
        step={passo}
        value={Number.isFinite(valor) ? valor : 0}
        onChange={(e) => aoMudar(Number(e.target.value) || 0)}
        className={classeCampo}
      />
    </label>
  )
}

export function CampoTexto({
  rotulo,
  valor,
  aoMudar,
  placeholder,
}: {
  rotulo: string
  valor: string
  aoMudar: (s: string) => void
  placeholder?: string
}) {
  return (
    <label className="block text-xs font-medium text-ink-secondary">
      {rotulo}
      <input
        type="text"
        value={valor}
        placeholder={placeholder}
        onChange={(e) => aoMudar(e.target.value)}
        className={classeCampo}
      />
    </label>
  )
}

export function CampoData({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string
  valor: string
  aoMudar: (s: string) => void
}) {
  return (
    <label className="block text-xs font-medium text-ink-secondary">
      {rotulo}
      <input
        type="date"
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        className={classeCampo}
      />
    </label>
  )
}

export function CampoSelect<T extends string>({
  rotulo,
  valor,
  opcoes,
  aoMudar,
}: {
  rotulo: string
  valor: T
  opcoes: { valor: T; rotulo: string }[]
  aoMudar: (v: T) => void
}) {
  return (
    <label className="block text-xs font-medium text-ink-secondary">
      {rotulo}
      <select
        value={valor}
        onChange={(e) => aoMudar(e.target.value as T)}
        className={classeCampo}
      >
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Grade({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
}

export function ListaFatias({
  titulo,
  fatias,
}: {
  titulo: string
  fatias: { rotulo: string; valorAtual: number; percentual: number }[]
}) {
  if (fatias.length === 0) return null
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-ink">{titulo}</p>
      <ul className="space-y-2">
        {fatias.map((f) => (
          <li key={f.rotulo} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-ink-secondary">{f.rotulo}</span>
              <span className="shrink-0 font-semibold text-ink">
                {f.percentual.toLocaleString('pt-BR')}%
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-[var(--c-accent)]"
                style={{ width: `${Math.min(100, Math.max(0, f.percentual))}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
