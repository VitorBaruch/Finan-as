import type { PropsWithChildren } from 'react'
import { useModoSimples } from './useModoSimples'

/**
 * Detalhe técnico/admin sob demanda.
 *
 * No modo simples (padrão), o conteúdo fica atrás de um título clicável
 * — o título nomeia o que há dentro, para nenhuma função importante
 * sumir sem deixar rastro. Fora do modo simples, aparece direto, como
 * sempre foi para quem administra.
 */
export function DetalhesTecnicos({
  titulo = 'Detalhes técnicos',
  children,
}: PropsWithChildren<{ titulo?: string }>) {
  const [simples] = useModoSimples()
  if (!simples) return <>{children}</>
  return (
    <details className="group rounded-3xl border border-hairline bg-surface/60 px-4 py-3">
      <summary className="cursor-pointer list-none text-sm font-semibold text-ink-secondary marker:hidden hover:text-ink [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="mr-1.5 inline-block transition-transform group-open:rotate-90">
          ▸
        </span>
        {titulo}
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  )
}
