import { describe, expect, it } from 'vitest'
import type {
  EmprestimoBanco,
  FaturaBanco,
  InvestimentoBanco,
} from '../../cloud/bancoConectado'
import type { InvestimentoAvancado } from '../../domain/avancadoEstado'
import { normalizarEstadoAvancado } from '../../domain/avancadoEstado'
import {
  agruparPosicoes,
  alocacao,
  chaveParDuplicidade,
  detectarDuplicidades,
  faturasProximas,
  pareceMesmaPosicao,
  resumirEmprestimosBanco,
  rotuloMovimentoInvestimento,
  totaisBanco,
  totalCombinado,
  unificarPosicoes,
  vencimentosCombinados,
} from './investimentosBanco'

function banco(parcial: Partial<InvestimentoBanco> = {}): InvestimentoBanco {
  return {
    id: 'b1',
    conexaoId: 'c1',
    nome: 'CDB Liquidez Diária',
    tipoPluggy: 'FIXED_INCOME',
    subtipoPluggy: '',
    codigo: null,
    emissor: null,
    saldoLiquido: 1000,
    valorBruto: 1020,
    lucro: 30,
    quantidade: null,
    precoUnitario: null,
    impostos: 5,
    moeda: 'BRL',
    statusPluggy: 'ACTIVE',
    dataVencimento: null,
    presente: true,
    atualizadaEm: '2026-12-27T12:00:00.000Z',
    ehMinha: true,
    ...parcial,
  }
}

function manual(parcial: Partial<InvestimentoAvancado> = {}): InvestimentoAvancado {
  return {
    id: 'm1',
    nome: 'Tesouro Selic',
    tipo: 'tesouro',
    instituicao: 'Tesouro Direto',
    valorAplicado: 500,
    valorAtual: 520,
    objetivo: 'Reserva',
    vencimento: '',
    dataAplicacao: '2026-01-01',
    ...parcial,
  }
}

const instituicoes = { c1: 'Nubank', c2: 'Itaú' }

describe('totaisBanco', () => {
  it('soma líquido/bruto/lucro/impostos só das presentes em BRL', () => {
    const totais = totaisBanco([
      banco(),
      banco({ id: 'b2', saldoLiquido: 2000, valorBruto: null, lucro: null, impostos: null }),
      banco({ id: 'b3', presente: false, saldoLiquido: 9999 }),
      banco({ id: 'b4', moeda: 'USD', saldoLiquido: 100 }),
    ])
    expect(totais.quantidade).toBe(3)
    expect(totais.liquido).toBe(3000)
    expect(totais.bruto).toBe(1020)
    expect(totais.brutoParcial).toBe(true)
    expect(totais.lucro).toBe(30)
    expect(totais.lucroParcial).toBe(true)
    expect(totais.impostos).toBe(5)
    expect(totais.outrasMoedas).toBe(1)
    expect(totais.encerradas.map((i) => i.id)).toEqual(['b3'])
  })

  it('sem posição, bruto/lucro são null (não inventa zero)', () => {
    const totais = totaisBanco([])
    expect(totais.liquido).toBe(0)
    expect(totais.bruto).toBeNull()
    expect(totais.lucro).toBeNull()
  })
})

describe('duplicidade manual × banco', () => {
  it('nome igual e valor próximo é possível duplicidade', () => {
    const m = manual({ nome: 'cdb liquidez diaria', instituicao: 'Nubank', valorAtual: 1005 })
    expect(pareceMesmaPosicao(m, banco(), 'Nubank')).toBe(true)
  })

  it('valor próximo sozinho não basta; nome diferente não avisa', () => {
    const m = manual({ nome: 'CDB 110% CDI', instituicao: 'Nubank', valorAtual: 1000 })
    expect(pareceMesmaPosicao(m, banco(), 'Nubank')).toBe(false)
  })

  it('nome igual mas valor longe não avisa (pode ser outro aporte)', () => {
    const m = manual({ nome: 'CDB Liquidez Diária', valorAtual: 300 })
    expect(pareceMesmaPosicao(m, banco(), 'Nubank')).toBe(false)
  })

  it('código do banco no nome manual avisa', () => {
    const m = manual({ nome: 'PETR4', valorAtual: 990 })
    const b = banco({ nome: 'Petrobras PN', codigo: 'PETR4', tipoPluggy: 'EQUITY' })
    expect(pareceMesmaPosicao(m, b, 'Nubank')).toBe(true)
  })

  it('par marcado como diferente não avisa de novo', () => {
    const m = manual({ nome: 'CDB Liquidez Diária', valorAtual: 1000 })
    const duplicidades = detectarDuplicidades([m], [banco()], instituicoes, [
      chaveParDuplicidade('m1', 'b1'),
    ])
    expect(duplicidades.size).toBe(0)
  })
})

describe('unificar, agrupar e total combinado', () => {
  const posicoes = () => {
    const manuais = [
      manual(),
      manual({ id: 'm2', nome: 'CDB Liquidez Diária', instituicao: 'Nubank', valorAtual: 1000, objetivo: '' }),
    ]
    const doBanco = [
      banco({ dataVencimento: '2027-02-01' }),
      banco({ id: 'b2', conexaoId: 'c2', nome: 'Fundo DI', tipoPluggy: 'MUTUAL_FUND', saldoLiquido: 3000 }),
    ]
    const duplicidades = detectarDuplicidades(manuais, doBanco, instituicoes)
    return unificarPosicoes({
      banco: doBanco,
      manuais,
      instituicaoPorConexao: instituicoes,
      objetivosBanco: { b2: 'Casa' },
      duplicidades,
    })
  }

  it('marca origem e não conta a duplicidade suspeita duas vezes', () => {
    const lista = posicoes()
    expect(lista.filter((p) => p.origem === 'banco')).toHaveLength(2)
    const combinado = totalCombinado(lista)
    expect(combinado.banco).toBe(4000)
    expect(combinado.manual).toBe(520)
    expect(combinado.total).toBe(4520)
    expect(combinado.manualForaPorDuplicidade).toBe(1000)
  })

  it('agrupa por tipo, instituição e objetivo manual', () => {
    const lista = posicoes()
    expect(agruparPosicoes(lista, 'tipo').map((g) => g.rotulo)).toEqual([
      'Fundo',
      'Renda fixa',
      'Tesouro Direto',
    ])
    const porInstituicao = agruparPosicoes(lista, 'instituicao')
    expect(porInstituicao[0]).toMatchObject({ rotulo: 'Itaú', total: 3000 })
    const porObjetivo = agruparPosicoes(lista, 'objetivo')
    expect(porObjetivo.map((g) => g.rotulo)).toEqual(['Casa', 'Sem objetivo', 'Reserva'])
    expect(alocacao(lista, 'objetivo')[0].percentual).toBeCloseTo(66.4, 1)
  })

  it('vencimentos combinados respeitam a janela e a ordem', () => {
    const lista = posicoes()
    const vencimentos = vencimentosCombinados(lista, '2026-12-27', 180)
    expect(vencimentos).toHaveLength(1)
    expect(vencimentos[0].posicao.origem).toBe('banco')
    expect(vencimentos[0].diasParaVencer).toBe(36)
  })

  it('posição em outra moeda fica fora do valor em reais', () => {
    const lista = unificarPosicoes({
      banco: [banco({ moeda: 'USD', saldoLiquido: 100 })],
      manuais: [],
      instituicaoPorConexao: instituicoes,
      objetivosBanco: {},
      duplicidades: new Map(),
    })
    expect(lista[0].valor).toBeNull()
    expect(lista[0].valorOriginal).toBe(100)
    expect(totalCombinado(lista).total).toBe(0)
  })
})

describe('faturas e empréstimos do banco', () => {
  const fatura = (parcial: Partial<FaturaBanco>): FaturaBanco => ({
    id: 'f1',
    conexaoId: 'c1',
    bancoContaId: 'conta1',
    vencimento: '2027-01-10',
    fechamento: '2027-01-03',
    total: 800,
    minimo: 120,
    encargos: null,
    pagamentos: null,
    paga: false,
    status: 'aberta',
    moeda: 'BRL',
    ehMinha: true,
    ...parcial,
  })

  it('fatura vencida vem primeiro mesmo com status velho "aberta"', () => {
    const proximas = faturasProximas(
      [
        fatura({ id: 'futura', vencimento: '2027-01-10' }),
        fatura({ id: 'vencida', vencimento: '2026-12-20', status: 'aberta' }),
        fatura({ id: 'paga', vencimento: '2026-12-01', paga: true, status: 'paga' }),
      ],
      '2026-12-27',
    )
    expect(proximas.map((f) => f.fatura.id)).toEqual(['vencida', 'futura'])
    expect(proximas[0].vencida).toBe(true)
    expect(proximas[0].diasParaVencer).toBe(-7)
  })

  it('resumo de empréstimos soma saldo e parcelas só dos presentes', () => {
    const emprestimo = (parcial: Partial<EmprestimoBanco>): EmprestimoBanco => ({
      id: 'e1',
      conexaoId: 'c1',
      nome: 'Crédito pessoal',
      tipoPluggy: 'PERSONAL_LOAN',
      saldoDevedor: 5000,
      valorContratado: 8000,
      cetAnual: 40,
      taxaJuros: null,
      parcelasTotal: 12,
      parcelasPagas: 4,
      parcelasRestantes: 8,
      valorParcela: 700,
      proximoVencimento: '2027-01-05',
      statusPluggy: 'ACTIVE',
      moeda: 'BRL',
      presente: true,
      ehMinha: true,
      ...parcial,
    })
    const resumo = resumirEmprestimosBanco([
      emprestimo({}),
      emprestimo({ id: 'e2', saldoDevedor: 2000, valorParcela: 300, proximoVencimento: '2027-01-02' }),
      emprestimo({ id: 'e3', presente: false, saldoDevedor: 9999 }),
    ])
    expect(resumo.quantidade).toBe(2)
    expect(resumo.saldoDevedor).toBe(7000)
    expect(resumo.parcelasMensais).toBe(1000)
    expect(resumo.proximoVencimento).toBe('2027-01-02')
    expect(resumo.semSaldo).toBe(0)
  })

  it('empréstimo sem saldo não vira zero: saldo null e contagem semSaldo', () => {
    const emprestimo = (parcial: Partial<EmprestimoBanco>): EmprestimoBanco => ({
      id: 'e1',
      conexaoId: 'c1',
      nome: 'Contrato',
      tipoPluggy: 'PERSONAL_LOAN',
      saldoDevedor: null,
      valorContratado: null,
      cetAnual: null,
      taxaJuros: null,
      parcelasTotal: null,
      parcelasPagas: null,
      parcelasRestantes: null,
      valorParcela: null,
      proximoVencimento: null,
      statusPluggy: 'ACTIVE',
      moeda: 'BRL',
      presente: true,
      ehMinha: true,
      ...parcial,
    })
    const resumo = resumirEmprestimosBanco([
      emprestimo({}),
      emprestimo({ id: 'e2' }),
      emprestimo({ id: 'e3', saldoDevedor: 1000 }),
    ])
    expect(resumo.quantidade).toBe(3)
    expect(resumo.saldoDevedor).toBe(1000)
    expect(resumo.semSaldo).toBe(2)
    expect(resumirEmprestimosBanco([emprestimo({})]).saldoDevedor).toBeNull()
  })

  it('rótulo de movimento em português simples', () => {
    expect(rotuloMovimentoInvestimento('BUY')).toBe('Aplicação')
    expect(rotuloMovimentoInvestimento('REDEMPTION')).toBe('Resgate')
    expect(rotuloMovimentoInvestimento('DIVIDEND')).toBe('Provento')
    expect(rotuloMovimentoInvestimento('SOMETHING_ELSE')).toBe('something else')
  })
})

describe('anotações do banco no estado avançado', () => {
  it('normalizar preserva objetivos e pares distintos, descartando lixo', () => {
    const estado = normalizarEstadoAvancado({
      investimentosBanco: {
        objetivos: { b1: 'Reserva', b2: '  ', b3: 42 },
        paresDistintos: ['m1::b1', 'sem-par', 7],
      },
    })
    expect(estado.investimentosBanco).toEqual({
      objetivos: { b1: 'Reserva' },
      paresDistintos: ['m1::b1'],
    })
  })

  it('estado antigo sem o campo ganha o padrão vazio', () => {
    expect(normalizarEstadoAvancado(null).investimentosBanco).toEqual({
      objetivos: {},
      paresDistintos: [],
    })
  })
})
