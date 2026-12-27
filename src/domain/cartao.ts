import type { Categoria, ContaFinanceira, Lancamento } from './types'
import { formatMesAno } from './format'
import { arredondarCentavos } from './dinheiro'

/** Um cartão sem dia de fechamento configurado usa o mês calendário como fatura (comportamento simples). */
export function fechamentoPadrao(conta: ContaFinanceira): number {
  return diaDoMesValido(conta.diaFechamentoFatura, 1)
}

/** Dia do mês utilizável: inteiro entre 1 e 31 (configuração fora disso não desloca a fatura inteira). */
function diaDoMesValido(dia: number | undefined, padrao: number): number {
  if (dia == null || !Number.isFinite(dia)) return padrao
  return Math.min(31, Math.max(1, Math.floor(dia)))
}

/**
 * A qual fatura (competência yyyy-MM) uma despesa pertence, dado o dia de fechamento do cartão.
 * Compras feitas depois do fechamento caem na fatura do mês seguinte.
 */
export function competenciaFatura(dataISO: string, diaFechamento: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  if (dia <= diaDoMesValido(diaFechamento, 1)) return `${ano}-${String(mes).padStart(2, '0')}`
  const proximo = new Date(ano, mes, 1) // mes (1-based) já aponta pro próximo mês em índice 0-based
  return `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Data de vencimento (yyyy-MM-dd) de uma fatura de competência yyyy-MM. Se o dia de vencimento cai
 * no ou antes do dia de fechamento, o vencimento é no mês seguinte ao fechamento (caso comum: fecha
 * dia 20, vence dia 5 do mês seguinte). Se for depois do fechamento, vence ainda no mesmo mês.
 */
export function vencimentoFatura(competencia: string, diaVencimentoBruto: number, diaFechamentoBruto: number): string {
  const diaVencimento = diaDoMesValido(diaVencimentoBruto, 1)
  const diaFechamento = diaDoMesValido(diaFechamentoBruto, 1)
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
      linha.total = arredondarCentavos(linha.total + l.valor)
      porCategoria.set(chave, linha)
    }

    return {
      competencia,
      competenciaLabel: formatMesAno(competencia),
      // Total é a soma das linhas já arredondadas: fatura e detalhe por categoria
      // fecham no mesmo centavo, sem resíduo de ponto flutuante.
      total: arredondarCentavos([...porCategoria.values()].reduce((a, l) => a + l.total, 0)),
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
