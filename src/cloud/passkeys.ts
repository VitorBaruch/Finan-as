import { supabase } from './supabaseClient'
import { ehNativo } from '../nativo/capacitor'

/**
 * Passkeys (entrar com digital/rosto/PIN do aparelho, sem senha).
 *
 * Suporte real: o supabase-js instalado já traz a cerimônia completa
 * (auth.signInWithPasskey / registerPasskey / auth.passkey.*). Mas
 * passkey só funciona com o servidor configurado para o domínio do
 * app (RP ID/origens no Supabase Auth) — e no Android empacotado a
 * origem é https://localhost, que não casa com o domínio web: lá a
 * passkey exige integração nativa (Credential Manager + Digital
 * Asset Links), outra frente.
 *
 * Por isso fica DESLIGADO por padrão: sem `VITE_PASSKEYS_ATIVAS=true`
 * no build, nenhum botão aparece e nada muda. Ligar só depois do
 * checklist em docs/escala-seguranca-prontidao.md (configurar no
 * painel, testar em staging com conta descartável, manter senha +
 * authenticator como caminho de volta). Passkey não substitui o
 * TOTP de quem já tem: sessão nova continua passando pela regra de
 * MFA do AuthContext.
 */

export function passkeysAtivasNoBuild(): boolean {
  return (import.meta.env.VITE_PASSKEYS_ATIVAS as string | undefined) === 'true'
}

/** Este aparelho/navegador sabe fazer a cerimônia WebAuthn? */
export function aparelhoSuportaPasskey(): boolean {
  return (
    typeof window !== 'undefined' &&
    'PublicKeyCredential' in window &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials)
  )
}

/**
 * Botão de passkey pode aparecer aqui? Build ligado + suporte do
 * aparelho + fora do app Android empacotado (origem não casa com o
 * RP ID — ver cabeçalho) + nuvem configurada (supabase != null já
 * exclui demonstração e modo local).
 */
export function passkeyDisponivel(): boolean {
  return passkeysAtivasNoBuild() && aparelhoSuportaPasskey() && !ehNativo() && supabase !== null
}

export interface PasskeyRegistrada {
  id: string
  nome: string
  criadaEm: string
  ultimoUsoEm: string | null
}

/** Entra com passkey. A sessão cai no ouvinte do AuthContext. */
export async function entrarComPasskey(captchaToken?: string | null): Promise<void> {
  if (!supabase) throw new Error('Nuvem não configurada neste build.')
  const { error } = await supabase.auth.signInWithPasskey({
    options: { ...(captchaToken ? { captchaToken } : {}) },
  })
  if (error) {
    throw new Error(
      'Não foi possível entrar com a passkey neste aparelho. Entre com e-mail e senha — sua conta continua a mesma.',
    )
  }
}

/** Cadastra uma passkey para a conta logada (exige sessão real). */
export async function registrarPasskey(): Promise<void> {
  if (!supabase) throw new Error('Nuvem não configurada neste build.')
  const { error } = await supabase.auth.registerPasskey()
  if (error) {
    throw new Error('Não foi possível cadastrar a passkey neste aparelho. Tente de novo ou siga com senha e authenticator.')
  }
}

export async function listarPasskeys(): Promise<PasskeyRegistrada[]> {
  if (!supabase) return []
  const { data, error } = await supabase.auth.passkey.list()
  if (error || !data) return []
  return data.map((p) => ({
    id: p.id,
    nome: p.friendly_name || 'Passkey',
    criadaEm: p.created_at,
    ultimoUsoEm: p.last_used_at ?? null,
  }))
}

export async function excluirPasskey(id: string): Promise<void> {
  if (!supabase) throw new Error('Nuvem não configurada neste build.')
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id })
  if (error) throw new Error('Não foi possível excluir a passkey agora. Tente de novo com internet.')
}
