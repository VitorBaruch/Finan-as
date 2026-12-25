import { describe, expect, it } from 'vitest'
import { decidirGesto, ehHorizontal, podeIniciarGesto, progressoArrasto, velocidadeX } from './gesto'

describe('gesto da gaveta', () => {
  it('só captura movimento predominantemente horizontal', () => {
    expect(ehHorizontal(40, 5)).toBe(true)
    expect(ehHorizontal(40, 60)).toBe(false) // rolagem vertical
    expect(ehHorizontal(4, 0)).toBe(false) // abaixo do limiar
    expect(ehHorizontal(-50, 10)).toBe(true)
  })

  it('progresso acompanha o dedo e trava entre 0 e 1', () => {
    expect(progressoArrasto(false, 144, 288)).toBeCloseTo(0.5)
    expect(progressoArrasto(false, 999, 288)).toBe(1)
    expect(progressoArrasto(true, -144, 288)).toBeCloseTo(0.5)
    expect(progressoArrasto(true, -999, 288)).toBe(0)
  })

  it('soltar depois da metade abre, antes fecha', () => {
    expect(decidirGesto(0.6, 0)).toBe('abrir')
    expect(decidirGesto(0.4, 0)).toBe('fechar')
  })

  it('flick rápido decide pela direção, mesmo sem passar da metade', () => {
    expect(decidirGesto(0.2, 0.8)).toBe('abrir')
    expect(decidirGesto(0.8, -0.8)).toBe('fechar')
  })

  it('velocidade em px/ms', () => {
    expect(velocidadeX({ x: 0, y: 0, t: 0 }, { x: 100, y: 0, t: 200 })).toBeCloseTo(0.5)
    expect(velocidadeX({ x: 0, y: 0, t: 100 }, { x: 100, y: 0, t: 100 })).toBe(0)
  })

  it('fechada só abre pela borda esquerda; aberta fecha de qualquer ponto', () => {
    expect(podeIniciarGesto(false, 10, 288)).toBe(true)
    expect(podeIniciarGesto(false, 120, 288)).toBe(false)
    expect(podeIniciarGesto(true, 300, 288)).toBe(true)
  })
})
