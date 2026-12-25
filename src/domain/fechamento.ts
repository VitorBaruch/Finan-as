import type { Categoria, Lancamento } from './types'
import { chaveMes, formatBRL, formatMesAno } from './format'
import { arredondarCentavos } from './dinheiro'

/**
 * Fechamento honesto do mês: o que entrou, o que saiu, o que sobrou, comparado ao mês anterior.
 * Só lançamentos realizados e sem transferências (transferir entre contas próprias não é gasto).
 * Despesa no cartão conta no mês da compra, não no do pagamento da fatura — é quando o dinheiro
 * foi comprometido. A frase descreve o que os números dizem, sem enfeitar mês ruim nem inventar
 * dado onde não há movimento.
 */

export interface FechamentoMes {
  mes: string // yyyy-MM
  entrou: number
  saiu: number
  sobrou: number
  entrouAnterior: number
  saiuAnterior: number
  sobrouAnterior: number
  /** Variação do "saiu" vs. mês anterior, em % (1 casa). Null quando o mês anterior não teve gasto. */
  variacaoSaiuPercentual: number | null
  maiorCategoria: { nome: string; total: number } | null
  frase: string
}

function mesAnterior(mesChave: string): string {
  const [ano, mes] = mesChave.split('-').map(Number)
  const d = new Date(ano, mes - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function totaisDoMes(lancamentos: Lancamento[], mesChave: string): { entrou: number; saiu: number } {
  let entrou = 0
  let saiu = 0
  for (const l of lancamentos) {
    if (l.status !== 'realizado' || chaveMes(l.data) !== mesChave) continue
    if (l.tipo === 'receita') entrou += l.valor
    else if (l.tipo === 'despesa') saiu += l.valor
  }
  return { entrou: arredondarCentavos(entrou), saiu: arredondarCentavos(saiu) }
}

function montarFrase(mesChave: string, entrou: number, saiu: number, sobrou: number): string {
  const mesLabel = formatMesAno(mesChave)
  if (entrou === 0 && saiu === 0) {
    return `Sem movimento em ${mesLabel}: nenhum lançamento realizado neste mês.`
  }
  if (entrou === 0) {
    return `Em ${mesLabel} saiu ${formatBRL(saiu)} e não entrou nada registrado. Vale conferir se alguma receita ficou sem lançar.`
  }
  const percentual = Math.round((sobrou / entrou) * 100)
  if (sobrou > entrou * 0.2) {
    return `Mês no azul: sobraram ${formatBRL(sobrou)}, ${percentual}% do que entrou.`
  }
  if (sobrou >= 0) {
    return `Sobrou pouco: ${formatBRL(sobrou)} de ${formatBRL(entrou)} que entraram (${percentual}%). Qualquer imprevisto aperta.`
  }
  return `Você gastou ${formatBRL(-sobrou)} a mais do que entrou em ${mesLabel} (${formatBRL(saiu)} de gasto contra ${formatBRL(entrou)} de entrada).`
}

export function fecharMes(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  mesChave: string,
): FechamentoMes {
  const { entrou, saiu } = totaisDoMes(lancamentos, mesChave)
  const anterior = totaisDoMes(lancamentos, mesAnterior(mesChave))
  const sobrou = arredondarCentavos(entrou - saiu)

  const porCategoria = new Map<string, number>()
  for (const l of lancamentos) {
    if (l.status !== 'realizado' || l.tipo !== 'despesa' || chaveMes(l.data) !== mesChave) continue
    const nome = categorias.find((c) => c.id === l.categoriaId)?.nome ?? 'Sem categoria'
    porCategoria.set(nome, (porCategoria.get(nome) ?? 0) + l.valor)
  }
  const maior = [...porCategoria.entries()]
    .map(([nome, total]) => ({ nome, total: arredondarCentavos(total) }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome))[0]

  return {
    mes: mesChave,
    entrou,
    saiu,
    sobrou,
    entrouAnterior: anterior.entrou,
    saiuAnterior: anterior.saiu,
    sobrouAnterior: arredondarCentavos(anterior.entrou - anterior.saiu),
    variacaoSaiuPercentual:
      anterior.saiu > 0
        ? Math.round(((saiu - anterior.saiu) / anterior.saiu) * 1000) / 10
        : null,
    maiorCategoria: maior ?? null,
    frase: montarFrase(mesChave, entrou, saiu, sobrou),
  }
}
