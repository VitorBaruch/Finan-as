/**
 * Diagnóstico de saúde financeira com entrada 100% manual — não lê nada do banco local. Complementa (não
 * substitui) o "/diagnostico" automático, que calcula os mesmos tipos de sinal a partir do histórico real de
 * lançamentos. Este aqui serve pra simulações rápidas: números de terceiros, cenários hipotéticos, ou qualquer
 * situação em que ainda não há dados cadastrados no app.
 */

export type NivelCfo = 1 | 2 | 3

export interface EntradaDiagnosticoCfo {
  /** Renda total mensal da família. */
  rendaTotal: number
  /** Soma das despesas fixas mensais (moradia, contas, parcelas, etc.). */
  despesasFixas: number
  /** Parte das despesas fixas que é só moradia (aluguel ou financiamento do imóvel). */
  gastoMoradia: number
  /** Juros de cartão de crédito no rotativo pagos no mês (0 se não há rotativo). */
  jurosCartao: number
  /** Total já guardado em reserva/poupança. */
  totalPoupado: number
}

export interface ResultadoDiagnosticoCfo {
  nivel: NivelCfo
  rotulo: string
  corTema: 'vermelho' | 'amarelo' | 'verde'
  descricao: string
  /** Fração (renda - despesas) / renda. Null se não há renda informada. */
  taxaPoupanca: number | null
  /** Fração gastoMoradia / renda. Null se não há renda informada. */
  comprometimentoMoradia: number | null
  alertas: string[]
  recomendacoes: string[]
}

/** Teto de comprometimento de renda com moradia considerado saudável. */
const LIMIAR_MORADIA_ALTO = 0.3
/** Taxa de poupança abaixo disso ainda é considerada frágil demais pro Nível 3. */
const LIMIAR_POUPANCA_ESTABILIDADE = 0.15
/** Meses de despesas fixas que a reserva guardada precisa cobrir pra ser considerada "estruturada". */
const MESES_RESERVA_ESTRUTURADA = 3

function formatPct(fracao: number): string {
  return `${(fracao * 100).toFixed(0)}%`
}

/**
 * Regras baseadas na realidade financeira brasileira:
 * - Nível 1 (Sobrevivência): sem renda, poupança negativa, juros de rotativo no cartão, ou despesas fixas
 *   consumindo 100% ou mais da renda. Qualquer um desses sinais já é motivo de alerta vermelho.
 * - Nível 2 (Estabilidade): caixa não está no vermelho, mas a taxa de poupança está abaixo de 15% ou a reserva
 *   ainda não cobre alguns meses de despesas fixas.
 * - Nível 3 (Crescimento): caixa positivo (poupança >= 15%) e reserva estruturada.
 * Em qualquer nível, o comprometimento de moradia acima de 30% da renda gera um alerta à parte.
 */
export function calcularDiagnosticoCfo(entradaBruta: EntradaDiagnosticoCfo): ResultadoDiagnosticoCfo {
  const rendaTotal = Math.max(0, entradaBruta.rendaTotal)
  const despesasFixas = Math.max(0, entradaBruta.despesasFixas)
  const gastoMoradia = Math.max(0, entradaBruta.gastoMoradia)
  const jurosCartao = Math.max(0, entradaBruta.jurosCartao)
  const totalPoupado = Math.max(0, entradaBruta.totalPoupado)

  const taxaPoupanca = rendaTotal > 0 ? (rendaTotal - despesasFixas) / rendaTotal : null
  const comprometimentoMoradia = rendaTotal > 0 ? gastoMoradia / rendaTotal : null

  const alertaMoradia =
    comprometimentoMoradia != null && comprometimentoMoradia > LIMIAR_MORADIA_ALTO
      ? `O gasto com moradia consome ${formatPct(comprometimentoMoradia)} da renda — acima do teto saudável de ${formatPct(LIMIAR_MORADIA_ALTO)}. Isso deixa pouca margem pro resto do orçamento.`
      : null

  const semRenda = rendaTotal <= 0
  const poupancaNegativa = taxaPoupanca != null && taxaPoupanca < 0
  const despesasConsomemTudo = rendaTotal > 0 && despesasFixas >= rendaTotal
  const temJurosRotativo = jurosCartao > 0

  if (semRenda || poupancaNegativa || temJurosRotativo || despesasConsomemTudo) {
    const alertas: string[] = []
    if (semRenda) alertas.push('Não há renda informada — sem entrada de dinheiro, qualquer despesa já é insustentável.')
    if (poupancaNegativa) alertas.push('A taxa de poupança está negativa: todo mês sai mais dinheiro do que entra.')
    if (temJurosRotativo) {
      alertas.push(
        'Há juros de cartão de crédito no rotativo — a linha de crédito mais cara do país, com taxas que passam de 400% ao ano. Sair dele é a prioridade #1, antes de qualquer investimento ou compra nova.',
      )
    }
    if (despesasConsomemTudo && !poupancaNegativa) {
      alertas.push('As despesas fixas consomem 100% ou mais da renda — não sobra nada pro imprevisto.')
    }
    if (alertaMoradia) alertas.push(alertaMoradia)

    return {
      nivel: 1,
      rotulo: 'Sobrevivência',
      corTema: 'vermelho',
      descricao: 'A prioridade agora é estancar o sangramento — cortar juros de dívida antes de qualquer outra coisa.',
      taxaPoupanca,
      comprometimentoMoradia,
      alertas,
      recomendacoes: [
        'Negocie ou quite o rotativo do cartão primeiro — nenhum investimento rende mais do que os juros que ele cobra.',
        'Reveja despesas fixas (inclusive moradia) antes de assumir qualquer novo compromisso financeiro.',
      ],
    }
  }

  // Sem despesas fixas, não há o que "cobrir" — qualquer reserva (inclusive nenhuma) já é trivialmente suficiente.
  const reservaEstruturada = despesasFixas <= 0 || totalPoupado >= despesasFixas * MESES_RESERVA_ESTRUTURADA
  const poupancaBaixa = taxaPoupanca == null || taxaPoupanca < LIMIAR_POUPANCA_ESTABILIDADE

  if (poupancaBaixa || !reservaEstruturada) {
    const alertas: string[] = []
    if (poupancaBaixa && taxaPoupanca != null) {
      alertas.push(`A taxa de poupança está em ${formatPct(taxaPoupanca)}, abaixo dos ${formatPct(LIMIAR_POUPANCA_ESTABILIDADE)} considerados uma folga saudável.`)
    }
    if (!reservaEstruturada) {
      alertas.push(`A reserva guardada ainda não cobre ${MESES_RESERVA_ESTRUTURADA} meses de despesas fixas.`)
    }
    if (alertaMoradia) alertas.push(alertaMoradia)

    return {
      nivel: 2,
      rotulo: 'Estabilidade',
      corTema: 'amarelo',
      descricao: 'O caixa está no azul — o próximo passo é aumentar a folga e estruturar a reserva antes de se arriscar em decisões maiores.',
      taxaPoupanca,
      comprometimentoMoradia,
      alertas,
      recomendacoes: [
        `Tente elevar a taxa de poupança pra pelo menos ${formatPct(LIMIAR_POUPANCA_ESTABILIDADE)} antes de assumir novos compromissos.`,
        `Priorize guardar até cobrir ${MESES_RESERVA_ESTRUTURADA} meses de despesas fixas numa reserva de emergência.`,
      ],
    }
  }

  const alertas = alertaMoradia ? [alertaMoradia] : []

  return {
    nivel: 3,
    rotulo: 'Crescimento',
    corTema: 'verde',
    descricao: 'Caixa positivo e reserva estruturada — é seguro considerar decisões financeiras mais sofisticadas.',
    taxaPoupanca,
    comprometimentoMoradia,
    alertas,
    recomendacoes: [
      'Com a base estruturada, é o momento de comparar financiamentos e investimentos com calma — veja o "Simulador CFO".',
    ],
  }
}
