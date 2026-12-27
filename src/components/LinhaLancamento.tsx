import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { formatBRL } from '../domain/format'
import type { ItemMovimentoDoDia } from '../domain/movimentoDoDia'

/**
 * Linha de lançamento tocável (toque abre a edição em Lançamentos).
 * Mesma cara no movimento do dia e nos lançamentos recentes da Hoje:
 * descrição, selos, conta · titular · categoria e valor com sinal.
 * `prefixoDetalhes` entra na frente dos detalhes (ex.: "ontem").
 */
export function LinhaLancamento({
  item,
  prefixoDetalhes,
}: {
  item: ItemMovimentoDoDia
  prefixoDetalhes?: string
}) {
  const navigate = useNavigate()
  const l = item.lancamento
  const detalhes = [
    prefixoDetalhes,
    item.direcao === 'transferencia' && item.contaDestinoNome
      ? `${item.contaNome} → ${item.contaDestinoNome}`
      : item.contaNome,
    item.titular,
    item.naturezaRotulo ?? item.categoriaNome,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <button
      type="button"
      onClick={() => l.id != null && navigate('/lancamentos', { state: { editarId: l.id } })}
      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:opacity-80"
      aria-label={`Editar lançamento ${l.descricao}`}
    >
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium text-ink">{l.descricao}</span>
          {item.novoDoBanco && (
            <span className="inline-flex items-center rounded-full bg-[var(--c-good-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--c-good)]">
              novo do banco
            </span>
          )}
          {item.previsto && (
            <span className="inline-flex items-center rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--c-warn)]">
              previsto
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-xs text-ink-muted">{detalhes}</span>
      </span>
      <span
        className={clsx(
          'shrink-0 font-semibold tabular-nums',
          item.direcao === 'entrou' && 'text-[var(--c-good)]',
          item.direcao === 'saiu' && 'text-[var(--c-bad)]',
          item.direcao === 'transferencia' && 'text-ink-secondary',
          item.previsto && 'opacity-60',
        )}
      >
        {item.direcao === 'entrou' ? '+' : item.direcao === 'saiu' ? '−' : ''}
        {formatBRL(l.valor)}
      </span>
    </button>
  )
}
