import type { ConfiguracaoImpostos, FaixaImposto } from './types'

/**
 * Ponto de partida editável, baseado na última tabela oficial conhecida (Receita Federal / INSS, referência 2025).
 * NÃO é fonte oficial — confira os valores atuais antes de usar para decisões importantes, pois o governo
 * revisa essas tabelas todo ano (e pode haver mudanças de 2026 em diante, como a isenção de IR até R$5.000,
 * ainda não refletida aqui).
 */
export const CONFIGURACAO_IMPOSTOS_PADRAO: Omit<ConfiguracaoImpostos, 'id'> = {
  anoReferencia: 2025,
  inss: [
    { ateValor: 1518.0, aliquota: 0.075 },
    { ateValor: 2793.88, aliquota: 0.09 },
    { ateValor: 4190.83, aliquota: 0.12 },
    { ateValor: 8157.41, aliquota: 0.14 },
  ],
  irrf: [
    { ateValor: 2259.2, aliquota: 0 },
    { ateValor: 2826.65, aliquota: 0.075 },
    { ateValor: 3751.05, aliquota: 0.15 },
    { ateValor: 4664.68, aliquota: 0.225 },
    { ateValor: null, aliquota: 0.275 },
  ],
  deducaoPorDependenteIRRF: 189.59,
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

export interface ResultadoSalarioCLT {
  bruto: number
  inss: number
  baseIRRF: number
  deducaoDependentes: number
  irrf: number
  liquido: number
  aliquotaEfetivaTotal: number
}

export function calcularSalarioLiquido(
  bruto: number,
  numeroDependentes: number,
  config: ConfiguracaoImpostos,
): ResultadoSalarioCLT {
  const inss = calcularImpostoProgressivo(bruto, config.inss)
  const deducaoDependentes = Math.max(0, numeroDependentes) * config.deducaoPorDependenteIRRF
  const baseIRRF = Math.max(0, bruto - inss - deducaoDependentes)
  const irrf = calcularImpostoProgressivo(baseIRRF, config.irrf)
  const liquido = bruto - inss - irrf

  return {
    bruto,
    inss,
    baseIRRF,
    deducaoDependentes,
    irrf,
    liquido,
    aliquotaEfetivaTotal: bruto > 0 ? (inss + irrf) / bruto : 0,
  }
}
