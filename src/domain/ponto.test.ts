import { describe, expect, it } from 'vitest'
import {
  AJUSTES_TRABALHO_PADRAO,
  calcularDia,
  calcularMes,
  freelanceAReceber,
  freelanceLiquido,
  ganhoAcumuladoMes,
  importarBackupPontoAntigo,
  metaDoMes,
  pagamentosDoMes,
  proximosPagamentos,
  type AjustesTrabalho,
  type Freelance,
  type RegistroPonto,
} from './ponto'

// Dias fixados no teste: adiantamento/pagamento são editáveis. Aqui
// adiantamento dia 15 e salário dia 30 (mesmo mês); o padrão atual é
// adiantamento dia 30 e salário dia 15 (correção do Vitor), com o
// salário da competência no mês seguinte, testado à parte abaixo.
const ajustes: AjustesTrabalho = { ...AJUSTES_TRABALHO_PADRAO, diaAdiantamento: 15, diaSalario: 30 }

/** Dia útil 8h–19h com almoço 12h–13h = jornada de 8h + 2h extras. */
function diaCom2hExtras(data: string): RegistroPonto {
  return {
    data,
    tipo: 'trabalho',
    entrada: '08:00',
    saidaAlmoco: '12:00',
    voltaAlmoco: '13:00',
    saida: '19:00',
  }
}

const diasUteisDezembro = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29', '2026-12-30']
const registrosDezembro = diasUteisDezembro.map(diaCom2hExtras)

describe('calcularDia', () => {
  it('extra de 50% em dia útil', () => {
    const dia = calcularDia(ajustes, diaCom2hExtras('2027-01-04'), '2027-01-04') // segunda
    expect(dia.esperadoMin).toBe(480)
    expect(dia.trabalhadoMin).toBe(600)
    expect(dia.extraMin).toBe(120)
    expect(dia.percentualExtra).toBe(50)
    expect(dia.valorHora).toBeCloseTo(2260.33 / 220, 6)
    expect(dia.valorExtra).toBeCloseTo(2 * (2260.33 / 220) * 1.5, 6)
  })

  it('extra de 100% no sábado e em folga da empresa', () => {
    const sabado = calcularDia(
      ajustes,
      { data: '2027-01-02', tipo: 'trabalho', entrada: '08:00', saidaAlmoco: '12:00' },
      '2027-01-02',
    )
    expect(sabado.esperadoMin).toBe(0)
    expect(sabado.extraMin).toBe(240)
    expect(sabado.percentualExtra).toBe(100)
    expect(sabado.valorExtra).toBeCloseTo(4 * (2260.33 / 220) * 2, 6)

    const folga = calcularDia(ajustes, diaCom2hExtras('2026-12-24'), '2026-12-24')
    expect(folga.esperadoMin).toBe(0)
    expect(folga.percentualExtra).toBe(100)
    expect(folga.extraMin).toBe(600)
  })

  it('sem registro, infere folga/feriado e não gera extra', () => {
    expect(calcularDia(ajustes, undefined, '2026-12-24').tipo).toBe('folga')
    expect(calcularDia(ajustes, undefined, '2026-12-25').tipo).toBe('folga')
    expect(calcularDia(ajustes, undefined, '2027-04-21').tipo).toBe('feriado')
    const util = calcularDia(ajustes, undefined, '2027-01-04')
    expect(util.tipo).toBe('trabalho')
    expect(util.esperadoMin).toBe(480)
    expect(util.extraMin).toBe(0)
    expect(util.faltandoMin).toBe(0)
  })

  it('atraso e faltando com saída batida', () => {
    const dia = calcularDia(
      ajustes,
      {
        data: '2027-01-04',
        tipo: 'trabalho',
        entrada: '08:30',
        saidaAlmoco: '12:00',
        voltaAlmoco: '13:00',
        saida: '17:00',
      },
      '2027-01-04',
    )
    expect(dia.atrasoMin).toBe(30)
    expect(dia.trabalhadoMin).toBe(450)
    expect(dia.faltandoMin).toBe(30)
    expect(dia.extraMin).toBe(0)
  })

  it('falta desconta 1/30 do salário; atestado não desconta', () => {
    const falta = calcularDia(ajustes, { data: '2027-01-04', tipo: 'falta' }, '2027-01-04')
    expect(falta.descontoFalta).toBeCloseTo(2260.33 / 30, 6)
    expect(falta.esperadoMin).toBe(0)
    const atestado = calcularDia(ajustes, { data: '2027-01-04', tipo: 'atestado' }, '2027-01-04')
    expect(atestado.descontoFalta).toBe(0)
  })

  it('batida aberta conta até agora no mesmo dia', () => {
    const dia = calcularDia(
      ajustes,
      {
        data: '2027-01-04',
        tipo: 'trabalho',
        entrada: '08:00',
        saidaAlmoco: '12:00',
        voltaAlmoco: '13:00',
      },
      '2027-01-04',
      new Date(2027, 0, 4, 18, 0),
    )
    expect(dia.trabalhadoMin).toBe(540)
    expect(dia.extraMin).toBe(60)
    expect(dia.faltandoMin).toBe(0)
  })

  it('valor-hora muda na troca de salário', () => {
    expect(calcularDia(ajustes, undefined, '2027-03-19').valorHora).toBeCloseTo(2260.33 / 220, 6)
    expect(calcularDia(ajustes, undefined, '2027-03-22').valorHora).toBeCloseTo(3260 / 220, 6)
  })
})

describe('calcularMes', () => {
  it('dezembro/2026 proporcional fecha R$ 946,07 com 2h extras nos 6 dias úteis', () => {
    const mes = calcularMes(ajustes, registrosDezembro, '2026-12')
    expect(mes.diasUteisPeriodo).toBe(6)
    expect(mes.diasRegistrados).toBe(6)
    expect(mes.base).toBeCloseTo((2260.33 / 31) * 11, 2) // 802,05
    expect(mes.extraMin).toBe(720)
    expect(mes.valorExtra).toBeCloseTo(184.94, 2)
    expect(mes.dsr).toBeCloseTo(35.79, 2) // exceção confirmada: extras × 6/31
    expect(mes.inss).toBeCloseTo(76.71, 2)
    expect(mes.irrf).toBe(0)
    expect(mes.liquido).toBeCloseTo(946.07, 2)
  })

  it('DSR padrão: extras ÷ dias seg–sáb sem feriado × domingos+feriados', () => {
    // Fevereiro/2027: 22 dias seg–sáb sem feriado, 4 domingos + 2 feriados.
    const mes = calcularMes(ajustes, [diaCom2hExtras('2027-02-01')], '2027-02')
    expect(mes.valorExtra).toBeCloseTo(30.82, 2)
    expect(mes.dsr).toBeCloseTo(mes.valorExtra * (6 / 22), 6)
  })

  it('INSS/IRRF progressivos no salário novo cheio, com dependente', () => {
    const mes = calcularMes(ajustes, [], '2027-04')
    expect(mes.base).toBeCloseTo(3260, 6)
    expect(mes.inss).toBeCloseTo(279.8, 2) // tabela INSS 2026
    expect(mes.irrf).toBeCloseTo(0, 2) // redutor Lei 15.270/2025: até R$ 5.000 zera
    expect(mes.liquido).toBeCloseTo(2980.2, 2)

    const comDependente = calcularMes({ ...ajustes, dependentesIrrf: 1 }, [], '2027-04')
    expect(comDependente.irrf).toBeCloseTo(0, 2)
  })

  it('base proporcional na troca de salário em março/2027', () => {
    const mes = calcularMes(ajustes, [], '2027-03')
    // 1–20/03 a R$ 2.260,33 e 21–31/03 a R$ 3.260, sobre 31 dias.
    expect(mes.base).toBeCloseTo((20 * 2260.33 + 11 * 3260) / 31, 6)
  })

  it('falta entra como desconto no bruto', () => {
    const mes = calcularMes(ajustes, [{ data: '2027-01-04', tipo: 'falta' }], '2027-01')
    expect(mes.descontoFaltas).toBeCloseTo(2260.33 / 30, 6)
    expect(mes.bruto).toBeCloseTo(mes.base - mes.descontoFaltas, 6)
  })
})

describe('pagamentosDoMes', () => {
  it('competência 2026-12: só o excepcional de 08/01/2027, nada em 30/12', () => {
    const pagamentos = pagamentosDoMes(ajustes, registrosDezembro, '2026-12', '2026-12-25')
    expect(pagamentos).toHaveLength(1)
    expect(pagamentos[0].tipo).toBe('excepcional')
    expect(pagamentos[0].data).toBe('2027-01-08')
    expect(pagamentos[0].competencia).toBe('2026-12')
    expect(pagamentos[0].valor).toBeCloseTo(946.07, 2)
    expect(pagamentos[0].estimativa).toBe(true)
  })

  it('janeiro/2027: adiantamento de 40% dia 15 e salário dia 30 sem repetir dezembro', () => {
    const pagamentos = pagamentosDoMes(ajustes, registrosDezembro, '2027-01', '2026-12-25')
    expect(pagamentos.map((p) => [p.tipo, p.data])).toEqual([
      ['adiantamento', '2027-01-15'],
      ['salario', '2027-01-30'],
    ])
    // Sem extras registradas em janeiro: 40% da base cheia.
    expect(pagamentos[0].valor).toBeCloseTo(2260.33 * 0.4, 2)
    expect(pagamentos[0].detalhe.valorExtra).toBe(0)
    expect(pagamentos[0].detalhe.periodoInicio).toBe('2027-01-01')
    // Salário = líquido do mês − adiantamento.
    const mes = calcularMes(ajustes, registrosDezembro, '2027-01')
    expect(pagamentos[1].valor).toBeCloseTo(mes.liquido - pagamentos[0].valor, 6)
    expect(pagamentos[1].detalhe.adiantamentoDescontado).toBeCloseTo(pagamentos[0].valor, 6)
    expect(pagamentos.every((p) => p.estimativa)).toBe(true)
    expect(pagamentos[0].detalhe.premissa).toContain('extras só as já registradas')
  })

  it('adiantamento dia 30 e salário dia 15: salário da competência cai no mês seguinte', () => {
    const invertido: AjustesTrabalho = { ...AJUSTES_TRABALHO_PADRAO }
    expect(invertido.diaAdiantamento).toBe(30)
    expect(invertido.diaSalario).toBe(15)
    const pagamentos = pagamentosDoMes(invertido, registrosDezembro, '2027-01', '2026-12-25')
    // Nada de salário em 15/01: o de janeiro cai em 15/02, depois do
    // adiantamento de 30/01 que ele desconta.
    expect(pagamentos.map((p) => [p.tipo, p.data, p.competencia])).toEqual([
      ['adiantamento', '2027-01-30', '2027-01'],
      ['salario', '2027-02-15', '2027-01'],
    ])
    expect(pagamentos[1].detalhe.adiantamentoDescontado).toBeCloseTo(pagamentos[0].valor, 6)
    expect(pagamentos[1].detalhe.premissa).toContain('15/02/2027')
    expect(pagamentos[1].detalhe.premissa).toContain('30/01/2027')
    expect(pagamentos[0].detalhe.premissa).toContain('15/02/2027')
    // Total da competência é o líquido do mês, independente da ordem
    // (sem extras depois do corte, que cairiam no salário seguinte).
    const mes = calcularMes(invertido, registrosDezembro, '2027-01')
    expect(pagamentos.reduce((soma, p) => soma + p.valor, 0)).toBeCloseTo(mes.liquido, 6)
  })

  it('diaSalario igual ao diaAdiantamento: salário fica no mesmo mês', () => {
    const mesmoDia: AjustesTrabalho = { ...ajustes, diaAdiantamento: 20, diaSalario: 20 }
    const pagamentos = pagamentosDoMes(mesmoDia, [], '2027-01', '2026-12-25')
    expect(pagamentos.map((p) => [p.tipo, p.data])).toEqual([
      ['adiantamento', '2027-01-20'],
      ['salario', '2027-01-20'],
    ])
    expect(pagamentos[1].detalhe.premissa).not.toContain('mês seguinte')
  })

  it('extras até o corte entram no adiantamento e no salário', () => {
    const registros = [diaCom2hExtras('2027-01-04')]
    const [adiantamento, salario] = pagamentosDoMes(ajustes, registros, '2027-01', '2027-01-10')
    // DSR de janeiro: 6 descansos ÷ 25 dias seg–sáb sem feriado.
    const referencia = 2260.33 + adiantamento.detalhe.valorExtra * (1 + 6 / 25)
    expect(adiantamento.valor).toBeCloseTo(referencia * 0.4, 6)
    expect(salario.detalhe.valorExtra).toBeCloseTo(adiantamento.detalhe.valorExtra, 6)
  })

  it('extras depois do corte do dia 25 caem no salário seguinte', () => {
    const registros = [diaCom2hExtras('2027-01-28')]
    const janeiro = pagamentosDoMes(ajustes, registros, '2027-01', '2027-01-10')
    expect(janeiro[1].detalhe.valorExtra).toBe(0)
    const fevereiro = pagamentosDoMes(ajustes, registros, '2027-02', '2027-01-10')
    expect(fevereiro[1].detalhe.periodoInicio).toBe('2027-01-26')
    expect(fevereiro[1].detalhe.valorExtra).toBeCloseTo(2 * (2260.33 / 220) * 1.5, 6)
    expect(fevereiro[1].data).toBe('2027-02-28') // dia 30 limitado ao fim do mês
  })

  it('adiantamento não reantecipa extra já paga no salário anterior (corte 15 × 25)', () => {
    // Padrão LTA: corte adiantamento 15, corte salário 25. Extra de 20/01
    // entra no salário de janeiro (período 26/12–25/01); o adiantamento de
    // fevereiro NÃO pode puxá-la de novo: período dele começa 26/01.
    const invertido: AjustesTrabalho = { ...AJUSTES_TRABALHO_PADRAO }
    const registros = [diaCom2hExtras('2027-01-20')]
    const janeiro = pagamentosDoMes(invertido, registros, '2027-01', '2027-01-10')
    const salarioJan = janeiro.find((p) => p.tipo === 'salario')!
    expect(salarioJan.detalhe.periodoInicio).toBe('2027-01-01') // pós-excepcional
    expect(salarioJan.detalhe.periodoFim).toBe('2027-01-25')
    expect(salarioJan.detalhe.valorExtra).toBeGreaterThan(0)
    const fevereiro = pagamentosDoMes(invertido, registros, '2027-02', '2027-01-10')
    const adiantamentoFev = fevereiro.find((p) => p.tipo === 'adiantamento')!
    expect(adiantamentoFev.detalhe.periodoInicio).toBe('2027-01-26')
    expect(adiantamentoFev.detalhe.periodoFim).toBe('2027-02-15')
    expect(adiantamentoFev.detalhe.valorExtra).toBe(0)
    // Extra depois do corte do salário (28/01) entra no adiantamento de
    // fevereiro e no salário de fevereiro: antecipação da mesma competência.
    const comExtra28 = pagamentosDoMes(invertido, [diaCom2hExtras('2027-01-28')], '2027-02', '2027-01-10')
    expect(comExtra28.find((p) => p.tipo === 'adiantamento')!.detalhe.valorExtra).toBeGreaterThan(0)
  })

  it('pagamento passado e período fechado não é estimativa', () => {
    const pagamentos = pagamentosDoMes(ajustes, [], '2027-01', '2027-02-10')
    expect(pagamentos.every((p) => !p.estimativa)).toBe(true)
  })

  it('competência anterior ao início não tem pagamento', () => {
    expect(pagamentosDoMes(ajustes, [], '2026-11', '2026-12-25')).toEqual([])
  })
})

describe('proximosPagamentos', () => {
  it('padrão LTA (adiantamento 30, salário 15): excepcional, adiantamento e salário no mês seguinte', () => {
    const proximos = proximosPagamentos(
      { ...AJUSTES_TRABALHO_PADRAO },
      registrosDezembro,
      '2026-12-25',
      [],
    )
    expect(proximos.map((p) => [p.data, p.tipo, p.competencia])).toEqual([
      ['2027-01-08', 'excepcional', '2026-12'],
      ['2027-01-30', 'adiantamento', '2027-01'],
      ['2027-02-15', 'salario', '2027-01'],
      ['2027-02-28', 'adiantamento', '2027-02'], // dia 30 limitado ao fim de fevereiro
      ['2027-03-15', 'salario', '2027-02'],
    ])
    // Confirmar o adiantamento de janeiro não some com o salário de janeiro.
    const adiantamentoJan = proximos[1]
    const semAdiantamento = proximosPagamentos({ ...AJUSTES_TRABALHO_PADRAO }, registrosDezembro, '2026-12-25', [
      {
        dataPagamento: '2027-01-30',
        competencia: '2027-01',
        tipo: 'adiantamento',
        valorPrevisto: adiantamentoJan.valor,
        valorReal: adiantamentoJan.valor,
      },
    ])
    expect(semAdiantamento.some((p) => p.data === '2027-01-30')).toBe(false)
    expect(semAdiantamento.some((p) => p.data === '2027-02-15' && p.competencia === '2027-01')).toBe(true)
  })

  it('a partir de 25/12/2026 começa pelo excepcional de 08/01', () => {
    const proximos = proximosPagamentos(ajustes, registrosDezembro, '2026-12-25', [])
    expect(proximos[0]).toMatchObject({ data: '2027-01-08', tipo: 'excepcional', competencia: '2026-12' })
    expect(proximos.map((p) => p.data)).toEqual([
      '2027-01-08',
      '2027-01-15',
      '2027-01-30',
      '2027-02-15',
      '2027-02-28',
      '2027-03-15',
    ])
  })

  it('exclui confirmado e mantém vencido não confirmado de até 45 dias', () => {
    const proximos = proximosPagamentos(ajustes, registrosDezembro, '2027-01-20', [
      {
        dataPagamento: '2027-01-08',
        dataRecebimento: '2027-01-08',
        competencia: '2026-12',
        tipo: 'excepcional',
        valorPrevisto: 946.07,
        valorReal: 946.07,
      },
    ])
    expect(proximos[0]).toMatchObject({ data: '2027-01-15', tipo: 'adiantamento' }) // vencido, não confirmado

    const depois = proximosPagamentos(ajustes, registrosDezembro, '2027-03-01', [])
    expect(depois.some((p) => p.data === '2027-01-08')).toBe(false) // mais de 45 dias
    expect(depois.some((p) => p.data === '2027-01-15')).toBe(true)
  })
})

describe('ganhoAcumuladoMes', () => {
  it('base só até hoje, com extras registradas e DSR', () => {
    const registros = diasUteisDezembro.slice(0, 3).map(diaCom2hExtras)
    const ganho = ganhoAcumuladoMes(ajustes, registros, '2026-12', '2026-12-23')
    expect(ganho.baseAcumulada).toBeCloseTo((2260.33 / 31) * 3, 6)
    expect(ganho.valorExtra).toBeCloseTo(3 * 2 * (2260.33 / 220) * 1.5, 6)
    expect(ganho.dsr).toBeCloseTo(ganho.valorExtra * (6 / 31), 6)
    expect(ganho.total).toBeCloseTo(ganho.baseAcumulada + ganho.valorExtra + ganho.dsr, 6)
  })
})

describe('freelance e meta', () => {
  const freelance = (parcial: Partial<Freelance>): Freelance => ({
    data: '2026-12-19',
    cliente: "Millone's Pizza",
    valor: 100,
    recebido: 0,
    transporte: 10,
    alimentacao: 5,
    pago: false,
    ...parcial,
  })

  it('freelance líquido e a receber', () => {
    expect(freelanceLiquido(freelance({ pago: true, recebido: 80 }))).toBe(65)
    expect(freelanceLiquido(freelance({ pago: true, recebido: 0 }))).toBe(85) // recebido vazio = valor
    expect(freelanceLiquido(freelance({ recebido: 30 }))).toBe(85)
    expect(freelanceAReceber(freelance({ recebido: 30 }))).toBe(70)
    expect(freelanceAReceber(freelance({ pago: true, recebido: 100 }))).toBe(0)
  })

  it('meta sugerida de dezembro é R$ 900 e freelance conta no alcançado', () => {
    const freelances = [freelance({ valor: 400, recebido: 400, transporte: 0, alimentacao: 0, pago: true })]
    const meta = metaDoMes(ajustes, registrosDezembro, freelances, '2026-12', '2026-12-25')
    expect(meta.meta).toBe(900)
    expect(meta.alcancado).toBeCloseTo(946.07 + 400, 2)
    expect(meta.faltam).toBe(0)
    expect(meta.horasExtrasNecessarias).toBe(0)
    expect(meta.freelancesNecessarios).toBe(0)
  })

  it('meta manual calcula faltam, horas extras e diárias necessárias', () => {
    const meta = metaDoMes(
      { ...ajustes, metaMes: 3000 },
      registrosDezembro,
      [],
      '2026-12',
      '2026-12-25',
    )
    expect(meta.meta).toBe(3000)
    expect(meta.faltam).toBeCloseTo(3000 - 946.07, 2)
    expect(meta.horasExtrasNecessarias).toBeGreaterThan(0)
    expect(meta.freelancesNecessarios).toBe(21) // diária típica padrão de R$ 100
  })

  it('sugestão de mês cheio usa 2h extras por dia útil', () => {
    const meta = metaDoMes(ajustes, [], [], '2027-01', '2026-12-25')
    expect(meta.meta).toBe(2750)
    expect(meta.alcancado).toBeCloseTo(calcularMes(ajustes, [], '2027-01').liquido, 6)
    expect(meta.faltam).toBeGreaterThan(0)
  })
})

describe('importarBackupPontoAntigo', () => {
  const backup = {
    settings: {
      salary1: 2260.33,
      salary2: 3260,
      salary2date: '2027-03-21',
      startDate: '2026-12-21',
      divisor: 220,
      vtPct: 0,
      startTime: '08:00',
      endTime: '17:00',
      lunchMin: 60,
      otWeek: 50,
      otWeekend: 100,
      pay1: 15,
      advancePct: 40,
      cut1: 15,
      pay2: 30,
      cut2: 25,
      freeDaily: 100,
      inss: '1518:7,5; 2793,88:9; 4190,83:12; 8157,41:14',
      holidays: '2026-12-25\n2027-01-01',
      companyFolgas: '2026-12-24\n2026-12-25\n2026-12-26\n2026-12-27\n2026-12-31\n2027-01-01',
    },
    records: {
      '2026-12-21': { type: 'trabalho', in: '08:00', lunchOut: '12:00', lunchIn: '13:00', out: '19:00', note: 'fechou carga' },
      '2026-12-24': { type: 'folga', in: '', lunchOut: '', lunchIn: '', out: '', note: '' },
    },
    payments: {
      '2027-01-08': { actualValue: 946.07, actualDate: '2027-01-08', estimate: 946.07 },
    },
    freelance: [
      {
        id: 'seed-2026-12-19-millones',
        date: '2026-12-19',
        client: "Millone's Pizza",
        desc: 'auxiliar de pizzaiolo',
        start: '15:00',
        end: '22:00',
        hours: 7,
        value: 120,
        received: 120,
        transport: 0,
        food: 0,
        paid: true,
      },
    ],
    goals: { '2026-12': 900 },
  }

  it('mapeia ajustes, registros, freelance e holerite confirmado', () => {
    const importado = importarBackupPontoAntigo(backup)
    expect(importado).not.toBeNull()
    expect(importado!.ajustes.salarioBase).toBe(2260.33)
    expect(importado!.ajustes.salarioNovo).toBe(3260)
    expect(importado!.ajustes.feriados).toEqual(['2026-12-25', '2027-01-01'])
    expect(importado!.ajustes.folgas).toContain('2026-12-31')
    // Backup antigo não conhece o excepcional: entra o autorizado da LTA.
    expect(importado!.ajustes.primeiroPagamentoExcepcional).toEqual({
      data: '2027-01-08',
      competencia: '2026-12',
    })
    expect(importado!.registros).toHaveLength(2)
    expect(importado!.registros[0]).toMatchObject({
      data: '2026-12-21',
      tipo: 'trabalho',
      entrada: '08:00',
      saida: '19:00',
      observacao: 'fechou carga',
    })
    expect(importado!.freelances[0]).toMatchObject({
      cliente: "Millone's Pizza",
      valor: 120,
      recebido: 120,
      pago: true,
    })
    expect(importado!.confirmacoes).toEqual([
      {
        dataPagamento: '2027-01-08',
        dataRecebimento: '2027-01-08',
        competencia: '2026-12',
        tipo: 'excepcional',
        valorPrevisto: 946.07,
        valorReal: 946.07,
      },
    ])
  })

  it('migra pagamento dia 20 para dia 15 e rejeita formato desconhecido', () => {
    const antigo = importarBackupPontoAntigo({
      ...backup,
      settings: { ...backup.settings, pay1: 20 },
    })
    expect(antigo!.ajustes.diaAdiantamento).toBe(15)
    expect(importarBackupPontoAntigo(null)).toBeNull()
    expect(importarBackupPontoAntigo({})).toBeNull()
    expect(importarBackupPontoAntigo({ settings: 'x' })).toBeNull()
  })
})
