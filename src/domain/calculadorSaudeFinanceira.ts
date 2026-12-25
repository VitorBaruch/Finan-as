import type { NivelSaudeFinanceira } from './types'

export interface SimuladoresLiberados {
  /** Quitação antecipada de dívidas — sempre liberado, é justamente o que ajuda a sair do Nível 1. */
  quitacaoAntecipada: boolean
  /** Simulação de queda de renda — só faz sentido perguntar "e se piorar" quando já não está sobrevivendo. */
  quedaRenda: boolean
  /** À Vista vs. Parcelado vs. Investido — decisão de consumo/investimento, só liberada com reserva estruturada. */
  financiamentoInvestimento: boolean
}

export interface ResultadoNivelSaude {
  nivel: NivelSaudeFinanceira
  rotulo: string
  descricao: string
  motivos: string[]
  simuladoresLiberados: SimuladoresLiberados
}

/** Limiar de endividamento (passivo/ativo) considerado alto o bastante pra travar simuladores de consumo. */
const LIMIAR_ENDIVIDAMENTO_ALTO = 0.5
/** 90 dias (3 meses) de despesas cobertas pela reserva = considerada "estruturada". */
const DIAS_RESERVA_ESTRUTURADA = 90

/**
 * O "filtro automático": decide o nível de saúde financeira da família (Sobrevivência / Estabilidade /
 * Crescimento) a partir de números que o app já calcula em outros lugares (saldo livre, taxa de poupança,
 * índice de endividamento, dias de cobertura da reserva) — função pura, sem acesso a banco de dados, só regras.
 *
 * Nível 1 — Sobrevivência: saldo ou poupança do mês negativos, ou endividamento alto. Só libera o que ajuda a
 * cortar juros de dívida; some com simuladores de consumo/queda de renda, que nesse momento são distração.
 * Nível 2 — Estabilidade: caixa positivo, mas sem reserva de emergência completa (menos de 90 dias cobertos).
 * Nível 3 — Crescimento: caixa positivo e reserva estruturada — libera as decisões mais sofisticadas
 * (financiamento vs. investir a diferença).
 */
export function calcularNivelSaudeFinanceira(
  saldoLivre: number,
  taxaPoupancaMensal: number | null,
  indiceEndividamento: number | null,
  diasCoberturaReserva: number | null,
  temReserva: boolean,
): ResultadoNivelSaude {
  const saldoNegativo = saldoLivre < 0
  const poupancaNegativa = taxaPoupancaMensal != null && taxaPoupancaMensal < 0
  const endividamentoAlto = indiceEndividamento != null && indiceEndividamento > LIMIAR_ENDIVIDAMENTO_ALTO

  if (saldoNegativo || poupancaNegativa || endividamentoAlto) {
    const motivos: string[] = []
    if (saldoNegativo) motivos.push('O saldo disponível está negativo.')
    if (poupancaNegativa) motivos.push('Este mês está gastando mais do que ganha.')
    if (endividamentoAlto) motivos.push(`O endividamento está acima de ${(LIMIAR_ENDIVIDAMENTO_ALTO * 100).toFixed(0)}% do patrimônio.`)
    return {
      nivel: 1,
      rotulo: 'Sobrevivência',
      descricao: 'A prioridade agora é estancar o sangramento — cortar juros de dívida antes de qualquer outra coisa.',
      motivos,
      simuladoresLiberados: { quitacaoAntecipada: true, quedaRenda: false, financiamentoInvestimento: false },
    }
  }

  const reservaEstruturada = temReserva && diasCoberturaReserva != null && diasCoberturaReserva >= DIAS_RESERVA_ESTRUTURADA
  if (!reservaEstruturada) {
    return {
      nivel: 2,
      rotulo: 'Estabilidade',
      descricao: 'O caixa está no azul — o próximo passo é estruturar uma reserva de emergência antes de se arriscar em decisões maiores.',
      motivos: [
        temReserva
          ? `A reserva de emergência ainda não cobre ${DIAS_RESERVA_ESTRUTURADA} dias de despesas.`
          : 'Ainda não há uma reserva de emergência cadastrada em "Metas".',
      ],
      simuladoresLiberados: { quitacaoAntecipada: true, quedaRenda: true, financiamentoInvestimento: false },
    }
  }

  return {
    nivel: 3,
    rotulo: 'Crescimento',
    descricao: 'Caixa positivo e reserva estruturada — é seguro pensar em decisões mais sofisticadas, como financiar algo e investir a diferença.',
    motivos: ['Caixa positivo e reserva de emergência cobrindo pelo menos 90 dias de despesas.'],
    simuladoresLiberados: { quitacaoAntecipada: true, quedaRenda: true, financiamentoInvestimento: true },
  }
}
