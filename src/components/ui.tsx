import type { PropsWithChildren, ReactNode } from 'react'
import clsx from 'clsx'
import { BotaoAjudaTela } from './AjudaContextual'

export function Card({ children, className, ...props }: PropsWithChildren<{ className?: string }> & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={clsx('cartao rounded-3xl border border-slate-200 bg-white/70 p-5 shadow-[0_1px_0_0_rgb(255_255_255/0.9)_inset,0_20px_45px_-15px_rgb(37_99_235/0.25)] backdrop-blur-md dark:border-white/10 dark:bg-[#18191a]/78 dark:shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset,0_25px_55px_-20px_rgb(0_0_0/0.6)]', className)}>
      {children}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div data-tour="titulo-tela" className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
          <BotaoAjudaTela />
        </div>
        {subtitle && <p className="text-sm text-ink-secondary">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatCard({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: 'neutral' | 'good' | 'warning' | 'critical'
}) {
  const toneClass =
    tone === 'good'
      ? 'text-[#0ca30c] dark:text-[#3fc23f]'
      : tone === 'warning'
        ? 'text-[#c98500] dark:text-[#fab219]'
        : tone === 'critical'
          ? 'text-[#d03b3b] dark:text-[#e66767]'
          : 'text-ink'
  return (
    <Card>
      <p className="text-sm font-medium text-ink-secondary">{label}</p>
      <p className={clsx('mt-1 text-2xl font-semibold tabular-nums', toneClass)}>{value}</p>
    </Card>
  )
}

export function Button({
  children,
  variant = 'primary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const base = 'rounded-xl px-3 py-2 text-sm font-medium transition disabled:opacity-50'
  const variants = {
    primary: 'bg-gradient-to-b from-accent to-accent-hover text-accent-ink shadow-md shadow-blue-500/20 hover:opacity-90',
    secondary: 'bg-surface-2 text-ink hover:bg-hairline-strong/40',
    danger: 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950',
  }
  return (
    <button className={clsx(base, variants[variant], className)} {...props}>
      {children}
    </button>
  )
}

export function Input({
  ref,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return (
    <input
      {...props}
      ref={ref}
      className={clsx(
        'w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-ink-muted backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5',
        props.className,
      )}
    />
  )
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5',
        props.className,
      )}
    />
  )
}

export function Label({ children }: PropsWithChildren) {
  return <label className="mb-1 block text-xs font-medium text-ink-secondary">{children}</label>
}

/** Mensagem de erro de validação de formulário, para mostrar perto do botão de salvar. */
export function FormError({ children }: PropsWithChildren) {
  if (!children) return null
  return (
    <p
      className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-[#d03b3b] dark:bg-red-950/50 dark:text-red-300"
      role="alert"
    >
      {children}
    </p>
  )
}
