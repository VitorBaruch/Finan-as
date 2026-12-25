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
