// Paleta categórica validada (ordem fixa — nunca ciclar/reordenar dinamicamente).
// Passos claro/escuro conforme a referência do skill de visualização de dados.
export const CATEGORICAL_LIGHT = [
  '#2a78d6', // blue
  '#eb6834', // orange
  '#1baf7a', // aqua
  '#eda100', // yellow
  '#e87ba4', // magenta
  '#008300', // green
  '#4a3aa7', // violet
  '#e34948', // red
] as const

export const CATEGORICAL_DARK = [
  '#3987e5',
  '#d95926',
  '#199e70',
  '#c98500',
  '#d55181',
  '#008300',
  '#9085e9',
  '#e66767',
] as const

/** Mantido como alias do conjunto claro para quem só precisa de uma cor fixa (ex: cor padrão de uma meta nova). */
export const CATEGORICAL = CATEGORICAL_LIGHT

export const OUTROS_LIGHT = '#898781' // muted ink — usado para o balde "Outras"
export const OUTROS_DARK = '#8a8074'
export const OUTROS = OUTROS_LIGHT

// Mesmos 4 passos em claro e escuro (validados contra as duas superfícies de referência).
export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
} as const

export const INK_LIGHT = {
  primary: '#2b2621',
  secondary: '#6d6255',
  muted: '#988a76',
  grid: '#e5dac2',
  baseline: '#d5c6a4',
}

export const INK_DARK = {
  primary: '#ece2d2',
  secondary: '#b6a891',
  muted: '#8a7c68',
  grid: '#392f24',
  baseline: '#4a3d2e',
}

export const SURFACE_LIGHT = '#fbf8f2'
export const SURFACE_DARK = '#241f18'

export interface PaletaGrafico {
  categorical: readonly string[]
  ink: typeof INK_LIGHT
  surface: string
  outros: string
}

/** Conjunto de cores de gráfico para o tema atual — chamar a cada render das páginas com recharts. */
export function paletaGrafico(tema: 'light' | 'dark'): PaletaGrafico {
  if (tema === 'dark') {
    return { categorical: CATEGORICAL_DARK, ink: INK_DARK, surface: SURFACE_DARK, outros: OUTROS_DARK }
  }
  return { categorical: CATEGORICAL_LIGHT, ink: INK_LIGHT, surface: SURFACE_LIGHT, outros: OUTROS_LIGHT }
}

/**
 * Aplica a paleta categórica (em ordem fixa) a uma lista já ordenada (maior -> menor).
 * Além do limite (padrão 7), os itens são agregados em "Outras" com cor neutra.
 */
export function comCorCategorica<T extends { total: number }>(
  itens: T[],
  paleta: PaletaGrafico,
  limite = 7,
): (T & { cor: string; nome?: string })[] {
  const principais = itens.slice(0, limite).map((item, i) => ({ ...item, cor: paleta.categorical[i] }))
  const resto = itens.slice(limite)
  if (resto.length === 0) return principais as (T & { cor: string })[]

  const totalResto = resto.reduce((a, b) => a + b.total, 0)
  return [
    ...principais,
    { ...(resto[0] as T), nome: 'Outras', total: totalResto, cor: paleta.outros },
  ] as (T & { cor: string; nome?: string })[]
}
