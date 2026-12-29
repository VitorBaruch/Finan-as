import type { Categoria, ContaFinanceira, Lancamento } from './types'
import { competenciaFatura, faturaAtual, faturasDoCartao, fechamentoPadrao, vencimentoFatura, type Fatura } from './cartao'
import { centavosDe, chaveCobranca, detectarAssinaturas, reaisDe, somarMesesData, type AssinaturaDetectada } from './assinaturas'
import { normalizarNome } from './revisaoDados'
import { hojeISO } from './format'
import { moedaDaConta } from './moeda'

/**
 * Central de cartões — consolidação pura reutilizando `cartao.ts`.
 *
 * Limite NUNCA é inventado: só entra se vier por parâmetro
 * (`limitesCentavosPorContaId`), porque `ContaFinanceira` não guarda limite.
 * Sem limite informado, `limiteCentavos`/`disponivelCentavos`/
 * `percentualLimite` são null e a tela deve dizer "limite não informado".
 * Fatura ausente também é honesta: sem lançamento na competência,
 * `faturaAtual` é null (total 0 não é afirmado como fatura fechada).
 */

export interface ParceladaFutura {
  chave: string
  descricao: string
  contaId: number
  parcelasRestantes: number
  totalRestanteCentavos: number
  proximaParcelaISO: string
  proximaParcelaCentavos: number
  ultimaParcelaISO: string
  numeroParcelaAtual?: number
  totalParcelas?: number
}

export interface ComprometimentoCartaoMes {
  competencia: string
  /** Todas as despesas da competência (realizadas + previstas). */
  totalCentavos: number
  previstoCentavos: number
  realizadoCentavos: number
  /** Subconjuntos do total (não somar com o total: seria dupla contagem). */
  parceladasCentavos: number
  assinaturasCentavos: number
}

export interface CartaoCentral {
  contaId: number
  nome: string
  titular?: string
  arquivada: boolean
  moeda: string
  diaFechamento: number
  diaVencimento: number
  /** false = dia não configurado na conta; o cálculo usa o padrão de `cartao.ts` e a tela deve avisar. */
  fechamentoConfigurado: boolean
  vencimentoConfigurado: boolean
  competenciaAtual: string
  /** Fatura da competência atual, ou null se ainda não há lançamento nela. */
  faturaAtual: (Fatura & { totalCentavos: number }) | null
  /** Última fatura de competência anterior à atual, se existir. */
  faturaAnterior: (Fatura & { totalCentavos: number }) | null
  /** Próximo fechamento a partir de hoje (data), pela regra do cartão. */
  proximoFechamentoISO: string
  /** Vencimento da fatura da competência atual. */
  proximoVencimentoISO: string
  /** Limite informado por parâmetro; null = não informado (nunca estimado). */
  limiteCentavos: number | null
  /** Fatura atual + competências futuras já lançadas (o que já compromete o limite). */
  comprometidoCentavos: number
  disponivelCentavos: number | null
  percentualLimite: number | null
  parceladasFuturas: ParceladaFutura[]
  totalParceladasFuturasCentavos: number
  assinaturas: AssinaturaDetectada[]
  assinaturasMensalCentavos: number
  assinaturasAnualCentavos: number
  comprometimentoProximosMeses: ComprometimentoCartaoMes[]
}

export interface CentralCartoes {
  hojeISO: string
  cartoes: CartaoCentral[]
  totalFaturaAtualCentavos: number
  totalComprometidoCentavos: number
  totalParceladasFuturasCentavos: number
  totalAssinaturasMensalCentavos: number
  cartoesSemLimiteInformado: number
  proximoVencimento: { contaId: number; nome: string; dataISO: string; totalCentavos: number | null } | null
}

export interface EntradaCentralCartoes {
  contas: ContaFinanceira[]
  lancamentos: Lancamento[]
  categorias?: Categoria[]
  hoje?: string
  /** Limite em centavos por id da conta-cartão. Ausente = não informado. */
  limitesCentavosPorContaId?: Record<number, number> | Map<number, number>
  /** Meses de comprometimento a projetar (inclui a competência atual). Padrão 6. */
  mesesComprometimento?: number
  assinaturas?: AssinaturaDetectada[]
  excluirPrivados?: boolean
  excluirArquivados?: boolean
}

function dataComDia(competencia: string, dia: number): string {
  const [ano, mes] = competencia.split('-').map(Number)
  const ultimo = new Date(ano, mes, 0).getDate()
  return `${competencia}-${String(Math.min(Math.max(dia, 1), ultimo)).padStart(2, '0')}`
}

function baseDescricaoParcelada(descricao: string): string {
  return normalizarNome(
    descricao.replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, ' ').replace(/\bparcela\s*\d+\s*(de|\/)\s*\d+\b/gi, ' '),
  )
}

function totalParcelasDe(l: Lancamento): number | undefined {
  const m = l.descricao.match(/\(\s*\d+\s*\/\s*(\d+)\s*\)/) ?? l.descricao.match(/\bparcela\s*\d+\s*(?:de|\/)\s*(\d+)\b/i)
  return m ? Number(m[1]) : undefined
}

function ehParcelada(l: Lancamento): boolean {
  return l.numeroParcela != null || totalParcelasDe(l) != null
}

export function centralDeCartoes(entrada: EntradaCentralCartoes): CentralCartoes {
  const hoje = entrada.hoje ?? hojeISO()
  const meses = Math.max(1, Math.min(24, entrada.mesesComprometimento ?? 6))
  const limites = entrada.limitesCentavosPorContaId instanceof Map
    ? entrada.limitesCentavosPorContaId
    : new Map(Object.entries(entrada.limitesCentavosPorContaId ?? {}).map(([k, v]) => [Number(k), v]))
  const lancamentos = entrada.lancamentos.filter((l) => !(entrada.excluirPrivados && l.privadoDe))
  const assinaturas = entrada.assinaturas ?? detectarAssinaturas(lancamentos, {
    hoje, contas: entrada.contas, categorias: entrada.categorias, excluirPrivados: entrada.excluirPrivados,
  })

  const contasCartao = entrada.contas.filter(
    (c) => c.tipo === 'cartao' && c.id != null && !(entrada.excluirArquivados && c.arquivada),
  )

  const cartoes: CartaoCentral[] = contasCartao.map((conta) => {
    const diaFechamento = fechamentoPadrao(conta)
    const diaVencimento = conta.diaVencimentoFatura ?? diaFechamento
    const faturas = faturasDoCartao(conta, lancamentos, entrada.categorias ?? [])
    const atual = faturaAtual(conta, faturas, new Date(`${hoje}T12:00:00`))
    const competenciaAtual = competenciaFatura(hoje, diaFechamento)
    const competenciaAnterior = somarMesesData(`${competenciaAtual}-01`, -1).slice(0, 7)
    const anterior = faturas.find((f) => f.competencia === competenciaAnterior)
    const comCentavos = (f: Fatura | undefined) =>
      f ? { ...f, totalCentavos: centavosDe(f.total) } : null

    // Próximo fechamento: o da competência atual se ainda não passou; senão o seguinte.
    let proximoFechamento = dataComDia(competenciaAtual, diaFechamento)
    if (proximoFechamento < hoje) {
      proximoFechamento = dataComDia(somarMesesData(`${competenciaAtual}-01`, 1).slice(0, 7), diaFechamento)
    }
    const proximoVencimento = vencimentoFatura(competenciaAtual, diaVencimento, diaFechamento)

    const despesas = lancamentos.filter((l) => l.contaId === conta.id && l.tipo === 'despesa')
    const comprometido = despesas
      .filter((l) => competenciaFatura(l.data, diaFechamento) >= competenciaAtual)
      .reduce((s, l) => s + centavosDe(l.valor), 0)

    const limiteBruto = limites.get(conta.id!)
    const limite = limiteBruto != null && Number.isFinite(limiteBruto) && limiteBruto >= 0
      ? Math.round(limiteBruto)
      : null

    // Parceladas futuras: previstos de hoje em diante, agrupados pela compra.
    const gruposParceladas = new Map<string, Lancamento[]>()
    for (const l of despesas) {
      if (l.status !== 'previsto' || l.data < hoje || !ehParcelada(l)) continue
      const chave = l.recorrenteId != null ? `recorrente:${l.recorrenteId}` : baseDescricaoParcelada(l.descricao)
      gruposParceladas.set(chave, [...(gruposParceladas.get(chave) ?? []), l])
    }
    const parceladasFuturas: ParceladaFutura[] = [...gruposParceladas.entries()]
      .map(([chave, itens]) => {
        const ordenados = [...itens].sort((a, b) => a.data.localeCompare(b.data))
        return {
          chave,
          descricao: ordenados[0].descricao.replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, '').trim(),
          contaId: conta.id!,
          parcelasRestantes: ordenados.length,
          totalRestanteCentavos: ordenados.reduce((s, l) => s + centavosDe(l.valor), 0),
          proximaParcelaISO: ordenados[0].data,
          proximaParcelaCentavos: centavosDe(ordenados[0].valor),
          ultimaParcelaISO: ordenados[ordenados.length - 1].data,
          numeroParcelaAtual: ordenados[0].numeroParcela,
          totalParcelas: totalParcelasDe(ordenados[0]),
        }
      })
      .sort((a, b) => a.proximaParcelaISO.localeCompare(b.proximaParcelaISO))

    const assinaturasCartao = assinaturas.filter((a) => a.contaId === conta.id && a.ativaProvavel)
    const chavesAssinatura = new Set(assinaturasCartao.map((a) => a.chave))

    const comprometimento: ComprometimentoCartaoMes[] = []
    for (let i = 0; i < meses; i++) {
      const competencia = somarMesesData(`${competenciaAtual}-01`, i).slice(0, 7)
      const doMes = despesas.filter((l) => competenciaFatura(l.data, diaFechamento) === competencia)
      comprometimento.push({
        competencia,
        totalCentavos: doMes.reduce((s, l) => s + centavosDe(l.valor), 0),
        previstoCentavos: doMes.filter((l) => l.status === 'previsto').reduce((s, l) => s + centavosDe(l.valor), 0),
        realizadoCentavos: doMes.filter((l) => l.status === 'realizado').reduce((s, l) => s + centavosDe(l.valor), 0),
        parceladasCentavos: doMes.filter(ehParcelada).reduce((s, l) => s + centavosDe(l.valor), 0),
        assinaturasCentavos: doMes
          .filter((l) => chavesAssinatura.has(chaveCobranca(l)) && !ehParcelada(l))
          .reduce((s, l) => s + centavosDe(l.valor), 0),
      })
    }

    return {
      contaId: conta.id!,
      nome: conta.nome,
      titular: conta.titular,
      arquivada: Boolean(conta.arquivada),
      moeda: moedaDaConta(conta),
      diaFechamento,
      diaVencimento,
      fechamentoConfigurado: conta.diaFechamentoFatura != null,
      vencimentoConfigurado: conta.diaVencimentoFatura != null,
      competenciaAtual,
      faturaAtual: comCentavos(atual),
      faturaAnterior: comCentavos(anterior),
      proximoFechamentoISO: proximoFechamento,
      proximoVencimentoISO: proximoVencimento,
      limiteCentavos: limite,
      comprometidoCentavos: comprometido,
      disponivelCentavos: limite == null ? null : limite - comprometido,
      percentualLimite: limite == null || limite === 0 ? null : Math.round((comprometido / limite) * 100),
      parceladasFuturas,
      totalParceladasFuturasCentavos: parceladasFuturas.reduce((s, p) => s + p.totalRestanteCentavos, 0),
      assinaturas: assinaturasCartao,
      assinaturasMensalCentavos: assinaturasCartao.reduce((s, a) => s + a.custoMensalCentavos, 0),
      assinaturasAnualCentavos: assinaturasCartao.reduce((s, a) => s + a.custoAnualCentavos, 0),
      comprometimentoProximosMeses: comprometimento,
    }
  })

  cartoes.sort((a, b) => a.proximoVencimentoISO.localeCompare(b.proximoVencimentoISO) || a.nome.localeCompare(b.nome, 'pt-BR'))
  const proximo = cartoes
    .filter((c) => !c.arquivada)
    .sort((a, b) => a.proximoVencimentoISO.localeCompare(b.proximoVencimentoISO))[0]

  return {
    hojeISO: hoje,
    cartoes,
    totalFaturaAtualCentavos: cartoes.reduce((s, c) => s + (c.faturaAtual?.totalCentavos ?? 0), 0),
    totalComprometidoCentavos: cartoes.reduce((s, c) => s + c.comprometidoCentavos, 0),
    totalParceladasFuturasCentavos: cartoes.reduce((s, c) => s + c.totalParceladasFuturasCentavos, 0),
    totalAssinaturasMensalCentavos: cartoes.reduce((s, c) => s + c.assinaturasMensalCentavos, 0),
    cartoesSemLimiteInformado: cartoes.filter((c) => c.limiteCentavos == null).length,
    proximoVencimento: proximo
      ? {
          contaId: proximo.contaId, nome: proximo.nome, dataISO: proximo.proximoVencimentoISO,
          totalCentavos: proximo.faturaAtual?.totalCentavos ?? null,
        }
      : null,
  }
}

/** Conveniência em reais para exibição (centavos continuam sendo a fonte). */
export function faturaAtualReais(cartao: CartaoCentral): number | null {
  return cartao.faturaAtual ? reaisDe(cartao.faturaAtual.totalCentavos) : null
}
