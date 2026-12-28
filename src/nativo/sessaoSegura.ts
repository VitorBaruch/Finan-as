import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * Armazenamento seguro de sessão para o app instalável (Android Keystore AES-256-GCM).
 *
 * - No app nativo: o Supabase lê/grava de um cache em memória sincronizado com
 *   o plugin `SecureStorage` (Android Keystore). Antes de o React montar,
 *   `hidratarSessaoSegura()` carrega as chaves cifradas para a memória e migra
 *   qualquer sessão antiga que estivesse em texto claro no `localStorage`.
 * - No navegador/PWA: delega direto ao `localStorage`, sem alterar nada na Vercel.
 */

export interface SecureStoragePluginInterface {
  get(options: { key: string }): Promise<{ value: string | null }>
  set(options: { key: string; value: string }): Promise<void>
  remove(options: { key: string }): Promise<void>
  getAll(): Promise<{ entries: Record<string, string> }>
  keys(): Promise<{ keys: string[] }>
  clear(): Promise<void>
}

export interface StorageCompativelSupabase {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const SecureStorage = registerPlugin<SecureStoragePluginInterface>('SecureStorage')

const cacheMemoria = new Map<string, string>()
let hidratado = false

function ehAmbienteNativo(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

/**
 * Carrega todas as chaves cifradas do Keystore para o cache síncrono e
 * migra tokens `sb-*` que tenham sobrado no localStorage em texto claro.
 * Deve ser chamado em `iniciarNativo()` antes de montar o React.
 */
export async function hidratarSessaoSegura(
  plugin: SecureStoragePluginInterface = SecureStorage,
  local: Storage | null = typeof window !== 'undefined' ? window.localStorage : null,
): Promise<void> {
  if (!ehAmbienteNativo() && plugin === SecureStorage) {
    hidratado = true
    return
  }

  try {
    const { entries } = await plugin.getAll()
    cacheMemoria.clear()
    for (const [k, v] of Object.entries(entries ?? {})) {
      if (typeof v === 'string') cacheMemoria.set(k, v)
    }

    // Migração única: move chaves de autenticação do Supabase (`sb-*`) do
    // localStorage em texto claro para o Android Keystore e apaga a cópia aberta.
    if (local) {
      const chavesParaMigrar: string[] = []
      for (let i = 0; i < local.length; i++) {
        const k = local.key(i)
        if (k && k.startsWith('sb-')) chavesParaMigrar.push(k)
      }
      for (const k of chavesParaMigrar) {
        const valor = local.getItem(k)
        if (valor !== null) {
          if (!cacheMemoria.has(k)) {
            cacheMemoria.set(k, valor)
            await plugin.set({ key: k, value: valor }).catch(() => {})
          }
          local.removeItem(k)
        }
      }
    }
  } catch {
    // Se o plugin falhar em algum aparelho atípico, segue sem derrubar o boot.
  } finally {
    hidratado = true
  }
}

/** Cria o adapter síncrono de storage usado pelo `createClient` do Supabase. */
export function criarStorageSessaoSegura(
  plugin: SecureStoragePluginInterface = SecureStorage,
  ehNativoFn: () => boolean = ehAmbienteNativo,
): StorageCompativelSupabase {
  return {
    getItem(key: string): string | null {
      if (!ehNativoFn()) {
        try {
          return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null
        } catch {
          return null
        }
      }
      return cacheMemoria.get(key) ?? null
    },

    setItem(key: string, value: string): void {
      if (!ehNativoFn()) {
        try {
          if (typeof window !== 'undefined') window.localStorage.setItem(key, value)
        } catch {
          // Modo privado / quota cheia
        }
        return
      }
      cacheMemoria.set(key, value)
      void plugin.set({ key, value }).catch(() => {})
    },

    removeItem(key: string): void {
      if (!ehNativoFn()) {
        try {
          if (typeof window !== 'undefined') window.localStorage.removeItem(key)
        } catch {
          // Ignora
        }
        return
      }
      cacheMemoria.delete(key)
      void plugin.remove({ key }).catch(() => {})
    },
  }
}

export function sessaoSeguraHidratada(): boolean {
  return hidratado
}

/** Há sessão do Supabase guardada neste aparelho (mesmo com token vencido)? */
export function temSessaoArmazenada(): boolean {
  if (ehAmbienteNativo()) {
    return [...cacheMemoria.keys()].some((k) => k.startsWith('sb-') && k.includes('auth-token'))
  }
  try {
    if (typeof window === 'undefined') return false
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k?.startsWith('sb-') && k.includes('auth-token')) return true
    }
  } catch { /* sem storage */ }
  return false
}

/**
 * Apaga a sessão do Supabase deste aparelho sem depender de rede
 * (logout offline). Não toca na autorização offline: quem chama decide.
 */
export function limparSessaoArmazenada(
  plugin: SecureStoragePluginInterface = SecureStorage,
): void {
  for (const k of [...cacheMemoria.keys()]) {
    if (k.startsWith('sb-')) {
      cacheMemoria.delete(k)
      if (ehAmbienteNativo()) void plugin.remove({ key: k }).catch(() => {})
    }
  }
  try {
    if (typeof window !== 'undefined') {
      const chaves: string[] = []
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i)
        if (k?.startsWith('sb-')) chaves.push(k)
      }
      chaves.forEach((k) => window.localStorage.removeItem(k))
    }
  } catch { /* segue */ }
}

/** Apenas para testes unitários limparem o estado em memória. */
export function _resetarCacheSessaoSegura(): void {
  cacheMemoria.clear()
  hidratado = false
}

export const storageSessaoSegura = criarStorageSessaoSegura()
