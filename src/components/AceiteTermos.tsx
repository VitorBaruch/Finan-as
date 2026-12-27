import { Link } from 'react-router-dom'

export function AceiteTermos({
  aceito,
  onChange,
}: {
  aceito: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-hairline px-3 py-2.5 text-xs leading-relaxed text-ink-secondary">
      <input
        type="checkbox"
        checked={aceito}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--c-accent,#7c3aed)]"
        aria-label="Aceito os Termos de Uso e a Política de Privacidade"
      />
      <span>
        Tenho 18 anos ou mais e aceito os{' '}
        <Link to="/termos" target="_blank" className="font-medium text-ink underline">Termos de Uso</Link>{' '}
        e a{' '}
        <Link to="/privacidade" target="_blank" className="font-medium text-ink underline">Política de Privacidade</Link>.
        Entendo que o app organiza informações, não é banco e não movimenta meu dinheiro.
      </span>
    </label>
  )
}

export function AvisoEstimativa() {
  return (
    <p className="mt-4 text-xs leading-relaxed text-ink-muted">
      Estimativa para planejar, não promessa: confira os valores antes de decidir. O app não é banco
      nem recomendação de investimento.
    </p>
  )
}
