import { calcularAposentadoriaCasal, calcularPgblPorCpf } from './casalProsperar'
import type { AposentadoriaAvancado } from './avancadoEstado'

/**
 * Aposentadoria completa: INSS estimado com premissas visíveis, renda
 * desejada, aporte necessário (reaproveita `calcularAposentadoriaCasal`)
 * e PGBL × VGBL (reaproveita `calcularPgblPorCpf` para o benefício de 12%).
 * Tudo estimativa — regra do INSS muda e cada histórico é um caso.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)

export interface InssEstimado {
  beneficioMensal: number
  mediaContribuicao: number
  coeficientePct: number
  manual: boolean
  premissas: string[]
}

/**
 * Estimativa simples pela regra geral pós-reforma: média dos salários de
 * contribuição (limitada ao teto) × coeficiente de 60% + 2% por ano de
 * contribuição acima de 20, até 100%; resultado entre piso e teto.
 * Não considera idade mínima, pedágio, fator previdenciário nem revisões.
 */
export function estimarInss(a: AposentadoriaAvancado): InssEstimado {
  const teto = naoNeg(a.tetoInssMensal)
  const piso = naoNeg(a.pisoInssMensal)
  if (a.inssManualMensal > 0) {
    return {
      beneficioMensal: dinheiro(a.inssManualMensal),
      mediaContribuicao: dinheiro(Math.min(naoNeg(a.salarioContribuicaoMensal), teto || Infinity)),
      coeficientePct: 0,
      manual: true,
      premissas: ['Benefício informado por você (simulação do Meu INSS, por exemplo) — sem estimativa automática.'],
    }
  }
  const media = teto > 0 ? Math.min(naoNeg(a.salarioContribuicaoMensal), teto) : naoNeg(a.salarioContribuicaoMensal)
  const anos = naoNeg(a.anosContribuicao)
  const coeficientePct = Math.min(100, 60 + 2 * Math.max(0, anos - 20))
  let beneficio = (media * coeficientePct) / 100
  if (piso > 0) beneficio = Math.max(beneficio, Math.min(piso, teto || piso))
  if (teto > 0) beneficio = Math.min(beneficio, teto)
  return {
    beneficioMensal: dinheiro(beneficio),
    mediaContribuicao: dinheiro(media),
    coeficientePct,
    manual: false,
    premissas: [
      'Média de contribuição limitada ao teto informado.',
      `Coeficiente de ${coeficientePct}% (60% + 2% por ano acima de 20 anos de contribuição, regra geral pós-reforma).`,
      'Não considera idade mínima, pedágios, tempo especial nem mudanças futuras da regra.',
      'Confira a simulação oficial no Meu INSS antes de decidir.',
    ],
  }
}

export interface ResultadoAposentadoriaAvancado {
  inss: InssEstimado
  anosAteAposentar: number
  lacunaMensal: number
  patrimonioAlvo: number
  patrimonioAtualProjetado: number
  aporteMensalNecessario: number
  gapAporteMensal: number
}

export function calcularAposentadoriaAvancado(
  a: AposentadoriaAvancado,
): ResultadoAposentadoriaAvancado {
  const inss = estimarInss(a)
  const anosAte = Math.max(0, naoNeg(a.idadeAlvo) - naoNeg(a.idadeAtual))
  const r = calcularAposentadoriaCasal({
    anosAteAposentadoria: anosAte,
    anosNaAposentadoria: naoNeg(a.anosRenda),
    gastoMensalDesejado: naoNeg(a.rendaDesejadaMensal),
    beneficioInssMensalA: inss.beneficioMensal,
    patrimonioAtual: naoNeg(a.patrimonioAtual),
    retornoRealPercentualAnual: a.retornoRealAnualPct,
    aporteMensalAtual: naoNeg(a.aporteAtualMensal),
  })
  return {
    inss,
    anosAteAposentar: anosAte,
    lacunaMensal: r.lacunaMensal,
    patrimonioAlvo: r.patrimonioAlvo,
    patrimonioAtualProjetado: r.patrimonioAtualProjetado,
    aporteMensalNecessario: r.aporteMensalNecessario,
    gapAporteMensal: r.gapAporteMensal,
  }
}

export interface ComparativoPgblVgbl {
  limiteDedutivelAnual: number
  aporteAnualConsiderado: number
  economiaFiscalAnual: number
  economiaFiscalTotal: number
  valorFinalBruto: number
  /** PGBL: IR no resgate sobre o total; soma a economia fiscal (sem rendimento dela). */
  liquidoPgbl: number
  irResgatePgbl: number
  /** VGBL: sem dedução; IR no resgate só sobre o rendimento. */
  liquidoVgbl: number
  irResgateVgbl: number
  melhor: 'pgbl' | 'vgbl' | 'empate'
  alertas: string[]
}

/**
 * PGBL × VGBL com o mesmo aporte anual e o mesmo retorno: o PGBL só ganha
 * pelo benefício fiscal de até 12% na declaração completa; no resgate o IR
 * dele incide sobre tudo, o do VGBL só sobre o ganho.
 */
export function compararPgblVgbl(a: AposentadoriaAvancado): ComparativoPgblVgbl {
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
  const taxaAnual = (Number.isFinite(a.retornoRealAnualPct) ? a.retornoRealAnualPct : 0) / 100
  // Aportes no fim de cada ano (anuidade comum).
  const valorFinalBruto =
    taxaAnual === 0
      ? aporte * anos
      : aporte * ((Math.pow(1 + taxaAnual, anos) - 1) / taxaAnual)
  const totalAportado = aporte * anos
  const ganho = Math.max(0, valorFinalBruto - totalAportado)
  const aliquotaResgate = naoNeg(a.aliquotaResgatePct) / 100

  const dedutivelPorAno = a.declaracaoCompleta
    ? Math.min(aporte, pgbl.limiteDedutivelAnual)
    : 0
  const economiaFiscalAnual = (dedutivelPorAno * naoNeg(a.aliquotaMarginalPct)) / 100
  const economiaFiscalTotal = economiaFiscalAnual * anos

  const irResgatePgbl = valorFinalBruto * aliquotaResgate
  const irResgateVgbl = ganho * aliquotaResgate
  const liquidoPgbl = valorFinalBruto - irResgatePgbl + economiaFiscalTotal
  const liquidoVgbl = valorFinalBruto - irResgateVgbl

  const alertas: string[] = []
  if (!a.declaracaoCompleta) {
    alertas.push('Na declaração simplificada o PGBL não deduz nada — o benefício fiscal é zero e o VGBL tende a ganhar.')
  }
  if (a.declaracaoCompleta && aporte > pgbl.limiteDedutivelAnual && pgbl.limiteDedutivelAnual > 0) {
    alertas.push('Parte do aporte passa do limite de 12% e não deduz; esse excedente costuma render mais no VGBL.')
  }
  alertas.push('A economia fiscal foi somada sem rendimento; se você reinvestir a restituição, o PGBL melhora.')
  alertas.push('Taxas de carregamento/administração do plano não entraram — elas pesam muito no resultado.')

  return {
    limiteDedutivelAnual: pgbl.limiteDedutivelAnual,
    aporteAnualConsiderado: dinheiro(aporte),
    economiaFiscalAnual: dinheiro(economiaFiscalAnual),
    economiaFiscalTotal: dinheiro(economiaFiscalTotal),
    valorFinalBruto: dinheiro(valorFinalBruto),
    liquidoPgbl: dinheiro(liquidoPgbl),
    irResgatePgbl: dinheiro(irResgatePgbl),
    liquidoVgbl: dinheiro(liquidoVgbl),
    irResgateVgbl: dinheiro(irResgateVgbl),
    melhor:
      Math.abs(liquidoPgbl - liquidoVgbl) < 0.01
        ? 'empate'
        : liquidoPgbl > liquidoVgbl
          ? 'pgbl'
          : 'vgbl',
    alertas,
  }
}
