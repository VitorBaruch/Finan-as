export const VERSAO_TERMOS = '2026-12-29.2'
export const VERSAO_PRIVACIDADE = '2026-12-29.2'
export const VERSAO_CONSENTIMENTO_BANCO = '2026-12-27'
export const DATA_JURIDICO = '29 de dezembro de 2026'
export const CONTATO_DADOS = 'baruchvitorr@gmail.com'

export type TipoAceite = 'termos-privacidade' | 'banco-conectado'
export interface AceiteRegistrado {
  tipo: TipoAceite
  versao_termos: string | null
  versao_privacidade: string | null
  aceito_em: string
  origem: string
}

/** Precisa aceitar quando não há aceite da versão atual. */
export function precisaAceitarTermos(aceites: AceiteRegistrado[]): boolean {
  return !aceites.some(
    (a) =>
      a.tipo === 'termos-privacidade' &&
      a.versao_termos === VERSAO_TERMOS &&
      a.versao_privacidade === VERSAO_PRIVACIDADE,
  )
}

export function temConsentimentoBanco(aceites: AceiteRegistrado[]): boolean {
  return aceites.some(
    (a) => a.tipo === 'banco-conectado' && a.versao_termos === VERSAO_CONSENTIMENTO_BANCO,
  )
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UUID_EM_TEXTO = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/**
 * Limpa o que foi colado do Passport antes de validar/enviar.
 *
 * Colar no celular traz sujeira invisível com frequência: caractere de
 * largura zero, BOM, aspas em volta e até o rótulo junto ("Client ID:
 * <código>"). Nada disso é a credencial — sem limpar, a tela acusava
 * campo vazio/curto mesmo com o código visível colado. Para Client ID e
 * itemId, se houver um UUID no texto colado, ele é o código. Para o
 * secret, só sai a sujeira das pontas (o miolo nunca é mexido).
 */
export function limparValorPluggy(
  campo: 'Client ID' | 'Client Secret' | 'itemId',
  valor: string,
): string {
  let v = String(valor ?? '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim()
  if (campo !== 'Client Secret') {
    const uuid = v.match(UUID_EM_TEXTO)
    if (uuid) v = uuid[0]
  }
  return v
}

/** Validação de formato com erro claro, sem recusar formatos futuros curtos demais. */
export function erroFormatoPluggy(campo: 'Client ID' | 'Client Secret' | 'itemId', valor: string): string | null {
  const v = limparValorPluggy(campo, valor)
  if (!v) return `Cole o ${campo}.`
  if (/\s/.test(v)) return `O ${campo} não tem espaços. Confira se não colou texto a mais.`
  if (v.length < 8) return `O ${campo} parece curto demais. Copie de novo no Pluggy Passport.`
  if ((campo === 'Client ID' || campo === 'itemId') && !UUID.test(v) && v.length < 20) {
    return `O ${campo} não parece completo. No Passport ele é um código longo, geralmente com hífens.`
  }
  return null
}

/** ItemIds colados: um por linha, separados por vírgula/espaço, sem repetir. */
export function analisarItemIdsTexto(texto: string): string[] {
  // Colagem com rótulo ("itemId: <código>") ou texto em volta: se há
  // UUID(s) no texto, eles são os códigos — o resto é sujeira da cópia.
  const uuids = texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)
  if (uuids && uuids.length > 0) return [...new Set(uuids)]
  return [
    ...new Set(
      texto
        .split(/[\s,;]+/)
        .map((v) => limparValorPluggy('itemId', v))
        .filter(Boolean),
    ),
  ]
}

export const AVISO_ESTIMATIVA =
  'Estimativa para planejar, não promessa: confira os valores antes de decidir. O app não é banco nem recomendação de investimento.'
