import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'

/** Seletor global de "de quem" são as finanças analisadas — filtra transações, gráficos e indicadores nas telas que suportam essa visão. */
export function SeletorVisao({ className }: { className?: string }) {
  const { visao, setVisao, titulares } = useVisao()

  if (titulares.length === 0) return null

  return (
    <select
      value={visao}
      onChange={(e) => setVisao(e.target.value)}
      className={
        className ??
        'w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent'
      }
      title="Visão: de quem são as finanças mostradas no app"
    >
      <option value={VISAO_CASAL}>Visão Familiar (Casal)</option>
      {titulares.map((t) => (
        <option key={t} value={t}>
          {t} (Individual)
        </option>
      ))}
    </select>
  )
}
