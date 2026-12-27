import { describe, expect, it } from 'vitest'
import { contasAPagar } from '../projecao'
import { calcularProgressoOrcamento, resumirOrcamentos, statusPorPercentual } from '../orcamento'
import { atalhosFrequentes, padroesMaisUsados } from '../sugestaoLancamento'
import { calcularAcerto } from '../divisaoCasal'
import type { Categoria, Lancamento } from '../types'

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-25',
  descricao: 'x',
  valor: 100,
  tipo: 'despesa',
  contaId: 1,
  status: 'previsto',
  ...p,
})

describe('contasAPagar', () => {
  const hoje = new Date(2026, 11, 25)
  const lista = [
    lanc({ descricao: 'Aluguel', valor: 1000, data: '2026-12-20' }),
    lanc({ descricao: 'Luz', valor: 150, data: '2026-12-25' }),
    lanc({ descricao: 'Faculdade', valor: 400, data: '2026-12-30' }),
    lanc({ descricao: 'Internet', valor: 120, data: '2027-01-20' }),
    lanc({ descricao: 'Salário', valor: 3000, tipo: 'receita', data: '2026-12-28' }),
    lanc({ descricao: 'Mercado', valor: 300, status: 'realizado', data: '2026-12-24' }),
  ]

  it('separa vencidas das próximas e soma os totais', () => {
    const r = contasAPagar(lista, 7, hoje)
    expect(r.vencidas.map((v) => v.lancamento.descricao)).toEqual(['Aluguel'])
    expect(r.vencidas[0].diasRestantes).toBe(-5)
    expect(r.proximas.map((v) => v.lancamento.descricao)).toEqual(['Luz', 'Faculdade'])
    expect(r.totalVencidas).toBe(1000)
    expect(r.totalProximas).toBe(550)
    expect(r.total).toBe(1550)
  })

  it('horizonte de 30 dias inclui o mês seguinte', () => {
    const r = contasAPagar(lista, 30, hoje)
    expect(r.proximas).toHaveLength(3)
    expect(r.total).toBe(1670)
  })
})

describe('orçamento realizado x previsto', () => {
  const categoria: Categoria = { id: 1, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1 }
  const orcamento = { id: 1, categoriaId: 1, valorLimite: 1000 }
  const lista = [
    lanc({ categoriaId: 1, valor: 700, status: 'realizado', data: '2026-12-10' }),
    lanc({ categoriaId: 1, valor: 400, status: 'previsto', data: '2026-12-28' }),
    lanc({ categoriaId: 1, valor: 999, status: 'previsto', data: '2027-01-05' }),
    lanc({ categoriaId: 2, valor: 500, status: 'previsto', data: '2026-12-28' }),
  ]

  it('projeta o fechamento do mês e alerta o estouro antes de acontecer', () => {
    const p = calcularProgressoOrcamento(orcamento, [categoria], lista, '2026-12')
    expect(p.gasto).toBe(700)
    expect(p.previsto).toBe(400)
    expect(p.projetado).toBe(1100)
    expect(p.status).toBe('ok')
    expect(p.statusProjetado).toBe('estourado')
  })

  it('resumo soma limite, gasto, previsto e folga projetada', () => {
    const r = resumirOrcamentos([calcularProgressoOrcamento(orcamento, [categoria], lista, '2026-12')])
    expect(r).toMatchObject({ limiteTotal: 1000, gastoTotal: 700, previstoTotal: 400, folgaProjetada: -100, categoriasEmRisco: 1 })
  })

  it('exatamente 100% é no limite (atenção), estourado só acima de 100%', () => {
    expect(statusPorPercentual(79.99)).toBe('ok')
    expect(statusPorPercentual(80)).toBe('atencao')
    expect(statusPorPercentual(100)).toBe('atencao')
    expect(statusPorPercentual(100.01)).toBe('estourado')

    const noLimite = calcularProgressoOrcamento(orcamento, [categoria], [
      lanc({ categoriaId: 1, valor: 600, status: 'realizado', data: '2026-12-10' }),
      lanc({ categoriaId: 1, valor: 400, status: 'realizado', data: '2026-12-11' }),
    ], '2026-12')
    expect(noLimite.percentual).toBe(100)
    expect(noLimite.restante).toBe(0)
    expect(noLimite.status).toBe('atencao')
    expect(noLimite.statusProjetado).toBe('atencao')

    // Projetado exatamente no limite também não é risco de estouro.
    const projetadoNoLimite = calcularProgressoOrcamento(orcamento, [categoria], [
      lanc({ categoriaId: 1, valor: 700, status: 'realizado', data: '2026-12-10' }),
      lanc({ categoriaId: 1, valor: 300, status: 'previsto', data: '2026-12-28' }),
    ], '2026-12')
    expect(projetadoNoLimite.percentualProjetado).toBe(100)
    expect(projetadoNoLimite.statusProjetado).toBe('atencao')

    const resumo = resumirOrcamentos([noLimite, projetadoNoLimite])
    expect(resumo.categoriasEstouradas).toBe(0)
    expect(resumo.categoriasEmRisco).toBe(0)
    expect(resumo.categoriasEmAtencao).toBe(2) // 100% é atenção, não risco de estouro
    expect(resumo.folgaProjetada).toBe(0)

    const estourado = calcularProgressoOrcamento(orcamento, [categoria], [
      lanc({ categoriaId: 1, valor: 1000.01, status: 'realizado', data: '2026-12-10' }),
    ], '2026-12')
    expect(estourado.status).toBe('estourado')
    expect(resumirOrcamentos([estourado]).categoriasEstouradas).toBe(1)
  })
})

describe('atalhos e padrões da entrada rápida', () => {
  const historico = [
    lanc({ descricao: 'Uber', valor: 20, contaId: 2, categoriaId: 5, status: 'realizado', data: '2026-12-01' }),
    lanc({ descricao: 'uber', valor: 25.9, contaId: 2, categoriaId: 5, status: 'realizado', data: '2026-12-20' }),
    lanc({ descricao: 'Mercado', valor: 300, contaId: 1, categoriaId: 3, status: 'realizado', data: '2026-12-22' }),
    lanc({ descricao: 'Salário', valor: 3000, tipo: 'receita', contaId: 1, status: 'realizado', data: '2026-12-05' }),
  ]

  it('atalho mais repetido vem primeiro com valor/conta/categoria recentes', () => {
    const atalhos = atalhosFrequentes(historico)
    expect(atalhos[0]).toMatchObject({ descricao: 'uber', valor: 25.9, contaId: 2, categoriaId: 5, vezes: 2 })
    expect(atalhos).toHaveLength(2)
  })

  it('padrão é a conta/categoria mais usadas em despesas', () => {
    expect(padroesMaisUsados(historico)).toEqual({ contaId: 2, categoriaId: 5 })
  })
})

describe('acerto do casal', () => {
  const metade = () => 50

  it('quem pagou menos deve a diferença para o outro', () => {
    const pago = new Map([
      ['Vitor', 800],
      ['Nicole', 200],
    ])
    expect(calcularAcerto(['Vitor', 'Nicole'], pago, metade, 1000)).toEqual({ devedor: 'Nicole', credor: 'Vitor', valor: 300 })
  })

  it('despesa da conta compartilhada não gera dívida de novo', () => {
    const pago = new Map([
      ['Vitor', 0],
      ['Nicole', 0],
    ])
    expect(calcularAcerto(['Vitor', 'Nicole'], pago, metade, 1000, 1000)).toEqual({ devedor: null, credor: null, valor: 0 })
  })

  it('respeita percentual diferente de 50/50', () => {
    const pago = new Map([
      ['Vitor', 1000],
      ['Nicole', 0],
    ])
    const pct = (t: string) => (t === 'Vitor' ? 70 : 30)
    expect(calcularAcerto(['Vitor', 'Nicole'], pago, pct, 1000)).toEqual({ devedor: 'Nicole', credor: 'Vitor', valor: 300 })
  })
})
