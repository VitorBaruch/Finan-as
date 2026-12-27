import { describe, expect, it } from 'vitest'
import { alertaCaixaSemana, calcularSaldoRealDisponivel, projetarSaldoDiario, proximosVencimentos } from '../projecao'
import { categorizarPorRegra, sugerirCategoriaPorHistorico } from '../categorizacao'
import type { ContaFinanceira, Lancamento, RegraCategorizacao } from '../types'

const conta: ContaFinanceira = { id: 1, nome: 'Corrente', tipo: 'corrente', saldoInicial: 1000, cor: '#000' }
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-20', descricao: 'x', valor: 100, tipo: 'despesa', categoriaId: 1,
  contaId: 1, status: 'realizado', ...parcial,
})
const hoje = new Date(2026, 11, 25) // 25/12/2026

describe('projetarSaldoDiario (projeção)', () => {
  it('parte do saldo realizado e aplica entradas/saídas futuras dia a dia', () => {
    const pontos = projetarSaldoDiario([conta], [
      lanc({ data: '2026-12-20', tipo: 'receita', valor: 500 }), // saldo: 1500
      lanc({ data: '2026-12-27', valor: 200, status: 'previsto' }),
      lanc({ data: '2026-12-28', tipo: 'receita', valor: 300, status: 'previsto' }),
      lanc({ data: '2026-12-28', tipo: 'transferencia', valor: 999, contaDestinoId: 2, status: 'previsto' }),
    ], 4, hoje)
    expect(pontos.map((p) => p.saldoProjetado)).toEqual([1500, 1300, 1600, 1600])
    expect(pontos[1]).toMatchObject({ data: '2026-12-27', saidas: 200, entradas: 0 })
  })

  it('despesa prevista vencida compromete o saldo projetado', () => {
    const pontos = projetarSaldoDiario([conta], [
      lanc({ data: '2026-12-01', valor: 900, status: 'previsto' }),
    ], 1, hoje)
    expect(pontos[0].saldoProjetado).toBe(100) // 1.000 − 900 vencida
  })
})

describe('saldo real disponível e alerta de caixa', () => {
  it('desconta contas previstas até o fim do mês', () => {
    const r = calcularSaldoRealDisponivel([conta], [
      lanc({ data: '2026-12-28', valor: 400, status: 'previsto' }),
      lanc({ data: '2026-12-30', tipo: 'receita', valor: 100, status: 'previsto' }),
      lanc({ data: '2027-01-05', valor: 999, status: 'previsto' }), // mês seguinte, fora
    ], [], hoje)
    expect(r).toMatchObject({ valor: 700, receitasAteFimDoMes: 100, despesasAteFimDoMes: 400, diasRestantesNoMes: 6 })
  })

  it('alerta quando a semana gasta mais que o saldo líquido', () => {
    const alerta = alertaCaixaSemana([conta], [
      lanc({ data: '2026-12-28', valor: 1500, status: 'previsto' }),
    ], hoje)
    expect(alerta).toMatchObject({ saldoDisponivel: 1000, despesasSemana: 1500, deficit: 500 })
    expect(alertaCaixaSemana([conta], [lanc({ data: '2026-12-28', valor: 500, status: 'previsto' })], hoje)).toBeNull()
  })

  it('lista vencimentos previstos ordenados', () => {
    const venc = proximosVencimentos([
      lanc({ id: 2, data: '2026-12-30', status: 'previsto' }),
      lanc({ id: 1, data: '2026-12-26', status: 'previsto' }),
      lanc({ id: 3, data: '2026-12-26', status: 'realizado' }),
      lanc({ id: 4, data: '2027-02-01', status: 'previsto' }),
    ], 10, hoje)
    expect(venc.map((v) => v.lancamento.id)).toEqual([1, 2])
    expect(venc[0].diasRestantes).toBe(1)
  })
})

describe('categorização', () => {
  const regras: RegraCategorizacao[] = [
    { id: 1, palavraChave: 'mercado', categoriaId: 10, ativa: true },
    { id: 2, palavraChave: 'posto', categoriaId: 20, ativa: false },
  ]
  it('regra ativa casa sem diferenciar maiúsculas; inativa não', () => {
    expect(categorizarPorRegra('MERCADO LIVRE', regras)).toBe(10)
    expect(categorizarPorRegra('Posto Shell', regras)).toBeNull()
    expect(categorizarPorRegra('Padaria', regras)).toBeNull()
  })

  it('sugere pelo histórico com palavra significativa em comum', () => {
    const historico = [
      { descricao: 'Posto Ipiranga', categoriaId: 20 },
      { descricao: 'Posto Ipiranga centro', categoriaId: 20 },
      { descricao: 'Mercado Central', categoriaId: 10 },
    ]
    expect(sugerirCategoriaPorHistorico('POSTO IPIRANGA SHELL', historico)).toBe(20)
    expect(sugerirCategoriaPorHistorico('Farmácia', historico)).toBeNull()
  })
})
