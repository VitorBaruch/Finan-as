import type { Categoria, ContaFinanceira, Lancamento, LancamentoRecorrente } from './types'
import {
  centavosDe, chaveCobranca, detectarAssinaturas, mediana, reaisDe, somarMesesData,
  type AssinaturaDetectada, type OpcoesDeteccaoAssinaturas,
} from './assinaturas'
import { normalizarNome } from './revisaoDados'
import { adicionarDias, diasEntre, hojeISO } from './format'
import { moedaDaConta } from './moeda'

/**
 * Contas esperadas do mês — progresso honesto sem cadastro novo.
 *
 * Fontes da expectativa, nesta ordem e sem duplicar a mesma conta:
 * 1. recorrência cadastrada ativa (despesa, sem total de parcelas ou com
 *    parcela ainda vigente no mês);
 * 2. cobrança recorrente detectada no histórico (`assinaturas.ts`);
 * 3. lançamento previsto solto no mês (conta que a pessoa já lançou).
 *
 * "Resolvida" = há lançamento realizado casando no mês. Previsto vencido é
 * "vencida"; data esperada passada sem nenhum lançamento é "faltante"
 * (a conta não chegou — pode ser atraso do banco, da empresa ou cancelamento;
 * o app não sabe). Débito automático só é afirmado com evidência textual
 * (tag/descrição/observação, inclusive a da recorrência cadastrada);
 * existir recorrência, sozinho, NÃO é evidência.
 */

export type EstadoContaEsperada = 'resolvida' | 'pendente' | 'vencida' | 'faltante'
export type OrigemContaEsperada = 'recorrente_cadastrada' | 'historico_detectado' | 'previsto_lancado'

export interface SinalContaEsperada {
  tipo: 'valor_anormal' | 'vencida' | 'faltante' | 'debito_automatico_com_evidencia'
  descricao: string
  valorCentavos?: number
  percentual?: number
}

export interface ContaEsperada {
  chave: string
  descricao: string
  contaId: number
  contaNome?: string
  categoriaId?: number
  categoriaNome?: string
  origem: OrigemContaEsperada
  recorrenteId?: number
  assinaturaChave?: string
  dataEsperadaISO: string
  diaEsperado: number
  valorEsperadoCentavos: number
  valorRealizadoCentavos: number | null
  valorPrevistoCentavos: number | null
  estado: EstadoContaEsperada
  resolvida: boolean
  vencida: boolean
  faltante: boolean
  valorAnormal: boolean
  /** Só true com evidência textual; ver `evidenciaDebitoAutomatico`. */
  debitoAutomatico: boolean
  evidenciaDebitoAutomatico: string | null
  lancamentoRealizadoIds: number[]
  lancamentoPrevistoIds: number[]
  sinais: SinalContaEsperada[]
}

export interface ProximaReceita {
  dataISO: string
  valorCentavos: number
  descricao: string
  origem: 'previsto_lancado' | 'recorrente_cadastrada'
}

export interface ComprometidoAteProximaReceita {
  /** Data da próxima receita; null quando não há receita prevista conhecida. */
  proximaReceita: ProximaReceita | null
  /** Até quando o comprometido foi somado (receita ou fim do mês, o que vier). */
  dataLimiteISO: string
  semReceitaPrevista: boolean
  /** Despesas previstas de hoje até a data limite (inclusive). */
  previstoCentavos: number
  /** Contas esperadas pendentes/vencidas/faltantes até o limite, sem repetir previsto já contado. */
  esperadoSemLancamentoCentavos: number
  totalCentavos: number
  total: number
  quantidadeItens: number
}

export interface ContasEsperadasDoMes {
  mes: string
  hojeISO: string
  itens: ContaEsperada[]
  total: number
  resolvidas: number
  pendentes: number
  vencidas: number
  faltantes: number
  /** resolvidas/total em % (0 quando não há conta esperada). */
  percentualResolvido: number
  totalEsperadoCentavos: number
  totalResolvidoCentavos: number
  /** Esperado ainda não resolvido (pendente + vencida + faltante). */
  totalFaltanteCentavos: number
  comprometidoAteProximaReceita: ComprometidoAteProximaReceita
}

export interface EntradaContasEsperadas {
  lancamentos: Lancamento[]
  recorrentes?: LancamentoRecorrente[]
  contas?: ContaFinanceira[]
  categorias?: Categoria[]
  /** Mês de referência yyyy-MM; padrão: mês de hoje. */
  mes?: string
  hoje?: string
  /** Assinaturas já detectadas (evita redetectar); padrão: detecta do histórico. */
  assinaturas?: AssinaturaDetectada[]
  opcoesAssinaturas?: OpcoesDeteccaoAssinaturas
  excluirPrivados?: boolean
}

const EVIDENCIA_DEBITO_AUTOMATICO = /debito automatico|deb\.? automatico|pagamento automatico|autodebito/

/** Evidência textual de débito automático num lançamento/recorrência. Null = sem evidência. */
export function evidenciaDebitoAutomatico(
  fonte: Pick<Lancamento, 'descricao' | 'observacao' | 'tags'> | Pick<LancamentoRecorrente, 'descricao'>,
): string | null {
  const tags = ('tags' in fonte ? fonte.tags ?? [] : []).map((t) => t.trim().toLowerCase().replace(/^#/, ''))
  if (tags.some((t) => ['debito-automatico', 'pagamento-automatico', 'autodebito'].includes(t))) {
    return 'tag de débito automático'
  }
  if (EVIDENCIA_DEBITO_AUTOMATICO.test(normalizarNome(fonte.descricao))) return 'descrição menciona débito automático'
  const obs = 'observacao' in fonte ? fonte.observacao : undefined
  if (obs && EVIDENCIA_DEBITO_AUTOMATICO.test(normalizarNome(obs))) return 'observação menciona débito automático'
  return null
}

function ultimoDiaDoMes(mes: string): number {
  const [ano, m] = mes.split('-').map(Number)
  return new Date(ano, m, 0).getDate()
}

function dataNoMes(mes: string, dia: number): string {
  return `${mes}-${String(Math.min(Math.max(dia, 1), ultimoDiaDoMes(mes))).padStart(2, '0')}`
}

function mesesEntre(inicioMes: string, mes: string): number {
  const [a1, m1] = inicioMes.split('-').map(Number)
  const [a2, m2] = mes.split('-').map(Number)
  return (a2 - a1) * 12 + (m2 - m1)
}

/** Próxima receita conhecida: previsto lançado ou recorrência de receita ativa. */
export function proximaReceitaConhecida(entrada: {
  lancamentos: Lancamento[]
  recorrentes?: LancamentoRecorrente[]
  hoje?: string
}): ProximaReceita | null {
  const hoje = entrada.hoje ?? hojeISO()
  const candidatas: ProximaReceita[] = entrada.lancamentos
    .filter((l) => l.tipo === 'receita' && l.status === 'previsto' && l.data >= hoje)
    .map((l) => ({
      dataISO: l.data, valorCentavos: centavosDe(l.valor),
      descricao: l.descricao, origem: 'previsto_lancado' as const,
    }))
  for (const rec of entrada.recorrentes ?? []) {
    if (!rec.ativo || rec.tipo !== 'receita') continue
    // Próxima ocorrência a partir de hoje (este mês se ainda não passou).
    let mes = hoje.slice(0, 7)
    for (let i = 0; i < 3; i++) {
      const data = dataNoMes(mes, rec.diaDoMes)
      const parcela = mesesEntre(rec.dataInicio.slice(0, 7), mes) + 1
      const vigente = parcela >= 1 && (!rec.totalParcelas || parcela <= rec.totalParcelas)
      if (vigente && data >= hoje) {
        candidatas.push({
          dataISO: data, valorCentavos: centavosDe(rec.valor),
          descricao: rec.descricao, origem: 'recorrente_cadastrada',
        })
        break
      }
      mes = somarMesesData(`${mes}-01`, 1).slice(0, 7)
    }
  }
  return candidatas.sort((a, b) => a.dataISO.localeCompare(b.dataISO))[0] ?? null
}

interface ExpectativaBruta {
  chave: string
  descricao: string
  contaId: number
  categoriaId?: number
  origem: OrigemContaEsperada
  recorrenteId?: number
  assinaturaChave?: string
  diaEsperado: number
  valorEsperadoCentavos: number
  historicoCentavos: number[]
  evidencias: (string | null)[]
}

export function contasEsperadasDoMes(entrada: EntradaContasEsperadas): ContasEsperadasDoMes {
  const hoje = entrada.hoje ?? hojeISO()
  const mes = entrada.mes ?? hoje.slice(0, 7)
  const contaPorId = new Map((entrada.contas ?? []).map((c) => [c.id, c]))
  const categoriaPorId = new Map((entrada.categorias ?? []).map((c) => [c.id, c]))
  const ehBRL = (contaId: number) => {
    const conta = contaPorId.get(contaId)
    return !conta || moedaDaConta(conta) === 'BRL'
  }
  const lancamentos = entrada.lancamentos.filter(
    (l) => ehBRL(l.contaId) && !(entrada.excluirPrivados && l.privadoDe),
  )
  const doMes = lancamentos.filter((l) => l.tipo === 'despesa' && l.data.slice(0, 7) === mes)

  const expectativas = new Map<string, ExpectativaBruta>()
  const chavesRecorrentes = new Set<string>()

  // 1) Recorrências cadastradas vigentes no mês.
  for (const rec of entrada.recorrentes ?? []) {
    if (!rec.ativo || rec.tipo !== 'despesa' || !ehBRL(rec.contaId)) continue
    const parcela = mesesEntre(rec.dataInicio.slice(0, 7), mes) + 1
    if (parcela < 1) continue
    if (rec.totalParcelas && parcela > rec.totalParcelas) continue
    const chave = chaveCobranca({ descricao: rec.descricao, contaId: rec.contaId })
    chavesRecorrentes.add(chave)
    if (rec.id != null) chavesRecorrentes.add(`recorrente:${rec.id}`)
    expectativas.set(chave, {
      chave, descricao: rec.descricao, contaId: rec.contaId, categoriaId: rec.categoriaId,
      origem: 'recorrente_cadastrada', recorrenteId: rec.id,
      diaEsperado: rec.diaDoMes, valorEsperadoCentavos: centavosDe(rec.valor),
      historicoCentavos: [], evidencias: [evidenciaDebitoAutomatico(rec)],
    })
  }

  // 2) Histórico detectado (assinaturas/recorrências), sem repetir a cadastrada.
  const assinaturas = entrada.assinaturas ?? detectarAssinaturas(lancamentos, {
    hoje, contas: entrada.contas, categorias: entrada.categorias,
    excluirPrivados: entrada.excluirPrivados, ...entrada.opcoesAssinaturas,
  })
  for (const a of assinaturas) {
    if (expectativas.has(a.chave)) continue
    if (a.cadencia === 'anual') {
      // Anual só é esperada no mês da renovação provável.
      if (!a.proximaCobrancaProvavelISO || a.proximaCobrancaProvavelISO.slice(0, 7) !== mes) continue
    } else if (a.cadencia !== 'mensal' && a.cadencia !== 'semanal' && a.cadencia !== 'quinzenal') {
      continue
    }
    if (!a.ativaProvavel && a.ultimaCobrancaISO.slice(0, 7) !== mes) continue
    const dia = a.proximaCobrancaProvavelISO?.slice(0, 7) === mes
      ? Number(a.proximaCobrancaProvavelISO.slice(8, 10))
      : Number(a.ultimaCobrancaISO.slice(8, 10))
    expectativas.set(a.chave, {
      chave: a.chave, descricao: a.nome, contaId: a.contaId, categoriaId: a.categoriaId,
      origem: 'historico_detectado', assinaturaChave: a.chave,
      diaEsperado: dia, valorEsperadoCentavos: a.custoMensalCentavos,
      historicoCentavos: a.ocorrencias.map((o) => o.valorCentavos), evidencias: [],
    })
  }

  // 3) Previstos soltos do mês que não casam com expectativa acima.
  for (const l of doMes) {
    if (l.status !== 'previsto') continue
    const chave = chaveCobranca(l)
    if (expectativas.has(chave)) continue
    if (l.recorrenteId != null && chavesRecorrentes.has(`recorrente:${l.recorrenteId}`)) continue
    expectativas.set(chave, {
      chave, descricao: l.descricao, contaId: l.contaId, categoriaId: l.categoriaId,
      origem: 'previsto_lancado', recorrenteId: l.recorrenteId,
      diaEsperado: Number(l.data.slice(8, 10)), valorEsperadoCentavos: centavosDe(l.valor),
      historicoCentavos: [], evidencias: [evidenciaDebitoAutomatico(l)],
    })
  }

  const itens: ContaEsperada[] = []
  for (const exp of expectativas.values()) {
    const casa = (l: Lancamento) =>
      (exp.recorrenteId != null && l.recorrenteId === exp.recorrenteId) || chaveCobranca(l) === exp.chave
    const realizados = doMes.filter((l) => l.status === 'realizado' && casa(l))
    const previstos = doMes.filter((l) => l.status === 'previsto' && casa(l))
    const dataEsperada = dataNoMes(mes, exp.diaEsperado)
    const valorRealizado = realizados.length
      ? realizados.reduce((s, l) => s + centavosDe(l.valor), 0)
      : null
    const valorPrevisto = previstos.length
      ? previstos.reduce((s, l) => s + centavosDe(l.valor), 0)
      : null

    const resolvida = valorRealizado != null
    const vencida = !resolvida && previstos.some((l) => l.data < hoje)
    const faltante = !resolvida && previstos.length === 0 && dataEsperada < hoje && mes <= hoje.slice(0, 7)
    const estado: EstadoContaEsperada = resolvida
      ? 'resolvida'
      : vencida
        ? 'vencida'
        : faltante
          ? 'faltante'
          : 'pendente'

    // Valor anormal contra o histórico (mediana) ou, sem histórico, contra o esperado.
    const baseAnormal = exp.historicoCentavos.length >= 2
      ? mediana(exp.historicoCentavos)
      : exp.valorEsperadoCentavos
    let valorAnormal = false
    const sinais: SinalContaEsperada[] = []
    if (valorRealizado != null && baseAnormal > 0) {
      const diferenca = valorRealizado - baseAnormal
      const percentual = Math.round((diferenca / baseAnormal) * 100)
      if (Math.abs(diferenca) >= 500 && Math.abs(percentual) >= 20) {
        valorAnormal = true
        sinais.push({
          tipo: 'valor_anormal',
          descricao: `Veio ${percentual > 0 ? `${percentual}% acima` : `${Math.abs(percentual)}% abaixo`} do normal (${reaisDe(baseAnormal).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} → ${reaisDe(valorRealizado).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}). Confira se mudou o plano ou se é cobrança errada.`,
          valorCentavos: diferenca, percentual,
        })
      }
    }
    if (vencida) {
      sinais.push({ tipo: 'vencida', descricao: `Venceu em ${previstos.map((l) => l.data).sort()[0]} e ainda não consta como paga.` })
    }
    if (faltante) {
      sinais.push({
        tipo: 'faltante',
        descricao: `Era esperada por volta de ${dataEsperada} e ainda não chegou nenhum lançamento. Pode ser atraso, mudança de data ou cancelamento — confira antes de pagar de novo.`,
      })
    }

    const evidencia =
      exp.evidencias.find(Boolean) ??
      [...realizados, ...previstos].map(evidenciaDebitoAutomatico).find(Boolean) ??
      null
    if (evidencia) {
      sinais.push({
        tipo: 'debito_automatico_com_evidencia',
        descricao: `Débito automático com evidência (${evidencia}).`,
      })
    }

    itens.push({
      chave: exp.chave, descricao: exp.descricao, contaId: exp.contaId,
      contaNome: contaPorId.get(exp.contaId)?.nome,
      categoriaId: exp.categoriaId,
      categoriaNome: exp.categoriaId != null ? categoriaPorId.get(exp.categoriaId)?.nome : undefined,
      origem: exp.origem, recorrenteId: exp.recorrenteId, assinaturaChave: exp.assinaturaChave,
      dataEsperadaISO: dataEsperada, diaEsperado: exp.diaEsperado,
      valorEsperadoCentavos: exp.valorEsperadoCentavos,
      valorRealizadoCentavos: valorRealizado, valorPrevistoCentavos: valorPrevisto,
      estado, resolvida, vencida, faltante, valorAnormal,
      debitoAutomatico: Boolean(evidencia), evidenciaDebitoAutomatico: evidencia,
      lancamentoRealizadoIds: realizados.map((l) => l.id).filter((id): id is number => id != null),
      lancamentoPrevistoIds: previstos.map((l) => l.id).filter((id): id is number => id != null),
      sinais,
    })
  }

  itens.sort((a, b) => a.dataEsperadaISO.localeCompare(b.dataEsperadaISO) || a.descricao.localeCompare(b.descricao, 'pt-BR'))

  // Comprometido até a próxima receita, sem contar o mesmo real duas vezes.
  const receita = proximaReceitaConhecida({ lancamentos, recorrentes: entrada.recorrentes, hoje })
  const fimDoMes = dataNoMes(mes, ultimoDiaDoMes(mes))
  const dataLimite = receita ? receita.dataISO : fimDoMes >= hoje ? fimDoMes : adicionarDias(hoje, 30)
  const previstosAteLimite = lancamentos.filter(
    (l) => l.tipo === 'despesa' && l.status === 'previsto' && l.data >= hoje && l.data <= dataLimite,
  )
  const idsPrevistosContados = new Set(previstosAteLimite.map((l) => l.id).filter((id) => id != null))
  // Previsto do mês seguinte da mesma conta (virada de mês) já representa a
  // obrigação: contar também a expectativa faltante seria dupla contagem.
  const chavesPrevistasContadas = new Set(previstosAteLimite.map((l) => chaveCobranca(l)))
  const recorrentesPrevistosContados = new Set(
    previstosAteLimite.map((l) => l.recorrenteId).filter((id) => id != null),
  )
  const previstoCentavos = previstosAteLimite.reduce((s, l) => s + centavosDe(l.valor), 0)
  let esperadoSemLancamento = 0
  let itensSemLancamento = 0
  for (const item of itens) {
    if (item.resolvida) continue
    if (item.dataEsperadaISO > dataLimite) continue
    // Se já há previsto contado para esta conta, o valor dele já entrou acima.
    if (item.lancamentoPrevistoIds.some((id) => idsPrevistosContados.has(id))) continue
    if (chavesPrevistasContadas.has(item.chave)) continue
    if (item.recorrenteId != null && recorrentesPrevistosContados.has(item.recorrenteId)) continue
    if (item.valorPrevistoCentavos != null && item.dataEsperadaISO >= hoje) continue
    esperadoSemLancamento += item.valorEsperadoCentavos
    itensSemLancamento++
  }
  const totalComprometido = previstoCentavos + esperadoSemLancamento

  const resolvidas = itens.filter((i) => i.resolvida).length
  return {
    mes, hojeISO: hoje, itens,
    total: itens.length,
    resolvidas,
    pendentes: itens.filter((i) => i.estado === 'pendente').length,
    vencidas: itens.filter((i) => i.vencida).length,
    faltantes: itens.filter((i) => i.faltante).length,
    percentualResolvido: itens.length ? Math.round((resolvidas / itens.length) * 100) : 0,
    totalEsperadoCentavos: itens.reduce((s, i) => s + i.valorEsperadoCentavos, 0),
    totalResolvidoCentavos: itens.reduce((s, i) => s + (i.valorRealizadoCentavos ?? 0), 0),
    totalFaltanteCentavos: itens
      .filter((i) => !i.resolvida)
      .reduce((s, i) => s + i.valorEsperadoCentavos, 0),
    comprometidoAteProximaReceita: {
      proximaReceita: receita,
      dataLimiteISO: dataLimite,
      semReceitaPrevista: receita == null,
      previstoCentavos,
      esperadoSemLancamentoCentavos: esperadoSemLancamento,
      totalCentavos: totalComprometido,
      total: reaisDe(totalComprometido),
      quantidadeItens: previstosAteLimite.length + itensSemLancamento,
    },
  }
}

/** Dias de atraso da conta esperada mais atrasada (0 se nenhuma). Útil para widget. */
export function maiorAtrasoDias(resultado: ContasEsperadasDoMes): number {
  let maior = 0
  for (const item of resultado.itens) {
    if (item.vencida || item.faltante) {
      maior = Math.max(maior, diasEntre(item.dataEsperadaISO, resultado.hojeISO))
    }
  }
  return maior
}
