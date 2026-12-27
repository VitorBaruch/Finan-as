import { describe, expect, it } from 'vitest'
import {
  MODOS_GESTAO,
  ROTULO_COMPARTILHADO,
  contasPorTitular,
  descricaoModoGestao,
  normalizarModoGestao,
  resumoFamiliaMes,
} from '../casalFamilia'
import type { ContaFinanceira, Lancamento } from '../types'

const conta = (p: Partial<ContaFinanceira>): ContaFinanceira => ({
  id: 1,
  nome: 'Conta',
  tipo: 'corrente',
  saldoInicial: 0,
  cor: '#000',
  ...p,
})

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-10',
  descricao: 'x',
  valor: 100,
  tipo: 'despesa',
  contaId: 1,
  status: 'realizado',
  ...p,
})

const contas: ContaFinanceira[] = [
  conta({ id: 1, nome: 'Nubank Vitor', titular: 'Vitor Baruch', saldoInicial: 1000 }),
  conta({ id: 2, nome: 'Conta Nicole', titular: 'Nicole', saldoInicial: 500 }),
  conta({ id: 3, nome: 'Conta da casa', saldoInicial: 200 }),
  conta({ id: 4, nome: 'Antiga', titular: 'Vitor Baruch', arquivada: true, saldoInicial: 999 }),
  conta({ id: 5, nome: 'Dólares', titular: 'Nicole', moeda: 'USD', saldoInicial: 50 }),
]

describe('modo de gestão', () => {
  it('tem os três modos com explicação e escopo sugerido', () => {
    expect(MODOS_GESTAO.map((m) => m.modo)).toEqual(['tudo-junto', 'cada-um-acerto', 'hibrido'])
    expect(descricaoModoGestao('tudo-junto').escopoSugerido).toBe('tudo')
    expect(descricaoModoGestao('hibrido').escopoSugerido).toBe('compartilhado')
    for (const m of MODOS_GESTAO) {
      expect(m.comoFunciona.length).toBeGreaterThan(20)
      expect(m.privacidade.length).toBeGreaterThan(20)
    }
  })

  it('normaliza valor desconhecido para o padrão', () => {
    expect(normalizarModoGestao('tudo-junto')).toBe('tudo-junto')
    expect(normalizarModoGestao('qualquer')).toBe('hibrido')
    expect(normalizarModoGestao(undefined)).toBe('hibrido')
    expect(normalizarModoGestao(null)).toBe('hibrido')
  })
})

describe('contasPorTitular', () => {
  it('agrupa por dono, compartilhadas por último, sem arquivadas', () => {
    const lancamentos = [
      lanc({ contaId: 1, tipo: 'receita', valor: 3000 }),
      lanc({ contaId: 3, valor: 150 }),
    ]
    const grupos = contasPorTitular(contas, lancamentos)
    expect(grupos.map((g) => g.titular)).toEqual(['Nicole', 'Vitor Baruch', ROTULO_COMPARTILHADO])
    const vitor = grupos.find((g) => g.titular === 'Vitor Baruch')!
    expect(vitor.contas.map((c) => c.conta.nome)).toEqual(['Nubank Vitor'])
    expect(vitor.totalBRL).toBe(4000)
    const nicole = grupos.find((g) => g.titular === 'Nicole')!
    // Dólar fica listado, mas fora da soma em real.
    expect(nicole.contas).toHaveLength(2)
    expect(nicole.totalBRL).toBe(500)
    const casa = grupos[grupos.length - 1]
    expect(casa.compartilhado).toBe(true)
    expect(casa.totalBRL).toBe(50)
  })

  it('titular "Casal" na conta conta como compartilhada, não como pessoa', () => {
    const grupos = contasPorTitular([conta({ id: 9, titular: 'Casal' })], [])
    expect(grupos).toHaveLength(1)
    expect(grupos[0].compartilhado).toBe(true)
  })
})

describe('resumoFamiliaMes', () => {
  const lancamentos: Lancamento[] = [
    // Salário do Vitor na conta dele.
    lanc({ contaId: 1, tipo: 'receita', valor: 3260, data: '2026-12-05' }),
    // Mercado da casa pago do bolso do Vitor (titular "Casal" explícito).
    lanc({ contaId: 1, valor: 400, titular: 'Casal' }),
    // Sem titular na conta pessoal é gasto dele, não da casa.
    lanc({ contaId: 1, valor: 60 }),
    // Luz paga da conta da casa.
    lanc({ contaId: 3, valor: 150 }),
    // Gasto só da Nicole.
    lanc({ contaId: 2, valor: 120, titular: 'Nicole' }),
    // Despesa com divisão personalizada paga pela Nicole: é da casa.
    lanc({
      contaId: 2,
      valor: 200,
      titular: 'Nicole',
      divisaoPersonalizada: [
        { titular: 'Vitor Baruch', percentual: 50 },
        { titular: 'Nicole', percentual: 50 },
      ],
    }),
    // Vitor coloca na conta da casa; Nicole tira um pouco.
    lanc({ contaId: 1, contaDestinoId: 3, tipo: 'transferencia', valor: 800 }),
    lanc({ contaId: 3, contaDestinoId: 2, tipo: 'transferencia', valor: 100 }),
    // Fora: previsto e outro mês.
    lanc({ contaId: 1, valor: 999, status: 'previsto' }),
    lanc({ contaId: 1, valor: 888, data: '2026-11-10' }),
  ]

  it('separa entrou, pagou, contas da casa e aporte na conta comum', () => {
    const resumo = resumoFamiliaMes(contas, lancamentos, '2026-12')
    const vitor = resumo.find((r) => r.titular === 'Vitor Baruch')!
    expect(vitor.entrou).toBe(3260)
    expect(vitor.pagou).toBe(460)
    expect(vitor.contasDaCasaPagas).toBe(400)
    expect(vitor.gastoIndividual).toBe(60)
    expect(vitor.colocouNaCasa).toBe(800)
    expect(vitor.tirouDaCasa).toBe(0)

    const nicole = resumo.find((r) => r.titular === 'Nicole')!
    expect(nicole.pagou).toBe(320)
    expect(nicole.contasDaCasaPagas).toBe(200)
    expect(nicole.gastoIndividual).toBe(120)
    expect(nicole.tirouDaCasa).toBe(100)

    const casa = resumo[resumo.length - 1]
    expect(casa.titular).toBe(ROTULO_COMPARTILHADO)
    expect(casa.compartilhado).toBe(true)
    expect(casa.pagou).toBe(150)
    expect(casa.contasDaCasaPagas).toBe(150)
  })

  it('mês sem movimento devolve lista vazia', () => {
    expect(resumoFamiliaMes(contas, lancamentos, '2026-10')).toEqual([])
  })
})
