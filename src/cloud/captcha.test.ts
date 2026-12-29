import { describe, expect, it } from 'vitest'
import { lerConfigCaptcha } from './captcha'

describe('captcha pronto mas desligado sem chave', () => {
  it('sem chave = desligado, mesmo com provedor definido', () => {
    expect(lerConfigCaptcha({})).toBeNull()
    expect(lerConfigCaptcha({ VITE_CAPTCHA_PROVEDOR: 'turnstile' })).toBeNull()
    expect(lerConfigCaptcha({ VITE_CAPTCHA_PROVEDOR: 'turnstile', VITE_CAPTCHA_SITE_KEY: '  ' })).toBeNull()
  })

  it('chave sem provedor válido = desligado (não quebra o login)', () => {
    expect(lerConfigCaptcha({ VITE_CAPTCHA_SITE_KEY: 'abc' })).toBeNull()
    expect(lerConfigCaptcha({ VITE_CAPTCHA_PROVEDOR: 'outro', VITE_CAPTCHA_SITE_KEY: 'abc' })).toBeNull()
  })

  it('provedor + chave = ligado, com espaços aparados', () => {
    expect(lerConfigCaptcha({ VITE_CAPTCHA_PROVEDOR: ' Turnstile ', VITE_CAPTCHA_SITE_KEY: ' abc ' }))
      .toEqual({ provedor: 'turnstile', siteKey: 'abc' })
    expect(lerConfigCaptcha({ VITE_CAPTCHA_PROVEDOR: 'hcaptcha', VITE_CAPTCHA_SITE_KEY: 'xyz' }))
      .toEqual({ provedor: 'hcaptcha', siteKey: 'xyz' })
  })
})
