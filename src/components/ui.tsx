import type { PropsWithChildren, ReactNode } from 'react'
import clsx from 'clsx'

export function Card({ children, className }: PropsWithChildren<{ className?: string }>) {
  return (
    <div className={clsx('rounded-xl border border-hairline bg-surface p-5 shadow-sm', className)}>
      {children}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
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
  const base = 'rounded-md px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50'
  const variants = {
    primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
    secondary: 'bg-surface-2 text-ink hover:bg-hairline-strong/40',
    danger: 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950',
  }
  return (
    <button className={clsx(base, variants[variant], className)} {...props}>
      {children}
    </button>
  )
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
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
        'w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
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
