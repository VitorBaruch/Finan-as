import { describe, expect, it } from 'vitest'
import {
  calcularPrimeiraVitoriaComDados,
  calcularPrimeiraVitoriaManual,
  errosEntradaManual,
  proximaDataSalario,
  temDadosParaPrimeiraVitoria,
} from '../primeiraVitoria'
import {
  deveOferecerPrimeiraVitoria,
  ESTADO_APRESENTACAO_PADRAO,
  normalizarEstadoApresentacao,
  registrarPrimeiraVitoria,
} from '../apresentacao'
import type { ContaFinanceira, Lancamento } from '../types'

describe('primeira vitória manual (salário e contas principais)', () => {
  it('calcula sobra, sobra por dia e contas antes do salário', () => {
    const resultado = calcularPrimeiraVitoriaManual({
      objetivo: 'organizar-contas',
      salarioValor: 3260,
      salarioDia: 5,
      contas: [
        { descricao: 'Aluguel', valor: 1200, dia: 10 },
        { descricao: 'Luz e internet', valor: 260, dia: 2 },
        { descricao: 'Mercado', valor: 800, dia: null },
      ],
      hoje: '2026-12-29',
    })
    expect(resultado.fonte).toBe('manual')
    expect(resultado.totalContasPrincipais).toBe(2260)
    expect(resultado.sobraAposContas).toBe(1000)
    expect(resultado.sobraPorDia).toBe(33.33)
    expect(resultado.deficit).toBe(0)
    // Próximo salário: 05/01/2027. Luz vence 02/01, antes dele.
    expect(resultado.proximaReceita?.dataISO).toBe('2027-01-05')
    expect(resultado.contasFaltantes).toEqual([
      {
        descricao: 'Luz e internet',
        valor: 260,
        dataISO: '2027-01-02',
        estado: 'antes-do-salario',
      },
    ])
    expect(resultado.totalContasFaltantes).toBe(260)
  })

  it('não inventa livre de hoje nem vazamento sem dados', () => {
    const resultado = calcularPrimeiraVitoriaManual({
      objetivo: 'guardar',
      salarioValor: 3000,
      salarioDia: 5,
      contas: [{ descricao: 'Aluguel', valor: 1000, dia: 10 }],
      hoje: '2026-12-29',
    })
    expect(resultado.livreHoje).toBeNull()
    expect(resultado.livrePorDia).toBeNull()
    expect(resultado.vazamentoProvavel).toBeNull()
    expect(resultado.avisos.join(' ')).toMatch(/não inventa/)
    expect(resultado.proximoPasso.rota).toBe('/metas')
  })

  it('contas acima do salário viram déficit, sem número maquiado', () => {
    const resultado = calcularPrimeiraVitoriaManual({
      objetivo: 'sair-do-vermelho',
      salarioValor: 2000,
      salarioDia: 5,
      contas: [
        { descricao: 'Aluguel', valor: 1500, dia: 10 },
        { descricao: 'Cartão', valor: 900, dia: 15 },
      ],
      hoje: '2026-12-29',
    })
    expect(resultado.sobraAposContas).toBe(-400)
    expect(resultado.deficit).toBe(400)
    expect(resultado.proximoPasso.rota).toBe('/planejador-dividas')
  })

  it('valida objetivo, salário, dia e contas em português comum', () => {
    expect(
      errosEntradaManual({
        objetivo: null,
        salarioValor: 0,
        salarioDia: 40,
        contas: [{ descricao: '', valor: 100, dia: 0 }],
      }),
    ).toEqual([
      'Escolha o que você quer primeiro.',
      'Informe quanto entra de salário (ou da sua renda principal) por mês.',
      'Informe o dia do mês em que o salário cai (de 1 a 31).',
      'Dê um nome para cada conta (ex.: Aluguel).',
    ])
    expect(
      errosEntradaManual({
        objetivo: 'guardar',
        salarioValor: 3000,
        salarioDia: 5,
        contas: [{ descricao: 'Aluguel', valor: 1000, dia: 10 }],
      }),
    ).toEqual([])
  })

  it('próxima data do salário respeita mês curto e o dia de hoje', () => {
    expect(proximaDataSalario(5, '2026-12-29')).toBe('2027-01-05')
    expect(proximaDataSalario(29, '2026-12-29')).toBe('2026-12-29')
    expect(proximaDataSalario(31, '2027-02-01')).toBe('2027-02-28')
    expect(proximaDataSalario(31, '2026-12-31')).toBe('2026-12-31')
  })
})

describe('primeira vitória com dados do app', () => {
  const contas: ContaFinanceira[] = [
    { id: 1, nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 1000, cor: '#000' },
  ]
  const lancamentos: Lancamento[] = [
    {
      id: 1, data: '2027-01-05', descricao: 'Salário', valor: 3260,
      tipo: 'receita', contaId: 1, status: 'previsto',
    },
    {
      id: 2, data: '2027-01-02', descricao: 'Luz', valor: 260,
      tipo: 'despesa', contaId: 1, status: 'previsto',
    },
  ]

  it('livre de hoje é o de antes da receita, igual à tela Hoje', () => {
    const resultado = calcularPrimeiraVitoriaComDados(
      'organizar-contas',
      { contas, lancamentos },
      new Date(2026, 11, 29),
    )
    expect(resultado.fonte).toBe('dados-do-app')
    // Saldo 1000 - luz 260 (vence antes do salário) = 740 livres hoje.
    expect(resultado.livreHoje).toBe(740)
    expect(resultado.livrePorDia).toBeGreaterThan(0)
    expect(resultado.deficit).toBe(0)
    expect(resultado.proximaReceita).toEqual({
      dataISO: '2027-01-05',
      descricao: 'Salário',
      valor: 3260,
    })
  })

  it('sem sinal de vazamento, não aponta nenhum', () => {
    const resultado = calcularPrimeiraVitoriaComDados(
      null,
      { contas, lancamentos },
      new Date(2026, 11, 29),
    )
    expect(resultado.vazamentoProvavel).toBeNull()
    expect(temDadosParaPrimeiraVitoria(lancamentos)).toBe(true)
    expect(temDadosParaPrimeiraVitoria([])).toBe(false)
  })
})

describe('oferta da primeira vitória no onboarding', () => {
  it('só oferece para quem nunca viu/pulou e ainda não fez/adiou', () => {
    expect(deveOferecerPrimeiraVitoria(ESTADO_APRESENTACAO_PADRAO, true)).toBe(true)
    expect(deveOferecerPrimeiraVitoria(ESTADO_APRESENTACAO_PADRAO, false)).toBe(false)
    for (const situacao of ['vista', 'pulada'] as const) {
      expect(
        deveOferecerPrimeiraVitoria({ ...ESTADO_APRESENTACAO_PADRAO, situacao }, true),
      ).toBe(false)
    }
    const adiada = registrarPrimeiraVitoria(
      ESTADO_APRESENTACAO_PADRAO, 'adiada', 'guardar', '2026-12-29',
    )
    expect(deveOferecerPrimeiraVitoria(adiada, true)).toBe(false)
    const feita = registrarPrimeiraVitoria(
      ESTADO_APRESENTACAO_PADRAO, 'feita', 'sair-do-vermelho', '2026-12-29',
    )
    expect(deveOferecerPrimeiraVitoria(feita, true)).toBe(false)
  })

  it('estado da primeira vitória sobrevive à normalização; lixo cai em null', () => {
    const estado = normalizarEstadoApresentacao({
      primeiraVitoria: { situacao: 'feita', objetivo: 'guardar', em: '2026-12-29' },
    })
    expect(estado.primeiraVitoria).toEqual({
      situacao: 'feita',
      objetivo: 'guardar',
      em: '2026-12-29',
    })
    expect(
      normalizarEstadoApresentacao({
        primeiraVitoria: { situacao: 'inventada', objetivo: 'x' },
      }).primeiraVitoria,
    ).toBeNull()
    // Estado antigo, sem o campo, continua válido (quem já usa o app).
    expect(normalizarEstadoApresentacao({ situacao: 'vista' }).primeiraVitoria).toBeNull()
  })
})
