import type { Categoria, ContaFinanceira, Cotacao, ItemPatrimonial, Lancamento, StatusLancamento } from './types'
import { chaveMes } from './format'
import { saldoConta, ultimosMeses } from './reports'
import { apenasContasBRL, converterParaBRL, moedaDaConta } from './moeda'

export interface TotaisPeriodo {
  receita: number
  despesaOperacional: number
  despesaFinanceira: number
  despesaTotal: number
  /** Aproximação familiar de "EBITDA": o que sobra antes de contar juros/dívidas. */
  resultadoOperacional: number
  resultadoLiquido: number
}

/** Soma receitas/despesas dos meses informados, separando despesas "financeiras" (juros/dívidas) do resto. */
export function totaisPeriodo(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  mesesChaves: string[],
  status: StatusLancamento = 'realizado',
): TotaisPeriodo {
  const chaves = new Set(mesesChaves)
  const doPeriodo = lancamentos.filter(
    (l) => l.status === status && l.tipo !== 'transferencia' && chaves.has(chaveMes(l.data)),
  )
  const receita = doPeriodo.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
  const despesas = doPeriodo.filter((l) => l.tipo === 'despesa')
  const despesaFinanceira = despesas
    .filter((l) => categorias.find((c) => c.id === l.categoriaId)?.financeira)
    .reduce((a, l) => a + l.valor, 0)
  const despesaTotal = despesas.reduce((a, l) => a + l.valor, 0)
  const despesaOperacional = despesaTotal - despesaFinanceira

  return {
    receita,
    despesaOperacional,
    despesaFinanceira,
    despesaTotal,
    resultadoOperacional: receita - despesaOperacional,
    resultadoLiquido: receita - despesaTotal,
  }
}

export interface PatrimonioBreakdown {
  ativoCirculante: number
  ativoNaoCirculanteRealizavel: number
  ativoNaoCirculantePermanente: number
  ativoNaoCirculante: number
  ativoTotal: number
  passivoCirculante: number
  passivoNaoCirculante: number
  passivoTotal: number
  patrimonioLiquido: number
  /** Dinheiro de acesso imediato: carteira + conta corrente. */
  disponibilidades: number
  /** Ativo circulante excluindo investimentos (usado no Teste Ácido). */
  ativoCirculanteImediato: number
}

/**
 * Reúne o saldo das contas (com sinal invertido quando negativo = dívida) com os itens patrimoniais cadastrados
 * manualmente. Contas em moeda estrangeira entram convertidas pra Reais pela cotação informada.
 */
export function calcularPatrimonio(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  itens: ItemPatrimonial[],
  cotacoes: Cotacao[] = [],
): PatrimonioBreakdown {
  let ativoCirculante = 0
  let ativoNaoCirculanteRealizavel = 0
  let passivoCirculante = 0
  let disponibilidades = 0
  let ativoCirculanteImediato = 0

  for (const conta of contas) {
    const saldo = converterParaBRL(saldoConta(conta, lancamentos), moedaDaConta(conta), cotacoes)
    if (saldo >= 0) {
      if ((conta.classificacaoPatrimonial ?? 'circulante') === 'circulante') {
        ativoCirculante += saldo
        if (conta.tipo !== 'investimento') ativoCirculanteImediato += saldo
        if (conta.tipo === 'corrente' || conta.tipo === 'carteira') disponibilidades += saldo
      } else {
        ativoNaoCirculanteRealizavel += saldo
      }
    } else {
      // saldo negativo (ex: fatura de cartão em aberto, cheque especial) = dívida de curto prazo
      passivoCirculante += -saldo
    }
  }

  let ativoNaoCirculantePermanente = 0
  let passivoNaoCirculante = 0

  for (const item of itens) {
    if (item.tipo === 'ativo') {
      if (item.classificacao === 'circulante') {
        ativoCirculante += item.valor
        ativoCirculanteImediato += item.valor
      } else if (item.categoria === 'imovel' || item.categoria === 'veiculo') {
        ativoNaoCirculantePermanente += item.valor
      } else {
        ativoNaoCirculanteRealizavel += item.valor
      }
    } else {
      if (item.classificacao === 'circulante') passivoCirculante += item.valor
      else passivoNaoCirculante += item.valor
    }
  }

  const ativoNaoCirculante = ativoNaoCirculanteRealizavel + ativoNaoCirculantePermanente
  const ativoTotal = ativoCirculante + ativoNaoCirculante
  const passivoTotal = passivoCirculante + passivoNaoCirculante

  return {
    ativoCirculante,
    ativoNaoCirculanteRealizavel,
    ativoNaoCirculantePermanente,
    ativoNaoCirculante,
    ativoTotal,
    passivoCirculante,
    passivoNaoCirculante,
    passivoTotal,
    patrimonioLiquido: ativoTotal - passivoTotal,
    disponibilidades,
    ativoCirculanteImediato,
  }
}

export type StatusIndicador = 'good' | 'warning' | 'critical' | 'neutro'
export type FormatoIndicador = 'vezes' | 'percentual' | 'dias'

export interface Indicador {
  chave: string
  nome: string
  valor: number | null
  formato: FormatoIndicador
  descricao: string
  status: StatusIndicador
}

function dividir(a: number, b: number): number | null {
  if (!b) return null
  return a / b
}

function statusPorFaixa(valor: number | null, bom: number, atencao: number, maiorEhMelhor = true): StatusIndicador {
  if (valor == null) return 'neutro'
  if (maiorEhMelhor) {
    if (valor >= bom) return 'good'
    if (valor >= atencao) return 'warning'
    return 'critical'
  }
  if (valor <= bom) return 'good'
  if (valor <= atencao) return 'warning'
  return 'critical'
}

export interface PainelIndicadores {
  patrimonio: PatrimonioBreakdown
  periodo: TotaisPeriodo
  liquidez: Indicador[]
  rotatividade: Indicador[]
  rentabilidade: Indicador[]
  risco: Indicador[]
}

/**
 * Calcula o painel completo de indicadores, adaptando os índices clássicos de análise de balanço para o contexto
 * familiar. Recebe `lancamentos` completo (não filtrado por moeda): `calcularPatrimonio` converte cada conta pela
 * cotação informada, e só os lançamentos de contas em Reais entram nos índices de Rentabilidade/Rotatividade.
 */
export function calcularIndicadores(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  itens: ItemPatrimonial[],
  cotacoes: Cotacao[] = [],
): PainelIndicadores {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const periodo = totaisPeriodo(lancamentosBRL, categorias, ultimosMeses(12), 'realizado')
  const patrimonio = calcularPatrimonio(contas, lancamentos, itens, cotacoes)

  const receitasPrevistas = lancamentosBRL
    .filter((l) => l.status === 'previsto' && l.tipo === 'receita')
    .reduce((a, l) => a + l.valor, 0)
  const despesasPrevistas = lancamentosBRL
    .filter((l) => l.status === 'previsto' && l.tipo === 'despesa')
    .reduce((a, l) => a + l.valor, 0)

  const contasAReceberDias = dividir(receitasPrevistas, periodo.receita / 365)
  const contasAPagarDias = dividir(despesasPrevistas, periodo.despesaTotal / 365)
  const rotatividadeRecebiveis = contasAReceberDias && contasAReceberDias > 0 ? 365 / contasAReceberDias : null

  const liquidezCorrente = dividir(patrimonio.ativoCirculante, patrimonio.passivoCirculante)
  const liquidezGeral = dividir(
    patrimonio.ativoCirculante + patrimonio.ativoNaoCirculanteRealizavel,
    patrimonio.passivoTotal,
  )
  const solvenciaGeral = dividir(patrimonio.ativoTotal, patrimonio.passivoTotal)
  const testeAcido = dividir(patrimonio.ativoCirculanteImediato, patrimonio.passivoCirculante)
  const taxaCaixa = dividir(patrimonio.disponibilidades, patrimonio.passivoCirculante)

  const margemLiquida = dividir(periodo.resultadoLiquido, periodo.receita)
  const roa = dividir(periodo.resultadoLiquido, patrimonio.ativoTotal)
  const roe = patrimonio.patrimonioLiquido > 0 ? dividir(periodo.resultadoLiquido, patrimonio.patrimonioLiquido) : null

  const dividaPl = patrimonio.patrimonioLiquido > 0 ? dividir(patrimonio.passivoTotal, patrimonio.patrimonioLiquido) : null
  const coberturaJuros = dividir(periodo.resultadoOperacional, periodo.despesaFinanceira)
  const dividaAtivo = dividir(patrimonio.passivoTotal, patrimonio.ativoTotal)
  const dividaEbitda = periodo.resultadoOperacional > 0 ? dividir(patrimonio.passivoTotal, periodo.resultadoOperacional) : null

  return {
    patrimonio,
    periodo,
    liquidez: [
      {
        chave: 'liquidezCorrente',
        nome: 'Liquidez Corrente',
        valor: liquidezCorrente,
        formato: 'vezes',
        descricao:
          'Pra cada R$1 de dívida de curto prazo (fatura em aberto, contas a pagar), quanto a família tem disponível agora em dinheiro e contas líquidas.',
        status: statusPorFaixa(liquidezCorrente, 1.5, 1),
      },
      {
        chave: 'liquidezGeral',
        nome: 'Liquidez Geral',
        valor: liquidezGeral,
        formato: 'vezes',
        descricao: 'Tudo que é conversível em dinheiro (contas + investimentos) contra todas as dívidas, de curto e longo prazo.',
        status: statusPorFaixa(liquidezGeral, 1, 0.7),
      },
      {
        chave: 'solvenciaGeral',
        nome: 'Solvência Geral',
        valor: solvenciaGeral,
        formato: 'vezes',
        descricao: 'Se a família vendesse tudo hoje — incluindo imóvel e carro — quantas vezes daria pra pagar todas as dívidas.',
        status: statusPorFaixa(solvenciaGeral, 1.5, 1),
      },
      {
        chave: 'testeAcido',
        nome: 'Teste Ácido',
        valor: testeAcido,
        formato: 'vezes',
        descricao: 'Como a Liquidez Corrente, mas sem contar investimentos que levam tempo pra resgatar — só o dinheiro de acesso imediato.',
        status: statusPorFaixa(testeAcido, 1, 0.5),
      },
      {
        chave: 'taxaCaixa',
        nome: 'Taxa de Caixa',
        valor: taxaCaixa,
        formato: 'vezes',
        descricao: 'Só com dinheiro na carteira e na conta corrente, sem mexer em poupança/investimento, dá pra cobrir as dívidas de curto prazo?',
        status: statusPorFaixa(taxaCaixa, 0.5, 0.2),
      },
    ],
    rotatividade: [
      {
        chave: 'rotatividadeRecebiveis',
        nome: 'Rotatividade de Recebíveis',
        valor: rotatividadeRecebiveis,
        formato: 'vezes',
        descricao: 'Quantas vezes por ano, em média, a família recebe valores pendentes (reembolsos, dívidas de terceiros) — quanto maior, mais rápido o dinheiro entra.',
        status: 'neutro',
      },
      {
        chave: 'contasAReceberDias',
        nome: 'Contas a Receber (Dias)',
        valor: contasAReceberDias,
        formato: 'dias',
        descricao: 'Em média, quantos dias a família demora para receber valores pendentes (lançamentos de receita marcados como "previsto").',
        status: 'neutro',
      },
      {
        chave: 'contasAPagarDias',
        nome: 'Contas a Pagar (Dias)',
        valor: contasAPagarDias,
        formato: 'dias',
        descricao: 'Em média, quantos dias de despesas a família tem represados para pagar (lançamentos de despesa marcados como "previsto").',
        status: 'neutro',
      },
    ],
    rentabilidade: [
      {
        chave: 'margemLiquida',
        nome: 'Margem de Lucro Líquido',
        valor: margemLiquida,
        formato: 'percentual',
        descricao: 'De cada R$1 que entra, quanto sobra líquido nos últimos 12 meses — é a "taxa de poupança" da família.',
        status: statusPorFaixa(margemLiquida, 0.2, 0.05),
      },
      {
        chave: 'roa',
        nome: 'Retorno sobre o Ativo (ROA)',
        valor: roa,
        formato: 'percentual',
        descricao: 'O quanto a sobra dos últimos 12 meses representa perto de tudo que a família possui (contas, investimentos, imóvel, carro).',
        status: 'neutro',
      },
      {
        chave: 'roe',
        nome: 'Retorno sobre o PL (ROE)',
        valor: roe,
        formato: 'percentual',
        descricao: 'O quanto a sobra dos últimos 12 meses representa perto do patrimônio líquido — o que de fato é da família, descontando as dívidas.',
        status: 'neutro',
      },
    ],
    risco: [
      {
        chave: 'dividaPl',
        nome: 'Dívida / PL',
        valor: dividaPl,
        formato: 'vezes',
        descricao: 'Pra cada R$1 de patrimônio líquido da família, quanto está comprometido com dívidas.',
        status: statusPorFaixa(dividaPl, 0.5, 1, false),
      },
      {
        chave: 'coberturaJuros',
        nome: 'Cobertura de Juros',
        valor: coberturaJuros,
        formato: 'vezes',
        descricao: 'Quantas vezes a sobra operacional (antes de juros/dívidas) cobre o que a família paga de juros e encargos de dívidas.',
        status: statusPorFaixa(coberturaJuros, 3, 1.5),
      },
      {
        chave: 'dividaAtivo',
        nome: 'Dívida / Ativo',
        valor: dividaAtivo,
        formato: 'percentual',
        descricao: 'Que fração de tudo que a família possui é, na prática, financiada por dívida.',
        status: statusPorFaixa(dividaAtivo, 0.3, 0.5, false),
      },
      {
        chave: 'dividaEbitda',
        nome: 'Dívida / EBITDA',
        valor: dividaEbitda,
        formato: 'vezes',
        descricao: 'Quantos anos de sobra operacional (no ritmo atual) seriam necessários para quitar todas as dívidas da família.',
        status: statusPorFaixa(dividaEbitda, 2, 4, false),
      },
    ],
  }
}
