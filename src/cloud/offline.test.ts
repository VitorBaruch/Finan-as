import { describe, expect, it } from 'vitest'
import {
  VALIDADE_OFFLINE_MS,
  criarAutorizacaoOffline,
  decidirAbertura,
  decidirSaida,
  exigirOnlineParaAcaoSensivel,
  interpretarAutorizacaoOffline,
  lerAutorizacaoOffline,
  gravarAutorizacaoOffline,
  apagarAutorizacaoOffline,
  situacaoAutorizacaoOffline,
} from './offline'
import type { MinhaFamilia } from './familia'

const AGORA = new Date('2026-12-28T12:00:00-03:00').getTime()

function autorizacao(over: Partial<Parameters<typeof criarAutorizacaoOffline>[0]> = {}) {
  return criarAutorizacaoOffline({
    usuarioId: 'usuario-1',
    email: 'pessoa@exemplo.com',
    donoId: 'usuario-1',
    familia: null,
    nivelMfa: 'sem-mfa',
    agora: AGORA,
    ultimaSincronizacaoEm: AGORA,
    ...over,
  })
}

const familiaSoVer: MinhaFamilia = {
  familiaId: 'familia-1',
  donoUserId: 'dono-1',
  meuAcesso: 'so_ver',
  souDono: false,
  membros: [],
  conviteAtivo: null,
}

describe('autorização offline', () => {
  it('vale 30 dias desde a autenticação online e não guarda senha', () => {
    const a = autorizacao()
    expect(a.expiraEm - a.ultimaAutenticacaoOnlineEm).toBe(VALIDADE_OFFLINE_MS)
    expect(JSON.stringify(a)).not.toMatch(/senha|password|token/i)
    expect(situacaoAutorizacaoOffline(a, { agora: AGORA + VALIDADE_OFFLINE_MS - 1 })).toBe('valida')
  })

  it('token expirado offline: sem sessão real, a autorização válida abre', () => {
    expect(decidirAbertura({ sessaoRealValida: false, autorizacao: autorizacao(), agora: AGORA })).toBe('offline')
    expect(decidirAbertura({ sessaoRealValida: true, autorizacao: null, agora: AGORA })).toBe('sessao-real')
    expect(decidirAbertura({ sessaoRealValida: false, autorizacao: null, agora: AGORA })).toBe('login')
  })

  it('MFA pendente nunca é contornado pelo offline', () => {
    const a = autorizacao({ nivelMfa: 'aal2' })
    expect(situacaoAutorizacaoOffline(a, { agora: AGORA, mfaPendente: true })).toBe('mfa-pendente')
    expect(decidirAbertura({ sessaoRealValida: false, autorizacao: a, mfaPendente: true, agora: AGORA })).toBe('login')
    expect(decidirAbertura({ sessaoRealValida: true, autorizacao: a, mfaPendente: true, agora: AGORA })).toBe('login')
  })

  it('autorização expirada não abre', () => {
    const a = autorizacao()
    expect(situacaoAutorizacaoOffline(a, { agora: a.expiraEm })).toBe('expirada')
    expect(decidirAbertura({ sessaoRealValida: false, autorizacao: a, agora: a.expiraEm + 1 })).toBe('login')
  })

  it('troca de usuário: autorização de outra pessoa não vale', () => {
    expect(situacaoAutorizacaoOffline(autorizacao(), { agora: AGORA, usuarioEsperadoId: 'outra' })).toBe('outro-usuario')
  })

  it('família só-ver guarda o acesso no retrato (não escreve offline)', () => {
    const a = autorizacao({ donoId: 'dono-1', familia: familiaSoVer })
    const lida = interpretarAutorizacaoOffline(JSON.stringify(a))
    expect(lida?.familia?.meuAcesso).toBe('so_ver')
    expect(lida?.donoId).toBe('dono-1')
  })

  it('registro adulterado ou inconsistente é recusado (fail closed)', () => {
    const a = autorizacao()
    expect(interpretarAutorizacaoOffline(JSON.stringify({ ...a, expiraEm: a.expiraEm + VALIDADE_OFFLINE_MS }))).toBeNull()
    expect(interpretarAutorizacaoOffline(JSON.stringify({ ...a, donoId: 'outro', familia: null }))).toBeNull()
    expect(interpretarAutorizacaoOffline(JSON.stringify({ ...a, familia: { ...familiaSoVer, donoUserId: 'x' } }))).toBeNull()
    expect(interpretarAutorizacaoOffline('não é json')).toBeNull()
    expect(interpretarAutorizacaoOffline(null)).toBeNull()
  })

  it('grava, lê e apaga no armazenamento seguro (logout)', () => {
    const mapa = new Map<string, string>()
    const storage = {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => { mapa.set(k, v) },
      removeItem: (k: string) => { mapa.delete(k) },
    }
    gravarAutorizacaoOffline(autorizacao(), storage)
    expect(lerAutorizacaoOffline(storage)?.usuarioId).toBe('usuario-1')
    apagarAutorizacaoOffline(storage)
    expect(lerAutorizacaoOffline(storage)).toBeNull()
  })

  it('ação sensível exige online e sessão real', () => {
    expect(() => exigirOnlineParaAcaoSensivel('trocar a senha', { online: false })).toThrow(/internet/)
    expect(() => exigirOnlineParaAcaoSensivel('conectar o banco', { online: true, acessoOffline: true })).toThrow(/internet/)
    expect(() => exigirOnlineParaAcaoSensivel('trocar a senha', { online: true, acessoOffline: false })).not.toThrow()
  })

  it('logout com pendências pede confirmação; sem pendências sai', () => {
    expect(decidirSaida(3, false)).toEqual({ saiu: false, pendencias: 3 })
    expect(decidirSaida(3, true)).toEqual({ saiu: true, pendencias: 3 })
    expect(decidirSaida(0, false)).toEqual({ saiu: true, pendencias: 0 })
  })
})
