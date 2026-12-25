import { describe, expect, it } from 'vitest'
import { interpretarTextoLancamento } from '../parseTexto'
import type { Categoria } from '../types'

const cat = (id: number, nome: string, tipo: 'receita' | 'despesa', grupo = 'Geral'): Categoria => ({
  id,
  nome,
  tipo,
  grupo,
  cor: '#000',
  ordem: id,
})

const categorias = [
  cat(1, 'Transporte', 'despesa'),
  cat(2, 'Alimentação', 'despesa'),
  cat(3, 'Moradia', 'despesa'),
  cat(4, 'Contas da Casa', 'despesa'),
  cat(5, 'Educação', 'despesa'),
  cat(6, 'Salário', 'receita'),
  cat(7, 'Freelance', 'receita'),
]

const titulares = ['Vitor', 'Nicole']

describe('interpretarTextoLancamento', () => {
  it('despesa simples com sinônimo de categoria', () => {
    expect(interpretarTextoLancamento('uber 25,90', categorias, titulares)).toEqual({
      valor: 25.9,
      descricao: 'Uber',
      tipo: 'despesa',
      titular: null,
      categoriaSugeridaId: 1,
    })
  })

  it('valor com milhar e titular saem da descrição', () => {
    expect(interpretarTextoLancamento('mercado 1.234,56 Nicole', categorias, titulares)).toEqual({
      valor: 1234.56,
      descricao: 'Mercado',
      tipo: 'despesa',
      titular: 'Nicole',
      categoriaSugeridaId: 2,
    })
  })

  it('sinal + e palavra salário indicam receita', () => {
    expect(interpretarTextoLancamento('+ salário 3.260', categorias, titulares)).toMatchObject({
      valor: 3260,
      descricao: 'Salário',
      tipo: 'receita',
      categoriaSugeridaId: 6,
    })
    expect(interpretarTextoLancamento('salario caiu 3260', categorias, titulares).tipo).toBe('receita')
    expect(interpretarTextoLancamento('freelance 800', categorias, titulares)).toMatchObject({
      tipo: 'receita',
      categoriaSugeridaId: 7,
    })
  })

  it('pix sozinho é despesa; pix recebido é receita', () => {
    expect(interpretarTextoLancamento('pix 50', categorias, titulares).tipo).toBe('despesa')
    expect(interpretarTextoLancamento('pix recebido 200', categorias, titulares).tipo).toBe('receita')
  })

  it('aceita R$ e ponto decimal', () => {
    expect(interpretarTextoLancamento('R$ 25.90 ifood', categorias, titulares)).toMatchObject({
      valor: 25.9,
      categoriaSugeridaId: 2,
    })
  })

  it('sinônimos: aluguel, luz, faculdade, ônibus', () => {
    expect(interpretarTextoLancamento('aluguel 1000', categorias, titulares).categoriaSugeridaId).toBe(3)
    expect(interpretarTextoLancamento('luz 150', categorias, titulares).categoriaSugeridaId).toBe(4)
    expect(interpretarTextoLancamento('faculdade 400', categorias, titulares).categoriaSugeridaId).toBe(5)
    expect(interpretarTextoLancamento('ônibus 5,50', categorias, titulares).categoriaSugeridaId).toBe(1)
  })

  it('sem número, valor é null e a descrição fica', () => {
    expect(interpretarTextoLancamento('mercado', categorias, titulares)).toMatchObject({
      valor: null,
      descricao: 'Mercado',
      categoriaSugeridaId: 2,
    })
  })

  it('não sugere categoria que não existe nem do tipo errado', () => {
    const semTransporte = categorias.filter((c) => c.nome !== 'Transporte')
    expect(interpretarTextoLancamento('uber 20', semTransporte, titulares).categoriaSugeridaId).toBeNull()
    const alimentacaoReceita = [cat(2, 'Alimentação', 'receita')]
    expect(interpretarTextoLancamento('mercado 100', alimentacaoReceita, titulares).categoriaSugeridaId).toBeNull()
  })

  it('titular mais longo ganha do mais curto', () => {
    const r = interpretarTextoLancamento('mercado 100 Maria Clara', categorias, ['Maria', 'Maria Clara'])
    expect(r.titular).toBe('Maria Clara')
    expect(r.descricao).toBe('Mercado')
  })

  it('sinal - no começo é despesa e sai da descrição', () => {
    expect(interpretarTextoLancamento('-50 farmácia', categorias, titulares)).toMatchObject({
      valor: 50,
      descricao: 'Farmácia',
      tipo: 'despesa',
    })
  })
})
