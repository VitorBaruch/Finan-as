import { describe, expect, it } from 'vitest'
import { avaliarSenha } from './senhaForte'

describe('avaliarSenha', () => {
  it('senha vazia tem força 0 e não é válida', () => {
    const a = avaliarSenha('')
    expect(a.forca).toBe(0)
    expect(a.rotulo).toBe('vazia')
    expect(a.valida).toBe(false)
  })

  it('exige os 5 requisitos do servidor', () => {
    expect(avaliarSenha('Abcdefghij1!').valida).toBe(true)
    expect(avaliarSenha('Abcde1!').requisitos.tamanhoMinimo).toBe(false) // 7 chars
    expect(avaliarSenha('ABCDEF1!').requisitos.minuscula).toBe(false)
    expect(avaliarSenha('abcdef1!').requisitos.maiuscula).toBe(false)
    expect(avaliarSenha('Abcdefg!').requisitos.numero).toBe(false)
    expect(avaliarSenha('Abcdef12').requisitos.simbolo).toBe(false)
  })

  it('senha longa de um tipo só não passa nem parece forte', () => {
    const a = avaliarSenha('aaaaaaaaaaaaaaaaaaaa')
    expect(a.valida).toBe(false)
    expect(a.forca).toBeLessThanOrEqual(1)
  })

  it('válida com 8–11 chars é "boa"; com 12+ é "forte"', () => {
    expect(avaliarSenha('Abcdef1!').forca).toBe(3)
    expect(avaliarSenha('Abcdef1!').rotulo).toBe('boa')
    expect(avaliarSenha('Abcdefghij1!').forca).toBe(4)
    expect(avaliarSenha('Abcdefghij1!').rotulo).toBe('forte')
  })

  it('força cresce com os requisitos cumpridos', () => {
    expect(avaliarSenha('abc').forca).toBe(1)
    expect(avaliarSenha('Abcdefghijkl').forca).toBe(2)
  })

  it('acento e espaço contam como símbolo, como no servidor', () => {
    expect(avaliarSenha('Abcdef1á').requisitos.simbolo).toBe(true)
    expect(avaliarSenha('Abc def1').requisitos.simbolo).toBe(true)
  })
})
