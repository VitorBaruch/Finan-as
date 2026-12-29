import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { storageSessaoSegura } from '../nativo/sessaoSegura'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Cliente Supabase configurado só por variáveis de ambiente do Vite.
 * A chave anon/publishable é pública por desenho (a proteção real é o RLS
 * no banco); nunca coloque service_role ou segredo do Stripe aqui.
 * Sem as variáveis, o app roda 100% local, como antes.
 *
 * No app Android (Capacitor), `storageSessaoSegura` guarda a sessão cifrada
 * no Android Keystore; no navegador/PWA, delega ao localStorage normalmente.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/**
 * Na demonstração a nuvem nasce desligada: nenhum cliente Supabase é
 * criado, então sync, banco conectado, família, consultor, backup do
 * servidor e IA não têm por onde chamar a rede nem ler a sessão real.
 * As telas mostram o estado fictício rotulado (ver demonstracao/).
 */
export const demonstracao = demonstracaoAtiva()

export const nuvemConfigurada = !demonstracao && Boolean(url && anonKey)

export const supabase: SupabaseClient | null = nuvemConfigurada
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        // Refresh manual só com rede (AuthContext): o automático tentava
        // renovar offline, falhava e podia apagar a sessão guardada,
        // derrubando o acesso aos dados locais sem internet.
        autoRefreshToken: false,
        detectSessionInUrl: true,
        storage: storageSessaoSegura,
      },
    })
  : null
