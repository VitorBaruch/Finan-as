import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  _resetarCacheSessaoSegura,
  criarStorageSessaoSegura,
  hidratarSessaoSegura,
  type SecureStoragePluginInterface,
} from './sessaoSegura'

function criarPluginFalso(inicial: Record<string, string> = {}): SecureStoragePluginInterface & {
  dados: Map<string, string>
} {
  const dados = new Map<string, string>(Object.entries(inicial))
  return {
    dados,
    get: vi.fn(async ({ key }) => ({ value: dados.get(key) ?? null })),
    set: vi.fn(async ({ key, value }) => {
      dados.set(key, value)
    }),
    remove: vi.fn(async ({ key }) => {
      dados.delete(key)
    }),
    getAll: vi.fn(async () => ({ entries: Object.fromEntries(dados.entries()) })),
    keys: vi.fn(async () => ({ keys: [...dados.keys()] })),
    clear: vi.fn(async () => {
      dados.clear()
    }),
  }
}

function criarLocalStorageFalso(inicial: Record<string, string> = {}): Storage {
  const mapa = new Map<string, string>(Object.entries(inicial))
  return {
    get length() {
      return mapa.size
    },
    clear: () => mapa.clear(),
    getItem: (k: string) => mapa.get(k) ?? null,
    key: (i: number) => [...mapa.keys()][i] ?? null,
    removeItem: (k: string) => {
      mapa.delete(k)
    },
    setItem: (k: string, v: string) => {
      mapa.set(k, v)
    },
  }
}

describe('sessaoSegura', () => {
  beforeEach(() => {
    _resetarCacheSessaoSegura()
  })

  it('hidrata chaves do Keystore e migra sb-* do localStorage apagando texto claro', async () => {
    const plugin = criarPluginFalso({ 'sb-ja-salvo': 'token-keystore' })
    const local = criarLocalStorageFalso({
      'sb-wkeychngjcotkplkzwbq-auth-token': '{"access_token":"abc"}',
      'financas-familiares:tema': 'dark',
    })

    await hidratarSessaoSegura(plugin, local)

    const storage = criarStorageSessaoSegura(plugin, () => true)
    expect(storage.getItem('sb-ja-salvo')).toBe('token-keystore')
    expect(storage.getItem('sb-wkeychngjcotkplkzwbq-auth-token')).toBe('{"access_token":"abc"}')
    expect(plugin.dados.get('sb-wkeychngjcotkplkzwbq-auth-token')).toBe('{"access_token":"abc"}')
    // Token migrado foi removido do localStorage em texto claro
    expect(local.getItem('sb-wkeychngjcotkplkzwbq-auth-token')).toBeNull()
    // Preferências não-sensíveis permanecem intactas no localStorage
    expect(local.getItem('financas-familiares:tema')).toBe('dark')
  })

  it('persiste setItem e removeItem no plugin nativo sem tocar localStorage', () => {
    const plugin = criarPluginFalso()
    const storage = criarStorageSessaoSegura(plugin, () => true)

    storage.setItem('sb-sessao', '{"refresh_token":"xyz"}')
    expect(storage.getItem('sb-sessao')).toBe('{"refresh_token":"xyz"}')
    expect(plugin.set).toHaveBeenCalledWith({ key: 'sb-sessao', value: '{"refresh_token":"xyz"}' })

    storage.removeItem('sb-sessao')
    expect(storage.getItem('sb-sessao')).toBeNull()
    expect(plugin.remove).toHaveBeenCalledWith({ key: 'sb-sessao' })
  })
})
