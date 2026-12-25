import type { Lancamento } from './types'
import type { TransacaoImportada } from './importacao'
import { diasEntre } from './format'

const TOLERANCIA_VALOR = 0.01
const JANELA_DIAS = 6

/**
 * Encontra, entre os lançamentos "previstos" da conta escolhida, aquele que melhor corresponde a uma
 * transação importada — mesmo sinal (receita/despesa), mesmo valor (com pequena tolerância) e data
 * dentro de uma janela de alguns dias (a data de compensação bancária raramente bate com a data prevista).
 * Cada previsto só pode casar com uma transação importada por vez.
 */
export function encontrarLancamentoPrevisto(
  transacao: TransacaoImportada,
  previstos: Lancamento[],
  jaUsados: Set<number>,
): Lancamento | null {
  const tipoTransacao = transacao.valor < 0 ? 'despesa' : 'receita'
  const valorAbs = Math.abs(transacao.valor)

  const candidatos = previstos.filter(
    (l) =>
      l.id != null &&
      !jaUsados.has(l.id) &&
      l.tipo === tipoTransacao &&
      Math.abs(l.valor - valorAbs) < TOLERANCIA_VALOR &&
      Math.abs(diasEntre(l.data, transacao.data)) <= JANELA_DIAS,
  )
  if (candidatos.length === 0) return null

  // Em caso de empate, prioriza a data prevista mais próxima da data real da transação.
  candidatos.sort(
    (a, b) => Math.abs(diasEntre(a.data, transacao.data)) - Math.abs(diasEntre(b.data, transacao.data)),
  )
  return candidatos[0]
}
