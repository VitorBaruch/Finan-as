import { calcularImpostoProgressivo } from './clt'
import type { FaixaImposto } from './types'
import type { IrpfAvancado } from './avancadoEstado'

/**
 * IRPF: simulador simplificada × completa, ganho de capital e carnê-leão
 * de freelance. Tabelas e tetos são premissas parametrizadas com ano
 * rotulado (estado.irpf) — isto ajuda a enxergar a ordem de grandeza,
 * não substitui contador nem o programa da Receita.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)

export interface LadoDeclaracao {
  baseCalculo: number
  deducoes: number
  imposto: number
  /** Imposto menos o já retido: positivo = a pagar; negativo = restituição. */
  saldo: number
}

export interface ResultadoIrpf {
  anoReferencia: number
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
  const renda = naoNeg(ir.rendaTributavelAnual)
  const dependentes = Math.floor(naoNeg(ir.dependentes))
  const pgblDedutivel = Math.min(naoNeg(ir.pgblAnual), renda * 0.12)
  const educacaoDedutivel = Math.min(
    naoNeg(ir.educacaoAnual),
    naoNeg(ir.limiteEducacaoPorPessoa) * (1 + dependentes),
  )
  const detalhe = [
    { rotulo: 'INSS', valor: naoNeg(ir.inssAnual) },
    {
      rotulo: `Dependentes (${dependentes})`,
      valor: dependentes * naoNeg(ir.deducaoDependenteAnual),
    },
    { rotulo: 'Saúde', valor: naoNeg(ir.saudeAnual) },
    { rotulo: 'Educação (com teto por pessoa)', valor: educacaoDedutivel },
    { rotulo: 'PGBL (até 12% da renda)', valor: pgblDedutivel },
    { rotulo: 'Outras deduções', valor: naoNeg(ir.outrasDeducoes) },
  ]
  const deducoesCompleta = detalhe.reduce((s, d) => s + d.valor, 0)
  const baseCompleta = Math.max(0, renda - deducoesCompleta)
  const impostoCompleta = calcularImpostoProgressivo(baseCompleta, ir.faixasAnuais)

  const desconto = Math.min(
    (renda * naoNeg(ir.descontoSimplificadoPct)) / 100,
    naoNeg(ir.tetoDescontoSimplificado) || Infinity,
  )
  const baseSimplificada = Math.max(0, renda - desconto)
  const impostoSimplificada = calcularImpostoProgressivo(baseSimplificada, ir.faixasAnuais)

  const retido = naoNeg(ir.irRetidoFonteAnual)
  const diferenca = impostoSimplificada - impostoCompleta
  const melhor: ResultadoIrpf['melhor'] =
    Math.abs(diferenca) < 0.01 ? 'empate' : diferenca > 0 ? 'completa' : 'simplificada'
  const impostoMelhor = Math.min(impostoCompleta, impostoSimplificada)

  return {
    anoReferencia: ir.anoReferencia,
    completa: {
      baseCalculo: dinheiro(baseCompleta),
      deducoes: dinheiro(deducoesCompleta),
      imposto: dinheiro(impostoCompleta),
      saldo: dinheiro(impostoCompleta - retido),
      detalhe: detalhe.map((d) => ({ ...d, valor: dinheiro(d.valor) })),
      pgblDedutivel: dinheiro(pgblDedutivel),
      educacaoDedutivel: dinheiro(educacaoDedutivel),
    },
    simplificada: {
      baseCalculo: dinheiro(baseSimplificada),
      deducoes: dinheiro(desconto),
      imposto: dinheiro(impostoSimplificada),
      saldo: dinheiro(impostoSimplificada - retido),
      desconto: dinheiro(desconto),
    },
    melhor,
    economiaDaMelhor: dinheiro(Math.abs(diferenca)),
    aliquotaEfetivaPct: renda > 0 ? Math.round((impostoMelhor / renda) * 1000) / 10 : 0,
    avisos: [
      `Tabelas e tetos de referência ${ir.anoReferencia} (premissas editáveis) — confira os valores do ano da declaração.`,
      'Não considera rendimentos isentos/exclusivos, pensão, aluguéis nem compensações específicas.',
      'Isto não é um contador: para declarar, use o programa da Receita ou um profissional.',
    ],
  }
}

export interface ResultadoGanhoCapital {
  lucro: number
  imposto: number
  aliquotaPct: number
  isento: boolean
}

export function calcularGanhoCapital(ir: IrpfAvancado): ResultadoGanhoCapital {
  const g = ir.ganhoCapital
  const lucro = Math.max(0, naoNeg(g.valorVenda) - naoNeg(g.custoAquisicao))
  return {
    lucro: dinheiro(lucro),
    imposto: g.isento ? 0 : dinheiro((lucro * naoNeg(g.aliquotaPct)) / 100),
    aliquotaPct: naoNeg(g.aliquotaPct),
    isento: g.isento,
  }
}

export interface ResultadoCarneLeao {
  baseMensal: number
  impostoMensal: number
  impostoAnualEstimado: number
  aliquotaEfetivaPct: number
}

/** Faixas mensais derivadas das anuais parametrizadas (limites ÷ 12). */
export function faixasMensaisDeAnuais(faixasAnuais: FaixaImposto[]): FaixaImposto[] {
  return faixasAnuais.map((f) => ({
    ateValor: f.ateValor == null ? null : dinheiro(f.ateValor / 12),
    aliquota: f.aliquota,
  }))
}

export function calcularCarneLeao(ir: IrpfAvancado): ResultadoCarneLeao {
  const c = ir.carneLeao
  const base = Math.max(
    0,
    naoNeg(c.receitaMensalFreelance) -
      naoNeg(c.despesasLivroCaixaMensal) -
      naoNeg(c.inssMensal),
  )
  const imposto = calcularImpostoProgressivo(base, faixasMensaisDeAnuais(ir.faixasAnuais))
  return {
    baseMensal: dinheiro(base),
    impostoMensal: dinheiro(imposto),
    impostoAnualEstimado: dinheiro(dinheiro(imposto) * 12),
    aliquotaEfetivaPct:
      c.receitaMensalFreelance > 0
        ? Math.round((imposto / c.receitaMensalFreelance) * 1000) / 10
        : 0,
  }
}
