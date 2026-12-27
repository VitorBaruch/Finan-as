import type { Categoria, Lancamento, OrcamentoCategoria, StatusLancamento } from './types'
import { chaveMes } from './format'
import { ehMovimentoEntrePessoas } from './revisaoDados'

export type StatusOrcamento = 'ok' | 'atencao' | 'estourado'

export interface ProgressoOrcamento {
  orcamento: OrcamentoCategoria
  categoria?: Categoria
  gasto: number
  restante: number
  percentual: number
  status: StatusOrcamento
  /** Despesas previstas do mês na categoria (ainda não pagas) — o que já está comprometido. */
  previsto: number
  /** gasto + previsto: onde o mês fecha se nada mudar. */
  projetado: number
  percentualProjetado: number
  statusProjetado: StatusOrcamento
}

/**
 * Estourado é só ACIMA de 100%: gastar exatamente o limite é estar no
 * limite ('atencao'), não ter estourado — restante 0 não é dívida. A
 * tolerância de 1e-9 absorve resíduo de ponto flutuante na soma dos
 * centavos (gasto = limite pode virar 100,00000000001%).
 */
export function statusPorPercentual(percentual: number): StatusOrcamento {
  if (percentual > 100 + 1e-9) return 'estourado'
  if (percentual >= 80) return 'atencao'
  return 'ok'
}

/** Progresso de um orçamento no mês: quanto já foi gasto na categoria vs. o limite definido. */
export function calcularProgressoOrcamento(
  orcamento: OrcamentoCategoria,
  categorias: Categoria[],
  lancamentos: Lancamento[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
): ProgressoOrcamento {
  const categoria = categorias.find((c) => c.id === orcamento.categoriaId)
  const gasto = lancamentos
    .filter(
      (l) => l.status === status && l.tipo === 'despesa' && l.categoriaId === orcamento.categoriaId && chaveMes(l.data) === mesChave && !ehMovimentoEntrePessoas(l),
    )
    .reduce((a, l) => a + l.valor, 0)

  const previsto = lancamentos
    .filter(
      (l) => l.status === 'previsto' && l.tipo === 'despesa' && l.categoriaId === orcamento.categoriaId && chaveMes(l.data) === mesChave && !ehMovimentoEntrePessoas(l),
    )
    .reduce((a, l) => a + l.valor, 0)
  const projetado = gasto + previsto
  const percentual = orcamento.valorLimite > 0 ? (gasto / orcamento.valorLimite) * 100 : 0
  const percentualProjetado = orcamento.valorLimite > 0 ? (projetado / orcamento.valorLimite) * 100 : 0

  return {
    orcamento,
    categoria,
    gasto,
    restante: orcamento.valorLimite - gasto,
    percentual,
    status: statusPorPercentual(percentual),
    previsto,
    projetado,
    percentualProjetado,
    statusProjetado: statusPorPercentual(percentualProjetado),
  }
}

export function calcularProgressoOrcamentos(
  orcamentos: OrcamentoCategoria[],
  categorias: Categoria[],
  lancamentos: Lancamento[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
): ProgressoOrcamento[] {
  return orcamentos
    .map((o) => calcularProgressoOrcamento(o, categorias, lancamentos, mesChave, status))
    .sort((a, b) => b.percentual - a.percentual)
}

export interface ResumoOrcamentos {
  limiteTotal: number
  gastoTotal: number
  previstoTotal: number
  projetadoTotal: number
  /** Limite menos o projetado: negativo = o mês fecha estourado se nada mudar. */
  folgaProjetada: number
  /** Gasto realizado acima de 100% do limite (exatamente 100% é no limite, não conta). */
  categoriasEstouradas: number
  /** Ainda não estouradas, mas o projetado (gasto + previsto) passa de 100%. */
  categoriasEmRisco: number
  /** No limite ou perto dele (status 'atencao', 80–100%): não é risco de estouro, é atenção. */
  categoriasEmAtencao: number
}

/** Totais do orçamento do mês: realizado, comprometido (previsto) e onde fecha. */
export function resumirOrcamentos(progressos: ProgressoOrcamento[]): ResumoOrcamentos {
  const limiteTotal = progressos.reduce((a, p) => a + p.orcamento.valorLimite, 0)
  const gastoTotal = progressos.reduce((a, p) => a + p.gasto, 0)
  const previstoTotal = progressos.reduce((a, p) => a + p.previsto, 0)
  const projetadoTotal = gastoTotal + previstoTotal
  return {
    limiteTotal,
    gastoTotal,
    previstoTotal,
    projetadoTotal,
    folgaProjetada: limiteTotal - projetadoTotal,
    categoriasEstouradas: progressos.filter((p) => p.status === 'estourado').length,
    categoriasEmRisco: progressos.filter((p) => p.status !== 'estourado' && p.statusProjetado === 'estourado').length,
    categoriasEmAtencao: progressos.filter((p) => p.status === 'atencao' || p.statusProjetado === 'atencao').length,
  }
}
