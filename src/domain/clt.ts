import type { ConfiguracaoImpostos, FaixaImposto } from './types'

/**
 * Tabelas de folha CLT — padrões de 2026, conferidos em 27/12/2026:
 * - INSS 2026: Portaria MPS/MF nº 13/2026 (gov.br/inss) — faixas até
 *   R$ 1.621,00 / 2.902,84 / 4.354,27 / 8.475,55, alíquotas 7,5/9/12/14%.
 * - IR mensal 2026 (Receita Federal, Tributação 2026): base isenta até
 *   R$ 2.428,80; faixas 2.826,65 / 3.751,05 / 4.664,68; dependente
 *   R$ 189,59; desconto simplificado mensal de R$ 607,20 (substitui as
 *   deduções legais quando for mais vantajoso).
 * - Lei nº 15.270/2025 (redutor mensal): rendimentos tributáveis até
 *   R$ 5.000,00 têm redução de até R$ 312,89 (zera o imposto); de
 *   R$ 5.000,01 a R$ 7.350,00, redução = 978,62 − 0,133145 × rendimento;
 *   acima disso, sem redução. A redução nunca passa do imposto apurado.
 *
 * Tudo continua premissa editável e rotulada pelo ano: o governo revisa as
 * tabelas todo ano, então confira os valores vigentes antes de decidir.
 */

/** Premissas do redutor da Lei 15.270/2025 (mensal ou anual, conforme o uso). */
export interface PremissasRedutor {
  /** Rendimento até aqui: redução máxima (zera o imposto típico). */
  limiteIsencao: number
  /** Redução máxima na faixa de isenção. */
  reducaoMaxima: number
  /** Acima deste rendimento não há redução. */
  limiteFinal: number
  /** Faixa intermediária: redução = constante − coeficiente × rendimento. */
  constante: number
  coeficiente: number
}

export const REDUTOR_MENSAL_2026: PremissasRedutor = {
  limiteIsencao: 5000,
  reducaoMaxima: 312.89,
  limiteFinal: 7350,
  constante: 978.62,
  coeficiente: 0.133145,
}

export const REDUTOR_ANUAL_2026: PremissasRedutor = {
  limiteIsencao: 60000,
  reducaoMaxima: 2694.15,
  limiteFinal: 88200,
  constante: 8429.73,
  coeficiente: 0.095575,
}

/**
 * Configuração de impostos com as premissas de 2026. Os campos novos são
 * opcionais para não quebrar configurações antigas salvas (Dexie/backup):
 * sem eles, valem os padrões de 2026 quando `anoReferencia >= 2026`; para
 * anos anteriores, desconto simplificado e redutor ficam desligados
 * (comportamento antigo preservado).
 */
export interface ConfiguracaoImpostosCompleta extends ConfiguracaoImpostos {
  /** Desconto simplificado mensal do IRRF (substitui as deduções legais). */
  descontoSimplificadoMensalIRRF?: number
  /** Premissas do redutor mensal da Lei 15.270/2025. */
  redutorMensal?: PremissasRedutor
}

export const FAIXAS_INSS_2026: FaixaImposto[] = [
  { ateValor: 1621.0, aliquota: 0.075 },
  { ateValor: 2902.84, aliquota: 0.09 },
  { ateValor: 4354.27, aliquota: 0.12 },
  { ateValor: 8475.55, aliquota: 0.14 },
]

export const FAIXAS_IRRF_MENSAL_2026: FaixaImposto[] = [
  { ateValor: 2428.8, aliquota: 0 },
  { ateValor: 2826.65, aliquota: 0.075 },
  { ateValor: 3751.05, aliquota: 0.15 },
  { ateValor: 4664.68, aliquota: 0.225 },
  { ateValor: null, aliquota: 0.275 },
]

export const CONFIGURACAO_IMPOSTOS_PADRAO: Omit<ConfiguracaoImpostosCompleta, 'id'> = {
  anoReferencia: 2026,
  inss: FAIXAS_INSS_2026,
  irrf: FAIXAS_IRRF_MENSAL_2026,
  deducaoPorDependenteIRRF: 189.59,
  descontoSimplificadoMensalIRRF: 607.2,
  redutorMensal: REDUTOR_MENSAL_2026,
}

/** Padrão antigo (2025), só para reconhecer e migrar quem nunca editou. */
const PADRAO_2025 = {
  anoReferencia: 2025,
  inss: [
    { ateValor: 1518.0, aliquota: 0.075 },
    { ateValor: 2793.88, aliquota: 0.09 },
    { ateValor: 4190.83, aliquota: 0.12 },
    { ateValor: 8157.41, aliquota: 0.14 },
  ] as FaixaImposto[],
  irrf: [
    { ateValor: 2259.2, aliquota: 0 },
    { ateValor: 2826.65, aliquota: 0.075 },
    { ateValor: 3751.05, aliquota: 0.15 },
    { ateValor: 4664.68, aliquota: 0.225 },
    { ateValor: null, aliquota: 0.275 },
  ] as FaixaImposto[],
  deducaoPorDependenteIRRF: 189.59,
}

function faixasIguais(a: FaixaImposto[] | undefined, b: FaixaImposto[]): boolean {
  return (
    Array.isArray(a) &&
    a.length === b.length &&
    a.every(
      (f, i) =>
        (f.ateValor == null && b[i].ateValor == null
          ? true
          : Math.abs((f.ateValor ?? NaN) - (b[i].ateValor ?? NaN)) < 0.005) &&
        Math.abs(f.aliquota - b[i].aliquota) < 1e-9,
    )
  )
}

/**
 * Migração do estado antigo: se a configuração salva é exatamente o padrão
 * 2025 (ano + faixas + dedução, sem edição do usuário), troca pelos padrões
 * 2026 preservando o `id`. Qualquer edição do usuário é mantida como está.
 */
export function migrarConfiguracaoImpostosPadrao2025<T extends ConfiguracaoImpostos>(
  config: T,
): T & ConfiguracaoImpostosCompleta {
  const ehPadrao2025 =
    config.anoReferencia === PADRAO_2025.anoReferencia &&
    faixasIguais(config.inss, PADRAO_2025.inss) &&
    faixasIguais(config.irrf, PADRAO_2025.irrf) &&
    Math.abs(config.deducaoPorDependenteIRRF - PADRAO_2025.deducaoPorDependenteIRRF) < 0.005
  if (!ehPadrao2025) return config
  return { ...config, ...CONFIGURACAO_IMPOSTOS_PADRAO, id: config.id }
}

/** Arredonda para centavos (meio centavo para cima, sem erro de float). */
export function arredondarCentavos(v: number): number {
  if (!Number.isFinite(v)) return 0
  const sinal = v < 0 ? -1 : 1
  return (sinal * Math.round(Math.abs(v) * 100 + 1e-6)) / 100
}

/**
 * Imposto progressivo por faixas: cada faixa tributa só a parte do valor que cai dentro dela.
 * Funciona tanto para tabelas com teto (INSS: última faixa com ateValor definido) quanto sem teto
 * (IRRF: última faixa com ateValor null, tributa tudo acima do limite anterior).
 */
export function calcularImpostoProgressivo(base: number, faixas: FaixaImposto[]): number {
  if (base <= 0) return 0
  let imposto = 0
  let limiteAnterior = 0

  for (const faixa of faixas) {
    if (base <= limiteAnterior) break
    const limite = faixa.ateValor ?? base
    const valorNaFaixa = Math.min(base, limite) - limiteAnterior
    if (valorNaFaixa > 0) imposto += valorNaFaixa * faixa.aliquota
    limiteAnterior = limite
  }

  return imposto
}

/** Detalhe faixa a faixa do imposto progressivo (conta aberta). */
export interface DetalheFaixa {
  de: number
  ate: number | null
  valorNaFaixa: number
  aliquotaPct: number
  imposto: number
}

export function detalharImpostoProgressivo(
  base: number,
  faixas: FaixaImposto[],
): DetalheFaixa[] {
  const detalhe: DetalheFaixa[] = []
  let limiteAnterior = 0
  for (const faixa of faixas) {
    if (base <= limiteAnterior) break
    const limite = faixa.ateValor ?? base
    const valorNaFaixa = Math.min(base, limite) - limiteAnterior
    if (valorNaFaixa > 0) {
      detalhe.push({
        de: arredondarCentavos(limiteAnterior),
        ate: faixa.ateValor,
        valorNaFaixa: arredondarCentavos(valorNaFaixa),
        aliquotaPct: faixa.aliquota * 100,
        imposto: arredondarCentavos(valorNaFaixa * faixa.aliquota),
      })
    }
    limiteAnterior = limite
  }
  return detalhe
}

/**
 * Redução da Lei 15.270/2025 sobre o imposto apurado, a partir do
 * rendimento tributável (antes das deduções). Limitada ao imposto.
 */
export function calcularRedutorLei15270(
  rendimentoTributavel: number,
  impostoApurado: number,
  premissas: PremissasRedutor,
): number {
  const rendimento = Math.max(0, rendimentoTributavel)
  let reducao = 0
  if (rendimento <= premissas.limiteIsencao) {
    reducao = premissas.reducaoMaxima
  } else if (rendimento <= premissas.limiteFinal) {
    reducao = premissas.constante - premissas.coeficiente * rendimento
  }
  return arredondarCentavos(Math.min(Math.max(0, reducao), Math.max(0, impostoApurado)))
}

export interface ResultadoSalarioCLT {
  bruto: number
  inss: number
  baseIRRF: number
  deducaoDependentes: number
  /** Deduções legais consideradas: INSS + dependentes. */
  deducoesLegais: number
  /** Premissa do desconto simplificado mensal (0 = desligado). */
  descontoSimplificadoMensal: number
  /** Dedução efetivamente aplicada à base (a mais vantajosa). */
  deducaoAplicada: number
  metodoDeducao: 'simplificado' | 'deducoes-legais'
  /** Imposto pela tabela, antes do redutor da Lei 15.270/2025. */
  irrfAntesRedutor: number
  /** Redução da Lei 15.270/2025 aplicada (limitada ao imposto). */
  redutorLei15270: number
  irrf: number
  liquido: number
  aliquotaEfetivaTotal: number
  /** Conta aberta, linha a linha, para exibir na tela. */
  contaAberta: { rotulo: string; valor: number }[]
}

export function calcularSalarioLiquido(
  bruto: number,
  numeroDependentes: number,
  config: ConfiguracaoImpostosCompleta,
): ResultadoSalarioCLT {
  const brutoCentavos = arredondarCentavos(Math.max(0, bruto))
  const inss = arredondarCentavos(calcularImpostoProgressivo(brutoCentavos, config.inss))
  const dependentes = Math.max(0, Math.floor(numeroDependentes) || 0)
  const deducaoDependentes = arredondarCentavos(
    dependentes * Math.max(0, config.deducaoPorDependenteIRRF || 0),
  )
  const deducoesLegais = arredondarCentavos(inss + deducaoDependentes)

  // Desconto simplificado mensal × deduções legais: vale o mais vantajoso
  // (maior dedução = menor base). Sem premissa salva, padrão 2026 só a
  // partir do ano de referência 2026.
  const descontoSimplificadoMensal = arredondarCentavos(
    Math.max(
      0,
      config.descontoSimplificadoMensalIRRF ??
        (config.anoReferencia >= 2026
          ? CONFIGURACAO_IMPOSTOS_PADRAO.descontoSimplificadoMensalIRRF!
          : 0),
    ),
  )
  const usaSimplificado = descontoSimplificadoMensal > deducoesLegais
  const deducaoAplicada = usaSimplificado ? descontoSimplificadoMensal : deducoesLegais
  const baseIRRF = arredondarCentavos(Math.max(0, brutoCentavos - deducaoAplicada))
  const irrfAntesRedutor = arredondarCentavos(
    calcularImpostoProgressivo(baseIRRF, config.irrf),
  )
  const premissasRedutor =
    config.redutorMensal ?? (config.anoReferencia >= 2026 ? REDUTOR_MENSAL_2026 : null)
  const redutorLei15270 = premissasRedutor
    ? calcularRedutorLei15270(brutoCentavos, irrfAntesRedutor, premissasRedutor)
    : 0
  const irrf = arredondarCentavos(irrfAntesRedutor - redutorLei15270)
  const liquido = arredondarCentavos(brutoCentavos - inss - irrf)

  const contaAberta = [
    { rotulo: 'Salário bruto', valor: brutoCentavos },
    { rotulo: '(–) INSS', valor: -inss },
    {
      rotulo: usaSimplificado
        ? `(–) Desconto simplificado mensal (mais vantajoso que INSS + dependentes = ${deducoesLegais.toFixed(2).replace('.', ',')})`
        : '(–) Deduções legais (INSS + dependentes)',
      valor: -deducaoAplicada,
    },
    { rotulo: 'Base de cálculo do IRRF', valor: baseIRRF },
    { rotulo: 'IRRF pela tabela, antes do redutor', valor: irrfAntesRedutor },
    { rotulo: '(–) Redutor da Lei 15.270/2025', valor: -redutorLei15270 },
    { rotulo: '(–) IRRF final', valor: -irrf },
    { rotulo: 'Salário líquido', valor: liquido },
  ]

  return {
    bruto: brutoCentavos,
    inss,
    baseIRRF,
    deducaoDependentes,
    deducoesLegais,
    descontoSimplificadoMensal,
    deducaoAplicada,
    metodoDeducao: usaSimplificado ? 'simplificado' : 'deducoes-legais',
    irrfAntesRedutor,
    redutorLei15270,
    irrf,
    liquido,
    aliquotaEfetivaTotal: brutoCentavos > 0 ? (inss + irrf) / brutoCentavos : 0,
    contaAberta,
  }
}
