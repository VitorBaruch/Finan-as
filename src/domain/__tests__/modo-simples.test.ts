import { describe, expect, it } from 'vitest'
import { interpretarModoSimples, valorModoSimples } from '../modoSimples'

describe('modo simples', () => {
  it('é o padrão de quem nunca mexeu (usuário comum/Nicole)', () => {
    expect(interpretarModoSimples(null)).toBe(true)
    expect(interpretarModoSimples(undefined)).toBe(true)
    expect(interpretarModoSimples('')).toBe(true)
    expect(interpretarModoSimples('qualquer-coisa')).toBe(true)
  })

  it('só desliga quem desligou de propósito, e a escolha volta igual', () => {
    expect(interpretarModoSimples('0')).toBe(false)
    expect(interpretarModoSimples(valorModoSimples(false))).toBe(false)
    expect(interpretarModoSimples(valorModoSimples(true))).toBe(true)
  })
})
