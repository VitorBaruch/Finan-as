import { supabase } from './supabaseClient'
import {
  VERSAO_CONSENTIMENTO_BANCO,
  VERSAO_PRIVACIDADE,
  VERSAO_TERMOS,
  type AceiteRegistrado,
  type TipoAceite,
} from '../domain/juridico'

const CHAVE_PENDENTE = 'financas-familiares:aceite-pendente'

/** Aceite dado no cadastro antes da confirmação de e-mail: guarda no aparelho e registra ao entrar. */
export function guardarAceitePendente(origem: string) {
  try {
    localStorage.setItem(
      CHAVE_PENDENTE,
      JSON.stringify({ origem, versao_termos: VERSAO_TERMOS, versao_privacidade: VERSAO_PRIVACIDADE, aceito_em: new Date().toISOString() }),
    )
  } catch { /* aparelho sem armazenamento: o pedido de aceite aparece ao entrar */ }
}

export async function registrarAceite(tipo: TipoAceite, origem: string): Promise<void> {
  if (!supabase) return
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) {
    if (tipo === 'termos-privacidade') guardarAceitePendente(origem)
    return
  }
  const linha: { user_id: string; tipo: TipoAceite; versao_termos: string; versao_privacidade: string | null; origem: string } =
    tipo === 'banco-conectado'
      ? { user_id: usuario.id, tipo, versao_termos: VERSAO_CONSENTIMENTO_BANCO, versao_privacidade: null, origem }
      : { user_id: usuario.id, tipo, versao_termos: VERSAO_TERMOS, versao_privacidade: VERSAO_PRIVACIDADE, origem }
  const { error } = await supabase.from('aceites').insert(linha)
  if (error) throw new Error('Não foi possível registrar o aceite agora. Tente de novo.')
}

export async function registrarAceitePendenteSeHouver(): Promise<void> {
  let pendente: { origem?: string } | null = null
  try {
    const bruto = localStorage.getItem(CHAVE_PENDENTE)
    if (bruto) pendente = JSON.parse(bruto)
  } catch { pendente = null }
  if (!pendente) return
  await registrarAceite('termos-privacidade', pendente.origem ?? 'cadastro')
  try { localStorage.removeItem(CHAVE_PENDENTE) } catch { /* segue */ }
}

export async function buscarAceites(): Promise<AceiteRegistrado[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('aceites')
    .select('tipo,versao_termos,versao_privacidade,aceito_em,origem')
    .order('aceito_em', { ascending: false })
  if (error) return []
  return (data ?? []) as AceiteRegistrado[]
}
