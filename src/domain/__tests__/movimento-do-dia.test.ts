import { describe, expect, it } from 'vitest'
import { filtrarMovimento, lancamentosRecentes, movimentoDoDia } from '../movimentoDoDia'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

const HOJE = '2026-12-27'
const contas: ContaFinanceira[] = [
  { id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0, cor: '#000', titular: 'Vitor Baruch' },
  { id: 2, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#000' },
]
const categorias: Categoria[] = [
  { id: 10, nome: 'Outras Receitas', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 1 },
  { id: 11, nome: 'Transporte', tipo: 'despesa', grupo: 'Dia a dia', cor: '#000', ordem: 2 },
]

function lanc(parcial: Partial<Lancamento> & { id: number }): Lancamento {
  return {
    data: HOJE,
    descricao: 'Lançamento',
    valor: 100,
    tipo: 'receita',
    categoriaId: 10,
    contaId: 1,
    status: 'realizado',
    ...parcial,
  }
}

describe('movimentoDoDia', () => {
  it('transferência recebida hoje aparece em entrou e no saldo do dia', () => {
    const m = movimentoDoDia(
      [
        lanc({ id: 1, descricao: 'Transferência Recebida|Nicole', valor: 250 }),
        lanc({ id: 2, descricao: 'Uber', valor: 25.9, tipo: 'despesa', categoriaId: 11 }),
        lanc({ id: 3, descricao: 'Ontem', valor: 999, data: '2026-12-26' }),
      ],
      contas,
      categorias,
      HOJE,
    )
    expect(m.entrou).toBe(250)
    expect(m.saiu).toBe(25.9)
    expect(m.saldoDoDia).toBe(224.1)
    expect(m.quantidadeRealizados).toBe(2)
    expect(m.itens.map((i) => i.lancamento.id)).toEqual([1, 2])
    expect(m.itens[0].contaNome).toBe('Nubank')
    expect(m.itens[0].titular).toBe('Vitor Baruch')
    expect(m.itens[0].categoriaNome).toBe('Outras Receitas')
    expect(m.itens[1].valorComSinal).toBe(-25.9)
  })

  it('previsto de hoje fica fora dos totais, marcado na lista', () => {
    const m = movimentoDoDia(
      [
        lanc({ id: 1, valor: 100 }),
        lanc({ id: 2, valor: 380, tipo: 'despesa', categoriaId: 11, status: 'previsto' }),
        lanc({ id: 3, valor: 50, status: 'previsto' }),
      ],
      contas,
      categorias,
      HOJE,
    )
    expect(m.entrou).toBe(100)
    expect(m.saiu).toBe(0)
    expect(m.previstoSair).toBe(380)
    expect(m.previstoEntrar).toBe(50)
    expect(m.itens.filter((i) => i.previsto)).toHaveLength(2)
  })

  it('transferência entre contas aparece na lista, fora dos totais', () => {
    const m = movimentoDoDia(
      [lanc({ id: 1, tipo: 'transferencia', categoriaId: undefined, contaDestinoId: 2, valor: 160 })],
      contas,
      categorias,
      HOJE,
    )
    expect(m.entrou).toBe(0)
    expect(m.saiu).toBe(0)
    expect(m.itens[0].direcao).toBe('transferencia')
    expect(m.itens[0].contaDestinoNome).toBe('Carteira')
    expect(filtrarMovimento(m.itens, 'entrou')).toHaveLength(0)
    expect(filtrarMovimento(m.itens, 'tudo')).toHaveLength(1)
  })

  it('acerto e empréstimo contam no caixa do dia, com natureza rotulada', () => {
    const m = movimentoDoDia(
      [
        lanc({ id: 1, valor: 100, tags: ['acerto-entre-pessoas', 'pessoa:nicole'] }),
        lanc({ id: 2, valor: 60, tipo: 'despesa', categoriaId: 11, tags: ['devolucao-emprestimo', 'pessoa:celia'] }),
      ],
      contas,
      categorias,
      HOJE,
    )
    expect(m.entrou).toBe(100)
    expect(m.saiu).toBe(60)
    expect(m.itens[0].naturezaRotulo).toBe('acerto entre pessoas')
    expect(m.itens[1].naturezaRotulo).toBe('devolução de empréstimo')
  })

  it('ordem cronológica de chegada e selo novo do banco só dentro da janela', () => {
    const agora = new Date('2026-12-27T18:47:00')
    const chegouEmPorId = new Map([
      [1, '2026-12-27T09:00:00'],
      [2, '2026-12-27T18:40:00'],
      [3, '2026-12-20T09:00:00'],
    ])
    const m = movimentoDoDia(
      [
        lanc({ id: 2, descricao: 'Pix do banco', tags: ['banco-conectado'] }),
        lanc({ id: 1, descricao: 'Manual de manhã' }),
        lanc({ id: 3, descricao: 'Banco antigo', tags: ['banco-conectado'] }),
      ],
      contas,
      categorias,
      HOJE,
      { chegouEmPorId, agora },
    )
    expect(m.itens.map((i) => i.lancamento.id)).toEqual([3, 1, 2])
    expect(m.novosDoBanco).toBe(1)
    expect(m.itens.find((i) => i.lancamento.id === 2)?.novoDoBanco).toBe(true)
    expect(m.itens.find((i) => i.lancamento.id === 3)?.novoDoBanco).toBe(false)
  })

  it('dia vazio: totais zerados e lista vazia', () => {
    const m = movimentoDoDia([], contas, categorias, HOJE)
    expect(m).toMatchObject({ entrou: 0, saiu: 0, saldoDoDia: 0, itens: [], novosDoBanco: 0 })
  })

  it('filtro entrou/saiu separa a lista sem mudar os totais', () => {
    const m = movimentoDoDia(
      [lanc({ id: 1 }), lanc({ id: 2, tipo: 'despesa', categoriaId: 11 })],
      contas,
      categorias,
      HOJE,
    )
    expect(filtrarMovimento(m.itens, 'entrou').map((i) => i.lancamento.id)).toEqual([1])
    expect(filtrarMovimento(m.itens, 'saiu').map((i) => i.lancamento.id)).toEqual([2])
  })
})

describe('lancamentosRecentes', () => {
  it('complementa o movimento do dia: só realizado anterior a hoje, mais novo primeiro', () => {
    const recentes = lancamentosRecentes(
      [
        lanc({ id: 1, descricao: 'Hoje', data: HOJE }),
        lanc({ id: 2, descricao: 'Ontem cedo', data: '2026-12-26' }),
        lanc({ id: 3, descricao: 'Ontem depois', data: '2026-12-26', tipo: 'despesa', categoriaId: 11 }),
        lanc({ id: 4, descricao: 'Semana passada', data: '2026-12-20' }),
        lanc({ id: 5, descricao: 'Previsto vencido', data: '2026-12-25', status: 'previsto' }),
        lanc({ id: 6, descricao: 'Futuro realizado', data: '2026-12-28' }),
      ],
      contas,
      categorias,
      HOJE,
    )
    expect(recentes.map((i) => i.lancamento.id)).toEqual([3, 2, 4])
    expect(recentes[0].direcao).toBe('saiu')
    expect(recentes[0].valorComSinal).toBe(-100)
    expect(recentes[0].contaNome).toBe('Nubank')
    expect(recentes.every((i) => !i.previsto)).toBe(true)
  })

  it('respeita o limite e inclui transferência entre contas', () => {
    const lista = [
      lanc({ id: 1, data: '2026-12-26', tipo: 'transferencia', categoriaId: undefined, contaDestinoId: 2 }),
      lanc({ id: 2, data: '2026-12-25' }),
      lanc({ id: 3, data: '2026-12-24' }),
    ]
    const recentes = lancamentosRecentes(lista, contas, categorias, HOJE, 2)
    expect(recentes.map((i) => i.lancamento.id)).toEqual([1, 2])
    expect(recentes[0].direcao).toBe('transferencia')
    expect(recentes[0].contaDestinoNome).toBe('Carteira')
    expect(lancamentosRecentes(lista, contas, categorias, HOJE, 0)).toEqual([])
    expect(lancamentosRecentes([], contas, categorias, HOJE)).toEqual([])
  })
})
