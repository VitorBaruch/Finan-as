/**
 * Extrai um valor em R$ e a descrição de um texto digitado rápido, tipo "Uber 25,90" ou "25,90 Uber".
 * Pega o primeiro número no texto como valor; o resto vira a descrição.
 */
export function interpretarEntradaRapida(texto: string): { valor: number | null; descricao: string } {
  const match = texto.match(/\d+(?:[.,]\d{1,2})?/)
  if (!match) return { valor: null, descricao: texto.trim() }

  const valor = Number(match[0].replace(',', '.'))
  const descricao = (texto.slice(0, match.index) + texto.slice((match.index ?? 0) + match[0].length)).trim()

  return { valor: Number.isFinite(valor) ? valor : null, descricao }
}
