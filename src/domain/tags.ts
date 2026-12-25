import type { Lancamento } from './types'

/** Normaliza uma tag: sem "#", minúsculas, sem espaço nas pontas. */
function normalizarTag(tag: string): string {
  return tag.trim().replace(/^#+/, '').toLowerCase()
}

/** Converte o texto digitado (ex: "#mercado #pet, carro") numa lista de tags únicas e normalizadas. */
export function parseTags(texto: string): string[] {
  const tags = texto
    .split(/[\s,]+/)
    .map(normalizarTag)
    .filter((t) => t.length > 0)
  return [...new Set(tags)]
}

/** Formata uma lista de tags de volta pro texto do campo (com "#" na frente, pra edição). */
export function formatarTags(tags: string[] | undefined): string {
  return (tags ?? []).map((t) => `#${t}`).join(' ')
}

/** Todas as tags distintas já usadas, ordenadas alfabeticamente — pra popular autocomplete e filtro. */
export function tagsDisponiveis(lancamentos: Lancamento[]): string[] {
  const vistas = new Set<string>()
  for (const l of lancamentos) {
    for (const tag of l.tags ?? []) vistas.add(tag)
  }
  return [...vistas].sort()
}

export interface GastoPorTag {
  tag: string
  total: number
  quantidade: number
}

/** Soma quanto foi gasto (despesas realizadas) sob cada tag — um lançamento com várias tags entra em todas elas. */
export function gastosPorTag(lancamentos: Lancamento[]): GastoPorTag[] {
  const mapa = new Map<string, { total: number; quantidade: number }>()
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || l.status !== 'realizado') continue
    for (const tag of l.tags ?? []) {
      const atual = mapa.get(tag) ?? { total: 0, quantidade: 0 }
      mapa.set(tag, { total: atual.total + l.valor, quantidade: atual.quantidade + 1 })
    }
  }
  return [...mapa.entries()]
    .map(([tag, v]) => ({ tag, ...v }))
    .sort((a, b) => b.total - a.total)
}
