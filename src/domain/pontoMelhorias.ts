import { formatBRL, formatMesAno } from './format'
import type { AjustesTrabalho, CalculoMes, RegistroPonto } from './ponto'

/**
 * Melhorias do Meu trabalho (comparação com o app individual, 27/12/2026):
 * perguntas para o RH, espelho do holerite, aviso de esquecimento e
 * cenário banco de horas × extra paga. Nada aqui muda o cálculo do
 * fechamento — só lê os números que ele já produz.
 */

function dataBR(dataISO: string): string {
  const [, mes, dia] = dataISO.split('-')
  return `${dia}/${mes}`
}

function formatarHoras(minutos: number): string {
  const abs = Math.abs(Math.round(minutos))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

/* ---------- perguntas para o RH ---------- */

export interface ContextoPerguntasRH {
  empresaNome?: string
  competencia: string
  fechamento: CalculoMes
  proximoPagamento?: { data: string; valor: number; rotulo: string } | null
}

/**
 * Perguntas geradas dos números reais do mês — para copiar e levar ao RH.
 * Cada pergunta cita o valor que o ponto calculou, para a resposta ser
 * conferível depois no holerite.
 */
export function perguntasParaRH(ajustes: AjustesTrabalho, ctx: ContextoPerguntasRH): string[] {
  const f = ctx.fechamento
  const perguntas: string[] = []

  perguntas.push(
    `Qual é o dia de corte do ponto para o adiantamento e para o salário? ` +
      `Hoje estou considerando corte dia ${ajustes.corteAdiantamento} (adiantamento dia ${ajustes.diaAdiantamento}, ${ajustes.pctAdiantamento}%) ` +
      `e corte dia ${ajustes.corteSalario} (salário dia ${ajustes.diaSalario}). Está certo?`,
  )

  if (f.extraMin > 0) {
    perguntas.push(
      `Em ${formatMesAno(ctx.competencia).toLowerCase()} registrei ${formatarHoras(f.extraMin)} de hora extra ` +
        `(${formatBRL(f.valorExtra)} + DSR de ${formatBRL(f.dsr)}). ` +
        `As extras são pagas no holerite ou vão para banco de horas? Se for banco, qual é o prazo para compensar e como acompanho o saldo?`,
    )
  } else {
    perguntas.push(
      'As horas extras são pagas no holerite ou vão para banco de horas? Se for banco, qual é o prazo para compensar e como acompanho o saldo?',
    )
  }

  perguntas.push(
    `O DSR sobre as horas extras está sendo calculado e pago junto? No meu controle de ` +
      `${formatMesAno(ctx.competencia).toLowerCase()} ele deu ${formatBRL(f.dsr)}.`,
  )

  if (ajustes.salarioNovo && ajustes.dataSalarioNovo) {
    const [ano, mes, dia] = ajustes.dataSalarioNovo.split('-')
    perguntas.push(
      `O salário de ${formatBRL(ajustes.salarioNovo)} a partir de ${dia}/${mes}/${ano} pode ficar por escrito ` +
        `(aditivo ou e-mail do RH)? Hoje meu base é ${formatBRL(ajustes.salarioBase)} e quero guardar a confirmação.`,
    )
  }

  if (ctx.proximoPagamento) {
    perguntas.push(
      `O próximo pagamento (${ctx.proximoPagamento.rotulo.toLowerCase()}) cai mesmo em ${dataBR(ctx.proximoPagamento.data)}? ` +
        `Pelo meu ponto, a estimativa é ${formatBRL(ctx.proximoPagamento.valor)}. Se atrasar, vocês avisam antes?`,
    )
  }

  perguntas.push(
    'Como recebo o espelho do meu ponto (cartão ou sistema) para conferir entrada, almoço, retorno e saída antes do fechamento?',
  )

  if (ajustes.vtPct > 0) {
    perguntas.push(
      `O desconto de vale-transporte é de ${ajustes.vtPct}% do salário-base? No meu fechamento deu ${formatBRL(f.vt)}.`,
    )
  }

  return perguntas
}

export function textoPerguntasRH(ajustes: AjustesTrabalho, ctx: ContextoPerguntasRH): string {
  const titulo = ctx.empresaNome
    ? `Perguntas para o RH — ${ctx.empresaNome} (${formatMesAno(ctx.competencia).toLowerCase()})`
    : `Perguntas para o RH (${formatMesAno(ctx.competencia).toLowerCase()})`
  const linhas = perguntasParaRH(ajustes, ctx).map((p, i) => `${i + 1}. ${p}`)
  return [titulo, '', ...linhas].join('\n')
}

/* ---------- espelho do holerite ---------- */

export interface LinhaEspelho {
  rotulo: string
  previsto: number
  real: number
  diferenca: number
}

export interface EspelhoHolerite {
  linhas: LinhaEspelho[]
  totalPrevisto: number
  totalReal: number
  diferencaTotal: number
}

/**
 * Compara linha a linha o previsto pelo ponto com o que veio no holerite.
 * Descontos entram negativos nos dois lados; a diferença é real − previsto
 * (negativa = veio menos que o previsto naquela linha).
 */
export function espelhoHolerite(
  previsto: { rotulo: string; valor: number }[],
  real: Record<string, number>,
): EspelhoHolerite {
  const linhas = previsto.map(({ rotulo, valor }) => {
    const valorReal = real[rotulo] ?? valor
    return {
      rotulo,
      previsto: valor,
      real: valorReal,
      diferenca: Math.round((valorReal - valor) * 100) / 100,
    }
  })
  const totalPrevisto = Math.round(linhas.reduce((a, l) => a + l.previsto, 0) * 100) / 100
  const totalReal = Math.round(linhas.reduce((a, l) => a + l.real, 0) * 100) / 100
  return {
    linhas,
    totalPrevisto,
    totalReal,
    diferencaTotal: Math.round((totalReal - totalPrevisto) * 100) / 100,
  }
}

/* ---------- aviso de esquecimento de batida ---------- */

export interface ConfigAvisoPonto {
  ativo: boolean
  /** Minutos depois do horário previsto para avisar. */
  toleranciaMin: number
}

export const CONFIG_AVISO_PONTO_PADRAO: ConfigAvisoPonto = { ativo: true, toleranciaMin: 30 }

export interface AvisoEsquecimento {
  campo: 'entrada' | 'voltaAlmoco' | 'saida'
  titulo: string
  corpo: string
  tag: string
}

function minutosDaHora(hora: string): number {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

/**
 * Decide se há batida esquecida agora. Só em dia de jornada (seg–sex fora
 * de folga/feriado, ou dia já marcado como trabalho), uma batida por vez:
 * a primeira que falta. Função pura — quem mostra é a tela, com dedup.
 */
export function avisoEsquecimento(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  agora: Date,
  config: ConfigAvisoPonto,
): AvisoEsquecimento | null {
  if (!config.ativo) return null
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`
  if (hoje < ajustes.dataInicio) return null
  if (registro && registro.tipo !== 'trabalho') return null
  const diaSemana = agora.getDay()
  const diaDeJornada =
    registro?.tipo === 'trabalho' ||
    (diaSemana >= 1 && diaSemana <= 5 && !ajustes.folgas.includes(hoje) && !ajustes.feriados.includes(hoje))
  if (!diaDeJornada) return null

  const agoraMin = agora.getHours() * 60 + agora.getMinutes()
  const tol = Math.max(0, config.toleranciaMin)

  if (!registro?.entrada && agoraMin >= minutosDaHora(ajustes.horaEntrada) + tol) {
    return {
      campo: 'entrada',
      titulo: 'Esqueceu de bater a entrada?',
      corpo: `Sua jornada começa às ${ajustes.horaEntrada} e ainda não há entrada de hoje no ponto.`,
      tag: `ponto-esquecimento-entrada-${hoje}`,
    }
  }
  if (
    registro?.entrada &&
    registro.saidaAlmoco &&
    !registro.voltaAlmoco &&
    agoraMin >= minutosDaHora(registro.saidaAlmoco) + ajustes.almocoMin + tol
  ) {
    return {
      campo: 'voltaAlmoco',
      titulo: 'Esqueceu de bater o retorno do almoço?',
      corpo: `Você saiu para o almoço às ${registro.saidaAlmoco} e o retorno ainda não foi batido.`,
      tag: `ponto-esquecimento-volta-${hoje}`,
    }
  }
  if (registro?.entrada && !registro.saida && agoraMin >= minutosDaHora(ajustes.horaSaida) + tol) {
    return {
      campo: 'saida',
      titulo: 'Esqueceu de bater a saída?',
      corpo: `Sua jornada termina às ${ajustes.horaSaida}. Se ainda está trabalhando, ignore — a extra conta do mesmo jeito.`,
      tag: `ponto-esquecimento-saida-${hoje}`,
    }
  }
  return null
}

/* ---------- banco de horas × extra paga ---------- */

export interface CenarioBancoHoras {
  extraMin: number
  /** Valor que as extras + DSR colocam no holerite se forem pagas. */
  valorSePaga: number
  liquidoExtraPaga: number
  /** Líquido do mês se as extras forem para o banco (sem o valor delas). */
  liquidoBancoHoras: number
  diferencaNoMes: number
  /** Horas que ficam de crédito para folgar depois (1h extra = 1h de banco). */
  horasDeCredito: number
}

/**
 * Compara os dois mundos com o fechamento já calculado: extra paga entra
 * no líquido; banco de horas tira o valor do mês e vira crédito de horas.
 * A diferença no mês é o valor das extras + DSR menos o imposto que elas
 * pagariam — estimado pela diferença de INSS/IRRF entre os dois brutos,
 * usando a mesma função de impostos do fechamento (injetada).
 */
export function cenarioBancoHoras(
  fechamento: CalculoMes,
  impostosDe: (bruto: number) => { inss: number; irrf: number },
): CenarioBancoHoras {
  const valorSePaga = Math.round((fechamento.valorExtra + fechamento.dsr) * 100) / 100
  const brutoSemExtras = fechamento.bruto - valorSePaga
  const impostosSem = impostosDe(Math.max(0, brutoSemExtras))
  const liquidoBancoHoras =
    Math.round((brutoSemExtras - impostosSem.inss - impostosSem.irrf - fechamento.vt) * 100) / 100
  return {
    extraMin: fechamento.extraMin,
    valorSePaga,
    liquidoExtraPaga: fechamento.liquido,
    liquidoBancoHoras,
    diferencaNoMes: Math.round((fechamento.liquido - liquidoBancoHoras) * 100) / 100,
    horasDeCredito: Math.round((fechamento.extraMin / 60) * 100) / 100,
  }
}
