import type { Lancamento } from './types'

/**
 * Últimas descrições distintas usadas (mais recente primeiro), pra popular um autocomplete nativo do navegador
 * (datalist) — assim que o usuário começa a digitar de novo algo parecido com um lançamento antigo, o navegador
 * já sugere completar.
 */
export function descricoesRecentes(historico: Lancamento[], limite = 20): string[] {
  const vistas = new Set<string>()
  const lista: string[] = []
  for (const l of [...historico].sort((a, b) => b.data.localeCompare(a.data))) {
    const chave = l.descricao.trim().toLowerCase()
    if (!chave || vistas.has(chave)) continue
    vistas.add(chave)
    lista.push(l.descricao)
    if (lista.length >= limite) break
  }
  return lista
}

/**
 * O lançamento mais recente com essa descrição exata (sem diferenciar maiúsculas/espaços nas pontas) — usado
 * pra "repetir o último": ao digitar de novo "Uber", puxa a mesma categoria, conta e valor aproximado de
 * antes, sem precisar escolher tudo de novo.
 */
export function ultimoLancamentoComDescricao(descricao: string, historico: Lancamento[]): Lancamento | null {
  const chave = descricao.trim().toLowerCase()
  if (!chave) return null
  const candidatos = historico.filter((l) => l.tipo !== 'transferencia' && l.descricao.trim().toLowerCase() === chave)
  if (candidatos.length === 0) return null
  return candidatos.sort((a, b) => b.data.localeCompare(a.data))[0]
}

export interface AtalhoLancamento {
  descricao: string
  valor: number
  contaId: number
  categoriaId?: number
  vezes: number
}

/**
 * Atalhos de um toque pra entrada rápida: descrições de despesa mais repetidas (com o valor/conta/categoria
 * do lançamento mais recente de cada uma). Repetido vale mais que recente isolado — é o gasto do dia a dia.
 */
export function atalhosFrequentes(historico: Lancamento[], limite = 6): AtalhoLancamento[] {
  const grupos = new Map<string, Lancamento[]>()
  for (const l of historico) {
    if (l.tipo !== 'despesa' || l.status !== 'realizado') continue
    const chave = l.descricao.trim().toLowerCase()
    if (!chave) continue
    grupos.set(chave, [...(grupos.get(chave) ?? []), l])
  }
  return [...grupos.values()]
    .map((ls) => {
      const recente = [...ls].sort((a, b) => b.data.localeCompare(a.data))[0]
      return {
        descricao: recente.descricao,
        valor: recente.valor,
        contaId: recente.contaId,
        categoriaId: recente.categoriaId,
        vezes: ls.length,
        ultimaData: recente.data,
      }
    })
    .sort((a, b) => b.vezes - a.vezes || b.ultimaData.localeCompare(a.ultimaData))
    .slice(0, limite)
    .map(({ ultimaData: _ultimaData, ...atalho }) => atalho)
}

/** Conta/categoria mais usadas em despesas realizadas — padrão inteligente da entrada rápida. */
export function padroesMaisUsados(historico: Lancamento[]): { contaId: number; categoriaId: number } {
  const contar = (ids: (number | undefined)[]) => {
    const mapa = new Map<number, number>()
    for (const id of ids) if (id) mapa.set(id, (mapa.get(id) ?? 0) + 1)
    return [...mapa.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  }
  const despesas = historico.filter((l) => l.tipo === 'despesa' && l.status === 'realizado')
  return { contaId: contar(despesas.map((l) => l.contaId)), categoriaId: contar(despesas.map((l) => l.categoriaId)) }
}
