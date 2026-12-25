import type { RegraCategorizacao } from './types'

/**
 * Verifica as regras ativas (nesta ordem) e devolve a categoria da primeira cuja palavra-chave
 * aparece na descrição, sem diferenciar maiúsculas/minúsculas. Sem match, devolve null (usa o padrão).
 */
export function categorizarPorRegra(descricao: string, regras: RegraCategorizacao[]): number | null {
  const texto = descricao.toLowerCase()
  const regra = regras.find((r) => r.ativa && r.palavraChave.trim() && texto.includes(r.palavraChave.trim().toLowerCase()))
  return regra?.categoriaId ?? null
}

const PALAVRAS_IGNORADAS = new Set([
  'para', 'com', 'sem', 'uma', 'umas', 'uns', 'pelo', 'pela', 'pelos', 'pelas', 'esse', 'essa',
  'este', 'esta', 'isso', 'compra', 'pagamento', 'debito', 'credito', 'transferencia',
])

function removerAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function tokenizar(descricao: string): string[] {
  return removerAcentos(descricao.toLowerCase())
    .split(/[^a-z0-9]+/)
    .filter((palavra) => palavra.length >= 4 && !PALAVRAS_IGNORADAS.has(palavra))
}

/**
 * Quando nenhuma regra de categorização bate, tenta sugerir uma categoria olhando pra lançamentos já
 * categorizados manualmente antes que compartilham uma palavra significativa na descrição (ex: se "Posto
 * Ipiranga" já foi categorizado como Transporte, uma nova transação "Posto Ipiranga Shell" puxa a mesma
 * categoria). É uma heurística por repetição de palavras — não é um modelo de linguagem, não entende
 * significado, só conta coincidências — por isso o app trata isso como "sugestão" e nunca aplica sem mostrar
 * de onde veio, diferente de uma regra explícita que o usuário mesmo cadastrou.
 */
export function sugerirCategoriaPorHistorico(
  descricao: string,
  historico: { descricao: string; categoriaId?: number }[],
): number | null {
  const palavrasNovas = tokenizar(descricao)
  if (palavrasNovas.length === 0) return null

  const votosPorCategoria = new Map<number, number>()
  for (const l of historico) {
    if (!l.categoriaId) continue
    const palavrasAntigas = tokenizar(l.descricao)
    if (palavrasNovas.some((p) => palavrasAntigas.includes(p))) {
      votosPorCategoria.set(l.categoriaId, (votosPorCategoria.get(l.categoriaId) ?? 0) + 1)
    }
  }
  if (votosPorCategoria.size === 0) return null

  return [...votosPorCategoria.entries()].sort((a, b) => b[1] - a[1])[0][0]
}
