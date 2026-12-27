import { describe, expect, it } from 'vitest'
import {
  calcularLivrePorDia,
  limitesCartoes,
  simularAtraso,
  simularCompra,
} from '../livrePorDia'
import type { ContaFinanceira, Lancamento } from '../types'

const hoje = new Date(2026, 11, 25) // 25/12/2026

const corrente: ContaFinanceira = { id: 1, nome: 'Conta', tipo: 'corrente', saldoInicial: 1000, cor: '#000' }
// Fecha dia 20, vence dia 5 do mês seguinte.
const cartao: ContaFinanceira = {
  id: 2,
  nome: 'Cartão',
  tipo: 'cartao',
  saldoInicial: 0,
  cor: '#000',
  diaFechamentoFatura: 20,
  diaVencimentoFatura: 5,
}

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-25',
  descricao: 'x',
  valor: 100,
  tipo: 'despesa',
  contaId: 1,
  status: 'previsto',
  ...p,
})

/**
 * Cenário base: saldo hoje 1.501 (1.000 inicial + 2.000 - 500 - 999 do pagamento da fatura
 * vencida), salário de 3.260 em 08/01 (horizonte, 14 dias), aluguel vencido de 1.000 e luz de
 * 150 comprometendo, fatura de 300 vencendo 05/01 dentro do horizonte, e faturas de 200/100
 * vencendo depois do salário.
 */
const cenarioBase: Lancamento[] = [
  lanc({ descricao: 'Freelance', tipo: 'receita', valor: 2000, status: 'realizado', data: '2026-12-05' }),
  lanc({ descricao: 'Mercado', valor: 500, status: 'realizado', data: '2026-12-10' }),
  lanc({ descricao: 'Salário', tipo: 'receita', valor: 3260, data: '2027-01-08' }),
  lanc({ descricao: 'Aluguel', valor: 1000, data: '2026-12-20' }), // vencida, ainda compromete
  lanc({ descricao: 'Luz', valor: 150, data: '2026-12-30' }),
  lanc({ descricao: 'Internet', valor: 120, data: '2027-01-20' }), // depois do horizonte
  lanc({ descricao: 'Compra cartão', contaId: 2, valor: 999, status: 'realizado', data: '2026-11-10' }),
  lanc({ descricao: 'Pagamento fatura', tipo: 'transferencia', contaDestinoId: 2, valor: 999, status: 'realizado', data: '2026-12-05' }),
  lanc({ descricao: 'Compra cartão', contaId: 2, valor: 300, status: 'realizado', data: '2026-12-10' }),
  lanc({ descricao: 'Compra cartão', contaId: 2, valor: 200, status: 'realizado', data: '2026-12-22' }),
  lanc({ descricao: 'Parcela', contaId: 2, valor: 100, data: '2027-02-15' }),
]

describe('calcularLivrePorDia', () => {
  it('horizonte é a próxima receita e só compromete fatura que vence até lá', () => {
    const r = calcularLivrePorDia([corrente, cartao], cenarioBase, hoje)
    expect(r.horizonte).toBe('2027-01-08')
    expect(r.dias).toBe(14)
    expect(r.proximaReceita).toEqual({ data: '2027-01-08', descricao: 'Salário', valor: 3260 })
    expect(r.saldoHoje).toBe(1501)
    expect(r.receitasPrevistas).toBe(3260)
    expect(r.despesasPrevistas).toBe(1150) // aluguel vencido + luz; internet fora
    expect(r.comprometidoCartao).toBe(300) // só a fatura de 05/01
    expect(r.compromissosCartao.map((c) => [c.vencimento, c.total])).toEqual([
      ['2027-01-05', 300],
      ['2027-02-05', 200],
      ['2027-03-05', 100],
    ])
    expect(r.livre).toBe(3311)
    expect(r.livrePorDia).toBe(236.5)
  })

  it('pagamento parcial e estorno abatem a fatura mais antiga primeiro', () => {
    const lista = [
      ...cenarioBase.filter((l) => l.tipo !== 'transferencia'),
      lanc({ descricao: 'Pagamento parcial', tipo: 'transferencia', contaDestinoId: 2, valor: 900, status: 'realizado', data: '2026-12-05' }),
      lanc({ descricao: 'Estorno', tipo: 'receita', contaId: 2, valor: 99, status: 'realizado', data: '2026-12-06' }),
    ]
    const r = calcularLivrePorDia([corrente, cartao], lista, hoje)
    // 900 + 99 quitam a fatura vencida de 999; a de 300 segue inteira comprometida.
    expect(r.comprometidoCartao).toBe(300)
    expect(r.compromissosCartao[0].total).toBe(300)
  })

  it('fatura vencida e não paga compromete o livre, mesmo fora da lista de futuras', () => {
    const lista = cenarioBase.filter((l) => l.tipo !== 'transferencia')
    const r = calcularLivrePorDia([corrente, cartao], lista, hoje)
    expect(r.comprometidoCartao).toBe(1299) // 999 vencida + 300 até o horizonte
    expect(r.compromissosCartao.map((c) => c.total)).toEqual([300, 200, 100])
  })

  it('sem receita prevista, horizonte é o fim do mês', () => {
    const r = calcularLivrePorDia([corrente], [lanc({ valor: 100, data: '2026-12-28' })], hoje)
    expect(r.horizonte).toBe('2026-12-31')
    expect(r.dias).toBe(6)
    expect(r.proximaReceita).toBeNull()
    expect(r.livre).toBe(900)
    expect(r.livrePorDia).toBe(150)
  })

  it('no último dia do mês, dias é pelo menos 1', () => {
    const r = calcularLivrePorDia([corrente], [], new Date(2026, 11, 31))
    expect(r.horizonte).toBe('2027-01-01')
    expect(r.dias).toBe(1)
  })

  it('receita longe demais não vira horizonte, mas continua reportada', () => {
    const lista = [lanc({ descricao: 'Salário', tipo: 'receita', valor: 3260, data: '2027-03-01' })]
    const r = calcularLivrePorDia([corrente], lista, hoje)
    expect(r.horizonte).toBe('2026-12-31')
    expect(r.receitasPrevistas).toBe(0)
    expect(r.proximaReceita?.data).toBe('2027-03-01')
  })

  it('conta em moeda estrangeira e conta arquivada ficam fora', () => {
    const dolar: ContaFinanceira = { id: 3, nome: 'Dólar', tipo: 'corrente', saldoInicial: 9999, cor: '#000', moeda: 'USD' }
    const arquivada: ContaFinanceira = { id: 4, nome: 'Velha', tipo: 'corrente', saldoInicial: 8888, cor: '#000', arquivada: true }
    const r = calcularLivrePorDia([corrente, dolar, arquivada], [], hoje)
    expect(r.saldoHoje).toBe(1000)
  })
})

describe('simularCompra e simularAtraso', () => {
  it('compra dentro do livre pode; acima, não pode e o dia fica negativo', () => {
    const resumo = calcularLivrePorDia([corrente, cartao], cenarioBase, hoje)
    expect(simularCompra(resumo, 311)).toEqual({ pode: true, livreApos: 3000, livrePorDiaApos: 214.29 })
    const cara = simularCompra(resumo, 4000)
    expect(cara.pode).toBe(false)
    expect(cara.livreApos).toBe(-689)
  })

  it('atraso que empurra o salário pra depois do horizonte derruba o livre por dia', () => {
    const { atual, cenario, diferencaPorDia } = simularAtraso(
      [corrente, cartao],
      cenarioBase,
      { diasAtraso: 5 },
      hoje,
    )
    expect(cenario.horizonte).toBe(atual.horizonte) // mesma régua pros dois
    expect(cenario.dias).toBe(atual.dias)
    expect(cenario.receitasPrevistas).toBe(0)
    expect(cenario.livre).toBe(51)
    expect(diferencaPorDia).toBe(-232.86)
  })

  it('redução percentual da receita entra no cenário', () => {
    const { cenario, diferencaPorDia } = simularAtraso(
      [corrente, cartao],
      cenarioBase,
      { diasAtraso: 0, reducaoReceitaPercentual: 10 },
      hoje,
    )
    expect(cenario.receitasPrevistas).toBe(2934)
    expect(cenario.livrePorDia).toBe(213.21)
    expect(diferencaPorDia).toBe(-23.29)
  })

  it('sem receita prevista, cenário é igual ao atual', () => {
    const { atual, cenario, diferencaPorDia } = simularAtraso([corrente], [], { diasAtraso: 10 }, hoje)
    expect(cenario).toEqual(atual)
    expect(diferencaPorDia).toBe(0)
  })
})

describe('limitesCartoes', () => {
  it('usado soma as faturas futuras restantes; limite vem do parâmetro', () => {
    const [limite] = limitesCartoes([corrente, cartao], cenarioBase, { 2: 1000 }, hoje)
    expect(limite).toEqual({
      contaId: 2,
      nome: 'Cartão',
      usado: 600,
      limite: 1000,
      disponivel: 400,
      percentual: 60,
    })
  })

  it('sem limite informado, limite/disponível/percentual são null', () => {
    const [limite] = limitesCartoes([cartao], cenarioBase, {}, hoje)
    expect(limite.usado).toBe(600)
    expect(limite.limite).toBeNull()
    expect(limite.disponivel).toBeNull()
    expect(limite.percentual).toBeNull()
  })
})

describe('auditoria Gemini 4ª rodada — contrato do livre', () => {
  it('livre fecha o dia da receita; antes da receita não conta o que não caiu', () => {
    const r = calcularLivrePorDia([corrente], [
      lanc({ descricao: 'Salário', tipo: 'receita', valor: 772.52, data: '2027-01-08' }),
      lanc({ descricao: 'Faculdade', valor: 380, data: '2027-01-08' }),
      lanc({ descricao: 'Aluguel vencido', valor: 600, data: '2026-12-10' }),
    ], new Date(2026, 11, 27))
    expect(r.contrato).toBe('fechando_dia_da_receita')
    expect(r.saldoHoje).toBe(1000)
    // fechando 08/01: 1000 + 772,52 - 380 - 600
    expect(r.livre).toBe(792.52)
    // antes da receita (até 07/01): 1000 - 600, sem salário nem faculdade do dia 8
    expect(r.livreAntesDaReceita).toBe(400)
    expect(r.deficitAntesDaReceita).toBe(0)
    // Mesma convenção nos dois contratos (depois de hoje até o fim,
    // inclusive): fechando 08/01 são 12 dias, até a véspera 07/01 são 11.
    expect(r.dias).toBe(12)
    expect(r.diasAntesDaReceita).toBe(11)
    expect(r.livrePorDiaAntesDaReceita).toBe(36.36)
    expect(r.livrePorDiaAntesDaReceitaSeguro).toBe(36.36)
  })

  it('receita amanhã: divisor antes da receita não zera nem negativa', () => {
    const r = calcularLivrePorDia([corrente], [
      lanc({ descricao: 'Salário', tipo: 'receita', valor: 500, data: '2026-12-28' }),
    ], new Date(2026, 11, 27))
    expect(r.dias).toBe(1)
    expect(r.diasAntesDaReceita).toBe(1)
  })
})
