import { dividirProporcional } from './dinheiro'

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
  const diferencas = titulares.map((t, i) => (pagoPorTitular.get(t) ?? 0) + partesCasal[i] - ideais[i])
  const [a, b] = titulares
  const valor = Math.round(Math.abs(diferencas[0]) * 100) / 100
  if (valor < 0.01) return { devedor: null, credor: null, valor: 0 }
  return diferencas[0] < 0 ? { devedor: a, credor: b, valor } : { devedor: b, credor: a, valor }
}
