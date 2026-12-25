import { useTema, type PreferenciaTema } from '../contexts/ThemeContext'
import clsx from 'clsx'

const OPCOES: { valor: PreferenciaTema; label: string }[] = [
  { valor: 'light', label: 'Claro' },
  { valor: 'dark', label: 'Escuro' },
  { valor: 'system', label: 'Auto' },
]

export function ThemeToggle() {
  const { preferencia, definirPreferencia } = useTema()

  return (
    <div className="flex gap-0.5 rounded-md border border-hairline bg-surface-2 p-0.5">
      {OPCOES.map((op) => (
        <button
          key={op.valor}
          onClick={() => definirPreferencia(op.valor)}
          className={clsx(
            'flex-1 rounded px-2 py-1 text-xs font-medium transition-colors',
            preferencia === op.valor ? 'bg-accent text-accent-ink' : 'text-ink-secondary hover:text-ink',
          )}
        >
          {op.label}
        </button>
      ))}
    </div>
  )
}
