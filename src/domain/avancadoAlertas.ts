import { statusPorPercentual, type StatusOrcamento } from './orcamento'
import type { Categoria, Lancamento } from './types'
import {
  ROTULO_TIPO_INVESTIMENTO,
  ROTULO_TIPO_SEGURO,
  type EnvelopeAvancado,
  type EstadoAvancado,
} from './avancadoEstado'

/**
 * Alertas de gasto fora do padrão (leitura sobre os lançamentos que já
 * existem no Dexie), orçamento por envelope e as linhas da exportação
 * completa da frente avançada (a montagem do .xlsx fica em cloud/avancado).
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100

function somarMeses(chaveAAAAMM: string, delta: number): string {
  const [ano, mes] = chaveAAAAMM.split('-').map(Number)
  const d = new Date(ano, mes - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export interface AlertaGastoForaPadrao {
  categoriaId: number
  categoria: string
  gastoMesAtual: number
  mediaMesesBase: number
  diferenca: number
  percentualAcima: number
  mesesComGastoNaBase: number
}

/**
 * Compara o gasto realizado do mês atual por categoria com a média dos
 * meses completos anteriores. Só alerta com base de verdade (pelo menos
 * 2 meses com gasto) e diferença que vale olhar.
 */
export function detectarGastoForaPadrao(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  hojeISO: string,
  opcoes: { sensibilidadePct: number; minimoReais: number; mesesBase: number },
): AlertaGastoForaPadrao[] {
  const mesAtual = hojeISO.slice(0, 7)
  const mesesBase = Math.max(1, Math.round(opcoes.mesesBase || 6))
  const chavesBase = Array.from({ length: mesesBase }, (_, i) =>
    somarMeses(mesAtual, -(i + 1)),
  )
  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]))

  const atual = new Map<number, number>()
  const basePorMes = new Map<number, Map<string, number>>()
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || l.status !== 'realizado' || l.categoriaId == null) continue
    const mes = l.data.slice(0, 7)
    if (mes === mesAtual) {
      atual.set(l.categoriaId, (atual.get(l.categoriaId) ?? 0) + l.valor)
    } else if (chavesBase.includes(mes)) {
      const porMes = basePorMes.get(l.categoriaId) ?? new Map<string, number>()
      porMes.set(mes, (porMes.get(mes) ?? 0) + l.valor)
      basePorMes.set(l.categoriaId, porMes)
    }
  }

  const alertas: AlertaGastoForaPadrao[] = []
  for (const [categoriaId, gastoAtual] of atual) {
    const porMes = basePorMes.get(categoriaId)
    if (!porMes || porMes.size < 2) continue
    const media = [...porMes.values()].reduce((s, v) => s + v, 0) / porMes.size
    if (media <= 0) continue
    const diferenca = gastoAtual - media
    const percentualAcima = (diferenca / media) * 100
    if (percentualAcima < opcoes.sensibilidadePct) continue
    if (diferenca < opcoes.minimoReais) continue
    alertas.push({
      categoriaId,
      categoria: nomeCategoria.get(categoriaId) ?? 'Categoria',
      gastoMesAtual: dinheiro(gastoAtual),
      mediaMesesBase: dinheiro(media),
      diferenca: dinheiro(diferenca),
      percentualAcima: Math.round(percentualAcima),
      mesesComGastoNaBase: porMes.size,
    })
  }
  return alertas.sort((a, b) => b.diferenca - a.diferenca)
}

export interface ProgressoEnvelope {
  envelope: EnvelopeAvancado
  gastoMes: number
  restante: number
  percentual: number
  status: StatusOrcamento
}

/** Envelope: limite mensal com o gasto realizado da categoria no mês. */
export function progressoEnvelopes(
  envelopes: EnvelopeAvancado[],
  lancamentos: Lancamento[],
  mesAAAAMM: string,
): ProgressoEnvelope[] {
  return envelopes.map((envelope) => {
    const gasto =
      envelope.categoriaId == null
        ? 0
        : lancamentos
            .filter(
              (l) =>
                l.tipo === 'despesa' &&
                l.status === 'realizado' &&
                l.categoriaId === envelope.categoriaId &&
                l.data.slice(0, 7) === mesAAAAMM,
            )
            .reduce((s, l) => s + l.valor, 0)
    const percentual =
      envelope.limiteMensal > 0 ? (gasto / envelope.limiteMensal) * 100 : 0
    return {
      envelope,
      gastoMes: dinheiro(gasto),
      restante: dinheiro(envelope.limiteMensal - gasto),
      percentual: Math.round(percentual),
      status: statusPorPercentual(percentual),
    }
  })
}

/** Abas da frente avançada para a planilha completa (linhas legíveis). */
export function linhasExportacaoAvancado(
  estado: EstadoAvancado,
): Record<string, Record<string, string | number>[]> {
  return {
    Investimentos: estado.investimentos.map((i) => ({
      Nome: i.nome,
      Tipo: ROTULO_TIPO_INVESTIMENTO[i.tipo] ?? i.tipo,
      Instituição: i.instituicao,
      Objetivo: i.objetivo,
      'Valor aplicado': i.valorAplicado,
      'Valor atual': i.valorAtual,
      Ganho: dinheiro(i.valorAtual - i.valorAplicado),
      Vencimento: i.vencimento,
      'Data de aplicação': i.dataAplicacao,
    })),
    Seguros: estado.protecao.seguros.map((s) => ({
      Tipo: ROTULO_TIPO_SEGURO[s.tipo] ?? s.tipo,
      Seguradora: s.seguradora,
      Pessoa: s.pessoa,
      Capital: s.capital,
      'Prêmio mensal': s.premioMensal,
      Beneficiário: s.beneficiario,
      Vencimento: s.vencimento,
    })),
    Bens: estado.protecao.bens.map((b) => ({
      Nome: b.nome,
      Tipo: b.tipo,
      Valor: b.valor,
      'Onde está o documento': b.ondeEsta,
      Beneficiário: b.beneficiario,
    })),
    Documentos: estado.protecao.documentos.map((d) => ({
      Nome: d.nome,
      'Onde está': d.ondeEsta,
      'Quem sabe': d.quemSabe,
    })),
    Envelopes: estado.envelopes.map((e) => ({
      Nome: e.nome,
      'Limite mensal': e.limiteMensal,
      'Categoria (id)': e.categoriaId ?? '',
    })),
    'Premissas avançado': [
      { Item: 'Aposentadoria — idade atual/alvo', Valor: `${estado.aposentadoria.idadeAtual}/${estado.aposentadoria.idadeAlvo}` },
      { Item: 'Aposentadoria — renda desejada/mês', Valor: estado.aposentadoria.rendaDesejadaMensal },
      { Item: 'Aposentadoria — retorno real % a.a.', Valor: estado.aposentadoria.retornoRealAnualPct },
      { Item: 'IRPF — ano de referência das tabelas', Valor: estado.irpf.anoReferencia },
      { Item: 'Alertas — sensibilidade %', Valor: estado.alertas.sensibilidadePct },
      { Item: 'Atualizado em', Valor: estado.atualizadoEm ?? '' },
    ],
  }
}
