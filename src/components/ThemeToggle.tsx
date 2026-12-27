import { useTema, type Aparencia, type PreferenciaTema } from '../contexts/ThemeContext'
import clsx from 'clsx'

const MODOS: { valor: PreferenciaTema; label: string }[] = [
  { valor: 'light', label: 'Claro' },
  { valor: 'dark', label: 'Escuro' },
  { valor: 'system', label: 'Auto' },
]

const APARENCIAS: { valor: Aparencia; label: string; descricao: string }[] = [
  { valor: 'colorido', label: 'Colorido', descricao: 'O visual do protótipo' },
  { valor: 'essencial', label: 'Essencial', descricao: 'Sem cores, como antes' },
  { valor: 'rock', label: 'Rock', descricao: 'Preto, laranja de palco e cartaz de show' },
]

function Segmentado<T extends string>({
  opcoes,
  valor,
  aoEscolher,
  rotulo,
}: {
  opcoes: { valor: T; label: string }[]
  valor: T
  aoEscolher: (v: T) => void
  rotulo: string
}) {
  return (
    <div className="flex gap-0.5 rounded-xl border border-hairline bg-surface-2 p-0.5" role="group" aria-label={rotulo}>
      {opcoes.map((op) => (
        <button
          key={op.valor}
          type="button"
          aria-pressed={valor === op.valor}
          onClick={() => aoEscolher(op.valor)}
          className={clsx(
            'flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors',
            valor === op.valor ? 'bg-accent text-accent-ink shadow-sm' : 'text-ink-secondary hover:text-ink',
          )}
        >
          {op.label}
        </button>
      ))}
    </div>
  )
}

/** Aparência (Colorido/Essencial/Rock) + modo (Claro/Escuro/Auto). Usado no menu e nas Configurações. */
export function ThemeToggle({ comDescricao = false }: { comDescricao?: boolean }) {
  const { preferencia, definirPreferencia, aparencia, definirAparencia } = useTema()
  return (
    <div className="space-y-1.5">
      <Segmentado opcoes={APARENCIAS} valor={aparencia} aoEscolher={definirAparencia} rotulo="Aparência" />
      {comDescricao && (
        <p className="text-xs text-ink-muted">{APARENCIAS.find((a) => a.valor === aparencia)?.descricao}. A escolha fica lembrada neste aparelho.</p>
      )}
      <Segmentado opcoes={MODOS} valor={preferencia} aoEscolher={definirPreferencia} rotulo="Modo claro ou escuro" />
    </div>
  )
}
