import { describe, expect, it } from 'vitest'
import { proximasOcorrencias } from '../recorrencia'
import { competenciaFatura, faturasDoCartao, vencimentoFatura } from '../cartao'
import type { ContaFinanceira, Lancamento, LancamentoRecorrente } from '../types'

const recorrente = (parcial: Partial<LancamentoRecorrente>): LancamentoRecorrente => ({
  id: 1, descricao: 'Internet', valor: 100, tipo: 'despesa', categoriaId: 1, contaId: 1,
  diaDoMes: 10, dataInicio: '2026-10-10', ativo: true, ...parcial,
})

describe('proximasOcorrencias (recorrência)', () => {
  it('gera os próximos meses a partir de hoje, sem passado', () => {
    const oc = proximasOcorrencias(recorrente({}), 3, new Date(2026, 11, 25))
    expect(oc.map((o) => o.data)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10'])
  })

  it('ajusta dia 31 para o último dia de fevereiro', () => {
    const oc = proximasOcorrencias(recorrente({ diaDoMes: 31, dataInicio: '2027-01-31' }), 3, new Date(2027, 0, 15))
    expect(oc.map((o) => o.data)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })

  it('parcelamento para no total e numera as parcelas restantes', () => {
    const oc = proximasOcorrencias(
      recorrente({ dataInicio: '2026-10-10', totalParcelas: 4 }), 6, new Date(2026, 11, 1),
    )
    expect(oc).toEqual([
      { data: '2026-12-10', numeroParcela: 3 },
      { data: '2027-01-10', numeroParcela: 4 },
    ])
  })

  it('parcelamento já encerrado não gera nada', () => {
    const oc = proximasOcorrencias(
      recorrente({ dataInicio: '2026-01-10', totalParcelas: 3 }), 3, new Date(2026, 11, 1),
    )
    expect(oc).toEqual([])
  })
})

describe('fatura de cartão', () => {
  it('compra depois do fechamento cai na fatura seguinte', () => {
    expect(competenciaFatura('2026-12-20', 20)).toBe('2026-12')
    expect(competenciaFatura('2026-12-21', 20)).toBe('2027-01')
    expect(competenciaFatura('2026-12-31', 20)).toBe('2027-01')
  })

  it('vencimento no mês seguinte quando vence antes do fechamento', () => {
    expect(vencimentoFatura('2026-12', 5, 20)).toBe('2027-01-05')
    expect(vencimentoFatura('2026-12', 25, 20)).toBe('2026-12-25')
    expect(vencimentoFatura('2027-01', 31, 20)).toBe('2027-01-31')
  })

  it('agrupa despesas por competência e soma por categoria', () => {
    const conta: ContaFinanceira = {
      id: 9, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#000',
      diaFechamentoFatura: 20, diaVencimentoFatura: 5,
    }
    const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
      data: '2026-12-10', descricao: 'x', valor: 100, tipo: 'despesa', categoriaId: 1,
      contaId: 9, status: 'realizado', ...parcial,
    })
    const faturas = faturasDoCartao(conta, [
      lanc({ valor: 100 }), lanc({ valor: 50, data: '2026-12-15' }),
      lanc({ valor: 200, data: '2026-12-25' }), // próxima fatura
      lanc({ valor: 999, contaId: 1 }), // outra conta, fora
      lanc({ valor: 999, tipo: 'receita' }), // receita, fora
    ], [{ id: 1, nome: 'Mercado', tipo: 'despesa', grupo: 'Variáveis', cor: '#f00', ordem: 1 }])
    expect(faturas).toHaveLength(2)
    expect(faturas[0].competencia).toBe('2027-01')
    expect(faturas[0].total).toBe(200)
    expect(faturas[1].competencia).toBe('2026-12')
    expect(faturas[1].total).toBe(150)
    expect(faturas[1].vencimento).toBe('2027-01-05')
    expect(faturas[1].linhas[0]).toMatchObject({ nome: 'Mercado', total: 150 })
  })
})
