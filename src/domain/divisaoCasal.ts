import { arredondarCentavos, dividirProporcional } from './dinheiro'

export interface AcertoCasal {
  /** Quem pagou a menos e deve transferir. Null quando está tudo acertado (diferença < 1 centavo). */
  devedor: string | null
  credor: string | null
  valor: number
}

/**
 * Acerto direto entre duas pessoas: compara o que cada um pagou com o ideal pelo percentual combinado
 * e devolve uma única transferência ("X deve R$ Y para Z"), em vez de cada um interpretar sua diferença.
 * Com mais de dois titulares não há acerto único — retorna null nos nomes e valor 0.
 */
/**
 * Quem participa do acerto único do casal.
 *
 * Titular não é necessariamente quem paga a conta da casa: filhos podem
 * ser titulares dos próprios gastos com 0% no rateio. Quando exatamente
 * duas pessoas têm percentual positivo, são elas o casal do acerto —
 * mesmo havendo outros titulares na família. Sem percentuais salvos e
 * com só dois titulares, vale o comportamento antigo (os dois, meio a meio).
 */
export function participantesAcerto(
  titulares: string[],
  percentuais: Record<string, number> = {},
): string[] {
  const positivos = titulares.filter((t) => (percentuais[t] ?? 0) > 0)
  if (positivos.length === 2) return positivos
  if (titulares.length === 2) return titulares
  return []
}

export function calcularAcerto(
  titulares: string[],
  pagoPorTitular: Map<string, number>,
  percentualDe: (titular: string) => number,
  totalGeral: number,
  gastoCasal = 0,
): AcertoCasal {
  if (titulares.length !== 2 || totalGeral <= 0) return { devedor: null, credor: null, valor: 0 }
  const ideais = dividirProporcional(
    totalGeral,
    titulares.map((t) => percentualDe(t)),
  )
  // Despesa paga da conta compartilhada já saiu do bolso dos dois: credita cada um pela sua parte dela,
  // senão o acerto cobraria de novo o que a conta do casal já pagou.
  const partesCasal = dividirProporcional(
    gastoCasal,
    titulares.map((t) => percentualDe(t)),
  )
  const diferencas = titulares.map((t, i) =>
    arredondarCentavos((pagoPorTitular.get(t) ?? 0) + partesCasal[i] - ideais[i]),
  )
  const [a, b] = titulares
  // A transferência que iguala os dois é metade da distância entre as diferenças.
  // Com dados consistentes diferencas[1] = -diferencas[0] e isso é só |diferencas[0]|;
  // se os pagos não somam o total (lançamento faltando), a média não cobra de um
  // lado só o erro inteiro. Arredondado ao centavo: pode restar no máximo 1 centavo
  // de diferença entre os dois depois do acerto, que é o limite do dinheiro físico.
  const transferencia = arredondarCentavos((diferencas[0] - diferencas[1]) / 2)
  const valor = Math.abs(transferencia)
  if (valor < 0.01) return { devedor: null, credor: null, valor: 0 }
  return transferencia < 0 ? { devedor: a, credor: b, valor } : { devedor: b, credor: a, valor }
}
