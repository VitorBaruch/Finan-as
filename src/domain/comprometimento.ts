import type { Lancamento } from './types'
import { chaveMes } from './format'

export interface ComprometimentoMes {
  mes: string
  /** Despesas já lançadas como "previsto" nesse mês — faturas de cartão fechadas, parcelas, recorrências — que ainda vão sair da conta. */
  comprometido: number
  /** Receitas do mês (previstas + já realizadas). */
  receitaEsperada: number
  /** comprometido / receitaEsperada. Null quando não há receita esperada cadastrada pra esse mês. */
  percentualComprometido: number | null
}

/** As próximas N chaves de mês (yyyy-MM), começando no mês de referência (inclusive). */
export function proximosMeses(quantidade: number, referencia = new Date()): string[] {
  const meses: string[] = []
  for (let i = 0; i < quantidade; i++) {
    const d = new Date(referencia.getFullYear(), referencia.getMonth() + i, 1)
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return meses
}

/**
 * Quanto da receita esperada de cada um dos próximos meses já está "carimbado" com despesas já lançadas como
 * previsto (faturas de cartão já fechadas, parcelamentos, assinaturas) — pra não achar que vai sobrar mais
 * dinheiro do que realmente vai sobrar. `lancamentos` deve vir filtrado pra só contas em Reais (apenasContasBRL).
 */
export function calcularComprometimentoFuturo(lancamentos: Lancamento[], mesesChaves: string[]): ComprometimentoMes[] {
  return mesesChaves.map((mes) => {
    const doMes = lancamentos.filter((l) => l.tipo !== 'transferencia' && chaveMes(l.data) === mes)
    const comprometido = doMes.filter((l) => l.tipo === 'despesa' && l.status === 'previsto').reduce((a, l) => a + l.valor, 0)
    const receitaEsperada = doMes.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
    return {
      mes,
      comprometido,
      receitaEsperada,
      percentualComprometido: receitaEsperada > 0 ? comprometido / receitaEsperada : null,
    }
  })
}
