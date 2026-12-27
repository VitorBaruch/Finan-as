import { supabase } from './supabaseClient'

export interface ChaveMcp {
  id: string
  nome: string
  prefixo: string
  escopos: string[]
  criada_em: string
  ultimo_uso_em: string | null
  revogada_em: string | null
}

export interface UsoMcp {
  ferramenta: string
  sucesso: boolean
  detalhe: string | null
  criado_em: string
}

export const URL_MCP = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/mcp`

async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Gera chave nova: em claro só aqui, uma vez; no banco fica só o hash. */
export async function gerarChaveMcp(userId: string, nome: string, escrita: boolean): Promise<string> {
  if (!supabase) throw new Error('Nuvem não configurada.')
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const segredo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const chave = `ffmcp_${segredo}`
  const { error } = await supabase.from('mcp_chaves').insert({
    user_id: userId,
    nome: nome.trim() || 'Minha IA',
    chave_hash: await sha256Hex(chave),
    prefixo: chave.slice(0, 12),
    escopos: escrita ? ['leitura', 'escrita_confirmada'] : ['leitura'],
  })
  if (error) throw new Error(error.message)
  return chave
}

export async function listarChavesMcp(): Promise<ChaveMcp[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_chaves')
    .select('id,nome,prefixo,escopos,criada_em,ultimo_uso_em,revogada_em')
    .order('criada_em', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as ChaveMcp[]
}

export async function revogarChaveMcp(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('mcp_chaves').update({ revogada_em: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function listarUsoMcp(): Promise<UsoMcp[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_auditoria')
    .select('ferramenta,sucesso,detalhe,criado_em')
    .order('criado_em', { ascending: false })
    .limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []) as UsoMcp[]
}
