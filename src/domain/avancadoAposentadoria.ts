import { calcularAposentadoriaCasal, calcularPgblPorCpf } from './casalProsperar'
import type { AposentadoriaAvancado } from './avancadoEstado'

/**
 * Aposentadoria completa: INSS estimado com premissas visíveis, renda
 * desejada, aporte necessário (reaproveita `calcularAposentadoriaCasal`)
 * e PGBL × VGBL (reaproveita `calcularPgblPorCpf` para o benefício de 12%).
 * Tudo estimativa — regra do INSS muda e cada histórico é um caso.
 *
 * Premissas novas vivem em campos OPCIONAIS (extensão local abaixo): o
 * estado salvo antigo continua válido e a normalização da seção preserva
 * as chaves extras. Quando a frente do estado formalizar os campos, esta
 * interface pode ser removida sem mudar a conta.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const pct2 = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number | undefined) =>
  Math.max(0, Number.isFinite(v) ? (v as number) : 0)

export type SexoInss = 'feminino' | 'masculino'
export type RegimeTributacaoPrevidencia = 'regressiva' | 'progressiva' | 'manual'

export interface PremissasAposentadoriaExtras {
  /** Define o limiar do coeficiente do INSS: mulher 15 anos, homem 20. */
  sexoInss?: SexoInss
  /** Limiar editável (anos) acima do qual soma 2%/ano; 0/ausente = pelo sexo. */
  anosLimiarCoeficienteInss?: number
  /** Inflação premissa (% a.a.): só traduz a conta real para valores nominais. */
  inflacaoAnualPct?: number
  /**
   * Retorno nominal premissa (% a.a.). Se informado (> 0) junto da
   * inflação, o retorno real usado é derivado: (1+nominal)/(1+inflação)−1,
   * em vez de misturar nominal com renda em moeda de hoje.
   */
  retornoNominalAnualPct?: number
  /** Regime de IR no resgate da previdência. Padrão: regressiva por prazo. */
  regimeTributacaoPrevidencia?: RegimeTributacaoPrevidencia
  /** Alíquota estimada no regime progressivo (padrão: a marginal informada). */
  aliquotaProgressivaResgatePct?: number
  /** Carregamento sobre cada aporte da previdência, % (premissa do plano). */
  carregamentoPrevidenciaPct?: number
  /** Taxa de administração sobre o saldo da previdência, % ao ano. */
  taxaAdminPrevidenciaAnualPct?: number
  /** Cenário: reinvestir a economia fiscal do PGBL ao mesmo retorno. */
  reinvestirEconomiaFiscal?: boolean
}

export type AposentadoriaAvancadoEstendido = AposentadoriaAvancado &
  PremissasAposentadoriaExtras

export interface InssEstimado {
  beneficioMensal: number
  mediaContribuicao: number
  coeficientePct: number
  /** Limiar (anos) usado no coeficiente: 15 mulher, 20 homem, ou editado. */
  anosLimiarCoeficiente: number
  sexoConsiderado: SexoInss
  manual: boolean
  premissas: string[]
}

/** Limiar do coeficiente pós-reforma: 2%/ano acima de 15 (mulher) / 20 (homem). */
export function limiarCoeficienteInss(
  a: PremissasAposentadoriaExtras,
): { limiar: number; sexo: SexoInss } {
  const sexo: SexoInss = a.sexoInss === 'feminino' ? 'feminino' : 'masculino'
  const editado = naoNeg(a.anosLimiarCoeficienteInss)
  return { limiar: editado > 0 ? editado : sexo === 'feminino' ? 15 : 20, sexo }
}

/**
 * Estimativa simples pela regra geral pós-reforma: média dos salários de
 * contribuição (limitada ao teto) × coeficiente de 60% + 2% por ano de
 * contribuição acima do limiar (15 anos para mulher, 20 para homem;
 * editável), até 100%; resultado entre piso e teto informados (a tela
 * rotula o ano das premissas; piso/teto são editáveis).
 * Não considera idade mínima, pedágio, fator previdenciário nem revisões.
 */
export function estimarInss(a: AposentadoriaAvancadoEstendido): InssEstimado {
  const teto = naoNeg(a.tetoInssMensal)
  const piso = naoNeg(a.pisoInssMensal)
  const { limiar, sexo } = limiarCoeficienteInss(a)
  if (a.inssManualMensal > 0) {
    return {
      beneficioMensal: dinheiro(a.inssManualMensal),
      mediaContribuicao: dinheiro(
        Math.min(naoNeg(a.salarioContribuicaoMensal), teto || Infinity),
      ),
      coeficientePct: 0,
      anosLimiarCoeficiente: limiar,
      sexoConsiderado: sexo,
      manual: true,
      premissas: [
        'Benefício informado por você (simulação do Meu INSS, por exemplo) — sem estimativa automática.',
      ],
    }
  }
  const media =
    teto > 0
      ? Math.min(naoNeg(a.salarioContribuicaoMensal), teto)
      : naoNeg(a.salarioContribuicaoMensal)
  const anos = naoNeg(a.anosContribuicao)
  const coeficientePct = Math.min(100, 60 + 2 * Math.max(0, anos - limiar))
  let beneficio = (media * coeficientePct) / 100
  if (piso > 0) beneficio = Math.max(beneficio, Math.min(piso, teto || piso))
  if (teto > 0) beneficio = Math.min(beneficio, teto)
  return {
    beneficioMensal: dinheiro(beneficio),
    mediaContribuicao: dinheiro(media),
    coeficientePct,
    anosLimiarCoeficiente: limiar,
    sexoConsiderado: sexo,
    manual: false,
    premissas: [
      'Média de contribuição limitada ao teto informado (piso/teto editáveis — confira os valores vigentes).',
      `Coeficiente de ${coeficientePct}% (60% + 2% por ano acima de ${limiar} anos de contribuição — limiar de ${sexo === 'feminino' ? '15 anos para mulher' : '20 anos para homem'} na regra geral pós-reforma${naoNeg(a.anosLimiarCoeficienteInss) > 0 ? ', ajustado por você' : ''}).`,
      'Não considera idade mínima, pedágios, tempo especial nem mudanças futuras da regra.',
      'Confira a simulação oficial no Meu INSS antes de decidir.',
    ],
  }
}

/**
 * Retorno real consistente: se nominal e inflação forem informados, o
 * real é derivado; senão vale o retorno real informado. Nunca mistura
 * retorno nominal com renda desejada em moeda de hoje.
 */
export function retornoRealConsistente(a: AposentadoriaAvancadoEstendido): {
  retornoRealAnualPct: number
  inflacaoAnualPct: number
  retornoNominalAnualPct: number
  derivadoDeNominal: boolean
} {
  const inflacao = naoNeg(a.inflacaoAnualPct)
  const nominalInformado = naoNeg(a.retornoNominalAnualPct)
  if (nominalInformado > 0 && a.inflacaoAnualPct != null) {
    const real = ((1 + nominalInformado / 100) / (1 + inflacao / 100) - 1) * 100
    return {
      retornoRealAnualPct: pct2(real),
      inflacaoAnualPct: inflacao,
      retornoNominalAnualPct: nominalInformado,
      derivadoDeNominal: true,
    }
  }
  const real = Number.isFinite(a.retornoRealAnualPct) ? a.retornoRealAnualPct : 0
  return {
    retornoRealAnualPct: real,
    inflacaoAnualPct: inflacao,
    retornoNominalAnualPct: pct2(((1 + real / 100) * (1 + inflacao / 100) - 1) * 100),
    derivadoDeNominal: false,
  }
}

export interface LinhaSensibilidadeAposentadoria {
  retornoRealAnualPct: number
  patrimonioAlvo: number
  aporteMensalNecessario: number
}

export interface ResultadoAposentadoriaAvancado {
  inss: InssEstimado
  anosAteAposentar: number
  lacunaMensal: number
  /** Em moeda de hoje (conta real): renda/INSS informados são de hoje. */
  patrimonioAlvo: number
  patrimonioAtualProjetado: number
  aporteMensalNecessario: number
  gapAporteMensal: number
  retornoRealAnualPctUsado: number
  inflacaoAnualPct: number
  retornoNominalAnualPctImplicito: number
  /** Tradução nominal (só se inflação informada): valores na data de aposentar. */
  patrimonioAlvoNominal: number | null
  rendaDesejadaNominalMensal: number | null
  /** Aporte real constante equivale a este aporte nominal no último ano. */
  aporteNominalUltimoAnoMensal: number | null
  /** Aporte necessário se o retorno real for 2/1 p.p. menor ou maior. */
  sensibilidadeRetorno: LinhaSensibilidadeAposentadoria[]
  premissas: string[]
}

export function calcularAposentadoriaAvancado(
  a: AposentadoriaAvancadoEstendido,
): ResultadoAposentadoriaAvancado {
  const inss = estimarInss(a)
  const anosAte = Math.max(0, naoNeg(a.idadeAlvo) - naoNeg(a.idadeAtual))
  const taxa = retornoRealConsistente(a)
  const base = {
    anosAteAposentadoria: anosAte,
    anosNaAposentadoria: naoNeg(a.anosRenda),
    gastoMensalDesejado: naoNeg(a.rendaDesejadaMensal),
    beneficioInssMensalA: inss.beneficioMensal,
    patrimonioAtual: naoNeg(a.patrimonioAtual),
    aporteMensalAtual: naoNeg(a.aporteAtualMensal),
  }
  const r = calcularAposentadoriaCasal({
    ...base,
    retornoRealPercentualAnual: taxa.retornoRealAnualPct,
  })

  const sensibilidadeRetorno = [-2, -1, 0, 1, 2].map((delta) => {
    const retorno = pct2(Math.max(-50, taxa.retornoRealAnualPct + delta))
    const s = calcularAposentadoriaCasal({
      ...base,
      retornoRealPercentualAnual: retorno,
    })
    return {
      retornoRealAnualPct: retorno,
      patrimonioAlvo: s.patrimonioAlvo,
      aporteMensalNecessario: s.aporteMensalNecessario,
    }
  })

  const temInflacao = a.inflacaoAnualPct != null && taxa.inflacaoAnualPct > 0
  const fatorInflacao = Math.pow(1 + taxa.inflacaoAnualPct / 100, anosAte)
  return {
    inss,
    anosAteAposentar: anosAte,
    lacunaMensal: r.lacunaMensal,
    patrimonioAlvo: r.patrimonioAlvo,
    patrimonioAtualProjetado: r.patrimonioAtualProjetado,
    aporteMensalNecessario: r.aporteMensalNecessario,
    gapAporteMensal: r.gapAporteMensal,
    retornoRealAnualPctUsado: taxa.retornoRealAnualPct,
    inflacaoAnualPct: taxa.inflacaoAnualPct,
    retornoNominalAnualPctImplicito: taxa.retornoNominalAnualPct,
    patrimonioAlvoNominal: temInflacao ? dinheiro(r.patrimonioAlvo * fatorInflacao) : null,
    rendaDesejadaNominalMensal: temInflacao
      ? dinheiro(naoNeg(a.rendaDesejadaMensal) * fatorInflacao)
      : null,
    aporteNominalUltimoAnoMensal: temInflacao
      ? dinheiro(
          r.aporteMensalNecessario *
            Math.pow(1 + taxa.inflacaoAnualPct / 100, Math.max(0, anosAte - 1)),
        )
      : null,
    sensibilidadeRetorno,
    premissas: [
      'Conta em moeda de hoje: renda desejada, INSS e aporte são valores de hoje, e o retorno é real (acima da inflação) — por isso o aporte necessário é constante em poder de compra.',
      taxa.derivadoDeNominal
        ? `Retorno real derivado do nominal informado: (1+${taxa.retornoNominalAnualPct}%)/(1+${taxa.inflacaoAnualPct}%)−1 = ${taxa.retornoRealAnualPct}% ao ano.`
        : `Retorno real informado de ${taxa.retornoRealAnualPct}% ao ano${temInflacao ? `; com inflação de ${taxa.inflacaoAnualPct}% ao ano, o nominal implícito é ${taxa.retornoNominalAnualPct}% ao ano` : ''}.`,
      ...(temInflacao
        ? [
            'Os valores nominais são a mesma conta traduzida pela inflação premissa até a data de aposentar — não são uma meta maior.',
          ]
        : ['Informe a inflação premissa para ver os valores nominais na data de aposentar.']),
    ],
  }
}

/**
 * Tabela regressiva da previdência complementar (Lei 11.053/2004), pelo
 * prazo de acumulação de CADA aporte: até 2 anos 35%; mais de 2 até 4:
 * 30%; mais de 4 até 6: 25%; mais de 6 até 8: 20%; mais de 8 até 10:
 * 15%; mais de 10: 10%.
 */
export function aliquotaRegressivaPrevidenciaPct(prazoAnos: number): number {
  const p = naoNeg(prazoAnos)
  if (p <= 2) return 35
  if (p <= 4) return 30
  if (p <= 6) return 25
  if (p <= 8) return 20
  if (p <= 10) return 15
  return 10
}

export interface ComparativoPgblVgbl {
  limiteDedutivelAnual: number
  aporteAnualConsiderado: number
  /** Aporte que de fato entra no plano, já sem o carregamento. */
  aporteLiquidoAnual: number
  totalAportado: number
  economiaFiscalAnual: number
  economiaFiscalTotal: number
  /** Economia fiscal reinvestida ao mesmo retorno (cenário, à parte). */
  economiaFiscalReinvestida: number
  valorFinalBruto: number
  ganho: number
  regimeTributacao: RegimeTributacaoPrevidencia
  /** Alíquota efetiva no resgate (IR ÷ base), conta aberta. */
  aliquotaEfetivaPgblPct: number
  aliquotaEfetivaVgblPct: number
  /** PGBL: IR sobre o total; economia fiscal somada sem rendimento. */
  liquidoPgbl: number
  /** PGBL no cenário de reinvestir a economia fiscal todo ano. */
  liquidoPgblComReinvestimento: number
  irResgatePgbl: number
  /** VGBL: sem dedução; IR no resgate só sobre o rendimento. */
  liquidoVgbl: number
  irResgateVgbl: number
  melhor: 'pgbl' | 'vgbl' | 'empate'
  alertas: string[]
}

/**
 * PGBL × VGBL com o mesmo aporte anual e o mesmo retorno (real, em moeda
 * de hoje). Aportes no fim de cada ano; resgate único no fim do período.
 * No regime regressivo, cada aporte é tributado pela sua idade no
 * resgate (o último aporte tem prazo ~0 e paga 35% — por isso aportar
 * até a véspera do resgate sai caro). Carregamento sai de cada aporte e
 * a taxa de administração corrói o saldo todo ano, nos dois planos.
 */
export function compararPgblVgbl(
  a: AposentadoriaAvancadoEstendido,
): ComparativoPgblVgbl {
  const pgbl = calcularPgblPorCpf([
    {
      nome: 'Você',
      rendaBrutaTributavelAnual: naoNeg(a.rendaBrutaTributavelAnual),
      aportePgblAnualAtual: naoNeg(a.aportePrevidenciaAnual),
      aliquotaMarginalPercentual: naoNeg(a.aliquotaMarginalPct),
      tipoDeclaracao: a.declaracaoCompleta ? 'completa' : 'simplificada',
    },
  ]).pessoas[0]

  const aporte = naoNeg(a.aportePrevidenciaAnual)
  const anos = Math.max(0, Math.round(naoNeg(a.anosAportePrevidencia)))
  const taxa = retornoRealConsistente(a)
  const retorno = taxa.retornoRealAnualPct / 100
  const carregamento = Math.min(100, naoNeg(a.carregamentoPrevidenciaPct)) / 100
  const admin = Math.min(100, naoNeg(a.taxaAdminPrevidenciaAnualPct)) / 100
  const aporteLiquido = aporte * (1 - carregamento)

  // Cada aporte (fim do ano k) rende até o resgate (fim do ano `anos`),
  // com a taxa de administração cobrada sobre o saldo a cada ano.
  const crescimentoAnual = (1 + retorno) * (1 - admin)
  let valorFinalBruto = 0
  const lotes: { valorFinal: number; principal: number; prazoAnos: number }[] = []
  for (let k = 1; k <= anos; k++) {
    const prazo = anos - k
    const valorFinal = aporteLiquido * Math.pow(crescimentoAnual, prazo)
    lotes.push({ valorFinal, principal: aporteLiquido, prazoAnos: prazo })
    valorFinalBruto += valorFinal
  }
  const totalAportado = aporte * anos
  const ganho = valorFinalBruto - aporteLiquido * anos

  const regime: RegimeTributacaoPrevidencia =
    a.regimeTributacaoPrevidencia === 'progressiva' ||
    a.regimeTributacaoPrevidencia === 'manual'
      ? a.regimeTributacaoPrevidencia
      : 'regressiva'
  const aliquotaDoLote = (prazoAnos: number): number => {
    if (regime === 'regressiva') return aliquotaRegressivaPrevidenciaPct(prazoAnos) / 100
    if (regime === 'progressiva') {
      const informada = a.aliquotaProgressivaResgatePct
      return (
        naoNeg(informada != null && informada > 0 ? informada : a.aliquotaMarginalPct) /
        100
      )
    }
    return naoNeg(a.aliquotaResgatePct) / 100
  }
  let irResgatePgbl = 0
  let irResgateVgbl = 0
  for (const lote of lotes) {
    const aliq = aliquotaDoLote(lote.prazoAnos)
    irResgatePgbl += lote.valorFinal * aliq
    irResgateVgbl += Math.max(0, lote.valorFinal - lote.principal) * aliq
  }

  const dedutivelPorAno = a.declaracaoCompleta
    ? Math.min(aporte, pgbl.limiteDedutivelAnual)
    : 0
  const economiaFiscalAnual = (dedutivelPorAno * naoNeg(a.aliquotaMarginalPct)) / 100
  const economiaFiscalTotal = economiaFiscalAnual * anos
  // Cenário: restituição reinvestida no fim de cada ano, ao mesmo retorno
  // real (sem carregamento/admin — premissa mostrada; IR desse reinvestimento
  // fora do plano não entra).
  let economiaFiscalReinvestida = 0
  for (let k = 1; k <= anos; k++) {
    economiaFiscalReinvestida +=
      economiaFiscalAnual * Math.pow(1 + retorno, anos - k)
  }

  const liquidoPgbl = valorFinalBruto - irResgatePgbl + economiaFiscalTotal
  const liquidoPgblComReinvestimento =
    valorFinalBruto - irResgatePgbl + economiaFiscalReinvestida
  const liquidoVgbl = valorFinalBruto - irResgateVgbl
  const pgblComparado = a.reinvestirEconomiaFiscal
    ? liquidoPgblComReinvestimento
    : liquidoPgbl

  const alertas: string[] = []
  if (!a.declaracaoCompleta) {
    alertas.push(
      'Na declaração simplificada o PGBL não deduz nada — o benefício fiscal é zero e o VGBL tende a ganhar.',
    )
  }
  if (
    a.declaracaoCompleta &&
    aporte > pgbl.limiteDedutivelAnual &&
    pgbl.limiteDedutivelAnual > 0
  ) {
    alertas.push(
      'Parte do aporte passa do limite de 12% e não deduz; esse excedente costuma render mais no VGBL.',
    )
  }
  if (regime === 'regressiva') {
    alertas.push(
      'Regime regressivo por prazo de cada aporte (35% até 2 anos … 10% acima de 10): os aportes recentes pagam a alíquota alta — resgate único no fim do período, aportes no fim de cada ano.',
    )
  } else if (regime === 'progressiva') {
    alertas.push(
      'Regime progressivo estimado pela alíquota informada sobre o resgate; na prática incide a tabela progressiva (com antecipação de 15% e ajuste na declaração) — confira antes de escolher, a opção é em geral irretratável.',
    )
  } else {
    alertas.push(
      'Alíquota de resgate manual aplicada sobre tudo: é uma simplificação sua, não a tabela regressiva por prazo.',
    )
  }
  alertas.push(
    a.reinvestirEconomiaFiscal
      ? 'Cenário com a economia fiscal reinvestida ao mesmo retorno real (sem taxas nem IR desse reinvestimento).'
      : 'A economia fiscal foi somada sem rendimento; o cenário reinvestindo a restituição aparece ao lado.',
  )
  alertas.push(
    carregamento > 0 || admin > 0
      ? `Carregamento de ${naoNeg(a.carregamentoPrevidenciaPct)}% por aporte e administração de ${naoNeg(a.taxaAdminPrevidenciaAnualPct)}% ao ano sobre o saldo já descontados nos dois planos.`
      : 'Carregamento e taxa de administração estão zerados nas premissas — planos reais cobram, e isso pesa muito no resultado.',
  )

  return {
    limiteDedutivelAnual: pgbl.limiteDedutivelAnual,
    aporteAnualConsiderado: dinheiro(aporte),
    aporteLiquidoAnual: dinheiro(aporteLiquido),
    totalAportado: dinheiro(totalAportado),
    economiaFiscalAnual: dinheiro(economiaFiscalAnual),
    economiaFiscalTotal: dinheiro(economiaFiscalTotal),
    economiaFiscalReinvestida: dinheiro(economiaFiscalReinvestida),
    valorFinalBruto: dinheiro(valorFinalBruto),
    ganho: dinheiro(ganho),
    regimeTributacao: regime,
    aliquotaEfetivaPgblPct:
      valorFinalBruto > 0 ? pct2((irResgatePgbl / valorFinalBruto) * 100) : 0,
    aliquotaEfetivaVgblPct:
      ganho > 0 ? pct2((irResgateVgbl / ganho) * 100) : 0,
    liquidoPgbl: dinheiro(liquidoPgbl),
    liquidoPgblComReinvestimento: dinheiro(liquidoPgblComReinvestimento),
    irResgatePgbl: dinheiro(irResgatePgbl),
    liquidoVgbl: dinheiro(liquidoVgbl),
    irResgateVgbl: dinheiro(irResgateVgbl),
    melhor:
      Math.abs(pgblComparado - liquidoVgbl) < 0.01
        ? 'empate'
        : pgblComparado > liquidoVgbl
          ? 'pgbl'
          : 'vgbl',
    alertas,
  }
}
