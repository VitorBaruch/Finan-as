import type { ContaFinanceira, Cotacao, Lancamento, LancamentoRecorrente } from './types'
import { diasEntre, hojeISO } from './format'
import { arredondarCentavos } from './dinheiro'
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
 * comparando a projeção de saldo (no mínimo 90 dias, até a última parcela) com e sem a quitação. Não estima juros/economia além do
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
  if (!rec.totalParcelas || !(rec.valor > 0)) return null

  // Parcela já paga (realizado com numeroParcela) não é restante.
  const pagas = new Set(
    lancamentos
      .filter((l) => l.recorrenteId === rec.id && l.status === 'realizado' && l.numeroParcela != null)
      .map((l) => l.numeroParcela),
  )
  const ocorrencias = proximasOcorrencias(rec, rec.totalParcelas, hoje).filter(
    (o) => o.numeroParcela == null || !pagas.has(o.numeroParcela),
  )
  if (ocorrencias.length === 0) return null
  const parcelasRestantes = ocorrencias.length
  const valorTotalRestante = arredondarCentavos(parcelasRestantes * rec.valor)
  const desconto = Number.isFinite(descontoPercentual)
    ? Math.max(0, Math.min(100, descontoPercentual))
    : 0
  const economiaComDesconto = arredondarCentavos(valorTotalRestante * (desconto / 100))
  const valorAPagarHoje = arredondarCentavos(valorTotalRestante - economiaComDesconto)

  const hojeIso = hojeISO(hoje)
  const conta = contas.find((c) => c.id === rec.contaId)

  // Mesmo fluxo nos dois cenários: parcela futura ainda não gerada como
  // lançamento entra sintetizada no cenário atual (senão quitar parecia só
  // gastar, porque a projeção atual "esquecia" as parcelas não geradas), e o
  // horizonte cobre até a última parcela, não só 90 dias.
  const previstasRec = lancamentos.filter(
    (l) => l.recorrenteId === rec.id && l.status === 'previsto',
  )
  const numerosExistentes = new Set(previstasRec.map((l) => l.numeroParcela))
  const datasExistentes = new Set(previstasRec.map((l) => l.data))
  const sinteticas: Lancamento[] = ocorrencias
    .filter(
      (o) =>
        !(o.numeroParcela != null && numerosExistentes.has(o.numeroParcela)) &&
        !datasExistentes.has(o.data),
    )
    .map((o, i) => ({
      id: -1000 - i,
      data: o.data,
      descricao: rec.descricao,
      valor: rec.valor,
      tipo: 'despesa' as const,
      categoriaId: rec.categoriaId,
      contaId: rec.contaId,
      status: 'previsto' as const,
      recorrenteId: rec.id,
      numeroParcela: o.numeroParcela,
    }))
  const lancamentosContinuando = [...lancamentos, ...sinteticas]
  const ultimaData = ocorrencias[ocorrencias.length - 1].data
  const diasProjecao = Math.max(90, diasEntre(hojeIso, ultimaData) + 1)
  const projecaoAtual = projetarSaldoDiario(contas, lancamentosContinuando, diasProjecao, hoje, cotacoes)

  // Cenário com quitação: remove TODAS as parcelas restantes previstas
  // (vencida e de hoje inclusive — o pagamento de hoje as substitui).
  const numerosRestantes = new Set(ocorrencias.map((o) => o.numeroParcela))
  const lancamentosSemParcelas = lancamentosContinuando.filter(
    (l) =>
      !(
        l.recorrenteId === rec.id &&
        l.status === 'previsto' &&
        l.numeroParcela != null &&
        numerosRestantes.has(l.numeroParcela)
      ),
  )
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
  const projecaoComQuitacao = projetarSaldoDiario(contas, lancamentosComQuitacao, diasProjecao, hoje, cotacoes)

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
  const queda = Number.isFinite(quedaPercentual) ? Math.max(0, Math.min(100, quedaPercentual)) : 0
  const receitaMediaComQueda = receitaMediaAtual * (1 - queda / 100)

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
