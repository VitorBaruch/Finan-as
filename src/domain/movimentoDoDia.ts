import { arredondarCentavos } from './dinheiro'
import { titularEfetivo } from './reports'
import { naturezaEntrePessoas, type NaturezaEntrePessoas } from './revisaoDados'
import type { Categoria, ContaFinanceira, Lancamento } from './types'

/**
 * "O que entrou e o que saiu hoje?" — o movimento do dia numa olhada.
 *
 * Decisões (a tela só consome o resultado):
 * - Os totais (entrou / saiu / saldo do dia) são só do que já aconteceu:
 *   status 'realizado' com a data de hoje. Previsto de hoje aparece na
 *   lista marcado como previsto, mas fora dos totais — ainda não caiu
 *   nem saiu, somar seria prometer dinheiro que não existe.
 * - Transferência entre contas da própria casa aparece na lista (a
 *   pessoa quer achar o Pix que ela mesma fez), mas fora dos totais:
 *   o dinheiro só mudou de bolso, não entrou nem saiu da casa.
 * - Acerto/empréstimo/devolução entre pessoas CONTA nos totais: aqui a
 *   pergunta é movimento de caixa do dia ("caiu na conta?"), não
 *   resultado do mês. A natureza vai rotulada na lista para não
 *   confundir com renda nem gasto novo.
 * - Ordem cronológica de chegada: pelo instante em que o lançamento
 *   entrou neste aparelho (auditoria de criação), quando conhecido;
 *   sem ele, pelo id (quem foi criado antes tem id menor). Lançamento
 *   do banco conectado criado nas últimas 48h ganha o selo
 *   "novo do banco" — é assim que a transferência que acabou de
 *   sincronizar se destaca em vez de sumir no meio da lista.
 */

export type DirecaoMovimento = 'entrou' | 'saiu' | 'transferencia'
export type FiltroMovimento = 'tudo' | 'entrou' | 'saiu'

export interface ItemMovimentoDoDia {
  lancamento: Lancamento
  direcao: DirecaoMovimento
  /** Valor com sinal para exibição: positivo entrou, negativo saiu, transferência neutra (positivo). */
  valorComSinal: number
  contaNome: string
  contaDestinoNome?: string
  titular: string
  categoriaNome?: string
  natureza?: NaturezaEntrePessoas
  /** Rótulo pronto da natureza ("acerto entre pessoas" etc.), quando houver. */
  naturezaRotulo?: string
  previsto: boolean
  /** Chegou do banco conectado há pouco (tag + criação recente neste aparelho). */
  novoDoBanco: boolean
  /** Instante em que entrou neste aparelho (ISO), quando a auditoria sabe. */
  chegouEm?: string
}

export interface MovimentoDoDia {
  data: string
  /** Total realizado que entrou hoje (receitas, incluindo acerto/empréstimo recebido). */
  entrou: number
  /** Total realizado que saiu hoje (despesas, incluindo devolução/acerto enviado). */
  saiu: number
  /** entrou − saiu, ao centavo. */
  saldoDoDia: number
  /** Quantos lançamentos realizados compõem os totais. */
  quantidadeRealizados: number
  /** Previsto para hoje ainda não realizado: fora dos totais, só para a pessoa enxergar. */
  previstoEntrar: number
  previstoSair: number
  /** Lista do dia em ordem cronológica de chegada (realizados e previstos). */
  itens: ItemMovimentoDoDia[]
  /** Quantos itens são recém-chegados do banco conectado. */
  novosDoBanco: number
}

const ROTULO_NATUREZA: Record<NaturezaEntrePessoas, string> = {
  acerto: 'acerto entre pessoas',
  emprestimo: 'empréstimo familiar',
  devolucao: 'devolução de empréstimo',
}

/** Janela do selo "novo do banco": dois dias cobrem sincronização da manhã vista à noite. */
export const JANELA_NOVO_DO_BANCO_MS = 48 * 60 * 60 * 1000

export function movimentoDoDia(
  lancamentos: Lancamento[],
  contas: ContaFinanceira[],
  categorias: Categoria[],
  dataISO: string,
  opcoes: {
    /** id do lançamento → instante ISO em que ele foi criado neste aparelho (auditoria). */
    chegouEmPorId?: ReadonlyMap<number, string>
    agora?: Date
  } = {},
): MovimentoDoDia {
  const agoraMs = (opcoes.agora ?? new Date()).getTime()
  const contaPorId = new Map(contas.filter((c) => c.id != null).map((c) => [c.id!, c]))
  const categoriaPorId = new Map(categorias.filter((c) => c.id != null).map((c) => [c.id!, c]))

  const itens: ItemMovimentoDoDia[] = []
  let entrou = 0
  let saiu = 0
  let quantidadeRealizados = 0
  let previstoEntrar = 0
  let previstoSair = 0

  for (const l of lancamentos) {
    if (l.data !== dataISO) continue
    const direcao: DirecaoMovimento =
      l.tipo === 'receita' ? 'entrou' : l.tipo === 'despesa' ? 'saiu' : 'transferencia'
    const previsto = l.status !== 'realizado'
    const natureza = naturezaEntrePessoas(l) ?? undefined
    const chegouEm = l.id != null ? opcoes.chegouEmPorId?.get(l.id) : undefined
    const chegouMs = chegouEm ? Date.parse(chegouEm) : Number.NaN
    const novoDoBanco =
      (l.tags ?? []).includes('banco-conectado') &&
      Number.isFinite(chegouMs) &&
      agoraMs - chegouMs >= 0 &&
      agoraMs - chegouMs <= JANELA_NOVO_DO_BANCO_MS

    if (!previsto && direcao !== 'transferencia') {
      quantidadeRealizados++
      if (direcao === 'entrou') entrou += l.valor
      else saiu += l.valor
    }
    if (previsto && direcao === 'entrou') previstoEntrar += l.valor
    if (previsto && direcao === 'saiu') previstoSair += l.valor

    itens.push({
      lancamento: l,
      direcao,
      valorComSinal: direcao === 'saiu' ? -l.valor : l.valor,
      contaNome: contaPorId.get(l.contaId)?.nome ?? 'conta removida',
      contaDestinoNome:
        l.contaDestinoId != null ? (contaPorId.get(l.contaDestinoId)?.nome ?? 'conta removida') : undefined,
      titular: titularEfetivo(l, contas),
      categoriaNome: l.categoriaId != null ? categoriaPorId.get(l.categoriaId)?.nome : undefined,
      natureza,
      naturezaRotulo: natureza ? ROTULO_NATUREZA[natureza] : undefined,
      previsto,
      novoDoBanco,
      chegouEm,
    })
  }

  itens.sort((a, b) => {
    const ta = a.chegouEm ? Date.parse(a.chegouEm) : Number.NaN
    const tb = b.chegouEm ? Date.parse(b.chegouEm) : Number.NaN
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb
    if (Number.isFinite(ta) !== Number.isFinite(tb)) return Number.isFinite(ta) ? -1 : 1
    return (a.lancamento.id ?? 0) - (b.lancamento.id ?? 0)
  })

  entrou = arredondarCentavos(entrou)
  saiu = arredondarCentavos(saiu)
  return {
    data: dataISO,
    entrou,
    saiu,
    saldoDoDia: arredondarCentavos(entrou - saiu),
    quantidadeRealizados,
    previstoEntrar: arredondarCentavos(previstoEntrar),
    previstoSair: arredondarCentavos(previstoSair),
    itens,
    novosDoBanco: itens.filter((i) => i.novoDoBanco).length,
  }
}

/** Filtro da lista: transferência só aparece em "tudo" (não entrou nem saiu da casa). */
export function filtrarMovimento(itens: ItemMovimentoDoDia[], filtro: FiltroMovimento): ItemMovimentoDoDia[] {
  if (filtro === 'tudo') return itens
  return itens.filter((i) => i.direcao === filtro)
}
