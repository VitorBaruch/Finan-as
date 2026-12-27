import { useState } from 'react'
import clsx from 'clsx'
import { Button, Input, Label } from '../../components/ui'
import { Selo } from '../nova/comum'
import { formatBRL, formatDataCurta, formatMesAno, hojeISO } from '../../domain/format'
import type { Semaforo, Urgencia } from './tipos'

export { formatBRL, hojeISO }

/* ---------- datas e números ---------- */

export function competenciaAtual(): string {
  return hojeISO().slice(0, 7)
}

export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const data = iso.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return iso
  const ano = data.slice(0, 4)
  return ano === hojeISO().slice(0, 4) ? formatDataCurta(data) : `${formatDataCurta(data)} de ${ano}`
}

export function formatarQuando(iso: string | null | undefined): string {
  if (!iso) return '—'
  const base = formatarData(iso)
  const hora = iso.length >= 16 && iso[10] === 'T' ? iso.slice(11, 16) : ''
  return hora && hora !== '00:00' ? `${base}, ${hora.replace(':', 'h')}` : base
}

export function formatarCompetencia(competencia: string): string {
  return /^\d{4}-\d{2}$/.test(competencia) ? formatMesAno(competencia) : competencia
}

/** Aceita "1.234,56", "1234.56", "R$ 500" etc. Retorna null se não for número. */
export function parseValor(texto: string): number | null {
  const limpo = texto.replace(/[R$\s]/g, '')
  if (!limpo) return null
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo
  const numero = Number(normalizado)
  return Number.isFinite(numero) ? numero : null
}

export function valorParaTexto(valor: number | null | undefined): string {
  if (valor == null) return ''
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Taxas da análise vêm como fração (0,2 = 20%; endividamento 3 = 300%). */
export function formatarTaxa(taxa: number | null | undefined): string {
  if (taxa == null || !Number.isFinite(taxa)) return '—'
  return `${(taxa * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`
}

export function somarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.slice(0, 10).split('-').map(Number)
  const d = new Date(ano, mes - 1, dia + dias)
  return hojeISO(d)
}

export function mensagemErro(e: unknown): string {
  if (e instanceof Error && e.message) return e.message
  return 'Algo deu errado. Confira sua conexão e tente de novo.'
}

/* ---------- semáforo e urgência ---------- */

export const ROTULO_SEMAFORO: Record<Semaforo, string> = {
  verde: 'Em dia',
  amarelo: 'Atenção',
  vermelho: 'Precisa de ajuda',
  sem_dados: 'Sem dados ainda',
}

const TOM_SEMAFORO: Record<Semaforo, 'good' | 'warn' | 'bad' | 'neutro'> = {
  verde: 'good',
  amarelo: 'warn',
  vermelho: 'bad',
  sem_dados: 'neutro',
}

const COR_PONTO: Record<Semaforo, string> = {
  verde: 'var(--c-good)',
  amarelo: 'var(--c-warn)',
  vermelho: 'var(--c-bad)',
  sem_dados: 'var(--c-ink-muted, #94a3b8)',
}

/** Ordem de urgência para ordenar a carteira (menor = olhar primeiro). */
export const PESO_SEMAFORO: Record<Semaforo, number> = {
  vermelho: 0,
  amarelo: 1,
  sem_dados: 2,
  verde: 3,
}

export function SeloSemaforo({ semaforo, pontuacao }: { semaforo: Semaforo; pontuacao?: number }) {
  return (
    <Selo tom={TOM_SEMAFORO[semaforo]}>
      <span
        aria-hidden="true"
        className="mr-1.5 inline-block h-2 w-2 rounded-full"
        style={{ background: COR_PONTO[semaforo] }}
      />
      {ROTULO_SEMAFORO[semaforo]}
      {pontuacao != null && semaforo !== 'sem_dados' ? ` · ${Math.round(pontuacao)}` : ''}
    </Selo>
  )
}

export const ROTULO_URGENCIA: Record<Urgencia, string> = {
  alta: 'Urgente',
  media: 'Esta semana',
  baixa: 'Quando der',
}

export const PESO_URGENCIA: Record<Urgencia, number> = { alta: 0, media: 1, baixa: 2 }

export function SeloUrgencia({ urgencia }: { urgencia: Urgencia }) {
  return (
    <Selo tom={urgencia === 'alta' ? 'bad' : urgencia === 'media' ? 'warn' : 'neutro'}>
      {ROTULO_URGENCIA[urgencia]}
    </Selo>
  )
}

/* ---------- folha inferior (celular) / janela (computador) ---------- */

export function Folha({
  titulo,
  fechar,
  children,
  larga,
}: {
  titulo: string
  fechar: () => void
  children: React.ReactNode
  larga?: boolean
}) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:overflow-y-auto sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={fechar}
    >
      <div
        className={clsx(
          'flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-hairline bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl',
          larga ? 'max-w-2xl' : 'max-w-lg',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-ink">{titulo}</h3>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="hidden rounded-md p-1 text-ink-secondary hover:bg-surface-2 sm:block"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        <button
          type="button"
          onClick={fechar}
          className="mt-4 w-full shrink-0 rounded-2xl bg-surface-2 px-4 py-3.5 font-semibold text-ink transition hover:bg-hairline-strong/40 sm:hidden"
        >
          Fechar
        </button>
      </div>
    </div>
  )
}

export function FolhaConfirmar({
  titulo,
  texto,
  rotuloConfirmar,
  aoConfirmar,
  fechar,
}: {
  titulo: string
  texto: string
  rotuloConfirmar: string
  aoConfirmar: () => Promise<void>
  fechar: () => void
}) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function confirmar() {
    setSalvando(true)
    setErro(null)
    try {
      await aoConfirmar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }
  return (
    <Folha titulo={titulo} fechar={fechar}>
      <p className="text-sm text-ink-secondary">{texto}</p>
      {erro && (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-[#d03b3b] dark:bg-red-950/50 dark:text-red-300" role="alert">
          {erro}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button variant="danger" onClick={confirmar} disabled={salvando} className="flex-1 py-3">
          {salvando ? 'Um instante…' : rotuloConfirmar}
        </Button>
        <Button variant="secondary" onClick={fechar} disabled={salvando} className="flex-1 py-3">
          Voltar
        </Button>
      </div>
    </Folha>
  )
}

/* ---------- campos ---------- */

export function CampoTexto({
  rotulo,
  valor,
  aoMudar,
  placeholder,
  ajuda,
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  placeholder?: string
  ajuda?: string
}) {
  return (
    <div>
      <Label>{rotulo}</Label>
      <Input value={valor} onChange={(e) => aoMudar(e.target.value)} placeholder={placeholder} />
      {ajuda && <p className="mt-1 text-xs text-ink-muted">{ajuda}</p>}
    </div>
  )
}

export function CampoArea({
  rotulo,
  valor,
  aoMudar,
  placeholder,
  linhas = 3,
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  placeholder?: string
  linhas?: number
}) {
  return (
    <div>
      <Label>{rotulo}</Label>
      <textarea
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        placeholder={placeholder}
        rows={linhas}
        className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-ink-muted backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
      />
    </div>
  )
}

export function CampoValor({
  rotulo,
  valor,
  aoMudar,
  placeholder = '0,00',
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  placeholder?: string
}) {
  return (
    <div>
      <Label>{rotulo}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">R$</span>
        <Input
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          placeholder={placeholder}
          inputMode="decimal"
          className="pl-9 tabular-nums"
        />
      </div>
    </div>
  )
}

export function CampoData({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
}) {
  return (
    <div>
      <Label>{rotulo}</Label>
      <Input type="date" value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  )
}

export function ErroFormulario({ erro }: { erro: string | null }) {
  if (!erro) return null
  return (
    <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-[#d03b3b] dark:bg-red-950/50 dark:text-red-300" role="alert">
      {erro}
    </p>
  )
}

export function TituloSecao({ children, acao }: { children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-display text-base font-semibold text-ink">{children}</h3>
      {acao}
    </div>
  )
}

/**
 * Ajuda da seção sem poluir: um "?" discreto ao lado do título, no
 * mesmo espírito do BotaoAjudaTela. O texto só aparece ao tocar.
 */
export function AjudaSecao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const [aberta, setAberta] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        aria-expanded={aberta}
        aria-label={`Ajuda: ${titulo}`}
        title="O que é isto?"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-hairline-strong text-xs font-bold text-ink-muted transition hover:border-accent hover:text-accent"
      >
        ?
      </button>
      {aberta && (
        <p className="mt-2 w-full rounded-2xl bg-surface-2/70 px-3.5 py-2.5 text-sm text-ink-secondary">
          {children}
        </p>
      )}
    </>
  )
}

export function BotaoTexto({
  children,
  onClick,
  perigo,
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  perigo?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'text-xs font-semibold hover:underline disabled:opacity-50',
        perigo ? 'text-[var(--c-bad)]' : 'text-accent',
      )}
    >
      {children}
    </button>
  )
}

/** Copia texto; retorna true se conseguiu. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    return false
  }
}
