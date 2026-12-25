import { describe, expect, it } from 'vitest'
import {
  analisarFamilia,
  resumoWhatsAppConsultor,
  type DadosFamiliaAnalise,
} from './consultorSaude'
import type { Lancamento } from './types'

const HOJE = '2026-12-25'

function lancamento(parcial: Partial<Lancamento>): Lancamento {
  return {
    data: '2026-12-05',
    descricao: 'Lançamento',
    valor: 100,
    tipo: 'despesa',
    categoriaId: 2,
    contaId: 1,
    status: 'realizado',
    ...parcial,
  }
}

function dadosBase(parcial: Partial<DadosFamiliaAnalise> = {}): DadosFamiliaAnalise {
  return {
    lancamentos: [],
    contas: [
      { id: 1, nome: 'Conta corrente', tipo: 'corrente', saldoInicial: 0, cor: '#000' },
      { id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#111' },
    ],
    categorias: [
      { id: 1, nome: 'Salário', tipo: 'receita', grupo: 'Receitas', cor: '#0a0', ordem: 1 },
      { id: 2, nome: 'Mercado', tipo: 'despesa', grupo: 'Casa', cor: '#a00', ordem: 2, essencial: true },
      { id: 3, nome: 'Moradia', tipo: 'despesa', grupo: 'Casa', cor: '#a50', ordem: 3, essencial: true },
      { id: 4, nome: 'Lazer', tipo: 'despesa', grupo: 'Lazer', cor: '#00a', ordem: 4 },
    ],
    orcamentos: [],
    metas: [],
    itensPatrimoniais: [],
    recorrentes: [],
    ...parcial,
  }
}

function familiaSaudavel(): DadosFamiliaAnalise {
  return dadosBase({
    contas: [
      { id: 1, nome: 'Conta corrente', tipo: 'corrente', saldoInicial: 6000, cor: '#000' },
      { id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#111' },
    ],
    lancamentos: [
      lancamento({ tipo: 'receita', categoriaId: 1, valor: 5000, data: '2026-12-05' }),
      lancamento({ categoriaId: 2, valor: 1500, data: '2026-12-10' }),
      lancamento({ categoriaId: 3, valor: 1200, data: '2026-12-08' }),
      lancamento({ categoriaId: 4, valor: 300, data: '2026-12-20' }),
      lancamento({ tipo: 'receita', categoriaId: 1, valor: 5000, data: '2027-01-05', status: 'previsto' }),
      lancamento({ categoriaId: 3, valor: 1000, data: '2027-01-10', status: 'previsto' }),
      lancamento({ categoriaId: 4, valor: 400, data: '2027-01-08', status: 'previsto', contaId: 2 }),
    ],
    orcamentos: [{ categoriaId: 2, valorLimite: 2000 }],
    metas: [
      { nome: 'Reserva', contaId: 1, valorAlvo: 10000, dataAlvo: '2027-06-01', cor: '#0a0', prioridade: 1 },
    ],
  })
}

function familiaEmApuros(): DadosFamiliaAnalise {
  return dadosBase({
    contas: [
      { id: 1, nome: 'Conta corrente', tipo: 'corrente', saldoInicial: 200, cor: '#000' },
      { id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#111' },
    ],
    lancamentos: [
      lancamento({ tipo: 'receita', categoriaId: 1, valor: 3000, data: '2026-12-05' }),
      lancamento({ categoriaId: 2, valor: 2500, data: '2026-12-03' }),
      lancamento({ categoriaId: 3, valor: 1800, data: '2026-12-04' }),
      lancamento({ categoriaId: 3, valor: 800, data: '2026-12-10', status: 'previsto' }),
      lancamento({ categoriaId: 2, valor: 600, data: '2026-12-01', status: 'previsto' }),
      lancamento({ categoriaId: 4, valor: 3500, data: '2027-01-05', status: 'previsto', contaId: 2 }),
    ],
    orcamentos: [{ categoriaId: 2, valorLimite: 1000 }],
    metas: [
      { nome: 'Viagem', contaId: 1, valorAlvo: 5000, dataAlvo: '2026-11-01', cor: '#00a', prioridade: 1 },
    ],
    itensPatrimoniais: [
      { nome: 'Carro', tipo: 'ativo', categoria: 'veiculo', classificacao: 'nao_circulante', valor: 20000 },
      { nome: 'Empréstimo', tipo: 'passivo', categoria: 'emprestimo', classificacao: 'circulante', valor: 9000 },
    ],
  })
}

describe('analisarFamilia', () => {
  it('família saudável fica verde, sem alertas e com indicadores coerentes', () => {
    const analise = analisarFamilia(familiaSaudavel(), HOJE)
    const i = analise.indicadores

    expect(analise.semaforo).toBe('verde')
    expect(analise.pontuacao).toBeGreaterThanOrEqual(75)
    expect(analise.alertas).toEqual([])
    expect(i.receitaMes).toBe(5000)
    expect(i.despesaMes).toBe(3000)
    expect(i.resultadoMes).toBe(2000)
    expect(i.taxaPoupanca).toBeCloseTo(0.4)
    expect(i.saldo).toBe(8000)
    expect(i.faturaCartao).toBe(400)
    expect(i.dividas).toBe(400)
    expect(i.endividamento).toBeCloseTo(0.08)
    expect(i.patrimonioLiquido).toBe(7600)
    expect(i.vencidasQtd).toBe(0)
    expect(i.folegoDias).not.toBeNull()
    expect(i.folegoDias!).toBeGreaterThan(30)
    expect(i.livrePorDia).toBeCloseTo((8000 + 5000 - 1400) / 30, 2)
    expect(i.diasSemLancar).toBe(5)
    expect(i.orcamentosEstourados).toEqual([])
    expect(i.maioresCategorias[0]).toEqual({ categoria: 'Mercado', valor: 1500 })
    expect(i.evolucao6m).toHaveLength(6)
    expect(i.evolucao6m.at(-1)).toEqual({ mes: '2026-12', receita: 5000, despesa: 3000, resultado: 2000 })
  })

  it('família em apuros fica vermelha com alertas de chave estável', () => {
    const analise = analisarFamilia(familiaEmApuros(), HOJE)
    const i = analise.indicadores
    const chaves = analise.alertas.map((a) => a.chave)

    expect(analise.semaforo).toBe('vermelho')
    expect(analise.pontuacao).toBeLessThan(45)
    expect(i.resultadoMes).toBe(-1300)
    expect(i.vencidasQtd).toBe(2)
    expect(i.vencidasValor).toBe(1400)
    expect(i.faturaCartao).toBe(3500)
    expect(i.dividas).toBe(12500)
    expect(i.endividamento!).toBeGreaterThan(1)
    expect(i.saldo).toBe(-1100)
    expect(i.diasSemLancar).toBe(20)
    expect(i.orcamentosEstourados).toEqual([{ categoria: 'Mercado', limite: 1000, gasto: 2500 }])
    expect(chaves).toEqual(
      expect.arrayContaining([
        'vencidas',
        'resultado-negativo',
        'folego-baixo',
        'fatura-renda',
        'dados-parados',
        'orcamento:Mercado',
        'meta-atrasada:Viagem',
      ]),
    )
    expect(analise.alertas.find((a) => a.chave === 'vencidas')?.urgencia).toBe('alta')
    expect(analise.motivos.length).toBeGreaterThan(0)
  })

  it('sem lançamentos é sem_dados, pontuação 0 e alerta de dados parados', () => {
    const analise = analisarFamilia(
      { lancamentos: [], contas: [], categorias: [], orcamentos: [], metas: [], itensPatrimoniais: [], recorrentes: [] },
      HOJE,
    )

    expect(analise.semaforo).toBe('sem_dados')
    expect(analise.pontuacao).toBe(0)
    expect(analise.alertas.map((a) => a.chave)).toContain('dados-parados')
    expect(analise.indicadores.diasSemLancar).toBeNull()
    expect(analise.indicadores.taxaPoupanca).toBeNull()
    expect(analise.indicadores.endividamento).toBeNull()
    expect(analise.indicadores.folegoDias).toBeNull()
    expect(analise.indicadores.evolucao6m).toHaveLength(6)
  })
})

describe('resumoWhatsAppConsultor', () => {
  it('contém nome da família, valores formatados e próximo passo informado', () => {
    const analise = analisarFamilia(familiaSaudavel(), HOJE)
    const texto = resumoWhatsAppConsultor('Família Silva', analise, 'guardar R$ 1.000 na reserva.')

    expect(texto).toContain('Família Silva')
    expect(texto).toContain('5.000,00')
    expect(texto).toContain('2.000,00')
    expect(texto).toContain('8.000,00')
    expect(texto).toContain('Verde')
    expect(texto).toContain('guardar R$ 1.000 na reserva.')
  })

  it('sem próximo passo informado, sugere um a partir do alerta mais urgente', () => {
    const analise = analisarFamilia(familiaEmApuros(), HOJE)
    const texto = resumoWhatsAppConsultor('Família Souza', analise)

    expect(texto).toContain('Família Souza')
    expect(texto).toContain('Vermelho')
    expect(texto).toContain('3.500,00')
    expect(texto).toContain('Próximo passo')
  })
})
