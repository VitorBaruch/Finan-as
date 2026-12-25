import type { Categoria, ContaFinanceira, Cotacao, ItemPatrimonial, Lancamento, Meta } from './types'
import { calcularPatrimonio, totaisPeriodo } from './indicadores'
import { calcularProgressoMeta, ultimosMeses } from './reports'
import { apenasContasBRL } from './moeda'

export interface PainelSaudeFinanceira {
  /** Fração da renda do mês atual que sobrou (receita - despesa) / receita. Null se não houve receita no mês. */
  taxaPoupancaMensal: number | null
  /** Fração de tudo que a família possui que está comprometida com dívidas (passivo / ativo). */
  indiceEndividamento: number | null
  /** Quantos dias o valor guardado na reserva de emergência cobriria, no ritmo médio de despesas dos últimos 3 meses. */
  diasCoberturaReserva: number | null
  temReserva: boolean
}

/**
 * Resumo executivo de saúde financeira para o topo do Dashboard — versão "mês atual", não a média de 12 meses dos
 * Indicadores. Recebe `lancamentos` completo (não filtrado por moeda): o patrimônio converte cada conta pela
 * cotação, e só os lançamentos de contas em Reais entram nos cálculos de receita/despesa do período.
 */
export function calcularSaudeFinanceira(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  itens: ItemPatrimonial[],
  metas: Meta[],
  mesAtual: string,
  cotacoes: Cotacao[] = [],
): PainelSaudeFinanceira {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const doMes = totaisPeriodo(lancamentosBRL, categorias, [mesAtual], 'realizado')
  const taxaPoupancaMensal = doMes.receita > 0 ? doMes.resultadoLiquido / doMes.receita : null

  const patrimonio = calcularPatrimonio(contas, lancamentos, itens, cotacoes)
  const indiceEndividamento = patrimonio.ativoTotal > 0 ? patrimonio.passivoTotal / patrimonio.ativoTotal : null

  // Os 3 meses completos anteriores ao atual — ultimosMeses(4) inclui o mês atual (parcial) na última posição,
  // e ele entraria sub-representado na média se contasse (o mês pode ter só começado).
  const meses3Completos = ultimosMeses(4).slice(0, 3)
  const despesaTotal3Meses = totaisPeriodo(lancamentosBRL, categorias, meses3Completos, 'realizado').despesaTotal
  const despesaMediaDiaria = despesaTotal3Meses / (meses3Completos.length * 30)

  const reserva = metas.find((m) => m.tipo === 'reserva_emergencia')
  const guardadoReserva = reserva ? calcularProgressoMeta(reserva, contas, lancamentos).guardado : 0
  const diasCoberturaReserva = reserva && despesaMediaDiaria > 0 ? guardadoReserva / despesaMediaDiaria : null

  return { taxaPoupancaMensal, indiceEndividamento, diasCoberturaReserva, temReserva: !!reserva }
}
