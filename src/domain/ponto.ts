import { CONFIGURACAO_IMPOSTOS_PADRAO, calcularSalarioLiquido } from './clt'
import { arredondarCentavos } from './dinheiro'

/**
 * Controle de ponto / folha estimada (LTA), portado do app independente
 * (controle-de-ponto-independente.html: expectedMinutes, workedMinutes,
 * dayCalc, dsrInfo, monthCalc, paymentsCalc, freelance/meta).
 *
 * Convenções:
 * - Datas são strings 'AAAA-MM-DD' e competências 'AAAA-MM'; comparações
 *   lexicográficas valem para esse formato.
 * - `competencia` é o mês a que o pagamento se refere, não o mês em que
 *   cai: pagamentosDoMes('2026-12') devolve o excepcional de 08/01/2027.
 * - Valores monetários saem em precisão cheia (sem arredondar centavos);
 *   quem exibe arredonda. Exceção: INSS/IRRF, que em folha são rubricas em
 *   centavos — arredondados aqui para o líquido fechar com o holerite.
 * - INSS/IRRF usam calcularSalarioLiquido com CONFIGURACAO_IMPOSTOS_PADRAO
 *   de domain/clt.ts (tabelas e redutor de lá; aqui não há tabela própria).
 */

export interface AjustesTrabalho {
  id?: number
  salarioBase: number
  salarioNovo?: number
  dataSalarioNovo?: string
  dataInicio: string
  divisor: number
  horaEntrada: string
  horaSaida: string
  almocoMin: number
  extraDiaUtilPct: number
  extraFimSemanaPct: number
  diaAdiantamento: number
  pctAdiantamento: number
  diaSalario: number
  corteAdiantamento: number
  corteSalario: number
  vtPct: number
  dependentesIrrf: number
  feriados: string[]
  folgas: string[]
  primeiroPagamentoExcepcional?: { data: string; competencia: string } | null
  metaMes?: number
}

export type TipoDiaPonto = 'trabalho' | 'folga' | 'feriado' | 'falta' | 'atestado'

export interface RegistroPonto {
  id?: number
  /** Empresa dona do dia. Ausente = registro antigo, conta como da empresa atual. */
  empresaId?: number
  data: string
  tipo: TipoDiaPonto
  entrada?: string
  saidaAlmoco?: string
  voltaAlmoco?: string
  saida?: string
  observacao?: string
}

export interface Freelance {
  id?: number
  data: string
  cliente: string
  descricao?: string
  horas?: number
  inicio?: string
  fim?: string
  valor: number
  recebido: number
  transporte: number
  alimentacao: number
  pago: boolean
}

export interface PagamentoConfirmado {
  id?: number
  /** Empresa que pagou. Ausente = confirmação antiga, conta como da empresa atual. */
  empresaId?: number
  dataPagamento: string
  competencia: string
  tipo: 'adiantamento' | 'salario' | 'excepcional'
  valorPrevisto: number
  valorReal: number
  /** Data em que caiu de verdade (dataPagamento é a prevista). */
  dataRecebimento?: string
}

/** Configuração inicial do Vitor na LTA (seg–sex 8h–17h, almoço 60min).
 * Adiantamento dia 30 (40%) e salário dia 15 — correção dele em
 * 26/12/2026 (antes estava invertido). São só valores iniciais:
 * editáveis em Meu trabalho → ajustes. Como o dia do salário (15) é
 * menor que o do adiantamento (30), o salário de uma competência cai
 * no dia 15 do mês SEGUINTE, já descontando o adiantamento do dia 30
 * da competência (ex.: adiantamento de janeiro em 30/01, salário de
 * janeiro em 15/02) — ver pagamentosDoMes. */
export const AJUSTES_TRABALHO_PADRAO: Omit<AjustesTrabalho, 'id'> = {
  salarioBase: 2260.33,
  salarioNovo: 3260,
  dataSalarioNovo: '2027-03-21',
  dataInicio: '2026-12-21',
  divisor: 220,
  horaEntrada: '08:00',
  horaSaida: '17:00',
  almocoMin: 60,
  extraDiaUtilPct: 50,
  extraFimSemanaPct: 100,
  diaAdiantamento: 30,
  pctAdiantamento: 40,
  diaSalario: 15,
  corteAdiantamento: 15,
  corteSalario: 25,
  vtPct: 0,
  dependentesIrrf: 0,
  feriados: [
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21',
    '2026-05-01', '2026-06-04', '2026-09-07', '2026-10-12', '2026-11-02',
    '2026-11-15', '2026-11-20', '2026-12-25',
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21',
    '2027-05-01', '2027-05-27', '2027-09-07', '2027-10-12', '2027-11-02',
    '2027-11-15', '2027-11-20', '2027-12-25',
  ],
  folgas: ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-31', '2027-01-01'],
  // Autorizado pela diretoria: dezembro proporcional inteiro em 08/01/2027
  // (5º dia útil); nada em 30/12/2026 nem adiantamento em dezembro.
  primeiroPagamentoExcepcional: { data: '2027-01-08', competencia: '2026-12' },
}

/**
 * Empresa onde a pessoa trabalha/trabalhou (histórico em Meu trabalho).
 * Cada empresa guarda os próprios parâmetros de pagamento/jornada
 * (`ajustes`), então trocar de emprego não mistura cálculo: ponto,
 * fechamento, extras e holerite de uma não entram nos da outra.
 * Só a empresa `atual` alimenta a receita prevista (livre por dia,
 * vencimentos, fôlego) — os ajustes globais da tabela ajustesTrabalho
 * são o espelho dela, mantido pela UI ao trocar/editar.
 */
export interface EmpresaTrabalho {
  id?: number
  nome: string
  cargo?: string
  inicio?: string // AAAA-MM-DD
  fim?: string // AAAA-MM-DD; vazio = ainda trabalha lá
  atual: boolean
  ajustes: Omit<AjustesTrabalho, 'id'>
}

export function empresaAtualDe(empresas: EmpresaTrabalho[]): EmpresaTrabalho | undefined {
  return empresas.find((e) => e.atual) ?? empresas[0]
}

/**
 * Registros de uma empresa ('todas' = tudo). Registro antigo sem
 * empresaId conta como da empresa atual, para o histórico anterior a
 * este recurso não sumir nem duplicar.
 */
export function registrosDaEmpresa<T extends { empresaId?: number }>(
  registros: T[],
  empresaId: number | 'todas',
  empresaAtualId: number | undefined,
): T[] {
  if (empresaId === 'todas') return registros
  return registros.filter((r) => (r.empresaId ?? empresaAtualId) === empresaId)
}

/** Marca uma empresa como atual (as outras deixam de ser), sem apagar nenhuma. */
export function marcarEmpresaAtual(empresas: EmpresaTrabalho[], id: number): EmpresaTrabalho[] {
  return empresas.map((e) => ({ ...e, atual: e.id === id }))
}

export interface CalculoDia {
  data: string
  tipo: TipoDiaPonto
  trabalhadoMin: number
  esperadoMin: number
  extraMin: number
  faltandoMin: number
  atrasoMin: number
  percentualExtra: number
  valorHora: number
  /** Extras + adicional noturno (o DSR incide sobre o total). */
  valorExtra: number
  minutosNoturnos: number
  /** Adicional noturno (20% + hora reduzida de 52min30) já incluído em valorExtra. */
  valorAdicionalNoturno: number
  descontoFalta: number
  /** Desconto por atraso/saída antecipada além da tolerância de 10min/dia. */
  descontoAtraso: number
}

export interface CalculoMes {
  competencia: string
  base: number
  extraMin: number
  valorExtra: number
  dsr: number
  descontoFaltas: number
  bruto: number
  inss: number
  irrf: number
  vt: number
  liquido: number
  diasRegistrados: number
  diasUteisPeriodo: number
}

export interface PagamentoPrevisto {
  data: string
  competencia: string
  tipo: 'adiantamento' | 'salario' | 'excepcional'
  descricao: string
  valor: number
  estimativa: boolean
  detalhe: {
    base: number
    valorExtra: number
    dsr: number
    inss: number
    irrf: number
    vt: number
    descontoFaltas: number
    adiantamentoDescontado: number
    periodoInicio: string
    periodoFim: string
    premissa: string
  }
}

/* ---------- datas ---------- */

const pad = (n: number) => (n < 10 ? '0' : '') + n

function diasNoMes(competencia: string): number {
  const [ano, mes] = competencia.split('-').map(Number)
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

function diaDaSemana(data: string): number {
  const [ano, mes, dia] = data.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
}

function somarDias(data: string, n: number): string {
  const [ano, mes, dia] = data.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1, dia + n))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

function somarMeses(competencia: string, n: number): string {
  const [ano, mes] = competencia.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1 + n, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

function dataDoMes(competencia: string, dia: number): string {
  return `${competencia}-${pad(Math.min(Math.max(1, dia), diasNoMes(competencia)))}`
}

function fimDoMes(competencia: string): string {
  return dataDoMes(competencia, diasNoMes(competencia))
}

function horaParaMin(hora?: string): number | null {
  if (!hora) return null
  const partes = hora.split(':')
  if (partes.length < 2) return null
  const h = Number(partes[0])
  const m = Number(partes[1])
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 24 || m < 0 || m > 59) return null
  if (h === 24 && m !== 0) return null
  return h * 60 + m
}

function numeroPositivo(valor: number | undefined, padrao: number): number {
  return valor != null && Number.isFinite(valor) && valor > 0 ? valor : padrao
}

/* ---------- salário e jornada ---------- */

/** Salário vigente numa data (troca para salarioNovo a partir de dataSalarioNovo). */
function salarioNaData(ajustes: AjustesTrabalho, data: string): number {
  const bruto =
    ajustes.salarioNovo != null && ajustes.dataSalarioNovo && data >= ajustes.dataSalarioNovo
      ? ajustes.salarioNovo
      : ajustes.salarioBase
  return Number.isFinite(bruto) ? Math.max(0, bruto) : 0
}

function ehDiaDeJornada(ajustes: AjustesTrabalho, data: string): boolean {
  const dow = diaDaSemana(data)
  return dow >= 1 && dow <= 5 && !ajustes.feriados.includes(data) && !ajustes.folgas.includes(data)
}

function jornadaMin(ajustes: AjustesTrabalho): number {
  const entrada = horaParaMin(ajustes.horaEntrada)
  const saida = horaParaMin(ajustes.horaSaida)
  if (entrada == null || saida == null) return 480
  const bruto = saida > entrada ? saida - entrada : saida + 1440 - entrada // turno que vira a noite
  return Math.max(0, bruto - Math.max(0, ajustes.almocoMin || 0))
}

/**
 * Intervalos trabalhados [início, fim) em minutos desde a meia-noite do dia
 * (fim pode passar de 1440 em turno que vira a noite). Batida faltando é
 * reconstruída pelo almoço padrão sem contar o mesmo trecho duas vezes:
 * sem saída de almoço, o almoço é o trecho anterior à volta; sem volta, o
 * trecho depois da saída de almoço; sem as duas, o almoço cai no meio.
 * `agora` só fecha batida aberta se for do mesmo dia de `data`.
 */
function intervalosTrabalhados(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  data: string,
  agora?: Date,
): [number, number][] {
  if (!registro) return []
  const almoco = Math.max(0, ajustes.almocoMin || 0)
  let agoraMin: number | null = null
  if (agora) {
    const hojeLocal = `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`
    if (hojeLocal === data) agoraMin = agora.getHours() * 60 + agora.getMinutes()
  }
  const entrada = horaParaMin(registro.entrada)
  const saidaAlmoco = horaParaMin(registro.saidaAlmoco)
  const voltaAlmoco = horaParaMin(registro.voltaAlmoco)
  const saida = horaParaMin(registro.saida)
  // Cada batida seguinte é empurrada pro dia seguinte se ficou "antes" da anterior.
  const depoisDe = (min: number | null, anterior: number): number | null =>
    min == null ? null : min < anterior ? min + 1440 : min

  const intervalos: [number, number][] = []
  const empurrar = (a: number | null, b: number | null) => {
    if (a != null && b != null && b > a) intervalos.push([a, b])
  }

  if (entrada != null) {
    const sa = depoisDe(saidaAlmoco, entrada)
    const va = depoisDe(voltaAlmoco, sa ?? entrada)
    const s = depoisDe(saida, va ?? sa ?? entrada)
    const agoraAjustado = depoisDe(agoraMin, entrada)
    if (sa != null && va != null) {
      empurrar(entrada, sa)
      empurrar(va, s ?? agoraAjustado)
    } else if (sa != null && s != null) {
      empurrar(entrada, sa)
      empurrar(sa + almoco, s)
    } else if (va != null && s != null) {
      empurrar(entrada, va - almoco)
      empurrar(va, s)
    } else if (s != null) {
      const meio = (entrada + s) / 2
      empurrar(entrada, meio - almoco / 2)
      empurrar(meio + almoco / 2, s)
    } else if (sa != null) {
      empurrar(entrada, sa)
      if (agoraAjustado != null) empurrar(sa + almoco, agoraAjustado)
    } else if (agoraAjustado != null) {
      empurrar(entrada, agoraAjustado)
    }
  } else if (voltaAlmoco != null) {
    empurrar(voltaAlmoco, depoisDe(saida, voltaAlmoco) ?? depoisDe(agoraMin, voltaAlmoco))
  }
  return intervalos
}

/** Minutos de um intervalo dentro da janela noturna legal (22h–5h). */
function minutosNoturnosDoIntervalo([a, b]: [number, number]): number {
  let total = 0
  for (const [ini, fim] of [
    [0, 300],
    [1320, 1740],
    [2760, 3180],
  ] as const) {
    total += Math.max(0, Math.min(b, fim) - Math.max(a, ini))
  }
  return total
}

export function calcularDia(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  data: string,
  agora?: Date,
): CalculoDia {
  const tipo: TipoDiaPonto =
    registro?.tipo ??
    (ajustes.folgas.includes(data) ? 'folga' : ajustes.feriados.includes(data) ? 'feriado' : 'trabalho')
  const intervalos = intervalosTrabalhados(ajustes, registro, data, agora)
  const trabalhadoMin = intervalos.reduce((a, [ini, fim]) => a + (fim - ini), 0)
  const minutosNoturnos = intervalos.reduce((a, iv) => a + minutosNoturnosDoIntervalo(iv), 0)
  const esperadoMin = tipo === 'trabalho' && ehDiaDeJornada(ajustes, data) ? jornadaMin(ajustes) : 0
  const extraMin = Math.max(0, trabalhadoMin - esperadoMin)
  // Só cobra "faltando" com saída batida (dia ainda aberto não deve nada).
  const faltandoMin = registro?.saida ? Math.max(0, esperadoMin - trabalhadoMin) : 0
  const entradaMin = horaParaMin(registro?.entrada)
  const entradaPrevistaMin = horaParaMin(ajustes.horaEntrada)
  const atrasoMin =
    esperadoMin > 0 && entradaMin != null && entradaPrevistaMin != null
      ? Math.max(0, entradaMin - entradaPrevistaMin)
      : 0
  const dow = diaDaSemana(data)
  const percentualExtra = Math.max(
    0,
    dow === 0 || dow === 6 || ajustes.feriados.includes(data) || ajustes.folgas.includes(data)
      ? ajustes.extraFimSemanaPct || 0
      : ajustes.extraDiaUtilPct || 0,
  )
  const valorHora = salarioNaData(ajustes, data) / numeroPositivo(ajustes.divisor, 220)
  // Adicional noturno: 20% sobre a hora reduzida de 52min30 (CLT art. 73).
  // Por minuto de relógio noturno devido é valorHora × 1,2 × 60/52,5; a base
  // (e a extra, no trecho extra) já paga valorHora (× 1+pct) por esse minuto,
  // então o adicional é a diferença: valorHora × (1,2×8/7 − 1) por hora, com
  // o percentual de extra incidindo sobre o trecho noturno que é extra
  // (os últimos extraMin minutos trabalhados).
  let restanteExtra = extraMin
  let noturnosExtras = 0
  for (let i = intervalos.length - 1; i >= 0 && restanteExtra > 0; i--) {
    const [ini, fim] = intervalos[i]
    const trecho: [number, number] = [Math.max(ini, fim - restanteExtra), fim]
    noturnosExtras += minutosNoturnosDoIntervalo(trecho)
    restanteExtra -= trecho[1] - trecho[0]
  }
  const fatorNoturno = 1.2 * (60 / 52.5) - 1
  const valorAdicionalNoturno =
    (valorHora / 60) *
    fatorNoturno *
    (minutosNoturnos - noturnosExtras + noturnosExtras * (1 + percentualExtra / 100))
  return {
    data,
    tipo,
    trabalhadoMin,
    esperadoMin,
    extraMin,
    faltandoMin,
    atrasoMin,
    percentualExtra,
    valorHora,
    valorExtra:
      (extraMin / 60) * valorHora * (1 + percentualExtra / 100) + valorAdicionalNoturno,
    minutosNoturnos,
    valorAdicionalNoturno,
    // Falta em dia de jornada desconta 1/30 do salário (sem perda de DSR, como
    // no app antigo). Falta marcada em folga/feriado/fim de semana não desconta:
    // não havia jornada a cumprir.
    descontoFalta:
      tipo === 'falta' && ehDiaDeJornada(ajustes, data) ? salarioNaData(ajustes, data) / 30 : 0,
    // Atraso/saída antecipada: tolerância de 10min/dia (CLT art. 58 §1º);
    // passando dela, desconta o tempo faltante inteiro ao valor-hora normal.
    descontoAtraso: faltandoMin > 10 ? (faltandoMin / 60) * valorHora : 0,
  }
}

/* ---------- DSR ---------- */

/**
 * Razão do DSR sobre as extras: extras ÷ dias seg–sáb sem feriado ×
 * domingos+feriados do mês do calendário. Exceção confirmada de
 * dezembro/2026 (folgas de fim de ano presentes): 6/31 — é o que fecha
 * o primeiro recebimento em R$ 946,07 com 2h extras nos 6 dias úteis.
 * Se as folgas forem editadas, volta a conta padrão do mês.
 */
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

/* ---------- mês ---------- */

/** Base proporcional: soma salário(dia)/dias do mês, só de dataInicio em diante. */
function baseDoMes(ajustes: AjustesTrabalho, competencia: string, ate?: string): number {
  const dim = diasNoMes(competencia)
  let total = 0
  for (let dia = 1; dia <= dim; dia++) {
    const data = dataDoMes(competencia, dia)
    if (data < ajustes.dataInicio) continue
    if (ate && data > ate) continue
    total += salarioNaData(ajustes, data) / dim
  }
  return total
}

function diasUteisPeriodo(ajustes: AjustesTrabalho, competencia: string): number {
  let total = 0
  for (let dia = 1; dia <= diasNoMes(competencia); dia++) {
    const data = dataDoMes(competencia, dia)
    if (data >= ajustes.dataInicio && ehDiaDeJornada(ajustes, data)) total++
  }
  return total
}

interface ExtrasPeriodo {
  extraMin: number
  valorExtra: number
  descontoFaltas: number
  dias: number
}

/** Extras/faltas dos registros entre duas datas (registros antes do início não contam). */
function extrasNoPeriodo(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  de: string,
  ate: string,
): ExtrasPeriodo {
  const resultado: ExtrasPeriodo = { extraMin: 0, valorExtra: 0, descontoFaltas: 0, dias: 0 }
  // Um registro por dia: duplicado na lista não paga a extra duas vezes (vale o último).
  const porData = new Map<string, RegistroPonto>()
  for (const registro of registros) porData.set(registro.data, registro)
  for (const registro of porData.values()) {
    if (registro.data < de || registro.data > ate || registro.data < ajustes.dataInicio) continue
    const dia = calcularDia(ajustes, registro, registro.data)
    resultado.extraMin += dia.extraMin
    resultado.valorExtra += dia.valorExtra
    resultado.descontoFaltas += dia.descontoFalta + dia.descontoAtraso
    resultado.dias++
  }
  return resultado
}

/** INSS/IRRF de um bruto qualquer, mesma conta do fechamento (cenários). */
export function impostosDoBruto(ajustes: AjustesTrabalho, bruto: number): { inss: number; irrf: number } {
  const resultado = calcularSalarioLiquido(
    Math.max(0, bruto),
    ajustes.dependentesIrrf || 0,
    CONFIGURACAO_IMPOSTOS_PADRAO,
  )
  return {
    inss: arredondarCentavos(resultado.inss),
    irrf: arredondarCentavos(resultado.irrf),
  }
}

export function calcularMes(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
): CalculoMes {
  const base = baseDoMes(ajustes, competencia)
  const periodo = extrasNoPeriodo(ajustes, registros, `${competencia}-01`, fimDoMes(competencia))
  const dsr = periodo.valorExtra * razaoDsr(ajustes, competencia)
  const bruto = base + periodo.valorExtra + dsr - periodo.descontoFaltas
  const { inss, irrf } = impostosDoBruto(ajustes, bruto)
  const vt = (base * Math.min(6, Math.max(0, ajustes.vtPct || 0))) / 100 // teto legal de 6%
  return {
    competencia,
    base,
    extraMin: periodo.extraMin,
    valorExtra: periodo.valorExtra,
    dsr,
    descontoFaltas: periodo.descontoFaltas,
    bruto,
    inss,
    irrf,
    vt,
    liquido: bruto - inss - irrf - vt,
    diasRegistrados: periodo.dias,
    diasUteisPeriodo: diasUteisPeriodo(ajustes, competencia),
  }
}

/**
 * Ganho bruto já acumulado na competência: base proporcional só até hoje
 * (competência passada = base cheia; futura = 0) + extras registradas até
 * hoje + DSR dessas extras. Sem descontos de INSS/IRRF/VT.
 */
export function ganhoAcumuladoMes(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  hoje: string,
): { baseAcumulada: number; valorExtra: number; dsr: number; total: number } {
  const baseAcumulada = competencia > hoje.slice(0, 7) ? 0 : baseDoMes(ajustes, competencia, hoje)
  // Competência passada fecha no fim dela: extra do mês seguinte não entra aqui.
  const ate = hoje < fimDoMes(competencia) ? hoje : fimDoMes(competencia)
  const periodo = extrasNoPeriodo(ajustes, registros, `${competencia}-01`, ate)
  const dsr = periodo.valorExtra * razaoDsr(ajustes, competencia)
  return {
    baseAcumulada,
    valorExtra: periodo.valorExtra,
    dsr,
    total: baseAcumulada + periodo.valorExtra + dsr,
  }
}

/* ---------- pagamentos ---------- */

const PREMISSA_PROJECAO =
  'Projeção: base cheia da competência e extras só as já registradas; ' +
  'dias de jornada ainda sem registro contam jornada normal, sem hora extra.'

/**
 * Pagamentos da competência (paymentsCalc do app antigo + excepcional):
 * - adiantamento no diaAdiantamento da competência = pctAdiantamento% de
 *   (base da competência + extras do período que começa no dia seguinte
 *   ao MAIOR corte do mês anterior (adiantamento ou salário) e vai até o
 *   corte do adiantamento desta competência + DSR dessas extras). Começar
 *   depois do corte do salário anterior evita antecipar de novo extra já
 *   paga no salário da competência passada (auditoria Gemini 4ª rodada:
 *   corte adiantamento 15 × corte salário 25 fazia extra de 16–25/01
 *   entrar no salário de janeiro E na base do adiantamento de fevereiro);
 * - salário = base + extras (corteSalario anterior+1 até o corte desta) +
 *   DSR − faltas da competência − INSS − IRRF − VT − adiantamento. Extras
 *   depois do corte caem no salário seguinte. A DATA do salário depende
 *   da ordem dos dias: se diaSalario >= diaAdiantamento, cai no diaSalario
 *   da própria competência; se diaSalario < diaAdiantamento (ex.:
 *   adiantamento dia 30 e salário dia 15), o salário da competência só
 *   pode cair DEPOIS do adiantamento que ele desconta, então cai no
 *   diaSalario do mês SEGUINTE (adiantamento de janeiro em 30/01 é
 *   descontado do salário de janeiro em 15/02). Sem isso o salário
 *   "descontaria" um adiantamento ainda não pago e a lista de próximos
 *   pagamentos mostraria salário antes do adiantamento da mesma
 *   competência.
 * - competência do primeiroPagamentoExcepcional: só ele, inteiro, na data
 *   autorizada (sem adiantamento nem salário no mês). No mês seguinte, os
 *   períodos de extras começam no dia 1 para não pagar as extras da
 *   competência excepcional de novo.
 * Competência anterior ao início: nenhum pagamento. Se o início é depois
 * do dia do adiantamento (sem excepcional), não há adiantamento e o
 * salário paga o líquido inteiro.
 */
export function pagamentosDoMes(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  hoje: string,
): PagamentoPrevisto[] {
  if (competencia < ajustes.dataInicio.slice(0, 7)) return []
  const mes = calcularMes(ajustes, registros, competencia)
  const excepcional = ajustes.primeiroPagamentoExcepcional

  if (excepcional && excepcional.competencia === competencia) {
    const periodoFim = fimDoMes(competencia)
    return [
      {
        data: excepcional.data,
        competencia,
        tipo: 'excepcional',
        descricao: `Primeiro pagamento (competência ${competencia})`,
        valor: mes.liquido,
        estimativa: excepcional.data > hoje || hoje <= periodoFim,
        detalhe: {
          base: mes.base,
          valorExtra: mes.valorExtra,
          dsr: mes.dsr,
          inss: mes.inss,
          irrf: mes.irrf,
          vt: mes.vt,
          descontoFaltas: mes.descontoFaltas,
          adiantamentoDescontado: 0,
          periodoInicio: ajustes.dataInicio > `${competencia}-01` ? ajustes.dataInicio : `${competencia}-01`,
          periodoFim,
          premissa:
            'Pagamento excepcional autorizado: competência proporcional inteira nesta data, ' +
            'sem adiantamento nem salário no mês da competência. ' +
            PREMISSA_PROJECAO,
        },
      },
    ]
  }

  const anterior = somarMeses(competencia, -1)
  const anteriorExcepcional = !!excepcional && excepcional.competencia === anterior
  const pagamentos: PagamentoPrevisto[] = []
  // Dia do salário menor que o do adiantamento: o salário da competência
  // cai no mês seguinte (depois do adiantamento que ele desconta).
  const salarioMesSeguinte = ajustes.diaSalario < ajustes.diaAdiantamento
  const dataSalario = dataDoMes(
    salarioMesSeguinte ? somarMeses(competencia, 1) : competencia,
    ajustes.diaSalario,
  )
  const dataBR = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`

  // Adiantamento
  const dataAdiantamento = dataDoMes(competencia, ajustes.diaAdiantamento)
  const corteAdiantamento = Math.min(28, Math.max(1, ajustes.corteAdiantamento))
  const corteSalarioAnterior = Math.min(31, Math.max(1, ajustes.corteSalario))
  const periodoAdiantamentoInicio = anteriorExcepcional
    ? `${competencia}-01`
    : somarDias(dataDoMes(anterior, Math.max(corteAdiantamento, corteSalarioAnterior)), 1)
  const periodoAdiantamentoFim = dataDoMes(competencia, corteAdiantamento)
  const extrasAdiantamento = extrasNoPeriodo(
    ajustes,
    registros,
    periodoAdiantamentoInicio,
    periodoAdiantamentoFim,
  )
  const dsrAdiantamento = extrasAdiantamento.valorExtra * razaoDsr(ajustes, competencia)
  const referenciaAdiantamento = mes.base + extrasAdiantamento.valorExtra + dsrAdiantamento
  const comecouDepoisDoAdiantamento =
    ajustes.dataInicio.slice(0, 7) === competencia && ajustes.dataInicio > dataAdiantamento
  const valorAdiantamento = comecouDepoisDoAdiantamento
    ? 0
    : (referenciaAdiantamento * Math.min(100, Math.max(0, ajustes.pctAdiantamento || 0))) / 100
  if (!comecouDepoisDoAdiantamento) {
    pagamentos.push({
      data: dataAdiantamento,
      competencia,
      tipo: 'adiantamento',
      descricao: `Adiantamento (${ajustes.pctAdiantamento}%)`,
      valor: valorAdiantamento,
      estimativa: dataAdiantamento > hoje || hoje <= periodoAdiantamentoFim,
      detalhe: {
        base: mes.base,
        valorExtra: extrasAdiantamento.valorExtra,
        dsr: dsrAdiantamento,
        inss: 0,
        irrf: 0,
        vt: 0,
        descontoFaltas: 0,
        adiantamentoDescontado: 0,
        periodoInicio: periodoAdiantamentoInicio,
        periodoFim: periodoAdiantamentoFim,
        premissa:
          `${ajustes.pctAdiantamento}% de base + extras do período de corte + DSR. ` +
          (salarioMesSeguinte
            ? `Este adiantamento é descontado do salário da competência ${competencia}, ` +
              `que cai em ${dataBR(dataSalario)} (mês seguinte, porque o dia do salário ` +
              `${ajustes.diaSalario} é menor que o do adiantamento ${ajustes.diaAdiantamento}). `
            : '') +
          PREMISSA_PROJECAO,
      },
    })
  }

  // Salário (dataSalario já resolvida acima: mês seguinte quando
  // diaSalario < diaAdiantamento)
  const corteSalario = Math.min(31, Math.max(1, ajustes.corteSalario))
  const periodoSalarioInicio = anteriorExcepcional
    ? `${competencia}-01`
    : somarDias(dataDoMes(anterior, corteSalario), 1)
  const periodoSalarioFim = dataDoMes(competencia, corteSalario)
  const extrasSalario = extrasNoPeriodo(ajustes, registros, periodoSalarioInicio, periodoSalarioFim)
  const dsrSalario = extrasSalario.valorExtra * razaoDsr(ajustes, competencia)
  const brutoFechado = mes.base + extrasSalario.valorExtra + dsrSalario - mes.descontoFaltas
  const { inss, irrf } = impostosDoBruto(ajustes, brutoFechado)
  const vt = (mes.base * Math.min(6, Math.max(0, ajustes.vtPct || 0))) / 100
  pagamentos.push({
    data: dataSalario,
    competencia,
    tipo: 'salario',
    descricao: 'Salário',
    valor: brutoFechado - inss - irrf - vt - valorAdiantamento,
    estimativa: dataSalario > hoje || hoje <= periodoSalarioFim,
    detalhe: {
      base: mes.base,
      valorExtra: extrasSalario.valorExtra,
      dsr: dsrSalario,
      inss,
      irrf,
      vt,
      descontoFaltas: mes.descontoFaltas,
      adiantamentoDescontado: valorAdiantamento,
      periodoInicio: periodoSalarioInicio,
      periodoFim: periodoSalarioFim,
      premissa:
        'Base + extras até o corte + DSR − faltas − INSS − IRRF − VT − adiantamento; ' +
        'extras depois do corte caem no salário seguinte. ' +
        (salarioMesSeguinte
          ? `Como o dia do salário (${ajustes.diaSalario}) é menor que o do adiantamento ` +
            `(${ajustes.diaAdiantamento}), o salário da competência ${competencia} cai em ` +
            `${dataBR(dataSalario)}, no mês seguinte, já descontando o adiantamento de ` +
            `${dataBR(dataAdiantamento)}. `
          : '') +
        PREMISSA_PROJECAO,
    },
  })

  return pagamentos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
}

/**
 * Próximos pagamentos a partir de hoje (inclui vencidos não confirmados
 * de até 45 dias), cobrindo `meses` meses à frente. Confirmados (mesma
 * data + tipo + competência) saem da lista. A varredura começa 2
 * competências atrás porque, com diaSalario < diaAdiantamento, o salário
 * de uma competência cai no mês seguinte a ela (e pode estar vencido
 * dentro da janela de 45 dias mesmo com a competência já passada).
 */
export function proximosPagamentos(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  hoje: string,
  confirmacoes: PagamentoConfirmado[],
  meses = 3,
): PagamentoPrevisto[] {
  const inicio = somarDias(hoje, -45)
  const competenciaLimite = somarMeses(hoje.slice(0, 7), meses)
  const limite = dataDoMes(competenciaLimite, Number(hoje.slice(8, 10)))
  const confirmados = new Set(
    confirmacoes.map((c) => `${c.dataPagamento}|${c.tipo}|${c.competencia}`),
  )
  const resultado: PagamentoPrevisto[] = []
  for (let i = -2; i <= meses + 1; i++) {
    const competencia = somarMeses(hoje.slice(0, 7), i)
    for (const pagamento of pagamentosDoMes(ajustes, registros, competencia, hoje)) {
      if (pagamento.data < inicio || pagamento.data > limite) continue
      if (confirmados.has(`${pagamento.data}|${pagamento.tipo}|${pagamento.competencia}`)) continue
      resultado.push(pagamento)
    }
  }
  return resultado.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
}

/* ---------- freelance e meta ---------- */

/** Líquido do freelance: (pago ? recebido || valor : valor) − transporte − alimentação. */
export function freelanceLiquido(f: Freelance): number {
  const base = f.pago ? f.recebido || f.valor : f.valor
  return base - (f.transporte || 0) - (f.alimentacao || 0)
}

/** Quanto ainda falta receber do valor combinado. */
export function freelanceAReceber(f: Freelance): number {
  return Math.max(0, f.valor - (f.recebido || 0))
}

/**
 * Meta do mês: ajustes.metaMes ou a sugestão realista do app antigo —
 * líquido projetado da competência com 2h extras por dia útil do período
 * (sem sábado), arredondado para baixo em R$ 50. Em dezembro/2026 isso
 * dá R$ 900 (líquido projetado de R$ 946,07). Alcançado = líquido
 * estimado do salário (extras registradas) + freelance líquido do mês.
 */
export function metaDoMes(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  freelances: Freelance[],
  competencia: string,
  _hoje: string,
): {
  meta: number
  alcancado: number
  faltam: number
  horasExtrasNecessarias: number
  freelancesNecessarios: number
} {
  const mes = calcularMes(ajustes, registros, competencia)
  const valorHora = salarioNaData(ajustes, fimDoMes(competencia)) / numeroPositivo(ajustes.divisor, 220)
  const extraTipica =
    mes.diasUteisPeriodo * 2 * valorHora * (1 + ajustes.extraDiaUtilPct / 100)
  const brutoSugerido = mes.base + extraTipica + extraTipica * razaoDsr(ajustes, competencia)
  const { inss, irrf } = impostosDoBruto(ajustes, brutoSugerido)
  const liquidoProjetado =
    brutoSugerido - inss - irrf - (mes.base * Math.min(6, Math.max(0, ajustes.vtPct || 0))) / 100
  const sugestao = Math.max(0, Math.floor(liquidoProjetado / 50) * 50)
  const meta = ajustes.metaMes && ajustes.metaMes > 0 ? ajustes.metaMes : sugestao

  const freelancesDoMes = freelances.filter((f) => f.data.slice(0, 7) === competencia)
  const alcancado =
    mes.liquido + freelancesDoMes.reduce((soma, f) => soma + freelanceLiquido(f), 0)
  const faltam = Math.max(0, meta - alcancado)

  // Hora extra líquida aproximada (app antigo: × DSR × 0,88 de encargos).
  const horaExtraLiquida =
    valorHora *
    (1 + ajustes.extraDiaUtilPct / 100) *
    (1 + razaoDsr(ajustes, competencia)) *
    0.88
  // Diária típica de freelance: média líquida dos registrados; sem
  // histórico, R$ 100 (freeDaily padrão do app antigo).
  const baseDiaria = freelancesDoMes.length ? freelancesDoMes : freelances
  const diariaTipica = baseDiaria.length
    ? baseDiaria.reduce((soma, f) => soma + freelanceLiquido(f), 0) / baseDiaria.length
    : 100

  return {
    meta,
    alcancado,
    faltam,
    horasExtrasNecessarias: faltam > 0 && horaExtraLiquida > 0 ? faltam / horaExtraLiquida : 0,
    freelancesNecessarios: faltam > 0 && diariaTipica > 0 ? Math.ceil(faltam / diariaTipica) : 0,
  }
}

/* ---------- importação do app antigo ---------- */

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function numero(valor: unknown, padrao: number): number {
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : Number(valor)
  return Number.isFinite(n) ? n : padrao
}

function texto(valor: unknown, padrao: string): string {
  return typeof valor === 'string' && valor ? valor : padrao
}

function listaDeDatas(valor: unknown, padrao: string[]): string[] {
  const itens = Array.isArray(valor)
    ? valor
    : typeof valor === 'string'
      ? valor.split(/\s+/)
      : null
  if (!itens) return [...padrao]
  return itens.filter(
    (item): item is string => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item),
  )
}

const TIPOS_DIA: TipoDiaPonto[] = ['trabalho', 'folga', 'feriado', 'falta', 'atestado']

/**
 * Importa o backup JSON do app independente ({settings, records,
 * payments, freelance, goals}). Conferências de holerite (payments, com
 * actualValue) viram PagamentoConfirmado, com tipo/competência casados
 * com o pagamento previsto daquela data quando possível. As metas por
 * competência (goals) não viram metaMes — são de um mês só e a sugestão
 * realista recalcula; metaMes só vem se o backup já trouxer esse campo.
 * Devolve null se o formato não for reconhecido.
 */
export function importarBackupPontoAntigo(json: unknown): {
  ajustes: AjustesTrabalho
  registros: RegistroPonto[]
  freelances: Freelance[]
  confirmacoes: PagamentoConfirmado[]
} | null {
  if (!ehObjeto(json) || !ehObjeto(json.settings)) return null
  const s = json.settings
  const padrao = AJUSTES_TRABALHO_PADRAO

  // Migração do app antigo: pagamento dia 20 virou dia 15.
  const diaAdiantamentoBruto = numero(s.pay1, padrao.diaAdiantamento)
  const dataInicio = texto(s.startDate, padrao.dataInicio)
  const excepcionalBruto = ehObjeto(s.primeiroPagamentoExcepcional)
    ? s.primeiroPagamentoExcepcional
    : null
  const ajustes: AjustesTrabalho = {
    salarioBase: numero(s.salary1, padrao.salarioBase),
    salarioNovo: numero(s.salary2, padrao.salarioNovo ?? 0) || undefined,
    dataSalarioNovo: texto(s.salary2date, padrao.dataSalarioNovo ?? '') || undefined,
    dataInicio,
    divisor: numero(s.divisor, padrao.divisor),
    horaEntrada: texto(s.startTime, padrao.horaEntrada),
    horaSaida: texto(s.endTime, padrao.horaSaida),
    almocoMin: numero(s.lunchMin, padrao.almocoMin),
    extraDiaUtilPct: numero(s.otWeek, padrao.extraDiaUtilPct),
    extraFimSemanaPct: numero(s.otWeekend, padrao.extraFimSemanaPct),
    diaAdiantamento: diaAdiantamentoBruto === 20 ? 15 : diaAdiantamentoBruto,
    pctAdiantamento: numero(s.advancePct, padrao.pctAdiantamento),
    diaSalario: numero(s.pay2, padrao.diaSalario),
    corteAdiantamento: numero(s.cut1, padrao.corteAdiantamento),
    corteSalario: numero(s.cut2, padrao.corteSalario),
    vtPct: numero(s.vtPct, padrao.vtPct),
    dependentesIrrf: numero(s.dependentesIrrf, padrao.dependentesIrrf),
    feriados: listaDeDatas(s.holidays, padrao.feriados),
    folgas: listaDeDatas(s.companyFolgas, padrao.folgas),
    // O backup antigo não conhece o excepcional; para o início na LTA
    // em 21/12/2026 ele vale (08/01/2027, competência 2026-12).
    primeiroPagamentoExcepcional: excepcionalBruto
      ? {
          data: texto(excepcionalBruto.data, ''),
          competencia: texto(excepcionalBruto.competencia, ''),
        }
      : dataInicio === padrao.dataInicio
        ? padrao.primeiroPagamentoExcepcional
        : null,
    metaMes: numero(s.metaMes, 0) || undefined,
  }

  const registros: RegistroPonto[] = []
  if (ehObjeto(json.records)) {
    for (const [data, bruto] of Object.entries(json.records)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !ehObjeto(bruto)) continue
      const tipo = TIPOS_DIA.includes(bruto.type as TipoDiaPonto)
        ? (bruto.type as TipoDiaPonto)
        : 'trabalho'
      registros.push({
        data,
        tipo,
        entrada: texto(bruto.in, '') || undefined,
        saidaAlmoco: texto(bruto.lunchOut, '') || undefined,
        voltaAlmoco: texto(bruto.lunchIn, '') || undefined,
        saida: texto(bruto.out, '') || undefined,
        observacao: texto(bruto.note, '') || undefined,
      })
    }
  }
  registros.sort((a, b) => (a.data < b.data ? -1 : 1))

  const freelances: Freelance[] = []
  if (Array.isArray(json.freelance)) {
    for (const bruto of json.freelance) {
      if (!ehObjeto(bruto)) continue
      const data = texto(bruto.date, '')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) continue
      freelances.push({
        data,
        cliente: texto(bruto.client, ''),
        descricao: texto(bruto.desc, '') || undefined,
        horas: numero(bruto.hours, 0) || undefined,
        inicio: texto(bruto.start, '') || undefined,
        fim: texto(bruto.end, '') || undefined,
        valor: numero(bruto.value, 0),
        recebido: numero(bruto.received, 0),
        transporte: numero(bruto.transport, 0),
        alimentacao: numero(bruto.food, 0),
        pago: bruto.paid === true,
      })
    }
  }
  freelances.sort((a, b) => (a.data < b.data ? -1 : 1))

  const confirmacoes: PagamentoConfirmado[] = []
  if (ehObjeto(json.payments)) {
    for (const [dataPrevista, bruto] of Object.entries(json.payments)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPrevista) || !ehObjeto(bruto)) continue
      const valorReal = numero(bruto.actualValue, NaN)
      if (!Number.isFinite(valorReal)) continue
      // Casa com o pagamento previsto daquela data (competência do mês
      // da data ou do mês anterior, caso do excepcional).
      let casado: PagamentoPrevisto | undefined
      for (const competencia of [dataPrevista.slice(0, 7), somarMeses(dataPrevista.slice(0, 7), -1)]) {
        casado = pagamentosDoMes(ajustes, registros, competencia, dataPrevista).find(
          (p) => p.data === dataPrevista,
        )
        if (casado) break
      }
      const dia = Number(dataPrevista.slice(8, 10))
      confirmacoes.push({
        // A chave é a data prevista; actualDate é quando caiu de verdade.
        dataPagamento: dataPrevista,
        dataRecebimento: texto(bruto.actualDate, '') || undefined,
        competencia: casado?.competencia ?? dataPrevista.slice(0, 7),
        tipo:
          casado?.tipo ??
          (dia === ajustes.diaAdiantamento
            ? 'adiantamento'
            : dia === ajustes.diaSalario
              ? 'salario'
              : 'excepcional'),
        valorPrevisto: numero(bruto.estimate, casado?.valor ?? 0),
        valorReal,
      })
    }
  }
  confirmacoes.sort((a, b) => (a.dataPagamento < b.dataPagamento ? -1 : 1))

  return { ajustes, registros, freelances, confirmacoes }
}
