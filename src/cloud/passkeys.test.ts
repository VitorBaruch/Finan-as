import { describe, expect, it } from 'vitest'
import { aparelhoSuportaPasskey, passkeyDisponivel, passkeysAtivasNoBuild } from './passkeys'

describe('passkeys atrás de flag desligada', () => {
  it('sem VITE_PASSKEYS_ATIVAS=true, nada aparece', () => {
    expect(passkeysAtivasNoBuild()).toBe(false)
    expect(passkeyDisponivel()).toBe(false)
  })

  it('sondagem de suporte não quebra fora do navegador', () => {
    expect(typeof aparelhoSuportaPasskey()).toBe('boolean')
  })
})
