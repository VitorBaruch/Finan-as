import type { ContaFinanceira, Cotacao, Lancamento } from './types'
import { adicionarDias, diasEntre, hojeISO } from './format'
import { saldoConta, saldoTotal } from './reports'
import { apenasContasBRL, converterParaBRL, moedaDaConta } from './moeda'

export interface PontoProjecao {
  data: string
  entradas: number
  saidas: number
  saldoProjetado: number
}

/**
 * Projeta o saldo total da família dia a dia, a partir de hoje, somando os lançamentos futuros
 * (previstos e realizados com data futura — faturas de cartão já lançadas, recorrências geradas, etc.).
 * Transferências entre contas da própria família não entram, pois não mudam o total. Recebe `lancamentos`
 * completo (não filtrado por moeda): o saldo atual converte cada conta pela cotação, e só os lançamentos futuros
 * de contas em Reais entram na projeção dia a dia (contas estrangeiras não têm seus lançamentos futuros somados).
 */
export function projetarSaldoDiario(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  dias: number,
  hoje = new Date(),
  cotacoes: Cotacao[] = [],
): PontoProjecao[] {
  const hojeIso = hojeISO(hoje)
  let acumulado = saldoTotal(contas, lancamentos, { status: 'realizado', ateData: hojeIso }, cotacoes)

  const futuros = apenasContasBRL(contas, lancamentos).filter((l) => l.data > hojeIso && l.tipo !== 'transferencia')

  const pontos: PontoProjecao[] = []
  for (let i = 1; i <= dias; i++) {
    const data = adicionarDias(hojeIso, i)
    const doDia = futuros.filter((l) => l.data === data)
    const entradas = doDia.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
    const saidas = doDia.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0)
    acumulado += entradas - saidas
    pontos.push({ data, entradas, saidas, saldoProjetado: acumulado })
  }

  return pontos
}

export interface AlertaCaixa {
  saldoDisponivel: number
  despesasSemana: number
  deficit: number
}

/**
 * Alerta quando as despesas previstas para os próximos 7 dias superam o saldo disponível em contas líquidas
 * (corrente + carteira). Recebe `lancamentos` completo — o saldo disponível converte cada conta pela cotação,
 * e só as despesas previstas de contas em Reais entram na soma da semana.
 */
export function alertaCaixaSemana(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  hoje = new Date(),
  cotacoes: Cotacao[] = [],
): AlertaCaixa | null {
  const hojeIso = hojeISO(hoje)
  const daqui7Dias = adicionarDias(hojeIso, 7)

  const saldoDisponivel = contas
    .filter((c) => c.tipo === 'corrente' || c.tipo === 'carteira')
    .reduce((a, c) => a + converterParaBRL(saldoConta(c, lancamentos, { status: 'realizado', ateData: hojeIso }), moedaDaConta(c), cotacoes), 0)

  const despesasSemana = apenasContasBRL(contas, lancamentos)
    .filter((l) => l.tipo === 'despesa' && l.data > hojeIso && l.data <= daqui7Dias)
    .reduce((a, l) => a + l.valor, 0)

  const deficit = despesasSemana - saldoDisponivel
  if (deficit <= 0) return null

  return { saldoDisponivel, despesasSemana, deficit }
}

export interface SaldoRealDisponivel {
  /** [Saldo atual] + [receitas previstas até o fim do mês] - [despesas/contas previstas até o fim do mês]. */
  valor: number
  diasRestantesNoMes: number
  receitasAteFimDoMes: number
  despesasAteFimDoMes: number
}

/**
 * O "dinheiro realmente livre pra gastar": parte do saldo atual das contas, mas olhando pra frente até o fim
 * do mês — soma receitas que ainda vão cair e desconta contas/faturas que ainda vão vencer, pra evitar a
 * ilusão de achar que o saldo de hoje é tudo o que sobra pra gastar. Recebe `lancamentos` completo — o saldo
 * atual converte cada conta pela cotação, e só os lançamentos futuros de contas em Reais entram na conta.
 */
export function calcularSaldoRealDisponivel(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  cotacoes: Cotacao[] = [],
  hoje = new Date(),
): SaldoRealDisponivel {
  const hojeIso = hojeISO(hoje)
  const saldoAtual = saldoTotal(contas, lancamentos, { status: 'realizado', ateData: hojeIso }, cotacoes)

  const ultimoDiaMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate()
  const diasRestantesNoMes = Math.max(0, ultimoDiaMes - hoje.getDate())
  if (diasRestantesNoMes === 0) {
    return { valor: saldoAtual, diasRestantesNoMes: 0, receitasAteFimDoMes: 0, despesasAteFimDoMes: 0 }
  }

  const fimDoMesIso = adicionarDias(hojeIso, diasRestantesNoMes)
  const futuros = apenasContasBRL(contas, lancamentos).filter(
    (l) => l.tipo !== 'transferencia' && l.data > hojeIso && l.data <= fimDoMesIso,
  )
  const receitasAteFimDoMes = futuros.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
  const despesasAteFimDoMes = futuros.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0)

  return {
    valor: saldoAtual + receitasAteFimDoMes - despesasAteFimDoMes,
    diasRestantesNoMes,
    receitasAteFimDoMes,
    despesasAteFimDoMes,
  }
}

export interface VencimentoProximo {
  lancamento: Lancamento
  diasRestantes: number
}

/**
 * Despesas previstas (boletos, faturas, recorrências já lançadas) que vencem entre hoje e daqui a N dias,
 * da mais urgente para a mais distante.
 */
export function proximosVencimentos(lancamentos: Lancamento[], dias: number, hoje = new Date()): VencimentoProximo[] {
  const hojeIso = hojeISO(hoje)
  const limite = adicionarDias(hojeIso, dias)

  return lancamentos
    .filter((l) => l.tipo === 'despesa' && l.status === 'previsto' && l.data >= hojeIso && l.data <= limite)
    .map((l) => ({ lancamento: l, diasRestantes: diasEntre(hojeIso, l.data) }))
    .sort((a, b) => a.lancamento.data.localeCompare(b.lancamento.data))
}

export interface ContasAPagar {
  /** Despesas previstas com vencimento antes de hoje (diasRestantes negativo), mais antigas primeiro. */
  vencidas: VencimentoProximo[]
  /** Despesas previstas vencendo de hoje até o horizonte, mais urgentes primeiro. */
  proximas: VencimentoProximo[]
  totalVencidas: number
  totalProximas: number
  total: number
}

/**
 * Painel de contas a pagar: o que já venceu e continua previsto (não pode sumir da tela) + o que vence
 * no horizonte. Só despesas previstas; receita prevista não é conta a pagar.
 */
export function contasAPagar(lancamentos: Lancamento[], horizonteDias: number, hoje = new Date()): ContasAPagar {
  const hojeIso = hojeISO(hoje)
  const limite = adicionarDias(hojeIso, horizonteDias)
  const previstas = lancamentos
    .filter((l) => l.tipo === 'despesa' && l.status === 'previsto' && l.data <= limite)
    .map((l) => ({ lancamento: l, diasRestantes: diasEntre(hojeIso, l.data) }))
    .sort((a, b) => a.lancamento.data.localeCompare(b.lancamento.data))
  const vencidas = previstas.filter((v) => v.diasRestantes < 0)
  const proximas = previstas.filter((v) => v.diasRestantes >= 0)
  const totalVencidas = vencidas.reduce((a, v) => a + v.lancamento.valor, 0)
  const totalProximas = proximas.reduce((a, v) => a + v.lancamento.valor, 0)
  return { vencidas, proximas, totalVencidas, totalProximas, total: totalVencidas + totalProximas }
}
