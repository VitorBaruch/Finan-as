export const VERSAO_TERMOS = '2026-12-27'
export const VERSAO_PRIVACIDADE = '2026-12-27'
export const VERSAO_CONSENTIMENTO_BANCO = '2026-12-27'
export const DATA_JURIDICO = '27 de dezembro de 2026'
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

/** Validação de formato com erro claro, sem recusar formatos futuros curtos demais. */
export function erroFormatoPluggy(campo: 'Client ID' | 'Client Secret' | 'itemId', valor: string): string | null {
  const v = valor.trim()
  if (!v) return `Cole o ${campo}.`
  if (/\s/.test(v)) return `O ${campo} não tem espaços. Confira se não colou texto a mais.`
  if (v.length < 8) return `O ${campo} parece curto demais. Copie de novo no Pluggy Passport.`
  if ((campo === 'Client ID' || campo === 'itemId') && !UUID.test(v) && v.length < 20) {
    return `O ${campo} não parece completo. No Passport ele é um código longo, geralmente com hífens.`
  }
  return null
}

export const AVISO_ESTIMATIVA =
  'Estimativa para planejar, não promessa: confira os valores antes de decidir. O app não é banco nem recomendação de investimento.'
