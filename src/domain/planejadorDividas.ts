import type { ContaFinanceira, Categoria, ItemPatrimonial, Lancamento, Cotacao } from './types'
import { totaisPeriodo } from './indicadores'
import { ultimosMeses } from './reports'
import { apenasContasBRL, converterParaBRL, moedaDaConta } from './moeda'
import { arredondarCentavos } from './dinheiro'

export type EstrategiaQuitacao = 'bola_de_neve' | 'avalanche'

export interface DividaEntrada {
  /** Chave estável pra identificar a dívida entre a lista de entrada e o resultado — id do ItemPatrimonial ou "conta-N" pra fatura de cartão. */
  chave: string
  nome: string
  saldoDevedor: number
  taxaJurosMensal: number // % ao mês
  valorOriginal?: number
}

export interface ResultadoDivida {
  chave: string
  nome: string
  saldoDevedorInicial: number
  mesQuitacao: number | null // null = não quita dentro do horizonte simulado
  totalJurosPagos: number
  progressoReal: number | null // % já pago do valorOriginal até hoje, fora da simulação — null se valorOriginal não informado
}

export interface ResultadoPlano {
  quitavel: boolean
  mesesAtePlanoZerado: number | null
  totalDividas: number
  totalJurosProjetados: number
  dividas: ResultadoDivida[]
}

const HORIZONTE_MAXIMO_MESES = 600 // 50 anos — teto de segurança pra nunca rodar um loop infinito

/**
 * Simula, mês a mês, o pagamento das dívidas informadas usando o valor mensal disponível, seguindo a ordem de
 * prioridade da estratégia escolhida: Bola de Neve (menor saldo primeiro, ganha tração rápido) ou Avalanche
 * (maior taxa de juros primeiro, economiza mais no total). Todo mês, os juros são aplicados sobre o saldo
 * restante de cada dívida e então o valor disponível é usado em cascata, quitando a dívida prioritária até
 * onde der e passando o restante pra próxima. Toda a aritmética é arredondada a centavos a cada passo.
 */
export function simularQuitacaoDividas(
  dividas: DividaEntrada[],
  valorMensalDisponivel: number,
  estrategia: EstrategiaQuitacao,
): ResultadoPlano {
  const totalDividas = dividas.reduce((a, d) => a + d.saldoDevedor, 0)

  if (dividas.length === 0) {
    return { quitavel: true, mesesAtePlanoZerado: 0, totalDividas: 0, totalJurosProjetados: 0, dividas: [] }
  }

  const ordenadas = [...dividas].sort((a, b) =>
    estrategia === 'bola_de_neve' ? a.saldoDevedor - b.saldoDevedor : b.taxaJurosMensal - a.taxaJurosMensal,
  )

  const estado = ordenadas.map((d) => ({ ...d, saldoAtual: d.saldoDevedor, mesQuitacao: null as number | null, jurosPagos: 0 }))

  if (valorMensalDisponivel <= 0) {
    return {
      quitavel: false,
      mesesAtePlanoZerado: null,
      totalDividas,
      totalJurosProjetados: 0,
      dividas: estado.map((d) => ({
        chave: d.chave,
        nome: d.nome,
        saldoDevedorInicial: d.saldoDevedor,
        mesQuitacao: null,
        totalJurosPagos: 0,
        progressoReal: progressoReal(d),
      })),
    }
  }

  let mes = 0
  while (estado.some((d) => d.saldoAtual > 0) && mes < HORIZONTE_MAXIMO_MESES) {
    mes++

    for (const d of estado) {
      if (d.saldoAtual <= 0) continue
      // Taxa negativa não faz sentido aqui (o campo tem min=0, mas isso não impede digitar um valor negativo).
      const taxa = Math.max(0, d.taxaJurosMensal)
      const juros = arredondarCentavos(d.saldoAtual * (taxa / 100))
      d.saldoAtual = arredondarCentavos(d.saldoAtual + juros)
      d.jurosPagos = arredondarCentavos(d.jurosPagos + juros)
    }

    let orcamentoRestante = valorMensalDisponivel
    for (const d of estado) {
      if (orcamentoRestante <= 0) break
      if (d.saldoAtual <= 0) continue
      const pagamento = Math.min(orcamentoRestante, d.saldoAtual)
      d.saldoAtual = arredondarCentavos(d.saldoAtual - pagamento)
      orcamentoRestante = arredondarCentavos(orcamentoRestante - pagamento)
      if (d.saldoAtual <= 0) d.mesQuitacao = mes
    }
  }

  const quitavel = estado.every((d) => d.saldoAtual <= 0)

  return {
    quitavel,
    mesesAtePlanoZerado: quitavel ? mes : null,
    totalDividas,
    totalJurosProjetados: arredondarCentavos(estado.reduce((a, d) => a + d.jurosPagos, 0)),
    dividas: estado.map((d) => ({
      chave: d.chave,
      nome: d.nome,
      saldoDevedorInicial: d.saldoDevedor,
      mesQuitacao: d.mesQuitacao,
      totalJurosPagos: d.jurosPagos,
      progressoReal: progressoReal(d),
    })),
  }
}

/** % já pago de uma dívida na vida real (não simulado) — independe de ela estar incluída no plano ou não. */
export function progressoReal(d: { valorOriginal?: number; saldoDevedor: number }): number | null {
  if (!d.valorOriginal || d.valorOriginal <= 0) return null
  return Math.max(0, Math.min(100, ((d.valorOriginal - d.saldoDevedor) / d.valorOriginal) * 100))
}

export interface MargemSeguranca {
  rendaLiquidaMedia: number
  despesasEssenciais: number
  reservaSobrevivencia: number
  valorMaximoSeguro: number
}

/**
 * Quanto dá pra usar por mês pra acelerar dívidas sem comprometer o básico: renda líquida média dos últimos 3
 * meses completos, menos as despesas marcadas como essenciais (Plano de Contas) e menos uma reserva de
 * sobrevivência que o usuário define. Nunca fica negativo pro usuário — se der negativo, o app avisa que não
 * há margem seguro disponível agora, em vez de sugerir uma amortização que sufoca o orçamento.
 */
export function calcularMargemSeguranca(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  reservaSobrevivencia: number,
  referencia = new Date(),
): MargemSeguranca {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const meses3Completos = ultimosMeses(4, referencia).slice(0, 3)
  const periodo = totaisPeriodo(lancamentosBRL, categorias, meses3Completos, 'realizado')

  const idsEssenciais = new Set(categorias.filter((c) => c.essencial).map((c) => c.id))
  const despesasEssenciaisTotal = lancamentosBRL
    .filter(
      (l) =>
        l.status === 'realizado' &&
        l.tipo === 'despesa' &&
        idsEssenciais.has(l.categoriaId) &&
        meses3Completos.includes(l.data.slice(0, 7)),
    )
    .reduce((a, l) => a + l.valor, 0)

  const rendaLiquidaMedia = arredondarCentavos(periodo.receita / 3)
  const despesasEssenciais = arredondarCentavos(despesasEssenciaisTotal / 3)
  const valorMaximoSeguro = arredondarCentavos(
    Math.max(0, rendaLiquidaMedia - despesasEssenciais - Math.max(0, reservaSobrevivencia)),
  )

  return { rendaLiquidaMedia, despesasEssenciais, reservaSobrevivencia, valorMaximoSeguro }
}

/** Junta os passivos cadastrados em Patrimônio com faturas de cartão em aberto (saldo negativo), convertidos pra Reais. */
export function listarDividas(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  itens: ItemPatrimonial[],
  cotacoes: Cotacao[],
  saldoConta: (conta: ContaFinanceira, lancamentos: Lancamento[]) => number,
): DividaEntrada[] {
  const doPatrimonio: DividaEntrada[] = itens
    .filter((i) => i.tipo === 'passivo' && i.valor > 0)
    .map((i) => ({
      chave: `item-${i.id}`,
      nome: i.nome,
      saldoDevedor: i.valor,
      taxaJurosMensal: i.taxaJurosMensal ?? 0,
      valorOriginal: i.valorOriginal,
    }))

  const dosCartoes: DividaEntrada[] = contas
    .filter((c) => c.tipo === 'cartao' && !c.arquivada)
    .map((c) => {
      const saldo = saldoConta(c, lancamentos)
      if (saldo >= 0) return null
      return {
        chave: `conta-${c.id}`,
        nome: `Fatura em aberto — ${c.nome}`,
        saldoDevedor: arredondarCentavos(converterParaBRL(-saldo, moedaDaConta(c), cotacoes)),
        taxaJurosMensal: 0,
      }
    })
    .filter((d): d is DividaEntrada => d !== null)

  return [...doPatrimonio, ...dosCartoes]
}
