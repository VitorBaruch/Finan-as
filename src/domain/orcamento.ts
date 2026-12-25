import type { Categoria, Lancamento, OrcamentoCategoria, StatusLancamento } from './types'
import { chaveMes } from './format'

export type StatusOrcamento = 'ok' | 'atencao' | 'estourado'

export interface ProgressoOrcamento {
  orcamento: OrcamentoCategoria
  categoria?: Categoria
  gasto: number
  restante: number
  percentual: number
  status: StatusOrcamento
}

export function statusPorPercentual(percentual: number): StatusOrcamento {
  if (percentual >= 100) return 'estourado'
  if (percentual >= 80) return 'atencao'
  return 'ok'
}

/** Progresso de um orçamento no mês: quanto já foi gasto na categoria vs. o limite definido. */
export function calcularProgressoOrcamento(
  orcamento: OrcamentoCategoria,
  categorias: Categoria[],
  lancamentos: Lancamento[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
): ProgressoOrcamento {
  const categoria = categorias.find((c) => c.id === orcamento.categoriaId)
  const gasto = lancamentos
    .filter(
      (l) => l.status === status && l.tipo === 'despesa' && l.categoriaId === orcamento.categoriaId && chaveMes(l.data) === mesChave,
    )
    .reduce((a, l) => a + l.valor, 0)

  const percentual = orcamento.valorLimite > 0 ? (gasto / orcamento.valorLimite) * 100 : 0

  return {
    orcamento,
    categoria,
    gasto,
    restante: orcamento.valorLimite - gasto,
    percentual,
    status: statusPorPercentual(percentual),
  }
}

export function calcularProgressoOrcamentos(
  orcamentos: OrcamentoCategoria[],
  categorias: Categoria[],
  lancamentos: Lancamento[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
): ProgressoOrcamento[] {
  return orcamentos
    .map((o) => calcularProgressoOrcamento(o, categorias, lancamentos, mesChave, status))
    .sort((a, b) => b.percentual - a.percentual)
}
