import { describe, expect, it } from 'vitest'
import { arredondarCentavos, dividirProporcional } from '../dinheiro'

describe('dividirProporcional (divisão de despesas)', () => {
  it('divide 50/50 sem vazar centavo', () => {
    const partes = dividirProporcional(10.01, [50, 50])
    expect(partes).toEqual([5.01, 5.0])
    expect(partes.reduce((a, b) => a + b, 0)).toBeCloseTo(10.01, 10)
  })

  it('respeita percentuais desiguais e fecha a soma', () => {
    const partes = dividirProporcional(100, [70, 30])
    expect(partes).toEqual([70, 30])
  })

  it('três partes iguais de valor quebrado somam o total', () => {
    const partes = dividirProporcional(100, [1, 1, 1])
    expect(partes.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10)
    expect(Math.max(...partes) - Math.min(...partes)).toBeCloseTo(0.01, 10)
  })

  it('pesos zerados ou vazios devolvem zeros', () => {
    expect(dividirProporcional(50, [0, 0])).toEqual([0, 0])
    expect(dividirProporcional(50, [])).toEqual([])
  })
})

describe('arredondarCentavos', () => {
  it('arredonda para o centavo mais próximo', () => {
    expect(arredondarCentavos(10.0051)).toBe(10.01)
    expect(arredondarCentavos(10.0049)).toBe(10)
    expect(arredondarCentavos(0.1 + 0.2)).toBe(0.3)
  })
})
