import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Cliente Supabase configurado só por variáveis de ambiente do Vite.
 * A chave anon/publishable é pública por desenho (a proteção real é o RLS
 * no banco); nunca coloque service_role ou segredo do Stripe aqui.
 * Sem as variáveis, o app roda 100% local, como antes.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const nuvemConfigurada = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = nuvemConfigurada
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
