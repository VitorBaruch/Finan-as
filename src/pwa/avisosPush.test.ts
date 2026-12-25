import { describe, expect, it } from 'vitest'
import {
  base64UrlParaBytes,
  chavePublicaValida,
  linhaDoAparelho,
  nomeAparelho,
  resolverEstadoAvisos,
  suporteAvisos,
  type AmbienteAvisos,
  type FatosAvisos,
} from './avisosPush'

const ambiente = (p: Partial<AmbienteAvisos>): AmbienteAvisos => ({
  userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/126',
  instalado: false,
  temNotificacao: true,
  temServiceWorker: true,
  temPushManager: true,
  ...p,
})

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'

describe('suporteAvisos', () => {
  it('Android/Chrome tem suporte mesmo sem instalar', () => {
    expect(suporteAvisos(ambiente({}))).toBe('ok')
  })

  it('iPhone na aba do Safari precisa da tela inicial', () => {
    expect(
      suporteAvisos(ambiente({ userAgent: IPHONE, temPushManager: false, temNotificacao: false })),
    ).toBe('precisa-tela-inicial')
  })

  it('iPhone instalado na tela inicial tem suporte', () => {
    expect(suporteAvisos(ambiente({ userAgent: IPHONE, instalado: true }))).toBe('ok')
  })

  it('navegador sem PushManager fora do iOS é sem suporte', () => {
    expect(suporteAvisos(ambiente({ temPushManager: false }))).toBe('sem-suporte')
  })
})

describe('resolverEstadoAvisos', () => {
  const fatos = (p: Partial<FatosAvisos>): FatosAvisos => ({
    suporte: 'ok',
    permissao: 'default',
    temAssinaturaNesteAparelho: false,
    logado: true,
    configurado: true,
    ...p,
  })

  it('cobre os estados da tela', () => {
    expect(resolverEstadoAvisos(fatos({}))).toBe('nao-ativado')
    expect(
      resolverEstadoAvisos(fatos({ permissao: 'granted', temAssinaturaNesteAparelho: true })),
    ).toBe('ativo')
    expect(resolverEstadoAvisos(fatos({ permissao: 'denied' }))).toBe('bloqueado')
    expect(resolverEstadoAvisos(fatos({ logado: false }))).toBe('precisa-login')
    expect(resolverEstadoAvisos(fatos({ suporte: 'precisa-tela-inicial' }))).toBe(
      'precisa-tela-inicial',
    )
    expect(resolverEstadoAvisos(fatos({ suporte: 'sem-suporte' }))).toBe('sem-suporte')
    expect(resolverEstadoAvisos(fatos({ configurado: false }))).toBe('indisponivel')
  })

  it('permissão concedida sem assinatura ainda não está ativo', () => {
    expect(resolverEstadoAvisos(fatos({ permissao: 'granted' }))).toBe('nao-ativado')
  })

  it('bloqueado aparece mesmo sem login (é o fato mais importante)', () => {
    expect(resolverEstadoAvisos(fatos({ permissao: 'denied', logado: false }))).toBe('bloqueado')
  })
})

describe('chave pública e aparelho', () => {
  it('valida o formato da chave pública (65 bytes começando 0x04)', () => {
    const valida = btoa(String.fromCharCode(0x04, ...new Array(64).fill(7)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
    expect(chavePublicaValida(valida)).toBe(true)
    expect(chavePublicaValida('')).toBe(false)
    expect(chavePublicaValida('nao-e-chave')).toBe(false)
    expect(base64UrlParaBytes(valida)).toHaveLength(65)
  })

  it('nomeia o aparelho sem nome técnico', () => {
    expect(nomeAparelho(IPHONE)).toBe('iPhone')
    expect(nomeAparelho('Mozilla/5.0 (Linux; Android 14)')).toBe('Celular Android')
    expect(nomeAparelho('Mozilla/5.0 (Windows NT 10.0)')).toBe('Computador Windows')
    expect(nomeAparelho('qualquer coisa')).toBe('Este aparelho')
  })

  it('monta a linha da conta a partir da assinatura', () => {
    const linha = linhaDoAparelho(
      'usuario-1',
      { endpoint: 'https://push.exemplo/abc', keys: { p256dh: 'chave', auth: 'segredo' } },
      IPHONE,
      new Date('2026-12-26T11:00:00Z'),
    )
    expect(linha).toEqual({
      user_id: 'usuario-1',
      endpoint: 'https://push.exemplo/abc',
      p256dh: 'chave',
      auth: 'segredo',
      aparelho: 'iPhone',
      atualizada_em: '2026-12-26T11:00:00.000Z',
    })
    expect(() => linhaDoAparelho('u', { endpoint: 'x' }, IPHONE)).toThrow()
  })
})
