import { describe, expect, it } from 'vitest'
import { extrairValorFalado, interpretarFalaLancamento, valorPorExtenso } from '../voz'
import type { Categoria } from '../types'

const CATEGORIAS: Categoria[] = [
  { id: 10, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1 },
  { id: 20, nome: 'Transporte', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 2 },
  { id: 15, nome: 'Educação', tipo: 'despesa', grupo: 'Fixas', cor: '#000', ordem: 3 },
  { id: 24, nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 4 },
  { id: 40, nome: 'Salário', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 5 },
  { id: 41, nome: 'Freelance / Renda Extra', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 6 },
]

const falar = (texto: string, titulares: string[] = []) =>
  interpretarFalaLancamento(texto, CATEGORIAS, titulares)

describe('valorPorExtenso', () => {
  it('unidades, dezenas, centenas e mil', () => {
    expect(valorPorExtenso(['vinte'])).toBe(20)
    expect(valorPorExtenso(['vinte', 'e', 'cinco'])).toBe(25)
    expect(valorPorExtenso(['duzentos'])).toBe(200)
    expect(valorPorExtenso(['mil', 'e', 'duzentos'])).toBe(1200)
    expect(valorPorExtenso(['dois', 'mil', 'trezentos', 'e', 'quarenta', 'e', 'cinco'])).toBe(2345)
    expect(valorPorExtenso(['cem'])).toBe(100)
    expect(valorPorExtenso(['cento', 'e', 'um'])).toBe(101)
  })
  it('sequência sem sentido não vira número', () => {
    expect(valorPorExtenso(['vinte', 'vinte'])).toBeNull()
    expect(valorPorExtenso(['mil', 'mil'])).toBeNull()
    expect(valorPorExtenso(['banana'])).toBeNull()
  })
})

describe('extrairValorFalado', () => {
  it('exemplos do pedido', () => {
    expect(extrairValorFalado('Uber vinte reais')).toMatchObject({ valor: 20, resto: 'Uber' })
    expect(extrairValorFalado('Supermercado quinze reais')).toMatchObject({ valor: 15, resto: 'Supermercado' })
    expect(extrairValorFalado('Escola duzentos reais')).toMatchObject({ valor: 200, resto: 'Escola' })
  })
  it('centavos falados', () => {
    expect(extrairValorFalado('Uber vinte e cinco reais e cinquenta centavos')?.valor).toBe(25.5)
    expect(extrairValorFalado('Padaria doze reais e noventa')?.valor).toBe(12.9)
    expect(extrairValorFalado('Bala cinquenta centavos')?.valor).toBe(0.5)
  })
  it('número transcrito em dígitos, com ou sem reais', () => {
    expect(extrairValorFalado('Uber 20 reais')).toMatchObject({ valor: 20, resto: 'Uber' })
    expect(extrairValorFalado('Mercado 1.234,56')).toMatchObject({ valor: 1234.56, resto: 'Mercado' })
  })
  it('sem "reais", última sequência manda; número no nome da loja não rouba o valor', () => {
    expect(extrairValorFalado('Uber vinte')?.valor).toBe(20)
    expect(extrairValorFalado('Loja dois irmãos vinte reais')?.valor).toBe(20)
  })
  it('sem valor, devolve null', () => {
    expect(extrairValorFalado('Uber para o centro')).toBeNull()
  })
})

describe('interpretarFalaLancamento', () => {
  it('Uber vinte reais → Transporte', () => {
    expect(falar('Uber vinte reais')).toMatchObject({
      valor: 20, descricao: 'Uber', tipo: 'despesa', categoriaSugeridaId: 20,
    })
  })
  it('Supermercado quinze reais → Alimentação pelo motor', () => {
    const f = falar('Supermercado quinze reais')
    expect(f).toMatchObject({ valor: 15, descricao: 'Supermercado', categoriaSugeridaId: 10 })
    expect(f.motivoCategoria).toContain('supermercado')
  })
  it('Escola duzentos reais → Educação', () => {
    expect(falar('Escola duzentos reais')).toMatchObject({
      valor: 200, descricao: 'Escola', categoriaSugeridaId: 15,
    })
  })
  it('verbo de enchimento sai da descrição', () => {
    expect(falar('Gastei vinte reais no Uber')).toMatchObject({ valor: 20, descricao: 'Uber' })
    expect(falar('Paguei duzentos reais de escola')).toMatchObject({ valor: 200, descricao: 'Escola' })
  })
  it('titular citado e receita', () => {
    expect(falar('Mercado cento e oitenta reais Nicole', ['Nicole', 'Vitor'])).toMatchObject({
      valor: 180, titular: 'Nicole', categoriaSugeridaId: 10,
    })
    expect(falar('Recebi mil e duzentos reais do freelance')).toMatchObject({
      valor: 1200, tipo: 'receita',
    })
  })
  it('memória da loja vale também na voz', () => {
    const f = interpretarFalaLancamento('Xyz trinta reais', CATEGORIAS, [], {
      historico: [
        {
          id: 1, data: '2026-12-20', descricao: 'SUPERMERCADO XYZ', valor: 100, tipo: 'despesa',
          categoriaId: 10, contaId: 1, status: 'realizado',
        },
      ],
    })
    expect(f.categoriaSugeridaId).toBe(10)
    expect(f.motivoCategoria).toContain('você já classificou')
  })
})
