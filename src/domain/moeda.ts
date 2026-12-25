import type { Cotacao, ContaFinanceira, Lancamento, Moeda } from './types'

export const SIMBOLO_MOEDA: Record<Moeda, string> = { BRL: 'R$', USD: 'US$', EUR: '€', GBP: '£' }
export const NOME_MOEDA: Record<Moeda, string> = {
  BRL: 'Real',
  USD: 'Dólar americano',
  EUR: 'Euro',
  GBP: 'Libra esterlina',
}
export const MOEDAS_ESTRANGEIRAS: Moeda[] = ['USD', 'EUR', 'GBP']

export function moedaDaConta(conta?: ContaFinanceira): Moeda {
  return conta?.moeda ?? 'BRL'
}

/** Formata um valor no símbolo da moeda informada. BRL usa o Intl completo (separador de milhar, etc). */
export function formatMoeda(valor: number, moeda: Moeda = 'BRL'): string {
  if (moeda === 'BRL') return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const numero = valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${SIMBOLO_MOEDA[moeda]} ${numero}`
}

/**
 * Cotação atual da moeda em Reais. Sem cotação cadastrada, assume 1:1 — o que está claramente errado pra moeda
 * estrangeira, mas evita que o cálculo quebre; a UI (Contas/Configurações) avisa quando falta cotação.
 */
export function cotacaoAtual(moeda: Moeda, cotacoes: Cotacao[]): number {
  if (moeda === 'BRL') return 1
  return cotacoes.find((c) => c.moeda === moeda)?.paraBRL ?? 1
}

export function temCotacao(moeda: Moeda, cotacoes: Cotacao[]): boolean {
  return moeda === 'BRL' || cotacoes.some((c) => c.moeda === moeda)
}

export function converterParaBRL(valor: number, moeda: Moeda, cotacoes: Cotacao[]): number {
  return valor * cotacaoAtual(moeda, cotacoes)
}

/**
 * Filtra fora lançamentos de contas em moeda estrangeira. Usado nos relatórios que somam valores de várias
 * contas sem conversão (DRE, Fluxo de Caixa, Comparativo de Gastos) — em vez de somar números em moedas
 * diferentes como se fossem iguais, essas contas ficam de fora e a tela avisa quantos lançamentos não entraram.
 */
export function apenasContasBRL(contas: ContaFinanceira[], lancamentos: Lancamento[]): Lancamento[] {
  const idsEstrangeiras = new Set(contas.filter((c) => moedaDaConta(c) !== 'BRL').map((c) => c.id))
  if (idsEstrangeiras.size === 0) return lancamentos
  return lancamentos.filter((l) => !idsEstrangeiras.has(l.contaId))
}

export function contaTemMoedaEstrangeira(contas: ContaFinanceira[]): boolean {
  return contas.some((c) => moedaDaConta(c) !== 'BRL')
}

/** Só as contas em Reais — usado junto com `apenasContasBRL` em relatórios que somam saldo inicial das contas sem converter. */
export function contasBRL(contas: ContaFinanceira[]): ContaFinanceira[] {
  return contas.filter((c) => moedaDaConta(c) === 'BRL')
}

/** Busca a cotação de compra/venda média do dia via Frankfurter (API pública, sem chave, mantida pelo BCE). */
export async function buscarCotacaoOnline(moeda: Moeda): Promise<number> {
  const resposta = await fetch(`https://api.frankfurter.app/latest?from=${moeda}&to=BRL`)
  if (!resposta.ok) throw new Error('Não foi possível consultar a cotação agora. Tente de novo mais tarde ou informe manualmente.')
  const dados = (await resposta.json()) as { rates?: Record<string, number> }
  const valor = dados.rates?.BRL
  if (typeof valor !== 'number' || !isFinite(valor)) {
    throw new Error('Resposta inesperada do serviço de cotação. Informe o valor manualmente.')
  }
  return valor
}
