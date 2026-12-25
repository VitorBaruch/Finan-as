import type { ContaFinanceira, Lancamento, LancamentoRecorrente } from './types'
import { saldoConta } from './reports'
import { formatMoeda, moedaDaConta } from './moeda'

export interface AlertaVilao {
  titulo: string
  descricao: string
}

/**
 * Alertas sobre os dois "vilões" financeiros mais comuns nas famílias brasileiras: cartão no rotativo (fatura
 * paga parcialmente, virando um dos créditos mais caros do país) e parcelamentos acumulados comprometendo o
 * orçamento dos próximos meses.
 */
export function detectarAlertasViloes(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  recorrentes: LancamentoRecorrente[],
): AlertaVilao[] {
  const alertas: AlertaVilao[] = []

  const cartoesNoRotativo = contas.filter((c) => c.tipo === 'cartao' && !c.arquivada && saldoConta(c, lancamentos) < 0)
  for (const cartao of cartoesNoRotativo) {
    const saldo = saldoConta(cartao, lancamentos)
    alertas.push({
      titulo: `Possível rotativo: ${cartao.nome}`,
      descricao: `Esse cartão está com fatura em aberto de ${formatMoeda(-saldo, moedaDaConta(cartao))}. Se essa fatura não foi paga integralmente, o saldo pode estar caindo no rotativo — a linha de crédito mais cara do país.`,
    })
  }

  const parceladasAtivas = recorrentes.filter((r) => r.ativo && r.totalParcelas)
  if (parceladasAtivas.length > 0) {
    const totalMensal = parceladasAtivas.reduce((a, r) => a + r.valor, 0)
    alertas.push({
      titulo: `${parceladasAtivas.length} compra(s) parcelada(s) ativa(s)`,
      descricao: `Somando ${formatMoeda(totalMensal)}/mês já comprometidos com parcelamentos. Cada parcelamento novo aperta um pouco mais o orçamento dos próximos meses.`,
    })
  }

  return alertas
}
