import { rotaDeDeepLinkWidget } from './widgets'

/**
 * Deep links do app instalável.
 *
 * Aceitos:
 * - financasfamilia://convite/K7QX-4MNP
 * - financasfamilia://convite-consultor/K7QX-4MNP
 * - https://financas-da-familia-gules.vercel.app/#/convite/K7QX-4MNP
 * - https://financas-da-familia-gules.vercel.app/convite/K7QX-4MNP
 *
 * Devolve a rota hash interna ou null. Nunca aceita host estranho
 * em https, para um link qualquer não sequestrar a navegação.
 */
export function rotaDeDeepLink(urlBruta: string): string | null {
  const rotaWidget = rotaDeDeepLinkWidget(urlBruta)
  if (rotaWidget) return rotaWidget
  let url: URL
  try {
    url = new URL(urlBruta)
  } catch {
    return null
  }

  const caminhoHash = url.hash.replace(/^#/, '')
  const caminho =
    caminhoHash || (url.protocol === 'https:' ? url.pathname : `${url.hostname}${url.pathname}`)
  let partes: string[]
  try {
    partes = caminho.split('/').filter(Boolean).map((p) => decodeURIComponent(p))
  } catch {
    return null // % malformado nunca derruba a inicialização nativa
  }

  if (url.protocol === 'https:' && url.hostname !== 'financas-da-familia-gules.vercel.app') {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'financasfamilia:') return null

  const [tipo, codigo] = partes
  if ((tipo === 'convite' || tipo === 'convite-consultor') && codigo) {
    const limpo = codigo.replace(/[^A-Za-z0-9-]/g, '').slice(0, 16)
    if (limpo.length >= 4) return `#/${tipo}/${limpo}`
  }
  return null
}
