import { describe, expect, it } from 'vitest'
import { fecharMes } from '../fechamento'
import { linkWhatsApp, textoAcertoCasal } from '../acertoCompartilhavel'
import type { Categoria, Lancamento } from '../types'

const categorias: Categoria[] = [
  { id: 1, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1 },
  { id: 2, nome: 'Moradia', tipo: 'despesa', grupo: 'Fixas', cor: '#000', ordem: 2 },
]

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-10',
  descricao: 'x',
  valor: 100,
  tipo: 'despesa',
  contaId: 1,
  status: 'realizado',
  ...p,
})

describe('fecharMes', () => {
  const lista = [
    lanc({ descricao: 'Salário', tipo: 'receita', valor: 3260, data: '2026-12-05' }),
    lanc({ descricao: 'Mercado', categoriaId: 1, valor: 800 }),
    lanc({ descricao: 'Cartão', categoriaId: 1, contaId: 2, valor: 200, data: '2026-12-20' }),
    lanc({ descricao: 'Aluguel', categoriaId: 2, valor: 1100 }),
    lanc({ descricao: 'Previsto', categoriaId: 1, valor: 999, status: 'previsto', data: '2026-12-28' }),
    lanc({ descricao: 'Transferência', tipo: 'transferencia', contaDestinoId: 2, valor: 500 }),
    lanc({ descricao: 'Salário nov', tipo: 'receita', valor: 3000, data: '2026-11-05' }),
    lanc({ descricao: 'Gasto nov', categoriaId: 1, valor: 2000, data: '2026-11-10' }),
  ]

  it('soma realizados do mês, compara com o anterior e acha a maior categoria', () => {
    const f = fecharMes(lista, categorias, '2026-12')
    expect(f.entrou).toBe(3260)
    expect(f.saiu).toBe(2100) // previsto e transferência fora; cartão conta na compra
    expect(f.sobrou).toBe(1160)
    expect(f.entrouAnterior).toBe(3000)
    expect(f.saiuAnterior).toBe(2000)
    expect(f.sobrouAnterior).toBe(1000)
    expect(f.variacaoSaiuPercentual).toBe(5)
    expect(f.maiorCategoria).toEqual({ nome: 'Moradia', total: 1100 })
    expect(f.frase).toContain('no azul')
  })

  it('sobrou pouco gera frase de alerta, sem enfeitar', () => {
    const f = fecharMes(
      [
        lanc({ tipo: 'receita', valor: 1000 }),
        lanc({ categoriaId: 1, valor: 900 }),
      ],
      categorias,
      '2026-12',
    )
    expect(f.sobrou).toBe(100)
    expect(f.frase).toContain('Sobrou pouco')
    expect(f.variacaoSaiuPercentual).toBeNull() // mês anterior sem gasto
  })

  it('gastou mais que entrou gera frase honesta', () => {
    const f = fecharMes(
      [
        lanc({ tipo: 'receita', valor: 1000 }),
        lanc({ categoriaId: 1, valor: 1300 }),
      ],
      categorias,
      '2026-12',
    )
    expect(f.sobrou).toBe(-300)
    expect(f.frase).toContain('a mais do que entrou')
  })

  it('sem movimento não inventa número', () => {
    const f = fecharMes([], categorias, '2026-12')
    expect(f).toMatchObject({ entrou: 0, saiu: 0, sobrou: 0, maiorCategoria: null })
    expect(f.frase).toContain('Sem movimento')
  })

  it('gasto sem entrada registrada aponta a conferir', () => {
    const f = fecharMes([lanc({ categoriaId: 1, valor: 400 })], categorias, '2026-12')
    expect(f.frase).toContain('não entrou nada')
  })
})

describe('textoAcertoCasal e linkWhatsApp', () => {
  it('texto com devedor, credor, valor e detalhes', () => {
    const texto = textoAcertoCasal({
      devedor: 'Nicole',
      credor: 'Vitor',
      valor: 300,
      mesLabel: 'Dez/2026',
      detalhes: [
        { titular: 'Vitor', pago: 800, ideal: 500 },
        { titular: 'Nicole', pago: 200, ideal: 500 },
      ],
    })
    expect(texto).toContain('Acerto de Dez/2026')
    expect(texto).toContain('Nicole deve')
    expect(texto).toContain('300')
    expect(texto).toContain('para Vitor')
    expect(texto).toContain('Vitor: pagou')
  })

  it('tudo acertado quando não há devedor', () => {
    const texto = textoAcertoCasal({ devedor: null, credor: null, valor: 0, mesLabel: 'Dez/2026' })
    expect(texto).toContain('Tudo acertado')
  })

  it('link do WhatsApp codifica o texto', () => {
    expect(linkWhatsApp('oi tudo bem?')).toBe('https://wa.me/?text=oi%20tudo%20bem%3F')
  })
})
