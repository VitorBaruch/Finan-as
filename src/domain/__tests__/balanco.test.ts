import { describe, expect, it } from 'vitest'
import { calcularBalanco } from '../balanco'
import type { ContaFinanceira, ItemPatrimonial, Lancamento, Meta } from '../types'

const hoje = new Date(2026, 11, 25) // 25/12/2026

const corrente: ContaFinanceira = { id: 1, nome: 'Conta', tipo: 'corrente', saldoInicial: 1000, cor: '#000' }
const poupanca: ContaFinanceira = { id: 2, nome: 'Poupança', tipo: 'poupanca', saldoInicial: 500, cor: '#000' }
const cartao: ContaFinanceira = { id: 3, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#000' }

function lanc(parcial: Partial<Lancamento>): Lancamento {
  return {
    data: '2026-12-10',
    descricao: 'x',
    valor: 100,
    tipo: 'despesa',
    contaId: 1,
    status: 'realizado',
    ...parcial,
  }
}

describe('calcularBalanco', () => {
  it('ativo = saldos positivos, passivo = fatura realizada, PL = diferença', () => {
    const b = calcularBalanco(
      [corrente, poupanca, cartao],
      [lanc({ contaId: 3, valor: 300 })], // compra realizada no cartão = fatura em aberto
      [],
      [],
      [],
      hoje,
    )
    expect(b.ativoTotal).toBe(1500)
    expect(b.passivoTotal).toBe(300)
    expect(b.patrimonioLiquido).toBe(1200)
    expect(b.linhasPassivo.find((l) => l.rotulo.startsWith('Faturas'))?.valor).toBe(300)
  })

  it('conta prevista vencida e a vencer entram no passivo sem duplicar a fatura', () => {
    const b = calcularBalanco(
      [corrente, cartao],
      [
        lanc({ contaId: 3, valor: 300 }), // fatura realizada
        lanc({ contaId: 3, valor: 80, status: 'previsto', data: '2027-01-05' }), // parcela prevista no cartão
        lanc({ valor: 200, status: 'previsto', data: '2026-12-20' }), // vencida
        lanc({ valor: 150, status: 'previsto', data: '2027-01-10' }), // a vencer
      ],
      [],
      [],
      [],
      hoje,
    )
    expect(b.previstasVencidas).toBe(200)
    expect(b.passivoTotal).toBe(300 + 80 + 200 + 150)
    expect(b.patrimonioLiquido).toBe(1000 - 730)
  })

  it('receita prevista não entra no PL, só como a receber', () => {
    const b = calcularBalanco(
      [corrente],
      [lanc({ tipo: 'receita', valor: 3260, status: 'previsto', data: '2027-01-08' })],
      [],
      [],
      [],
      hoje,
    )
    expect(b.aReceberPrevisto).toBe(3260)
    expect(b.patrimonioLiquido).toBe(1000)
  })

  it('meta guardada é detalhe dentro do ativo, não soma de novo', () => {
    const meta: Meta = { id: 1, nome: 'Carta', contaId: 2, valorAlvo: 900, dataAlvo: '2027-06-01', cor: '#000', prioridade: 1 }
    const b = calcularBalanco([corrente, poupanca], [], [], [meta], [], hoje)
    expect(b.guardadoMetas).toBe(500)
    expect(b.ativoTotal).toBe(1500)
    expect(b.patrimonioLiquido).toBe(1500)
  })

  it('itens patrimoniais: bem entra no ativo longo, dívida longa no passivo longo', () => {
    const itens: ItemPatrimonial[] = [
      { id: 1, nome: 'Carro', tipo: 'ativo', categoria: 'veiculo', classificacao: 'nao_circulante', valor: 30000 },
      { id: 2, nome: 'Financiamento', tipo: 'passivo', categoria: 'financiamento', classificacao: 'nao_circulante', valor: 18000 },
      { id: 3, nome: 'Empréstimo', tipo: 'passivo', categoria: 'emprestimo', classificacao: 'circulante', valor: 1000 },
    ]
    const b = calcularBalanco([corrente], [], itens, [], [], hoje)
    expect(b.ativoTotal).toBe(31000)
    expect(b.passivoNaoCirculante).toBe(18000)
    expect(b.passivoTotal).toBe(19000)
    expect(b.patrimonioLiquido).toBe(12000)
    expect(b.linhasPassivo.find((l) => l.rotulo.includes('curto prazo'))?.valor).toBe(1000)
  })

  it('sem dados: tudo zero e linhas vazias', () => {
    const b = calcularBalanco([], [], [], [], [], hoje)
    expect(b.ativoTotal).toBe(0)
    expect(b.passivoTotal).toBe(0)
    expect(b.patrimonioLiquido).toBe(0)
    expect(b.linhasAtivo).toEqual([])
    expect(b.linhasPassivo).toEqual([])
    expect(b.evolucao).toHaveLength(6)
  })

  it('evolução reconstrói o saldo realizado no fim de cada mês', () => {
    const b = calcularBalanco(
      [{ ...corrente, saldoInicial: 0 }],
      [
        lanc({ tipo: 'receita', valor: 1000, data: '2026-11-05' }),
        lanc({ valor: 400, data: '2026-12-05' }),
      ],
      [],
      [],
      [],
      hoje,
    )
    const novembro = b.evolucao.find((e) => e.mes === '2026-11')
    const dezembro = b.evolucao.find((e) => e.mes === '2026-12')
    expect(novembro?.patrimonioLiquido).toBe(1000)
    expect(dezembro?.patrimonioLiquido).toBe(600)
  })
})
