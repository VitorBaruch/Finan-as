import type { ContaFinanceira, Cotacao, Lancamento, LancamentoRecorrente } from './types'
import { hojeISO } from './format'
import { proximasOcorrencias } from './recorrencia'
import { projetarSaldoDiario } from './projecao'
import { apenasContasBRL, moedaDaConta } from './moeda'
import { saldoPorRestricao, ultimosMeses } from './reports'
import { totaisPeriodo } from './indicadores'
import type { Categoria } from './types'

export interface ResultadoQuitacaoAntecipada {
  parcelasRestantes: number
  valorTotalRestante: number
  valorAPagarHoje: number
  economiaComDesconto: number
  moeda: 'BRL' | 'USD' | 'EUR' | 'GBP'
  /** Saldo projetado dia a dia se NADA mudar (mantendo as parcelas). */
  projecaoAtual: { data: string; saldoProjetado: number }[]
  /** Saldo projetado dia a dia se a parcela for quitada hoje à vista (com o desconto informado). */
  projecaoComQuitacao: { data: string; saldoProjetado: number }[]
}

/**
 * Simula quitar à vista, hoje, todas as parcelas restantes de uma compra parcelada (`totalParcelas` definido),
 * comparando a projeção de saldo dos próximos 90 dias com e sem a quitação. Não estima juros/economia além do
 * desconto que o próprio usuário informar — o app não tem como saber a taxa de juros real do parcelamento.
 */
export function simularQuitacaoAntecipada(
  rec: LancamentoRecorrente,
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  descontoPercentual: number,
  cotacoes: Cotacao[] = [],
  hoje = new Date(),
): ResultadoQuitacaoAntecipada | null {
  if (!rec.totalParcelas) return null

  const ocorrencias = proximasOcorrencias(rec, rec.totalParcelas, hoje)
  const parcelasRestantes = ocorrencias.length
  const valorTotalRestante = parcelasRestantes * rec.valor
  const economiaComDesconto = valorTotalRestante * (Math.max(0, Math.min(100, descontoPercentual)) / 100)
  const valorAPagarHoje = valorTotalRestante - economiaComDesconto

  const hojeIso = hojeISO(hoje)
  const conta = contas.find((c) => c.id === rec.contaId)

  // Cenário atual: lançamentos como estão (inclui as ocorrências futuras já geradas dessa recorrência).
  const projecaoAtual = projetarSaldoDiario(contas, lancamentos, 90, hoje, cotacoes)

  // Cenário com quitação: remove as ocorrências futuras dessa recorrência e credita um pagamento à vista hoje.
  const idsOcorrenciasFuturas = new Set(
    lancamentos.filter((l) => l.recorrenteId === rec.id && l.data > hojeIso && l.status === 'previsto').map((l) => l.id),
  )
  const lancamentosSemParcelas = lancamentos.filter((l) => !idsOcorrenciasFuturas.has(l.id))
  const pagamentoHoje: Lancamento = {
    id: -1,
    data: hojeIso,
    descricao: `Quitação antecipada: ${rec.descricao}`,
    valor: valorAPagarHoje,
    tipo: 'despesa',
    categoriaId: rec.categoriaId,
    contaId: rec.contaId,
    status: 'realizado',
  }
  const lancamentosComQuitacao = [...lancamentosSemParcelas, pagamentoHoje]
  const projecaoComQuitacao = projetarSaldoDiario(contas, lancamentosComQuitacao, 90, hoje, cotacoes)

  return {
    parcelasRestantes,
    valorTotalRestante,
    valorAPagarHoje,
    economiaComDesconto,
    moeda: moedaDaConta(conta),
    projecaoAtual: projecaoAtual.map((p) => ({ data: p.data, saldoProjetado: p.saldoProjetado })),
    projecaoComQuitacao: projecaoComQuitacao.map((p) => ({ data: p.data, saldoProjetado: p.saldoProjetado })),
  }
}

export interface ResultadoQuedaRenda {
  receitaMediaAtual: number
  despesaMediaAtual: number
  receitaMediaComQueda: number
  resultadoMensalAtual: number
  resultadoMensalComQueda: number
  saldoDisponivelHoje: number
  /** Null = no ritmo simulado, o saldo não some (resultado mensal ainda positivo ou zero). */
  diasAteZerarSaldo: number | null
}

/**
 * Simula uma queda percentual na renda mensal (mantendo a despesa média dos últimos 3 meses completos igual),
 * e quantos dias o saldo disponível hoje aguentaria nesse novo ritmo.
 */
export function simularQuedaRenda(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  quedaPercentual: number,
  cotacoes: Cotacao[] = [],
  hoje = new Date(),
): ResultadoQuedaRenda {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const meses3Completos = ultimosMeses(4, hoje).slice(0, 3)
  const periodo = totaisPeriodo(lancamentosBRL, categorias, meses3Completos, 'realizado')

  const receitaMediaAtual = periodo.receita / 3
  const despesaMediaAtual = periodo.despesaTotal / 3
  const receitaMediaComQueda = receitaMediaAtual * (1 - Math.max(0, Math.min(100, quedaPercentual)) / 100)

  const resultadoMensalAtual = receitaMediaAtual - despesaMediaAtual
  const resultadoMensalComQueda = receitaMediaComQueda - despesaMediaAtual

  const { livre: saldoDisponivelHoje } = saldoPorRestricao(contas, lancamentos, cotacoes)

  const deficitDiario = resultadoMensalComQueda < 0 ? -resultadoMensalComQueda / 30 : 0
  const diasAteZerarSaldo = deficitDiario > 0 ? Math.max(0, saldoDisponivelHoje / deficitDiario) : null

  return {
    receitaMediaAtual,
    despesaMediaAtual,
    receitaMediaComQueda,
    resultadoMensalAtual,
    resultadoMensalComQueda,
    saldoDisponivelHoje,
    diasAteZerarSaldo,
  }
}
