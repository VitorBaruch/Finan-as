import { describe, expect, it } from 'vitest'
import { rotaDeDeepLink } from './deepLink'

describe('rotaDeDeepLink', () => {
  it('aceita esquema próprio de convite', () => {
    expect(rotaDeDeepLink('financasfamilia://convite/K7QX-4MNP')).toBe('#/convite/K7QX-4MNP')
    expect(rotaDeDeepLink('financasfamilia://convite-consultor/K7QX-4MNP')).toBe(
      '#/convite-consultor/K7QX-4MNP',
    )
  })
  it('aceita link https do app com hash ou caminho', () => {
    expect(rotaDeDeepLink('https://financas-da-familia-gules.vercel.app/#/convite/K7QX-4MNP')).toBe(
      '#/convite/K7QX-4MNP',
    )
    expect(rotaDeDeepLink('https://financas-da-familia-gules.vercel.app/convite/K7QX-4MNP')).toBe(
      '#/convite/K7QX-4MNP',
    )
  })
  it('recusa host estranho e rota desconhecida', () => {
    expect(rotaDeDeepLink('https://exemplo.com/#/convite/K7QX-4MNP')).toBeNull()
    expect(rotaDeDeepLink('financasfamilia://configuracoes')).toBeNull()
    expect(rotaDeDeepLink('não é url')).toBeNull()
    // % malformado não pode derrubar a inicialização nativa (auditoria 29/12)
    expect(rotaDeDeepLink('financasfamilia://convite/%E0%A4%A')).toBeNull()
    expect(rotaDeDeepLink('https://financas-da-familia-gules.vercel.app/convite/%')).toBeNull()
  })
})
