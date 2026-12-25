import { formatBRL } from './format'

/**
 * Texto do acerto do casal pronto pra colar/mandar no WhatsApp: curto, direto, sem expor
 * detalhe que não precisa. `detalhes` (quanto cada um pagou vs. o ideal) é opcional e entra
 * como linhas de apoio, pra outra pessoa conferir a conta sem precisar abrir o app.
 */

export function textoAcertoCasal(params: {
  devedor: string | null
  credor: string | null
  valor: number
  mesLabel: string
  detalhes?: { titular: string; pago: number; ideal: number }[]
}): string {
  const { devedor, credor, valor, mesLabel, detalhes } = params
  const linhasDetalhe = (detalhes ?? []).map(
    (d) => `• ${d.titular}: pagou ${formatBRL(d.pago)} (ideal ${formatBRL(d.ideal)})`,
  )

  if (!devedor || !credor || valor < 0.01) {
    return [`✅ Tudo acertado em ${mesLabel}! Ninguém deve nada. 🎉`, ...linhasDetalhe].join('\n')
  }

  return [
    `💸 Acerto de ${mesLabel}`,
    `${devedor} deve ${formatBRL(valor)} para ${credor}.`,
    ...linhasDetalhe,
  ].join('\n')
}

/** Link de compartilhamento do WhatsApp (a pessoa escolhe o contato ao abrir). */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`
}
