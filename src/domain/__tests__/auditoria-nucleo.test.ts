import { describe, expect, it } from 'vitest'
import { arredondarCentavos, dividirProporcional } from '../dinheiro'
import { calcularAcerto } from '../divisaoCasal'
import { competenciaFatura, faturasDoCartao, vencimentoFatura } from '../cartao'
import { calcularDRE, calcularFluxoCaixa, saldoConta } from '../reports'
import { calcularBalanco } from '../balanco'
import { calcularSaldoRealDisponivel, projetarSaldoDiario } from '../projecao'
import { calcularFolego } from '../folego'
import { calcularLivrePorDia } from '../livrePorDia'
import { simularQuitacaoDividas, type DividaEntrada } from '../planejadorDividas'
import { analisarQuitacaoAntecipada, taxaImplicitaMensal } from '../quitacaoAntecipada'
import { simularQuitacaoAntecipada } from '../simulador'
import {
  AJUSTES_TRABALHO_PADRAO,
  calcularDia,
  calcularMes,
  ganhoAcumuladoMes,
  type AjustesTrabalho,
} from '../ponto'
import {
  alocarProximoReal,
  calcularAposentadoriaCasal,
  calcularProtecaoPorNecessidades,
  calcularReservaPorCenarios,
  simularArranjosRateio,
} from '../casalProsperar'
import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
} from '../types'

const corrente: ContaFinanceira = { id: 1, nome: 'Conta', tipo: 'corrente', saldoInicial: 1000, cor: '#000' }
const cartao: ContaFinanceira = {
  id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#000',
  diaFechamentoFatura: 20, diaVencimentoFatura: 5,
}
const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-25', descricao: 'x', valor: 100, tipo: 'despesa',
  contaId: 1, status: 'previsto', ...p,
})
const soma = (valores: number[]) => arredondarCentavos(valores.reduce((a, v) => a + v, 0))

describe('dinheiro: maior resto e arredondamento', () => {
  it('centavos sobrando vão para o maior resto fracionário, não para o maior peso', () => {
    // Cotas exatas de 5 centavos em pesos 1:2:3 = 0,83 / 1,67 / 2,50.
    // Pisos 0/1/2, sobram 2: vão para os restos 0,83 e 0,67.
    expect(dividirProporcional(0.05, [1, 2, 3])).toEqual([0.01, 0.02, 0.02])
    expect(dividirProporcional(10.01, [50, 50])).toEqual([5.01, 5])
    expect(soma(dividirProporcional(100, [1, 1, 1]))).toBe(100)
  })

  it('valor negativo é o espelho do positivo; peso inválido não recebe nada', () => {
    expect(dividirProporcional(-10.01, [50, 50])).toEqual([-5.01, -5])
    expect(dividirProporcional(100, [0, -5, Number.NaN])).toEqual([0, 0, 0])
    expect(dividirProporcional(0, [1, 1])).toEqual([0, 0])
  })

  it('meio centavo arredonda pra longe de zero, sem erro binário', () => {
    expect(arredondarCentavos(1.005)).toBe(1.01)
    expect(arredondarCentavos(-1.005)).toBe(-1.01)
    expect(arredondarCentavos(2.675)).toBe(2.68)
    expect(arredondarCentavos(Number.NaN)).toBe(0)
  })
})

describe('divisão do casal', () => {
  it('acerto fecha no centavo e não cobra o erro inteiro de um lado só', () => {
    // Ideal 500/500; A pagou 800, B pagou 0 (faltam 200 no total lançado).
    // Diferenças +300/-500: transferência que iguala = (300-(-500))/2 = 400.
    const acerto = calcularAcerto(
      ['A', 'B'],
      new Map([['A', 800], ['B', 0]]),
      () => 50,
      1000,
    )
    expect(acerto).toEqual({ devedor: 'B', credor: 'A', valor: 400 })
  })
})

describe('cartão: fatura e vencimento', () => {
  it('dia de fechamento/vencimento fora de 1–31 é limitado, fevereiro clampado', () => {
    expect(competenciaFatura('2026-12-01', 0)).toBe('2026-12')
    expect(vencimentoFatura('2027-02', 31, 20)).toBe('2027-02-28')
    expect(vencimentoFatura('2026-12', 5, 20)).toBe('2027-01-05')
  })

  it('total da fatura é a soma das linhas por categoria, ao centavo', () => {
    const categorias: Categoria[] = [
      { id: 10, nome: 'Mercado', tipo: 'despesa', grupo: 'Essencial', cor: '#0f0', ordem: 1 },
      { id: 11, nome: 'Lazer', tipo: 'despesa', grupo: 'Variável', cor: '#f00', ordem: 2 },
    ]
    const faturas = faturasDoCartao(cartao, [
      lanc({ contaId: 2, valor: 0.1, categoriaId: 10, data: '2026-12-10', status: 'realizado' }),
      lanc({ contaId: 2, valor: 0.2, categoriaId: 11, data: '2026-12-11', status: 'previsto' }),
    ], categorias)
    expect(faturas).toHaveLength(1)
    expect(faturas[0].total).toBe(0.3)
    expect(soma(faturas[0].linhas.map((l) => l.total))).toBe(faturas[0].total)
  })
})

describe('reports: DRE, fluxo e saldo', () => {
  it('DRE inclui sem-categoria, usa o sinal do lançamento e ignora transferência', () => {
    const categorias: Categoria[] = [
      { id: 20, nome: 'Salário', tipo: 'receita', grupo: 'Renda', cor: '#00f', ordem: 1 },
    ]
    const dre = calcularDRE([
      lanc({ tipo: 'receita', valor: 100, status: 'realizado', data: '2026-12-05' }), // sem categoria
      lanc({ tipo: 'despesa', valor: 30, categoriaId: 20, status: 'realizado', data: '2026-12-06' }),
      lanc({ tipo: 'transferencia', valor: 999, contaDestinoId: 2, status: 'realizado', data: '2026-12-07' }),
    ], categorias, '2026-12')
    expect(dre.totalReceitas).toBe(100)
    expect(dre.totalDespesas).toBe(30)
    expect(dre.resultado).toBe(70)
  })

  it('fluxo acumulado parte do saldo antes da janela', () => {
    const fluxo = calcularFluxoCaixa([corrente], [
      lanc({ tipo: 'receita', valor: 500, status: 'realizado', data: '2026-10-05' }),
      lanc({ tipo: 'despesa', valor: 200, status: 'realizado', data: '2026-12-10' }),
    ], ['2026-12'])
    // 1000 inicial + 500 de outubro − 200 de dezembro.
    expect(fluxo[0]).toMatchObject({ entradas: 0, saidas: 200, resultado: -200, saldoAcumulado: 1300 })
  })

  it('transferência para a própria conta não move o saldo', () => {
    const saldo = saldoConta(corrente, [
      lanc({ tipo: 'transferencia', valor: 40, contaDestinoId: 1, status: 'realizado' }),
    ])
    expect(saldo).toBe(1000)
  })
})

describe('balanço: identidade ativo = passivo + PL ao centavo', () => {
  it('linhas somam os totais mesmo com previstas de meio centavo', () => {
    const b = calcularBalanco(
      [{ ...corrente, saldoInicial: 100 }],
      [
        lanc({ valor: 0.005, data: '2026-12-20' }), // vencida
        lanc({ valor: 0.005, data: '2027-01-10' }), // a vencer
      ],
      [],
      [],
      [],
      new Date(2026, 11, 25),
    )
    expect(b.ativoTotal).toBe(100)
    expect(b.passivoTotal).toBe(0.02)
    expect(soma([b.passivoTotal, b.patrimonioLiquido])).toBe(b.ativoTotal)
    expect(soma(b.linhasPassivo.map((l) => l.valor))).toBe(b.passivoTotal)
    expect(soma(b.linhasAtivo.map((l) => l.valor))).toBe(b.ativoTotal)
  })
})

describe('projeção e saldo real: vencida não some', () => {
  const hoje = new Date(2026, 11, 25)
  const lista = [
    lanc({ valor: 300, data: '2026-12-20' }), // despesa prevista vencida
    lanc({ tipo: 'receita', valor: 100, data: '2026-12-25' }), // receita prevista de hoje
  ]

  it('projeção cobra a vencida no primeiro dia e recebe a de hoje', () => {
    const proj = projetarSaldoDiario([corrente], lista, 3, hoje)
    expect(proj[0]).toMatchObject({ entradas: 100, saidas: 300, saldoProjetado: 800 })
  })

  it('saldo real disponível desconta a vencida', () => {
    const saldo = calcularSaldoRealDisponivel([corrente], lista, [], hoje)
    expect(saldo.valor).toBe(800)
    expect(saldo.despesasAteFimDoMes).toBe(300)
    expect(saldo.receitasAteFimDoMes).toBe(100)
  })
})

describe('fôlego: cartão, parcelada encerrada e dias', () => {
  const hoje = new Date(2026, 11, 25)
  const mercado: Categoria = { id: 10, nome: 'Mercado', tipo: 'despesa', grupo: 'Essencial', cor: '#0f0', ordem: 1, essencial: true }
  const lazer: Categoria = { id: 11, nome: 'Lazer', tipo: 'despesa', grupo: 'Variável', cor: '#f00', ordem: 2 }

  it('fixa de cartão sai no vencimento da fatura, não na data da parcela', () => {
    const fixaCartao: LancamentoRecorrente = {
      id: 1, descricao: 'Parcela', valor: 300, tipo: 'despesa', categoriaId: 10,
      contaId: 2, diaDoMes: 10, dataInicio: '2026-01-10', ativo: true,
    }
    // Parcela de 10/01 fecha 20/01 e vence 05/02: fora da janela de 30 dias.
    const f = calcularFolego([{ ...corrente, saldoInicial: 2000 }, cartao], [mercado], [], [fixaCartao], [], hoje)
    expect(f.contasFixasMes).toBe(300)
    expect(f.necessidadeSemReceita).toBe(0)
  })

  it('parcelada encerrada não é mais conta fixa', () => {
    const encerrada: LancamentoRecorrente = {
      id: 1, descricao: 'TV', valor: 500, tipo: 'despesa', categoriaId: 10,
      contaId: 1, diaDoMes: 5, dataInicio: '2026-10-05', totalParcelas: 2, ativo: true,
    }
    const f = calcularFolego([corrente], [mercado], [], [encerrada], [], hoje)
    expect(f.contasFixasMes).toBe(0)
  })

  it('dias de fôlego não usa o custo/dia arredondado', () => {
    const f = calcularFolego(
      [{ ...corrente, saldoInicial: 1 }],
      [lazer],
      [],
      [],
      [{ id: 1, categoriaId: 11, valorLimite: 1 }],
      hoje,
    )
    expect(f.custoMes).toBe(1)
    expect(f.diasFolego).toBe(30) // não 33 (1 / 0,03)
  })
})

describe('livre por dia: receita de hoje e saldo inicial do cartão', () => {
  const hoje = new Date(2026, 11, 25)

  it('receita prevista de hoje entra no livre', () => {
    const r = calcularLivrePorDia([corrente], [
      lanc({ tipo: 'receita', valor: 500, data: '2026-12-25' }),
      lanc({ valor: 200, data: '2026-12-20' }), // vencida
    ], hoje)
    expect(r.livre).toBe(1300)
    expect(r.receitasPrevistas).toBe(500)
  })

  it('saldo inicial devedor do cartão compromete o livre', () => {
    const r = calcularLivrePorDia([corrente, { ...cartao, saldoInicial: -400 }], [], hoje)
    expect(r.comprometidoCartao).toBe(400)
    expect(r.livre).toBe(600)
  })
})

describe('planejador de dívidas: juros compostos e soma do plano', () => {
  const divida = (p: Partial<DividaEntrada>): DividaEntrada => ({
    chave: 'x', nome: 'X', saldoDevedor: 0, taxaJurosMensal: 0,
    origem: 'manual', diasAtraso: 0, ...p,
  })

  it('avalanche: juros sobre o saldo do mês, pagamento no fim, soma fecha', () => {
    // A: 1000 a 10% a.m.; B: 500 a 0%. Orçamento 550.
    // M1 juros 100, paga A 550 (A=550,B=500); M2 juros 55, paga A 550 (A=55);
    // M3 juros 5,50, paga A 60,50 + B 489,50 (B=10,50); M4 paga B 10,50.
    const r = simularQuitacaoDividas([
      divida({ chave: 'a', nome: 'A', saldoDevedor: 1000, taxaJurosMensal: 10 }),
      divida({ chave: 'b', nome: 'B', saldoDevedor: 500, taxaJurosMensal: 0 }),
    ], 550, 'avalanche', { referencia: new Date(2026, 11, 25) })
    expect(r.quitavel).toBe(true)
    expect(r.mesesAtePlanoZerado).toBe(4)
    expect(r.totalJurosProjetados).toBe(160.5)
    expect(r.plano[0]).toMatchObject({ jurosMes: 100, totalPago: 550, saldoRestante: 1050 })
    const totalPago = soma(r.plano.map((m) => m.totalPago))
    expect(totalPago).toBe(soma([r.totalDividas, r.totalJurosProjetados]))
    for (const mes of r.plano) {
      expect(soma(mes.pagamentos.map((p) => p.valor))).toBe(mes.totalPago)
    }
  })

  it('mínimas são pagas antes da cascata; taxa NaN não trava a simulação', () => {
    const r = simularQuitacaoDividas([
      divida({ chave: 'a', nome: 'A', saldoDevedor: 1000, taxaJurosMensal: 5, parcelaMensal: 100 }),
      divida({ chave: 'b', nome: 'B', saldoDevedor: 1000, taxaJurosMensal: 1, parcelaMensal: 100 }),
    ], 250, 'avalanche', { referencia: new Date(2026, 11, 25) })
    // Mínimas 100+100 e a cascata de 50 vai para a de maior taxa.
    expect(r.plano[0].pagamentos).toEqual([
      { chave: 'a', nome: 'A', valor: 150 },
      { chave: 'b', nome: 'B', valor: 100 },
    ])

    const nan = simularQuitacaoDividas([
      divida({ chave: 'a', nome: 'A', saldoDevedor: 100, taxaJurosMensal: Number.NaN }),
    ], 100, 'avalanche', { referencia: new Date(2026, 11, 25) })
    expect(nan.quitavel).toBe(true)
    expect(nan.totalJurosProjetados).toBe(0)
  })
})

describe('quitação antecipada: comparação justa no mesmo fluxo', () => {
  const rec: LancamentoRecorrente = {
    id: 7, descricao: 'Geladeira', valor: 100, tipo: 'despesa', categoriaId: 10,
    contaId: 1, diaDoMes: 10, dataInicio: '2027-01-10', totalParcelas: 2, ativo: true,
  }

  it('desconto mínimo é o valor presente das parcelas ao rendimento', () => {
    // Parcelas em 1 e 2 meses, rendimento 10% a.m.:
    // VP = 100/1,1 + 100/1,21 = 173,55; desconto mínimo = 1 − 173,55/200 = 13,22%.
    // Guardando 200: 200×1,1−100=120; 120×1,1−100=32 de sobra.
    const a = analisarQuitacaoAntecipada(
      rec, [{ ...corrente, saldoInicial: 10000 }], [], [], [], [],
      { descontoPercentual: 0, rendimentoMensalPercentual: 10 },
      new Date(2026, 11, 10),
    )!
    expect(a.valorAPagarHoje).toBe(200)
    expect(a.sobraSeGuardar).toBe(32)
    expect(a.descontoMinimoPercentual).toBeCloseTo(13.2231, 4)
  })

  it('taxa implícita resolve a anuidade, inclusive acima de 100% a.m.', () => {
    // 60x + 60x² = 100, x = 1/(1+r) → r ≈ 13,07% a.m.
    expect(taxaImplicitaMensal(100, 60, 2)).toBeCloseTo(13.07, 2)
    expect(taxaImplicitaMensal(10, 100, 1)).toBe(900)
    expect(taxaImplicitaMensal(120, 60, 2)).toBe(0)
  })

  it('simulador sintetiza parcelas não geradas nos dois cenários', () => {
    const rec3 = { ...rec, totalParcelas: 3 }
    const r = simularQuitacaoAntecipada(rec3, [corrente], [], 0, [], new Date(2026, 11, 25))!
    expect(r.parcelasRestantes).toBe(3)
    expect(r.valorAPagarHoje).toBe(300)
    const ultimoAtual = r.projecaoAtual[r.projecaoAtual.length - 1].saldoProjetado
    const ultimoQuit = r.projecaoComQuitacao[r.projecaoComQuitacao.length - 1].saldoProjetado
    expect(ultimoAtual).toBe(700) // 1000 − 3×100, mesmo sem lançamento previsto
    expect(ultimoQuit).toBe(700)
  })
})

describe('ponto: extras, noturno, faltas e impostos', () => {
  const ajustes: AjustesTrabalho = {
    ...AJUSTES_TRABALHO_PADRAO,
    salarioBase: 2200, salarioNovo: undefined, dataSalarioNovo: undefined,
    dataInicio: '2026-01-01', divisor: 220, feriados: [], folgas: [],
    primeiroPagamentoExcepcional: null,
  } // valor-hora = R$ 10

  it('adicional noturno: 20% sobre a hora reduzida, com extra incidindo', () => {
    // Seg 04/01/2027, 8h–12h, 13h–23h: 840min, esperado 480, extra 360 (6h a 50% = 90).
    // 60min noturnos extras: adicional = 10 × (1,2×60/52,5 − 1) × 1,5 = 5,57.
    const dia = calcularDia(ajustes, {
      data: '2027-01-04', tipo: 'trabalho',
      entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '23:00',
    }, '2027-01-04')
    expect(dia.trabalhadoMin).toBe(840)
    expect(dia.minutosNoturnos).toBe(60)
    expect(dia.valorAdicionalNoturno).toBeCloseTo(5.5714, 4)
    expect(dia.valorExtra).toBeCloseTo(95.5714, 4)
  })

  it('sem saída de almoço não conta o trecho da tarde duas vezes', () => {
    const dia = calcularDia(ajustes, {
      data: '2027-01-04', tipo: 'trabalho',
      entrada: '08:00', voltaAlmoco: '13:00', saida: '17:00',
    }, '2027-01-04')
    expect(dia.trabalhadoMin).toBe(480)
    expect(dia.extraMin).toBe(0)
  })

  it('atraso além da tolerância desconta; falta em domingo não desconta', () => {
    const atraso = calcularDia(ajustes, {
      data: '2027-01-04', tipo: 'trabalho',
      entrada: '08:30', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:00',
    }, '2027-01-04')
    expect(atraso.faltandoMin).toBe(30)
    expect(atraso.descontoAtraso).toBe(5) // 0,5h × R$ 10

    const domingo = calcularDia(ajustes, { data: '2027-01-03', tipo: 'falta' }, '2027-01-03')
    expect(domingo.descontoFalta).toBe(0)
  })

  it('INSS/IRRF saem em centavos e o líquido fecha com as rubricas', () => {
    // Abril/2027 com os ajustes padrão: base cheia de R$ 3.260. Sem cravar a
    // tabela (clt.ts muda por ano): rubricas em centavos exatos e líquido =
    // bruto − INSS − IRRF − VT, como no holerite.
    const mes = calcularMes(AJUSTES_TRABALHO_PADRAO, [], '2027-04')
    expect(mes.base).toBeCloseTo(3260, 6)
    expect(Number.isInteger(Math.round(mes.inss * 100))).toBe(true)
    expect(mes.inss).toBe(arredondarCentavos(mes.inss))
    expect(mes.irrf).toBe(arredondarCentavos(mes.irrf))
    expect(mes.liquido).toBeCloseTo(mes.bruto - mes.inss - mes.irrf - mes.vt, 6)
  })

  it('ganho acumulado de competência passada não puxa extra do mês seguinte', () => {
    const comExtra = (data: string) => ({
      data, tipo: 'trabalho' as const,
      entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '19:00',
    })
    const ganho = ganhoAcumuladoMes(
      ajustes,
      [comExtra('2027-01-04'), comExtra('2027-02-01')],
      '2027-01',
      '2027-03-01',
    )
    expect(ganho.valorExtra).toBeCloseTo(2 * 10 * 1.5, 6) // só as 2h de janeiro
  })
})

describe('casal prosperar: rateio, próximo real, reserva, proteção, aposentadoria', () => {
  it('contribuições de cada arranjo somam as despesas ao centavo', () => {
    const r = simularArranjosRateio({
      rendaMensalA: 3333.33, rendaMensalB: 0, despesasCompartilhadas: 100.01,
    })
    for (const arranjo of r.arranjos) {
      expect(soma(arranjo.pessoas.map((p) => p.contribuicao))).toBe(100.01)
    }
    const meio = r.arranjos.find((a) => a.tipo === 'cinquenta-cinquenta')!
    expect(meio.pessoas.map((p) => p.contribuicao)).toEqual([50.01, 50])
  })

  it('próximo real distribui o valor inteiro, sem sobrar centavo', () => {
    const r = alocarProximoReal({
      valorAAlocar: 1000,
      essenciaisEMinimosFaltantes: 100,
      despesasEssenciaisMensais: 300,
      reservaAtual: 100,
      dividas: [{ id: 'd1', nome: 'Cartão', saldo: 250, cetPercentualAnual: 50 }],
      retornoSeguroLiquidoPercentualAnual: 10,
      metas: [{ id: 'm1', nome: 'Viagem', valorAlvo: 200, jaGuardado: 50, prazoMeses: 6 }],
      aposentadoriaFaltante: 100,
    })
    // 100 essenciais + 200 mini-reserva + 250 dívida cara + 450 reserva completa.
    expect(r.divisoes.map((d) => [d.destino, d.valor])).toEqual([
      ['essenciais-e-minimos', 100],
      ['mini-reserva', 200],
      ['divida-cara', 250],
      ['reserva-completa', 450],
    ])
    expect(r.totalAlocado).toBe(1000)
    expect(r.naoAlocado).toBe(0)
  })

  it('reserva por cenário usa o déficit de cada perda de renda', () => {
    const r = calcularReservaPorCenarios({
      despesasEssenciaisMensais: 3000, reservaAtual: 0,
      rendaMensalA: 2000, rendaMensalB: 1500, mesesAlvo: 6,
    })
    const porCenario = new Map(r.cenarios.map((c) => [c.cenario, c]))
    expect(porCenario.get('perda-renda-a')).toMatchObject({ deficitMensal: 1500, alvoReserva: 9000 })
    expect(porCenario.get('perda-ambas')).toMatchObject({ deficitMensal: 3000, alvoReserva: 18000 })
    expect(r.maiorAlvoEntreCenarios).toBe(18000)
  })

  it('proteção desconta a necessidade anual a valor presente', () => {
    // 12.000/ano por 10 anos a 10% a.a.: 12.000 × (1 − 1,1^-10)/0,1 = 73.734,81.
    const r = calcularProtecaoPorNecessidades([{
      nome: 'A', necessidadeAnualDaFamilia: 12000, anosDeDependencia: 10,
      taxaDescontoRealPercentualAnual: 10,
    }])
    expect(r.pessoas[0].capitalParaDependentes).toBe(73734.81)
    expect(r.gapVidaTotal).toBe(73734.81)
  })

  it('aposentadoria: taxa mensal equivalente e anuidade fim-de-mês consistente', () => {
    // Lacuna de 1.000/mês por 12 meses, retorno real de 12% a.a.
    // Taxa mensal equivalente = 1,12^(1/12) − 1 ≈ 0,9489% (não 1%).
    // Alvo = 1.000 × (1 − 1,12^-1) / 0,00948879 = 11.291,52.
    // Aporte fim-de-mês por 12 meses = alvo × i / 0,12 = 892,86.
    const r = calcularAposentadoriaCasal({
      anosAteAposentadoria: 1, anosNaAposentadoria: 1,
      gastoMensalDesejado: 1000, retornoRealPercentualAnual: 12,
    })
    expect(r.patrimonioAlvo).toBe(11291.52)
    expect(r.aporteMensalNecessario).toBe(892.86)
  })
})
