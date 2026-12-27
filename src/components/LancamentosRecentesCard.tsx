import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { diasEntre, formatDataCurta, hojeISO } from '../domain/format'
import { lancamentosRecentes } from '../domain/movimentoDoDia'
import type { Categoria, ContaFinanceira, Lancamento } from '../domain/types'
import { Card } from './ui'
import { LinhaLancamento } from './LinhaLancamento'

/**
 * "E antes de hoje?" — logo abaixo do movimento do dia, os últimos
 * lançamentos realizados de dias anteriores, sem repetir o dia nem
 * precisar abrir a lista do mês. Toque edita; "Ver todos" leva à
 * tela Lançamentos. Sem histórico anterior, o card nem aparece.
 */
export function LancamentosRecentesCard({
  contas,
  categorias,
  lancamentos,
}: {
  contas: ContaFinanceira[]
  categorias: Categoria[]
  lancamentos: Lancamento[]
}) {
  const hoje = hojeISO()
  const recentes = useMemo(
    () => lancamentosRecentes(lancamentos, contas, categorias, hoje, 5),
    [lancamentos, contas, categorias, hoje],
  )
  if (recentes.length === 0) return null

  return (
    <Card className="animar-subir animar-subir-1 mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">Lançamentos recentes</h3>
          <p className="text-sm text-ink-secondary">Antes de hoje, do mais novo para o mais antigo.</p>
        </div>
        <Link to="/lancamentos" className="text-sm font-semibold text-accent hover:underline">
          Ver todos os lançamentos
        </Link>
      </div>
      <ul className="mt-2 divide-y divide-hairline">
        {recentes.map((item) => {
          const l = item.lancamento
          const dias = diasEntre(l.data, hoje)
          return (
            <li key={l.id ?? `${l.data}-${l.descricao}-${l.valor}`}>
              <LinhaLancamento
                item={item}
                prefixoDetalhes={dias === 1 ? 'ontem' : formatDataCurta(l.data)}
              />
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-muted">Toque em um lançamento para editar.</p>
    </Card>
  )
}
