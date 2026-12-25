import type { Categoria, ContaFinanceira, Lancamento } from './types'
import { formatMesAno } from './format'

/** Um cartão sem dia de fechamento configurado usa o mês calendário como fatura (comportamento simples). */
export function fechamentoPadrao(conta: ContaFinanceira): number {
  return conta.diaFechamentoFatura ?? 1
}

/**
 * A qual fatura (competência yyyy-MM) uma despesa pertence, dado o dia de fechamento do cartão.
 * Compras feitas depois do fechamento caem na fatura do mês seguinte.
 */
export function competenciaFatura(dataISO: string, diaFechamento: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  if (dia <= diaFechamento) return `${ano}-${String(mes).padStart(2, '0')}`
  const proximo = new Date(ano, mes, 1) // mes (1-based) já aponta pro próximo mês em índice 0-based
  return `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Data de vencimento (yyyy-MM-dd) de uma fatura de competência yyyy-MM. Se o dia de vencimento cai
 * no ou antes do dia de fechamento, o vencimento é no mês seguinte ao fechamento (caso comum: fecha
 * dia 20, vence dia 5 do mês seguinte). Se for depois do fechamento, vence ainda no mesmo mês.
 */
export function vencimentoFatura(competencia: string, diaVencimento: number, diaFechamento: number): string {
  const [ano, mes] = competencia.split('-').map(Number)
  const mesVencimento = diaVencimento <= diaFechamento ? new Date(ano, mes, 1) : new Date(ano, mes - 1, 1)
  const ultimoDia = new Date(mesVencimento.getFullYear(), mesVencimento.getMonth() + 1, 0).getDate()
  const dia = Math.min(diaVencimento, ultimoDia)
  return `${mesVencimento.getFullYear()}-${String(mesVencimento.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

export interface LinhaFatura {
  categoriaId?: number
  nome: string
  cor: string
  total: number
}

export interface Fatura {
  competencia: string
  competenciaLabel: string
  total: number
  vencimento: string
  linhas: LinhaFatura[]
  lancamentos: Lancamento[]
}

/** Agrupa as despesas de um cartão em faturas, pelo ciclo de fechamento configurado na conta. */
export function faturasDoCartao(conta: ContaFinanceira, lancamentos: Lancamento[], categorias: Categoria[]): Fatura[] {
  const diaFechamento = fechamentoPadrao(conta)
  const diaVencimento = conta.diaVencimentoFatura ?? diaFechamento

  const despesas = lancamentos.filter((l) => l.contaId === conta.id && l.tipo === 'despesa')
  const porCompetencia = new Map<string, Lancamento[]>()
  for (const l of despesas) {
    const comp = competenciaFatura(l.data, diaFechamento)
    const lista = porCompetencia.get(comp) ?? []
    lista.push(l)
    porCompetencia.set(comp, lista)
  }

  const faturas: Fatura[] = [...porCompetencia.entries()].map(([competencia, itens]) => {
    const porCategoria = new Map<string, LinhaFatura>()
    for (const l of itens) {
      const cat = categorias.find((c) => c.id === l.categoriaId)
      const chave = cat ? String(cat.id) : 'sem-categoria'
      const linha = porCategoria.get(chave) ?? {
        categoriaId: cat?.id,
        nome: cat?.nome ?? 'Sem categoria',
        cor: cat?.cor ?? '#94a3b8',
        total: 0,
      }
      linha.total += l.valor
      porCategoria.set(chave, linha)
    }

    return {
      competencia,
      competenciaLabel: formatMesAno(competencia),
      total: itens.reduce((a, l) => a + l.valor, 0),
      vencimento: vencimentoFatura(competencia, diaVencimento, diaFechamento),
      linhas: [...porCategoria.values()].sort((a, b) => b.total - a.total),
      lancamentos: itens.sort((a, b) => b.data.localeCompare(a.data)),
    }
  })

  return faturas.sort((a, b) => b.competencia.localeCompare(a.competencia))
}

/** Fatura "aberta" no momento: a competência calculada pra data de hoje. */
export function faturaAtual(conta: ContaFinanceira, faturas: Fatura[], hoje = new Date()): Fatura | undefined {
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`
  const competencia = competenciaFatura(hojeISO, fechamentoPadrao(conta))
  return faturas.find((f) => f.competencia === competencia)
}
