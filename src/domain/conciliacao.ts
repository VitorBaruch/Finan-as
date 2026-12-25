import type { Lancamento } from './types'
import type { TransacaoImportada } from './importacao'
import { similaridadeDescricao } from './categorizacao'
import { diasEntre, formatBRL, formatDataCurta } from './format'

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

export interface DuplicataEncontrada {
  lancamento: Lancamento
  /** 'certa' sai da seleção sozinha; 'provavel' fica marcada, mas pede o olho da pessoa. */
  certeza: 'certa' | 'provavel'
  /** Explicação em linguagem simples de qual lançamento já existe. */
  motivo: string
}

/**
 * A transação do arquivo já foi lançada? Não basta mesmo valor e dia (duas compras iguais no mesmo
 * dia acontecem): precisa também descrição parecida — ou o mesmo código do banco guardado na
 * observação de uma importação anterior. Devolve qual lançamento é, para a tela explicar.
 */
export function encontrarDuplicata(
  transacao: TransacaoImportada,
  realizados: Lancamento[],
  jaUsados: Set<number>,
): DuplicataEncontrada | null {
  const tipoTransacao = transacao.valor < 0 ? 'despesa' : 'receita'
  const valorAbs = Math.abs(transacao.valor)
  const candidatos = realizados.filter(
    (l) => l.id != null && !jaUsados.has(l.id) && l.tipo === tipoTransacao && Math.abs(l.valor - valorAbs) < TOLERANCIA_VALOR,
  )

  if (transacao.identificadorExterno) {
    const mesmoCodigo = candidatos.find((l) => l.observacao?.includes(transacao.identificadorExterno!))
    if (mesmoCodigo) {
      return {
        lancamento: mesmoCodigo,
        certeza: 'certa',
        motivo: `já entrou numa importação anterior: "${mesmoCodigo.descricao}" de ${formatDataCurta(mesmoCodigo.data)} (${formatBRL(mesmoCodigo.valor)})`,
      }
    }
  }

  let melhor: DuplicataEncontrada | null = null
  let melhorPontos = -1
  for (const lancamento of candidatos) {
    const distanciaDias = Math.abs(diasEntre(lancamento.data, transacao.data))
    if (distanciaDias > 2) continue
    const similaridade = similaridadeDescricao(transacao.descricao, lancamento.descricao)
    const pontos = similaridade * 2 - distanciaDias * 0.3
    if (pontos <= melhorPontos) continue
    if (distanciaDias === 0 && similaridade >= 0.5) {
      melhor = {
        lancamento,
        certeza: 'certa',
        motivo: `já existe "${lancamento.descricao}" no mesmo dia, pelo mesmo valor (${formatBRL(lancamento.valor)})`,
      }
      melhorPontos = pontos
    } else if (similaridade >= 0.5) {
      melhor = {
        lancamento,
        certeza: 'provavel',
        motivo: `parece o "${lancamento.descricao}" de ${formatDataCurta(lancamento.data)} (${formatBRL(lancamento.valor)}) — mesmo valor, descrição parecida`,
      }
      melhorPontos = pontos
    } else if (distanciaDias === 0) {
      melhor = {
        lancamento,
        certeza: 'provavel',
        motivo: `mesmo dia e mesmo valor de "${lancamento.descricao}" (${formatBRL(lancamento.valor)}), mas a descrição é diferente`,
      }
      melhorPontos = pontos
    }
  }
  return melhor
}
