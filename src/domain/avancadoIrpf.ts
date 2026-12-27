import {
  REDUTOR_ANUAL_2026,
  REDUTOR_MENSAL_2026,
  arredondarCentavos,
  calcularImpostoProgressivo,
  calcularRedutorLei15270,
  detalharImpostoProgressivo,
  type DetalheFaixa,
} from './clt'
import type { FaixaImposto } from './types'
import { FAIXAS_GANHO_CAPITAL, FAIXAS_IR_MENSAIS_2026, type IrpfAvancado } from './avancadoEstado'

/**
 * IRPF: simulador simplificada × completa, ganho de capital e carnê-leão
 * de freelance. Tabelas e tetos são premissas parametrizadas com ano
 * rotulado (estado.irpf) — isto ajuda a enxergar a ordem de grandeza,
 * não substitui contador nem o programa da Receita.
 *
 * Padrões 2026 (conferidos em 27/12/2026): tabela anual com base isenta de
 * R$ 29.145,60, dependente R$ 2.275,08/ano, educação até R$ 3.561,50 por
 * pessoa, desconto simplificado de 20% com teto de R$ 17.640,00 e redutor
 * anual da Lei 15.270/2025 (rendimentos até R$ 60.000,00: redução de até
 * R$ 2.694,15; de R$ 60.000,01 a R$ 88.200,00: 8.429,73 − 0,095575 ×
 * rendimento; acima: zero; sempre limitado ao imposto apurado).
 * O redutor só é aplicado a partir do ano de referência 2026.
 */

const dinheiro = arredondarCentavos
const naoNeg = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)

export interface LadoDeclaracao {
  baseCalculo: number
  deducoes: number
  /** Imposto pela tabela, antes do redutor da Lei 15.270/2025. */
  impostoAntesRedutor: number
  /** Redução da Lei 15.270/2025 aplicada (limitada ao imposto). */
  redutorLei15270: number
  imposto: number
  /** Imposto menos o já retido: positivo = a pagar; negativo = restituição. */
  saldo: number
}

export interface ResultadoIrpf {
  anoReferencia: number
  rendaTributavelAnual: number
  completa: LadoDeclaracao & {
    detalhe: { rotulo: string; valor: number }[]
    pgblDedutivel: number
    educacaoDedutivel: number
  }
  simplificada: LadoDeclaracao & { desconto: number }
  melhor: 'completa' | 'simplificada' | 'empate'
  /** Quanto a melhor opção economiza em relação à outra. */
  economiaDaMelhor: number
  aliquotaEfetivaPct: number
  avisos: string[]
}

export function simularIrpf(ir: IrpfAvancado): ResultadoIrpf {
  const renda = dinheiro(naoNeg(ir.rendaTributavelAnual))
  const dependentes = Math.floor(naoNeg(ir.dependentes))
  const pgblDedutivel = dinheiro(Math.min(naoNeg(ir.pgblAnual), renda * 0.12))
  const educacaoDedutivel = dinheiro(
    Math.min(
      naoNeg(ir.educacaoAnual),
      naoNeg(ir.limiteEducacaoPorPessoa) * (1 + dependentes),
    ),
  )
  const detalhe = [
    { rotulo: 'INSS', valor: dinheiro(naoNeg(ir.inssAnual)) },
    {
      rotulo: `Dependentes (${dependentes})`,
      valor: dinheiro(dependentes * naoNeg(ir.deducaoDependenteAnual)),
    },
    { rotulo: 'Saúde', valor: dinheiro(naoNeg(ir.saudeAnual)) },
    { rotulo: 'Educação (com teto por pessoa)', valor: educacaoDedutivel },
    { rotulo: 'PGBL (até 12% da renda)', valor: pgblDedutivel },
    { rotulo: 'Outras deduções', valor: dinheiro(naoNeg(ir.outrasDeducoes)) },
  ]
  const deducoesCompleta = dinheiro(detalhe.reduce((s, d) => s + d.valor, 0))
  const baseCompleta = dinheiro(Math.max(0, renda - deducoesCompleta))
  const impostoCompletaAntes = dinheiro(
    calcularImpostoProgressivo(baseCompleta, ir.faixasAnuais),
  )

  const desconto = dinheiro(
    Math.min(
      (renda * naoNeg(ir.descontoSimplificadoPct)) / 100,
      naoNeg(ir.tetoDescontoSimplificado) || Infinity,
    ),
  )
  const baseSimplificada = dinheiro(Math.max(0, renda - desconto))
  const impostoSimplificadaAntes = dinheiro(
    calcularImpostoProgressivo(baseSimplificada, ir.faixasAnuais),
  )

  // Redutor anual da Lei 15.270/2025: incide sobre o imposto apurado em
  // cada modelo, calculado a partir do rendimento tributável anual
  // (antes das deduções) e limitado ao imposto de cada lado.
  const premissasRedutorAnual =
    ir.anoReferencia >= 2026 ? (ir.redutorAnual ?? REDUTOR_ANUAL_2026) : null
  const aplicaRedutor = premissasRedutorAnual != null
  const redutorCompleta = premissasRedutorAnual
    ? calcularRedutorLei15270(renda, impostoCompletaAntes, premissasRedutorAnual)
    : 0
  const redutorSimplificada = premissasRedutorAnual
    ? calcularRedutorLei15270(renda, impostoSimplificadaAntes, premissasRedutorAnual)
    : 0
  const impostoCompleta = dinheiro(impostoCompletaAntes - redutorCompleta)
  const impostoSimplificada = dinheiro(impostoSimplificadaAntes - redutorSimplificada)

  const retido = naoNeg(ir.irRetidoFonteAnual)
  const diferenca = dinheiro(impostoSimplificada - impostoCompleta)
  const melhor: ResultadoIrpf['melhor'] =
    Math.abs(diferenca) < 0.01 ? 'empate' : diferenca > 0 ? 'completa' : 'simplificada'
  const impostoMelhor = Math.min(impostoCompleta, impostoSimplificada)

  return {
    anoReferencia: ir.anoReferencia,
    rendaTributavelAnual: renda,
    completa: {
      baseCalculo: baseCompleta,
      deducoes: deducoesCompleta,
      impostoAntesRedutor: impostoCompletaAntes,
      redutorLei15270: redutorCompleta,
      imposto: impostoCompleta,
      saldo: dinheiro(impostoCompleta - retido),
      detalhe,
      pgblDedutivel,
      educacaoDedutivel,
    },
    simplificada: {
      baseCalculo: baseSimplificada,
      deducoes: desconto,
      impostoAntesRedutor: impostoSimplificadaAntes,
      redutorLei15270: redutorSimplificada,
      imposto: impostoSimplificada,
      saldo: dinheiro(impostoSimplificada - retido),
      desconto,
    },
    melhor,
    economiaDaMelhor: dinheiro(Math.abs(diferenca)),
    aliquotaEfetivaPct: renda > 0 ? Math.round((impostoMelhor / renda) * 1000) / 10 : 0,
    avisos: [
      `Tabelas e tetos de referência ${ir.anoReferencia} (premissas editáveis) — confira os valores do ano da declaração.`,
      ...(aplicaRedutor
        ? [
            'Redutor anual da Lei 15.270/2025 aplicado sobre o imposto apurado (rendimentos até R$ 60.000,00 zeram o imposto típico; redução parcial até R$ 88.200,00).',
          ]
        : []),
      'Não considera rendimentos isentos/exclusivos, pensão, aluguéis nem compensações específicas.',
      'Isto não é um contador: para declarar, use o programa da Receita ou um profissional.',
    ],
  }
}

export interface ResultadoGanhoCapital {
  lucro: number
  imposto: number
  /** Alíquota efetiva sobre o lucro (imposto ÷ lucro), em %. */
  aliquotaPct: number
  aliquotaEfetivaPct: number
  isento: boolean
  /** Quanto do lucro caiu em cada faixa e o imposto de cada uma. */
  detalhePorFaixa: DetalheFaixa[]
  /** Isenções comuns, para conferir antes de marcar "isento". */
  isencoesExplicadas: string[]
}

export const ISENCOES_GANHO_CAPITAL: string[] = [
  'Único imóvel residencial vendido por até R$ 440.000,00, sem outra alienação de imóvel nos 5 anos anteriores (Lei 9.250/1995, art. 23).',
  'Bens e direitos de pequeno valor: alienações até R$ 35.000,00 no mês (R$ 20.000,00 para ações negociadas fora de bolsa), fora as exceções legais.',
  'Reinvestimento do produto da venda de imóvel residencial em outro imóvel residencial no Brasil em até 180 dias (Lei 11.196/2005, art. 39), uma vez a cada 5 anos.',
  'Cada isenção tem condições próprias — confirme no programa GCAP da Receita ou com um contador antes de considerar o ganho isento.',
]

export function calcularGanhoCapital(ir: IrpfAvancado): ResultadoGanhoCapital {
  const g = ir.ganhoCapital
  const lucro = dinheiro(Math.max(0, naoNeg(g.valorVenda) - naoNeg(g.custoAquisicao)))
  // Progressivo por faixa do lucro (Lei 8.981/1995, art. 21): 15% até
  // R$ 5 mi, 17,5% de 5 a 10 mi, 20% de 10 a 30 mi, 22,5% acima — cada
  // alíquota só sobre a parte do lucro dentro da faixa.
  const faixas =
    Array.isArray(g.faixas) && g.faixas.length > 0 ? g.faixas : FAIXAS_GANHO_CAPITAL
  const detalhePorFaixa = detalharImpostoProgressivo(lucro, faixas)
  const imposto = g.isento ? 0 : dinheiro(calcularImpostoProgressivo(lucro, faixas))
  const aliquotaEfetivaPct =
    lucro > 0 ? Math.round((imposto / lucro) * 10000) / 100 : 0
  return {
    lucro,
    imposto,
    aliquotaPct: aliquotaEfetivaPct,
    aliquotaEfetivaPct,
    isento: g.isento,
    detalhePorFaixa,
    isencoesExplicadas: ISENCOES_GANHO_CAPITAL,
  }
}

export interface ResultadoCarneLeao {
  receitaMensal: number
  despesasLivroCaixaMensal: number
  inssMensal: number
  dependentes: number
  deducaoDependentes: number
  /** Receita menos livro-caixa: é sobre ele que o redutor é calculado. */
  rendimentoTributavelMensal: number
  baseMensal: number
  /** Imposto pela tabela mensal, antes do redutor. */
  impostoAntesRedutor: number
  /** Redução da Lei 15.270/2025 aplicada (limitada ao imposto). */
  redutorLei15270: number
  impostoMensal: number
  impostoAnualEstimado: number
  aliquotaEfetivaPct: number
  /** Conta aberta, linha a linha, para exibir na tela. */
  contaAberta: { rotulo: string; valor: number }[]
  avisos: string[]
}

/**
 * Legado: faixas mensais derivadas das anuais (limites ÷ 12). O carnê-leão
 * não usa mais isto — usa a tabela mensal real parametrizada
 * (`irpf.faixasMensais`). Mantida só para compatibilidade.
 */
export function faixasMensaisDeAnuais(faixasAnuais: FaixaImposto[]): FaixaImposto[] {
  return faixasAnuais.map((f) => ({
    ateValor: f.ateValor == null ? null : dinheiro(f.ateValor / 12),
    aliquota: f.aliquota,
  }))
}

export function calcularCarneLeao(ir: IrpfAvancado): ResultadoCarneLeao {
  const c = ir.carneLeao
  const receitaMensal = dinheiro(naoNeg(c.receitaMensalFreelance))
  const despesasLivroCaixaMensal = dinheiro(naoNeg(c.despesasLivroCaixaMensal))
  const inssMensal = dinheiro(naoNeg(c.inssMensal))
  const dependentes = Math.floor(naoNeg(c.dependentes ?? 0))
  const deducaoDependentes = dinheiro(
    dependentes *
      naoNeg(ir.deducaoDependenteMensal ?? (ir.anoReferencia >= 2026 ? 189.59 : 0)),
  )
  const rendimentoTributavelMensal = dinheiro(
    Math.max(0, receitaMensal - despesasLivroCaixaMensal),
  )
  const baseMensal = dinheiro(
    Math.max(0, rendimentoTributavelMensal - inssMensal - deducaoDependentes),
  )
  // Tabela mensal real (premissas), não a anual dividida por 12.
  const faixasMensais =
    Array.isArray(ir.faixasMensais) && ir.faixasMensais.length > 0
      ? ir.faixasMensais
      : ir.anoReferencia >= 2026
        ? FAIXAS_IR_MENSAIS_2026
        : faixasMensaisDeAnuais(ir.faixasAnuais)
  const impostoAntesRedutor = dinheiro(
    calcularImpostoProgressivo(baseMensal, faixasMensais),
  )
  const premissasRedutorMensal =
    ir.anoReferencia >= 2026 ? (ir.redutorMensal ?? REDUTOR_MENSAL_2026) : null
  const redutorLei15270 = premissasRedutorMensal
    ? calcularRedutorLei15270(
        rendimentoTributavelMensal,
        impostoAntesRedutor,
        premissasRedutorMensal,
      )
    : 0
  const impostoMensal = dinheiro(impostoAntesRedutor - redutorLei15270)

  return {
    receitaMensal,
    despesasLivroCaixaMensal,
    inssMensal,
    dependentes,
    deducaoDependentes,
    rendimentoTributavelMensal,
    baseMensal,
    impostoAntesRedutor,
    redutorLei15270,
    impostoMensal,
    impostoAnualEstimado: dinheiro(impostoMensal * 12),
    aliquotaEfetivaPct:
      receitaMensal > 0
        ? Math.round((impostoMensal / receitaMensal) * 1000) / 10
        : 0,
    contaAberta: [
      { rotulo: 'Receita freelance do mês', valor: receitaMensal },
      { rotulo: '(–) Despesas do livro-caixa', valor: -despesasLivroCaixaMensal },
      { rotulo: 'Rendimento tributável do mês', valor: rendimentoTributavelMensal },
      { rotulo: '(–) INSS do mês', valor: -inssMensal },
      {
        rotulo: `(–) Dependentes (${dependentes})`,
        valor: -deducaoDependentes,
      },
      { rotulo: 'Base de cálculo (tabela mensal)', valor: baseMensal },
      { rotulo: 'Imposto pela tabela, antes do redutor', valor: impostoAntesRedutor },
      { rotulo: '(–) Redutor da Lei 15.270/2025', valor: -redutorLei15270 },
      { rotulo: 'Carnê-leão do mês', valor: impostoMensal },
    ],
    avisos: [
      `Tabela mensal de referência ${ir.anoReferencia} (premissas editáveis).`,
      'O redutor da Lei 15.270/2025 é calculado sobre o rendimento tributável do mês (receita menos livro-caixa) e limitado ao imposto apurado.',
      'Não aplica desconto simplificado mensal: aqui valem as deduções informadas (livro-caixa, INSS e dependentes).',
    ],
  }
}
