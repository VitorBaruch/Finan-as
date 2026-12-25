import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { saldoPorRestricao } from '../domain/reports'
import { calcularSaudeFinanceira, type PainelSaudeFinanceira } from '../domain/saudeFinanceira'
import { calcularNivelSaudeFinanceira, type ResultadoNivelSaude } from '../domain/calculadorSaudeFinanceira'

export interface NivelSaudeComMetricas {
  resultado: ResultadoNivelSaude
  metricas: PainelSaudeFinanceira
}

/** Busca os dados necessários e aplica o motor de regras — usado por Diagnóstico e Academia pra saber o nível atual. */
export function useNivelSaudeFinanceira(): NivelSaudeComMetricas | null {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  if (!contas || !categorias || !lancamentos || !itensPatrimoniais || !metas) return null

  const mesAtual = new Date().toISOString().slice(0, 7)
  const { livre: saldoLivre } = saldoPorRestricao(contas, lancamentos, cotacoes)
  const metricas = calcularSaudeFinanceira(contas, lancamentos, categorias, itensPatrimoniais, metas, mesAtual, cotacoes)

  const resultado = calcularNivelSaudeFinanceira(
    saldoLivre,
    metricas.taxaPoupancaMensal,
    metricas.indiceEndividamento,
    metricas.diasCoberturaReserva,
    metricas.temReserva,
  )

  return { resultado, metricas }
}
