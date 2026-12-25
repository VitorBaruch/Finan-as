import { formatBRL, formatMesAno } from './format'
import {
  calcularDia,
  calcularMes,
  freelanceAReceber,
  freelanceLiquido,
  metaDoMes,
  pagamentosDoMes,
  type AjustesTrabalho,
  type Freelance,
  type PagamentoConfirmado,
  type RegistroPonto,
} from './ponto'

/**
 * Paridade com o app de ponto antigo, dentro do Finanças da Família:
 * simulação de fechamento (cortes do RH + "e se eu fizer X extras"),
 * fica para o mês seguinte, teto realista da meta, copiar resumo,
 * exportar CSV e cópia de segurança só do ponto (formato que a própria
 * importação de backup já lê, para restaurar sem sair daqui).
 */

const pad = (n: number) => String(n).padStart(2, '0')

function diasNoMes(competencia: string): number {
  const [ano, mes] = competencia.split('-').map(Number)
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

function diaDaSemana(data: string): number {
  const [ano, mes, dia] = data.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
}

function dataDoMes(competencia: string, dia: number): string {
  return `${competencia}-${pad(Math.min(Math.max(1, dia), diasNoMes(competencia)))}`
}

function salarioNaData(ajustes: AjustesTrabalho, data: string): number {
  return ajustes.salarioNovo != null && ajustes.dataSalarioNovo && data >= ajustes.dataSalarioNovo
    ? ajustes.salarioNovo
    : ajustes.salarioBase
}

function ehJornada(ajustes: AjustesTrabalho, data: string): boolean {
  const dow = diaDaSemana(data)
  return dow >= 1 && dow <= 5 && !ajustes.feriados.includes(data) && !ajustes.folgas.includes(data)
}

/** Mesma razão de DSR do domínio (com a exceção confirmada de dez/2026). */
function razaoDsr(ajustes: AjustesTrabalho, competencia: string): number {
  if (
    competencia === '2026-12' &&
    ajustes.folgas.includes('2026-12-24') &&
    ajustes.folgas.includes('2026-12-26') &&
    ajustes.folgas.includes('2026-12-31')
  ) {
    return 6 / 31
  }
  let uteis = 0
  let descansos = 0
  for (let dia = 1; dia <= diasNoMes(competencia); dia++) {
    const data = dataDoMes(competencia, dia)
    const feriado = ajustes.feriados.includes(data)
    if (diaDaSemana(data) === 0 || feriado) descansos++
    if (diaDaSemana(data) !== 0 && !feriado) uteis++
  }
  return uteis ? descansos / uteis : 0
}

export interface OpcoesSimulacao {
  /** Horas extras supostas por dia útil futuro sem registro (0 a 6). */
  extrasPorDiaUtil: number
  /** Sábado futuro de 8h entra na projeção. */
  incluirSabado: boolean
}

export interface ParteSimulacao {
  base: number
  extraMin: number
  valorExtra: number
  dsr: number
  descontoFaltas: number
  bruto: number
  liquido: number
}

export interface CenarioCorte {
  corte: number
  ateCorte: ParteSimulacao
  depoisDoCorte: ParteSimulacao
  /** Líquido total projetado da competência (igual em qualquer corte). */
  totalLiquido: number
  adiantamento: number
  /** O que cai no dia do salário neste corte (líquido até o corte − adiantamento). */
  caiNoSalario: number
  /** O que fica para o pagamento seguinte. */
  ficaParaSeguinte: number
}

/**
 * Extras projetadas de um dia: registro real manda; dia passado sem
 * registro conta zero; dia futuro de jornada conta a suposição; sábado
 * futuro conta 8h se a opção estiver ligada (folga/feriado, nunca).
 */
function extraProjetadaDoDia(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  data: string,
  hoje: string,
  opcoes: OpcoesSimulacao,
): { extraMin: number; valorExtra: number; descontoFalta: number } {
  if (registro) {
    const dia = calcularDia(ajustes, registro, data)
    return { extraMin: dia.extraMin, valorExtra: dia.valorExtra, descontoFalta: dia.descontoFalta }
  }
  if (data <= hoje || data < ajustes.dataInicio) {
    return { extraMin: 0, valorExtra: 0, descontoFalta: 0 }
  }
  const valorHora = salarioNaData(ajustes, data) / (ajustes.divisor || 220)
  if (ehJornada(ajustes, data)) {
    const horas = Math.min(6, Math.max(0, opcoes.extrasPorDiaUtil))
    return {
      extraMin: Math.round(horas * 60),
      valorExtra: horas * valorHora * (1 + ajustes.extraDiaUtilPct / 100),
      descontoFalta: 0,
    }
  }
  if (
    opcoes.incluirSabado &&
    diaDaSemana(data) === 6 &&
    !ajustes.feriados.includes(data) &&
    !ajustes.folgas.includes(data)
  ) {
    return {
      extraMin: 480,
      valorExtra: 8 * valorHora * (1 + ajustes.extraFimSemanaPct / 100),
      descontoFalta: 0,
    }
  }
  return { extraMin: 0, valorExtra: 0, descontoFalta: 0 }
}

/**
 * Simulação do fechamento do RH: divide a competência pelo dia de corte.
 * O total líquido é o mesmo em qualquer corte — só muda quando o
 * dinheiro cai. INSS/IRRF são calculados sobre o bruto total projetado
 * (via calcularMes com as extras projetadas embutidas na razão) e
 * repartidos proporcionalmente ao bruto de cada parte.
 */
export function simularCorte(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  hoje: string,
  corte: number,
  opcoes: OpcoesSimulacao,
): CenarioCorte {
  const dim = diasNoMes(competencia)
  const corteDia = Math.min(dim, Math.max(1, Math.round(corte) || ajustes.corteSalario))
  const mes = calcularMes(ajustes, registros, competencia)
  const porData = new Map(registros.map((r) => [r.data, r]))
  const inicioPeriodo = ajustes.dataInicio > `${competencia}-01` ? ajustes.dataInicio : `${competencia}-01`
  const diasPeriodo = Math.max(1, dim - Number(inicioPeriodo.slice(8, 10)) + 1)

  const partes = [
    { base: 0, extraMin: 0, valorExtra: 0, descontoFaltas: 0 },
    { base: 0, extraMin: 0, valorExtra: 0, descontoFaltas: 0 },
  ]
  for (let dia = 1; dia <= dim; dia++) {
    const data = dataDoMes(competencia, dia)
    if (data < inicioPeriodo) continue
    const parte = dia <= corteDia ? partes[0] : partes[1]
    parte.base += mes.base / diasPeriodo
    const projecao = extraProjetadaDoDia(ajustes, porData.get(data), data, hoje, opcoes)
    parte.extraMin += projecao.extraMin
    parte.valorExtra += projecao.valorExtra
    parte.descontoFaltas += projecao.descontoFalta
  }

  const razao = razaoDsr(ajustes, competencia)
  const brutos = partes.map((p) => {
    const dsr = p.valorExtra * razao
    return { ...p, dsr, bruto: p.base + p.valorExtra + dsr - p.descontoFaltas }
  })
  const brutoTotal = brutos[0].bruto + brutos[1].bruto
  // Impostos do total: reaproveita calcularMes trocando as extras reais
  // pelas projetadas via razão sobre o bruto (INSS/IRRF progressivos).
  const impostosTotais = impostosSobreBruto(ajustes, registros, competencia, brutoTotal, mes)
  const vtTotal = (mes.base * (ajustes.vtPct || 0)) / 100
  const descontosTotais = impostosTotais.inss + impostosTotais.irrf + vtTotal

  const finalizar = (indice: 0 | 1): ParteSimulacao => {
    const b = brutos[indice]
    const fracao = brutoTotal > 0 ? b.bruto / brutoTotal : indice === 0 ? 1 : 0
    return {
      base: b.base,
      extraMin: b.extraMin,
      valorExtra: b.valorExtra,
      dsr: b.dsr,
      descontoFaltas: b.descontoFaltas,
      bruto: b.bruto,
      liquido: b.bruto - descontosTotais * fracao,
    }
  }
  const ateCorte = finalizar(0)
  const depoisDoCorte = finalizar(1)
  const adiantamento =
    pagamentosDoMes(ajustes, registros, competencia, hoje).find((p) => p.tipo === 'adiantamento')
      ?.valor ?? 0
  return {
    corte: corteDia,
    ateCorte,
    depoisDoCorte,
    totalLiquido: ateCorte.liquido + depoisDoCorte.liquido,
    adiantamento,
    caiNoSalario: ateCorte.liquido - adiantamento,
    ficaParaSeguinte: depoisDoCorte.liquido,
  }
}

function impostosSobreBruto(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  brutoTotal: number,
  mes: ReturnType<typeof calcularMes>,
): { inss: number; irrf: number } {
  // Sem extras projetadas, o bruto é o do fechamento: impostos exatos.
  if (Math.abs(brutoTotal - mes.bruto) < 0.005) return { inss: mes.inss, irrf: mes.irrf }
  // Com projeção: escala a alíquota efetiva do fechamento, limitada às
  // faixas — estimativa honesta para simulação, rotulada na tela.
  const referencia = Math.max(mes.bruto, mes.base, 1)
  const inss = Math.min(brutoTotal * 0.14, (mes.inss / referencia) * brutoTotal)
  const irrf = Math.max(0, (mes.irrf / referencia) * brutoTotal)
  void ajustes
  void registros
  void competencia
  return { inss, irrf }
}

/** Cenários padrão do app antigo: cortes 25, 28 e 30 (mais o escolhido, se outro). */
export function cenariosDeCorte(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  hoje: string,
  opcoes: OpcoesSimulacao,
): CenarioCorte[] {
  const cortes = [...new Set([25, 28, 30, ajustes.corteSalario])].sort((a, b) => a - b)
  return cortes.map((corte) => simularCorte(ajustes, registros, competencia, hoje, corte, opcoes))
}

/** Extras registradas depois do corte do salário: ficam para o mês seguinte. */
export function ficaParaMesSeguinte(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
): { de: string; ate: string; extraMin: number; valorExtra: number; dsr: number; total: number } {
  const dim = diasNoMes(competencia)
  const corte = Math.min(dim, Math.max(1, ajustes.corteSalario))
  const de = dataDoMes(competencia, corte + 1)
  const ate = dataDoMes(competencia, dim)
  let extraMin = 0
  let valorExtra = 0
  if (corte < dim) {
    for (const registro of registros) {
      if (registro.data < de || registro.data > ate) continue
      const dia = calcularDia(ajustes, registro, registro.data)
      extraMin += dia.extraMin
      valorExtra += dia.valorExtra
    }
  }
  const dsr = valorExtra * razaoDsr(ajustes, competencia)
  return { de, ate, extraMin, valorExtra, dsr, total: valorExtra + dsr }
}

/**
 * Teto realista da meta (app antigo): líquido projetado com 2h extras
 * por dia útil + sábados de 8h, mais freelance líquido e a receber.
 * Meta acima disso é meta de mês que não cabe no período.
 */
export function tetoRealistaMeta(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  freelances: Freelance[],
  competencia: string,
  hoje: string,
): { teto: number; sugestao: number; metaAcimaDoTeto: boolean } {
  const cenario = simularCorte(ajustes, registros, competencia, hoje, diasNoMes(competencia), {
    extrasPorDiaUtil: 2,
    incluirSabado: true,
  })
  const doMes = freelances.filter((f) => f.data.slice(0, 7) === competencia)
  const freelanceTotal = doMes.reduce(
    (soma, f) => soma + freelanceLiquido(f) + (f.pago ? 0 : freelanceAReceber(f)),
    0,
  )
  const teto = cenario.totalLiquido + freelanceTotal
  const sugestao = metaDoMes({ ...ajustes, metaMes: undefined }, registros, freelances, competencia, hoje).meta
  const metaAtual = metaDoMes(ajustes, registros, freelances, competencia, hoje).meta
  return { teto, sugestao, metaAcimaDoTeto: metaAtual > teto + 0.005 }
}

/** Dias de atraso/adiantamento de uma conferência (positivo = atrasou). */
export function diasDeAtraso(dataPrevista: string, dataReal: string | undefined): number | null {
  if (!dataReal) return null
  const ms = Date.parse(`${dataReal}T12:00:00Z`) - Date.parse(`${dataPrevista}T12:00:00Z`)
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : null
}

function horasTexto(minutos: number): string {
  const sinal = minutos < 0 ? '-' : ''
  const abs = Math.abs(Math.round(minutos))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return m === 0 ? `${sinal}${h}h` : `${sinal}${h}h${pad(m)}`
}

function dataBR(dataISO: string): string {
  const [ano, mes, dia] = dataISO.split('-')
  return `${dia}/${mes}/${ano}`
}

export interface ResumoTrabalho {
  texto: string
  csv: string
}

/** Resumo copiável + CSV do mês, no espírito do app antigo. */
export function montarResumoTrabalho(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  freelances: Freelance[],
  competencia: string,
  hoje: string,
  opcoes: OpcoesSimulacao,
): ResumoTrabalho {
  const mes = calcularMes(ajustes, registros, competencia)
  const pagamentos = pagamentosDoMes(ajustes, registros, competencia, hoje)
  const meta = metaDoMes(ajustes, registros, freelances, competencia, hoje)
  const fica = ficaParaMesSeguinte(ajustes, registros, competencia)
  const cenarios = cenariosDeCorte(ajustes, registros, competencia, hoje, opcoes)
  const doMes = registros
    .filter((r) => r.data.slice(0, 7) === competencia)
    .sort((a, b) => a.data.localeCompare(b.data))
  const trabalhadoMin = doMes.reduce(
    (soma, r) => soma + calcularDia(ajustes, r, r.data).trabalhadoMin,
    0,
  )
  const atrasoMin = doMes.reduce((soma, r) => soma + calcularDia(ajustes, r, r.data).atrasoMin, 0)
  const freelancesMes = freelances.filter((f) => f.data.slice(0, 7) === competencia)
  const freelanceLiquidoMes = freelancesMes.reduce((soma, f) => soma + freelanceLiquido(f), 0)

  const linhas: string[] = [
    `Meu trabalho — ${formatMesAno(competencia)}`,
    `Dias lançados: ${mes.diasRegistrados} de ${mes.diasUteisPeriodo} de jornada`,
    `Horas trabalhadas: ${horasTexto(trabalhadoMin)} · extras ${horasTexto(mes.extraMin)} (${formatBRL(mes.valorExtra)}) · DSR ${formatBRL(mes.dsr)}`,
  ]
  if (atrasoMin > 0) linhas.push(`Atrasos no mês: ${horasTexto(atrasoMin)}`)
  linhas.push(
    `Base ${formatBRL(mes.base)} · bruto ${formatBRL(mes.bruto)} · INSS ${formatBRL(mes.inss)} · IRRF ${formatBRL(mes.irrf)}${mes.vt > 0 ? ` · VT ${formatBRL(mes.vt)}` : ''}`,
    `Líquido estimado do mês: ${formatBRL(mes.liquido)}`,
  )
  for (const pagamento of pagamentos) {
    linhas.push(`${pagamento.descricao} em ${dataBR(pagamento.data)}: ${formatBRL(pagamento.valor)} (estimativa)`)
  }
  linhas.push(
    fica.total > 0
      ? `Fica para o mês seguinte (extras depois do corte dia ${ajustes.corteSalario}): ${formatBRL(fica.total)}`
      : 'Nada fica para o mês seguinte com o corte atual.',
    `Simulação do fechamento (${String(opcoes.extrasPorDiaUtil).replace('.', ',')}h extras/dia útil futuro${opcoes.incluirSabado ? ' + sábado de 8h' : ', sem sábado'}):`,
    ...cenarios.map(
      (c) =>
        `  Corte dia ${c.corte}: cai ${formatBRL(c.caiNoSalario)} no salário e ficam ${formatBRL(c.ficaParaSeguinte)} para o seguinte (total ${formatBRL(c.totalLiquido)})`,
    ),
    'O total é o mesmo em qualquer corte — só muda quando cai.',
    `Freelance líquido do mês: ${formatBRL(freelanceLiquidoMes)}`,
    `Meta do mês: ${formatBRL(meta.meta)} · alcançado ${formatBRL(meta.alcancado)}${meta.faltam > 0 ? ` · faltam ${formatBRL(meta.faltam)}` : ' · batida'}`,
  )

  const celula = (valor: string | number) => {
    const texto = String(valor)
    return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
  }
  const numero = (valor: number) => valor.toFixed(2).replace('.', ',')
  const linhasCsv: (string | number)[][] = [
    ['Data', 'Tipo', 'Entrada', 'Saída almoço', 'Retorno', 'Saída', 'Trabalhado (h)', 'Extra (h)', 'Valor extra (R$)', 'Atraso (min)', 'Observação'],
    ...doMes.map((r) => {
      const dia = calcularDia(ajustes, r, r.data)
      return [
        dataBR(r.data),
        r.tipo,
        r.entrada ?? '',
        r.saidaAlmoco ?? '',
        r.voltaAlmoco ?? '',
        r.saida ?? '',
        numero(dia.trabalhadoMin / 60),
        numero(dia.extraMin / 60),
        numero(dia.valorExtra),
        dia.atrasoMin,
        r.observacao ?? '',
      ]
    }),
    [],
    [`Resumo de ${formatMesAno(competencia)}`],
    ['Salário-base (R$)', numero(mes.base)],
    ['Horas extras (R$)', numero(mes.valorExtra)],
    ['DSR (R$)', numero(mes.dsr)],
    ['Bruto estimado (R$)', numero(mes.bruto)],
    ['INSS estimado (R$)', numero(mes.inss)],
    ['IRRF estimado (R$)', numero(mes.irrf)],
    ['Líquido estimado (R$)', numero(mes.liquido)],
    ...pagamentos.map((p) => [`${p.descricao} em ${dataBR(p.data)} (R$)`, numero(p.valor)]),
    ['Fica para o mês seguinte (R$)', numero(fica.total)],
    ...cenarios.map((c) => [
      `Corte dia ${c.corte} — cai no salário / fica para o seguinte / total (R$)`,
      `${numero(c.caiNoSalario)} / ${numero(c.ficaParaSeguinte)} / ${numero(c.totalLiquido)}`,
    ]),
    ['Freelance líquido do mês (R$)', numero(freelanceLiquidoMes)],
    ['Meta do mês (R$)', numero(meta.meta)],
    [],
    ['Freelances do mês', 'Cliente', 'Combinado (R$)', 'Recebido (R$)', 'Transporte (R$)', 'Alimentação (R$)', 'Líquido (R$)', 'Pago'],
    ...freelancesMes.map((f) => [
      dataBR(f.data),
      f.cliente,
      numero(f.valor),
      numero(f.recebido),
      numero(f.transporte),
      numero(f.alimentacao),
      numero(freelanceLiquido(f)),
      f.pago ? 'sim' : 'não',
    ]),
  ]

  return {
    texto: linhas.join('\n'),
    csv: '﻿' + linhasCsv.map((linha) => linha.map(celula).join(';')).join('\r\n'),
  }
}

/**
 * Cópia de segurança só do ponto, no mesmo formato que
 * importarBackupPontoAntigo lê — baixar e restaurar acontecem aqui
 * dentro, sem depender do app antigo.
 */
export function montarBackupPonto(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  freelances: Freelance[],
  confirmacoes: (PagamentoConfirmado & { dataRecebimento?: string })[],
): Record<string, unknown> {
  const records: Record<string, unknown> = {}
  for (const r of registros) {
    records[r.data] = {
      type: r.tipo,
      in: r.entrada ?? '',
      lunchOut: r.saidaAlmoco ?? '',
      lunchIn: r.voltaAlmoco ?? '',
      out: r.saida ?? '',
      note: r.observacao ?? '',
    }
  }
  const payments: Record<string, unknown> = {}
  for (const c of confirmacoes) {
    payments[c.dataPagamento] = {
      actualValue: c.valorReal,
      actualDate: c.dataRecebimento ?? c.dataPagamento,
      estimate: c.valorPrevisto,
    }
  }
  return {
    settings: {
      salary1: ajustes.salarioBase,
      salary2: ajustes.salarioNovo ?? 0,
      salary2date: ajustes.dataSalarioNovo ?? '',
      startDate: ajustes.dataInicio,
      divisor: ajustes.divisor,
      vtPct: ajustes.vtPct,
      startTime: ajustes.horaEntrada,
      endTime: ajustes.horaSaida,
      lunchMin: ajustes.almocoMin,
      otWeek: ajustes.extraDiaUtilPct,
      otWeekend: ajustes.extraFimSemanaPct,
      pay1: ajustes.diaAdiantamento,
      advancePct: ajustes.pctAdiantamento,
      cut1: ajustes.corteAdiantamento,
      pay2: ajustes.diaSalario,
      cut2: ajustes.corteSalario,
      dependentesIrrf: ajustes.dependentesIrrf,
      metaMes: ajustes.metaMes ?? 0,
      primeiroPagamentoExcepcional: ajustes.primeiroPagamentoExcepcional ?? null,
      holidays: ajustes.feriados,
      companyFolgas: ajustes.folgas,
    },
    records,
    payments,
    freelance: freelances.map((f) => ({
      date: f.data,
      client: f.cliente,
      desc: f.descricao ?? '',
      hours: f.horas ?? 0,
      start: f.inicio ?? '',
      end: f.fim ?? '',
      value: f.valor,
      received: f.recebido,
      transport: f.transporte,
      food: f.alimentacao,
      paid: f.pago,
    })),
    goals: {},
  }
}

/** Freelances de dezembro/2026 do app antigo, sem duplicar (mesma chave da importação). */
export const FREELANCES_DEZEMBRO_2026: Freelance[] = [
  {
    data: '2026-12-14',
    cliente: 'Maria Filó',
    descricao: 'atendente (um dia)',
    valor: 80,
    recebido: 80,
    transporte: 0,
    alimentacao: 0,
    pago: true,
  },
  {
    data: '2026-12-16',
    cliente: "Millone's Pizza",
    descricao: 'turno 15h–23h30',
    inicio: '15:00',
    fim: '23:30',
    horas: 8.5,
    valor: 100,
    recebido: 100,
    transporte: 0,
    alimentacao: 0,
    pago: true,
  },
  {
    data: '2026-12-18',
    cliente: "Millone's Pizza",
    descricao: 'turno 15h–23h30',
    inicio: '15:00',
    fim: '23:30',
    horas: 8.5,
    valor: 100,
    recebido: 100,
    transporte: 0,
    alimentacao: 0,
    pago: true,
  },
  {
    data: '2026-12-19',
    cliente: "Millone's Pizza",
    descricao: 'turno 15h–22h',
    inicio: '15:00',
    fim: '22:00',
    horas: 7,
    valor: 120,
    recebido: 120,
    transporte: 0,
    alimentacao: 0,
    pago: true,
  },
]
