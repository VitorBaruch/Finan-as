import type { Categoria, ContaFinanceira, Lancamento, LancamentoRecorrente, RegraCategorizacao } from './types'
import {
  centavosDe, detectarAssinaturas, resumirAssinaturas, rotuloTipoCobranca,
  type AssinaturaDetectada, type OpcoesDeteccaoAssinaturas,
} from './assinaturas'
import { contasEsperadasDoMes, type ContasEsperadasDoMes } from './contasEsperadas'
import { centralDeCartoes, type CentralCartoes } from './centralCartoes'
import { avaliarFrescor, type EntradaFrescor, type FrescorDados } from './frescor'
import { detectarGastoForaPadrao } from './avancadoAlertas'
import { diasEntre, hojeISO } from './format'

/**
 * Caça-vazamentos — revisão mensal guiada agregando as frentes 1–2.
 *
 * Economia potencial SEM dupla contagem: cada real entra uma vez só, pela
 * chave do grupo de economia (assinatura, par duplicado ou categoria).
 * Quando vários sinais apontam para a mesma assinatura (aumento +
 * duplicidade + decisão de revisar), conta o MAIOR valor daquele grupo,
 * nunca a soma. Categoria fora do padrão só soma se nenhuma assinatura
 * daquela categoria já tiver entrado na conta. Parcelamento acabando é
 * alívio futuro, não economia — fica fora do total de economia.
 */

export type TipoVazamento =
  | 'cobranca_apos_cancelamento'
  | 'duplicidade_parecida'
  | 'trial_virou_cobranca'
  | 'assinatura_para_revisar'
  | 'aumento_assinatura'
  | 'renovacao_anual'
  | 'categoria_fora_padrao'
  | 'conta_faltante_ou_vencida'
  | 'valor_anormal'
  | 'parcelamento_acabando'
  | 'cartao_muito_comprometido'

export interface ItemVazamento {
  id: string
  tipo: TipoVazamento
  titulo: string
  descricao: string
  severidade: 'info' | 'atencao' | 'alta'
  /** Economia potencial mensal/anual em centavos (teto, não promessa). */
  economiaMensalCentavos: number
  economiaAnualCentavos: number
  /** Entrou no total de economia (false = informativo ou já contado em outro item). */
  contadaNaEconomia: boolean
  acaoSugerida: string
  assinaturaChave?: string
  categoriaId?: number
  contaId?: number
  lancamentoIds: number[]
}

export interface PassoRevisao {
  id: string
  titulo: string
  descricao: string
  estado: 'pendente' | 'concluido' | 'sem_dado'
  quantidade: number
}

export interface CacaVazamentos {
  mes: string
  hojeISO: string
  itens: ItemVazamento[]
  economiaPotencialMensalCentavos: number
  economiaPotencialAnualCentavos: number
  /** Alívio mensal quando parcelamentos acabam (não é economia). */
  alivioParcelamentosMensalCentavos: number
  passosRevisao: PassoRevisao[]
  progressoRevisao: { concluidos: number; total: number; percentual: number }
  assinaturas: AssinaturaDetectada[]
  contasEsperadas: ContasEsperadasDoMes
  centralCartoes: CentralCartoes
  frescor: FrescorDados
  resumoTexto: string
}

export interface EntradaCacaVazamentos {
  lancamentos: Lancamento[]
  contas?: ContaFinanceira[]
  categorias?: Categoria[]
  recorrentes?: LancamentoRecorrente[]
  regras?: RegraCategorizacao[]
  hoje?: string
  mes?: string
  opcoesAssinaturas?: OpcoesDeteccaoAssinaturas
  limitesCentavosPorContaId?: Record<number, number> | Map<number, number>
  fontesFrescor?: EntradaFrescor['fontes']
  agora?: string
  excluirPrivados?: boolean
  /** Sensibilidade da categoria fora do padrão (reusa avancadoAlertas). */
  alertaCategoria?: { sensibilidadePct: number; minimoReais: number; mesesBase: number }
}

interface CandidatoEconomia {
  grupo: string
  mensal: number
  anual: number
  itemId: string
}

export function cacarVazamentos(entrada: EntradaCacaVazamentos): CacaVazamentos {
  const hoje = entrada.hoje ?? hojeISO()
  const mes = entrada.mes ?? hoje.slice(0, 7)
  const lancamentos = entrada.lancamentos.filter((l) => !(entrada.excluirPrivados && l.privadoDe))

  const assinaturas = detectarAssinaturas(lancamentos, {
    hoje, contas: entrada.contas, categorias: entrada.categorias,
    excluirPrivados: entrada.excluirPrivados, ...entrada.opcoesAssinaturas,
  })
  const contasEsperadas = contasEsperadasDoMes({
    lancamentos, recorrentes: entrada.recorrentes, contas: entrada.contas,
    categorias: entrada.categorias, mes, hoje, assinaturas,
    excluirPrivados: entrada.excluirPrivados,
  })
  const central = centralDeCartoes({
    contas: entrada.contas ?? [], lancamentos, categorias: entrada.categorias,
    hoje, limitesCentavosPorContaId: entrada.limitesCentavosPorContaId,
    assinaturas, excluirPrivados: entrada.excluirPrivados,
  })
  const frescor = avaliarFrescor({
    lancamentos, contas: entrada.contas, categorias: entrada.categorias,
    regras: entrada.regras, fontes: entrada.fontesFrescor, agora: entrada.agora,
    excluirPrivados: entrada.excluirPrivados,
  })

  const itens: ItemVazamento[] = []
  const candidatos: CandidatoEconomia[] = []
  const categoriasComAssinaturaContada = new Set<number>()

  const registrar = (item: ItemVazamento, grupoEconomia?: string) => {
    itens.push(item)
    if (grupoEconomia && item.economiaMensalCentavos > 0) {
      candidatos.push({
        grupo: grupoEconomia, mensal: item.economiaMensalCentavos,
        anual: item.economiaAnualCentavos, itemId: item.id,
      })
    }
  }

  // --- Assinaturas e sinais -------------------------------------------
  const paresDuplicadosVistos = new Set<string>()
  for (const a of assinaturas) {
    const ids = a.ocorrencias.map((o) => o.lancamentoId).filter((id): id is number => id != null)
    for (const sinal of a.sinais) {
      if (sinal.tipo === 'cobranca_apos_cancelamento') {
        registrar({
          id: `pos-cancelamento:${a.chave}`, tipo: 'cobranca_apos_cancelamento',
          titulo: `${a.nome} cobrou depois do cancelamento`,
          descricao: sinal.descricao, severidade: 'alta',
          economiaMensalCentavos: a.custoMensalCentavos, economiaAnualCentavos: a.custoAnualCentavos,
          contadaNaEconomia: false,
          acaoSugerida: 'Conteste com o protocolo do cancelamento e confira a próxima fatura.',
          assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
        }, `assinatura:${a.chave}`)
      } else if (sinal.tipo === 'duplicidade_parecida' && sinal.outraChave) {
        const par = [a.chave, sinal.outraChave].sort().join('~')
        if (paresDuplicadosVistos.has(par)) continue
        paresDuplicadosVistos.add(par)
        const outra = assinaturas.find((x) => x.chave === sinal.outraChave)
        const menorMensal = Math.min(a.custoMensalCentavos, outra?.custoMensalCentavos ?? a.custoMensalCentavos)
        const menorAnual = Math.min(a.custoAnualCentavos, outra?.custoAnualCentavos ?? a.custoAnualCentavos)
        registrar({
          id: `duplicidade:${par}`, tipo: 'duplicidade_parecida',
          titulo: `Possível duplicidade: ${a.nome} × ${sinal.outraDescricao ?? 'outra cobrança'}`,
          descricao: sinal.descricao, severidade: 'alta',
          economiaMensalCentavos: menorMensal, economiaAnualCentavos: menorAnual,
          contadaNaEconomia: false,
          acaoSugerida: 'Confira se são dois planos/contas ou a mesma cobrança duas vezes; cancele uma se for duplicada.',
          assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
        }, `duplicidade:${par}`)
      } else if (sinal.tipo === 'trial_virou_cobranca') {
        registrar({
          id: `trial:${a.chave}`, tipo: 'trial_virou_cobranca',
          titulo: `${a.nome}: teste virou cobrança`,
          descricao: sinal.descricao, severidade: 'alta',
          economiaMensalCentavos: a.custoMensalCentavos, economiaAnualCentavos: a.custoAnualCentavos,
          contadaNaEconomia: false,
          acaoSugerida: a.perguntas[0] ?? 'Você ainda usa isso?',
          assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
        }, `assinatura:${a.chave}`)
      } else if (sinal.tipo === 'aumento') {
        registrar({
          id: `aumento:${a.chave}`, tipo: 'aumento_assinatura',
          titulo: `${a.nome} aumentou`,
          descricao: sinal.descricao, severidade: sinal.severidade,
          // Economia do aumento é só a diferença, não a assinatura inteira.
          economiaMensalCentavos: sinal.valorCentavos ?? 0,
          economiaAnualCentavos: (sinal.valorCentavos ?? 0) * 12,
          contadaNaEconomia: false,
          acaoSugerida: 'Veja se há plano menor ou se vale continuar pelo novo valor.',
          assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
        }, `assinatura:${a.chave}`)
      } else if (sinal.tipo === 'renovacao_anual_proxima') {
        registrar({
          id: `renovacao:${a.chave}`, tipo: 'renovacao_anual',
          titulo: `${a.nome} renova em breve`,
          descricao: sinal.descricao, severidade: 'atencao',
          economiaMensalCentavos: a.custoMensalCentavos, economiaAnualCentavos: a.custoAnualCentavos,
          contadaNaEconomia: false,
          acaoSugerida: 'Decida antes da renovação: continuar, trocar de plano ou cancelar.',
          assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
        }, `assinatura:${a.chave}`)
      }
    }

    // Decisão de revisar/cancelar ou sugestão de revisão sem item próprio.
    const jaTemItem = itens.some((i) => i.assinaturaChave === a.chave)
    if (
      a.ativaProvavel &&
      (a.decisao?.decisao === 'revisar' || a.decisao?.decisao === 'cancelar' ||
        (a.decisaoSugerida === 'revisar' && !jaTemItem))
    ) {
      registrar({
        id: `revisar:${a.chave}`, tipo: 'assinatura_para_revisar',
        titulo: `${rotuloTipoCobranca(a.tipo)} para revisar: ${a.nome}`,
        descricao: `${a.perguntas[0] ?? ''} Custa o equivalente a ${(a.custoMensalCentavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês.`,
        severidade: a.decisao?.decisao === 'cancelar' ? 'alta' : 'atencao',
        economiaMensalCentavos: a.custoMensalCentavos, economiaAnualCentavos: a.custoAnualCentavos,
        contadaNaEconomia: false,
        acaoSugerida: 'Responda se ainda usa; se não usa, siga o checklist de cancelamento.',
        assinaturaChave: a.chave, categoriaId: a.categoriaId, contaId: a.contaId, lancamentoIds: ids,
      }, `assinatura:${a.chave}`)
    }
  }

  // --- Categoria fora do padrão (reusa avancadoAlertas) ----------------
  const alertasCategoria = detectarGastoForaPadrao(
    lancamentos, entrada.categorias ?? [], hoje,
    entrada.alertaCategoria ?? { sensibilidadePct: 30, minimoReais: 50, mesesBase: 6 },
  )
  // Categorias que já têm assinatura candidata a economia: não somar de novo.
  for (const c of candidatos) {
    const item = itens.find((i) => i.id === c.itemId)
    if (item?.categoriaId != null) categoriasComAssinaturaContada.add(item.categoriaId)
  }
  for (const alerta of alertasCategoria) {
    const mensal = centavosDe(alerta.diferenca)
    const jaContada = categoriasComAssinaturaContada.has(alerta.categoriaId)
    registrar({
      id: `categoria:${alerta.categoriaId}`, tipo: 'categoria_fora_padrao',
      titulo: `${alerta.categoria} acima do padrão`,
      descricao: `Gasto do mês ${alerta.percentualAcima}% acima da média dos meses anteriores (diferença de ${(mensal / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).${jaContada ? ' Não somado à economia: parte pode ser as assinaturas já listadas.' : ''}`,
      severidade: 'atencao',
      economiaMensalCentavos: mensal, economiaAnualCentavos: mensal * 12,
      contadaNaEconomia: false,
      acaoSugerida: 'Abra os lançamentos da categoria e veja o que puxou o gasto.',
      categoriaId: alerta.categoriaId, lancamentoIds: [],
    }, jaContada ? undefined : `categoria:${alerta.categoriaId}`)
  }

  // --- Contas esperadas: risco, não economia ---------------------------
  for (const item of contasEsperadas.itens) {
    if (item.vencida || item.faltante) {
      registrar({
        id: `conta-esperada:${item.chave}`, tipo: 'conta_faltante_ou_vencida',
        titulo: item.vencida ? `Conta vencida: ${item.descricao}` : `Conta que não chegou: ${item.descricao}`,
        descricao: item.sinais.find((s) => s.tipo === 'vencida' || s.tipo === 'faltante')?.descricao ?? '',
        severidade: item.vencida ? 'alta' : 'atencao',
        economiaMensalCentavos: 0, economiaAnualCentavos: 0, contadaNaEconomia: false,
        acaoSugerida: item.debitoAutomatico
          ? 'Era débito automático com evidência: confira saldo e extrato antes de pagar manualmente.'
          : 'Confira se a conta mudou de data/valor antes de pagar.',
        categoriaId: item.categoriaId, contaId: item.contaId,
        lancamentoIds: [...item.lancamentoPrevistoIds, ...item.lancamentoRealizadoIds],
      })
    } else if (item.valorAnormal) {
      registrar({
        id: `valor-anormal:${item.chave}`, tipo: 'valor_anormal',
        titulo: `Valor fora do normal: ${item.descricao}`,
        descricao: item.sinais.find((s) => s.tipo === 'valor_anormal')?.descricao ?? '',
        severidade: 'atencao',
        economiaMensalCentavos: 0, economiaAnualCentavos: 0, contadaNaEconomia: false,
        acaoSugerida: 'Confira a fatura detalhada; se estiver errada, conteste com a empresa.',
        categoriaId: item.categoriaId, contaId: item.contaId,
        lancamentoIds: item.lancamentoRealizadoIds,
      })
    }
  }

  // --- Parcelamentos acabando (alívio, não economia) -------------------
  let alivioMensal = 0
  for (const cartao of central.cartoes) {
    for (const p of cartao.parceladasFuturas) {
      const diasParaAcabar = diasEntre(hoje, p.ultimaParcelaISO)
      if (p.parcelasRestantes <= 2 && diasParaAcabar >= 0 && diasParaAcabar <= 75) {
        alivioMensal += p.proximaParcelaCentavos
        registrar({
          id: `parcelamento-acabando:${cartao.contaId}:${p.chave}`, tipo: 'parcelamento_acabando',
          titulo: `Parcelamento acabando: ${p.descricao}`,
          descricao: `Faltam ${p.parcelasRestantes} parcela(s) no ${cartao.nome}; depois disso libera ${(p.proximaParcelaCentavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês.`,
          severidade: 'info',
          economiaMensalCentavos: 0, economiaAnualCentavos: 0, contadaNaEconomia: false,
          acaoSugerida: 'Não é economia nova: é dinheiro que volta a sobrar. Decida o destino antes de gastar.',
          contaId: cartao.contaId, lancamentoIds: [],
        })
      }
    }
    if (cartao.percentualLimite != null && cartao.percentualLimite >= 80) {
      registrar({
        id: `cartao-comprometido:${cartao.contaId}`, tipo: 'cartao_muito_comprometido',
        titulo: `${cartao.nome} com ${cartao.percentualLimite}% do limite comprometido`,
        descricao: 'Fatura atual mais competências futuras já lançadas ocupam quase todo o limite informado.',
        severidade: cartao.percentualLimite >= 100 ? 'alta' : 'atencao',
        economiaMensalCentavos: 0, economiaAnualCentavos: 0, contadaNaEconomia: false,
        acaoSugerida: 'Evite novas parcelas neste cartão até a fatura baixar.',
        contaId: cartao.contaId, lancamentoIds: [],
      })
    }
  }

  // --- Economia sem dupla contagem: maior valor por grupo --------------
  const melhorPorGrupo = new Map<string, CandidatoEconomia>()
  for (const c of candidatos) {
    const atual = melhorPorGrupo.get(c.grupo)
    if (!atual || c.mensal > atual.mensal) melhorPorGrupo.set(c.grupo, c)
  }
  // Duplicidade e assinatura individual podem falar do mesmo dinheiro:
  // se o grupo da duplicidade venceu, os grupos das duas assinaturas do par
  // não somam de novo quando o valor é o da menor delas. Simplificação
  // honesta: grupos `assinatura:` das chaves do par são descartados se a
  // duplicidade foi contada.
  const chavesEmDuplicidadeContada = new Set<string>()
  for (const [grupo, vencedor] of melhorPorGrupo) {
    if (!grupo.startsWith('duplicidade:')) continue
    for (const chave of grupo.slice('duplicidade:'.length).split('~')) chavesEmDuplicidadeContada.add(chave)
    void vencedor
  }
  let economiaMensal = 0
  let economiaAnual = 0
  for (const [grupo, vencedor] of melhorPorGrupo) {
    if (grupo.startsWith('assinatura:') && chavesEmDuplicidadeContada.has(grupo.slice('assinatura:'.length))) {
      continue
    }
    economiaMensal += vencedor.mensal
    economiaAnual += vencedor.anual
    const item = itens.find((i) => i.id === vencedor.itemId)
    if (item) item.contadaNaEconomia = true
  }

  const ordemSeveridade = { alta: 0, atencao: 1, info: 2 }
  itens.sort(
    (a, b) =>
      ordemSeveridade[a.severidade] - ordemSeveridade[b.severidade] ||
      b.economiaMensalCentavos - a.economiaMensalCentavos ||
      a.titulo.localeCompare(b.titulo, 'pt-BR'),
  )

  // --- Revisão mensal guiada -------------------------------------------
  const resumoAssinaturas = resumirAssinaturas(assinaturas)
  const passos: PassoRevisao[] = [
    {
      id: 'frescor', titulo: 'Dados atualizados?',
      descricao: frescor.mensagem,
      estado: frescor.nivelGeral === 'sem_dado' ? 'sem_dado' : frescor.bancoAtrasado ? 'pendente' : 'concluido',
      quantidade: frescor.provisorios.quantidade,
    },
    {
      id: 'categorizacao', titulo: 'Categorizar o que falta',
      descricao: frescor.pendenciasCategorizacao.quantidadeLancamentos
        ? `${frescor.pendenciasCategorizacao.quantidadeLancamentos} lançamento(s) esperando categoria.`
        : 'Nenhum lançamento automático esperando categoria.',
      estado: frescor.pendenciasCategorizacao.quantidadeLancamentos ? 'pendente' : 'concluido',
      quantidade: frescor.pendenciasCategorizacao.quantidadeLancamentos,
    },
    {
      id: 'assinaturas', titulo: 'Assinaturas e cobranças esquecidas',
      descricao: resumoAssinaturas.comSinais
        ? `${resumoAssinaturas.comSinais} cobrança(s) com sinal para olhar.`
        : 'Nenhuma cobrança recorrente com sinal de problema.',
      estado: resumoAssinaturas.comSinais ? 'pendente' : 'concluido',
      quantidade: resumoAssinaturas.comSinais,
    },
    {
      id: 'contas-esperadas', titulo: 'Contas do mês',
      descricao: `${contasEsperadas.resolvidas}/${contasEsperadas.total} resolvidas` +
        (contasEsperadas.vencidas || contasEsperadas.faltantes
          ? `; ${contasEsperadas.vencidas} vencida(s), ${contasEsperadas.faltantes} faltante(s).`
          : '.'),
      estado: contasEsperadas.total === 0 ? 'sem_dado' : contasEsperadas.vencidas + contasEsperadas.faltantes > 0 ? 'pendente' : 'concluido',
      quantidade: contasEsperadas.vencidas + contasEsperadas.faltantes,
    },
    {
      id: 'cartoes', titulo: 'Cartões e parcelamentos',
      descricao: central.cartoes.length
        ? `${central.cartoes.length} cartão(ões); ${central.cartoesSemLimiteInformado} sem limite informado.`
        : 'Nenhum cartão cadastrado.',
      estado: central.cartoes.length === 0 ? 'sem_dado' : itens.some((i) => i.tipo === 'cartao_muito_comprometido') ? 'pendente' : 'concluido',
      quantidade: central.cartoes.length,
    },
  ]
  const concluidos = passos.filter((p) => p.estado === 'concluido').length

  const resumoTexto = economiaMensal > 0
    ? `Economia potencial de até ${(economiaMensal / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês (${(economiaAnual / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/ano), sem contar o mesmo real duas vezes. É teto potencial: depende das suas decisões.`
    : 'Nenhum vazamento com economia potencial encontrado neste mês com os dados disponíveis.'

  return {
    mes, hojeISO: hoje, itens,
    economiaPotencialMensalCentavos: economiaMensal,
    economiaPotencialAnualCentavos: economiaAnual,
    alivioParcelamentosMensalCentavos: alivioMensal,
    passosRevisao: passos,
    progressoRevisao: {
      concluidos, total: passos.length,
      percentual: passos.length ? Math.round((concluidos / passos.length) * 100) : 0,
    },
    assinaturas, contasEsperadas, centralCartoes: central, frescor, resumoTexto,
  }
}
