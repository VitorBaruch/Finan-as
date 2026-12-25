import type { Categoria, Lancamento } from './types'
import { gastosPorCategoria, ultimosMeses } from './reports'

export interface LinhaComparativa {
  categoriaId: number
  nome: string
  cor: string
  atual: number
  anterior: number
  media3Meses: number
  /** Variação % vs. o mês anterior. Null quando não dá pra calcular percentual (base zero). */
  variacaoAnterior: number | null
  /** Variação % vs. a média dos 3 meses anteriores ao atual. Null quando não dá pra calcular percentual (base zero). */
  variacaoMedia3Meses: number | null
}

function variacao(atual: number, base: number): number | null {
  if (base > 0) return (atual - base) / base
  return atual > 0 ? null : 0 // null = "novo gasto" (não existia na base de comparação)
}

/**
 * Compara os gastos por categoria do mês atual com o mês anterior e com a média dos 3 meses anteriores,
 * para destacar onde os gastos subiram ou caíram de forma expressiva.
 */
export function compararGastosPorCategoria(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  referencia = new Date(),
): LinhaComparativa[] {
  const [tresMesesAtras, doisMesesAtras, mesAnterior, mesAtual] = ultimosMeses(4, referencia)
  const mesesMedia = [tresMesesAtras, doisMesesAtras, mesAnterior]

  const atualPorCategoria = new Map(gastosPorCategoria(lancamentos, categorias, mesAtual).map((g) => [g.categoriaId, g]))
  const anteriorPorCategoria = new Map(
    gastosPorCategoria(lancamentos, categorias, mesAnterior).map((g) => [g.categoriaId, g.total]),
  )
  const somaMediaPorCategoria = new Map<number, number>()
  for (const mes of mesesMedia) {
    for (const g of gastosPorCategoria(lancamentos, categorias, mes)) {
      somaMediaPorCategoria.set(g.categoriaId, (somaMediaPorCategoria.get(g.categoriaId) ?? 0) + g.total)
    }
  }

  const todasCategoriaIds = new Set([
    ...atualPorCategoria.keys(),
    ...anteriorPorCategoria.keys(),
    ...somaMediaPorCategoria.keys(),
  ])

  const linhas: LinhaComparativa[] = [...todasCategoriaIds].map((categoriaId) => {
    const cat = categorias.find((c) => c.id === categoriaId)
    const atual = atualPorCategoria.get(categoriaId)?.total ?? 0
    const anterior = anteriorPorCategoria.get(categoriaId) ?? 0
    const media3Meses = (somaMediaPorCategoria.get(categoriaId) ?? 0) / mesesMedia.length

    return {
      categoriaId,
      nome: cat?.nome ?? atualPorCategoria.get(categoriaId)?.nome ?? 'Sem categoria',
      cor: cat?.cor ?? '#94a3b8',
      atual,
      anterior,
      media3Meses,
      variacaoAnterior: variacao(atual, anterior),
      variacaoMedia3Meses: variacao(atual, media3Meses),
    }
  })

  return linhas.sort((a, b) => b.atual - a.atual)
}
