import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AvisoNuvemOffline } from './EstadoOffline'
import { formatarDataHora } from './estadoOfflineUtil'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('tela de nuvem offline', () => {
  it('sem internet e com retrato: mostra a data e avisa que não é o saldo de agora', () => {
    vi.stubGlobal('navigator', { onLine: false })
    const retratoEm = new Date('2026-12-27T09:30:00-03:00').getTime()
    const html = renderToStaticMarkup(<AvisoNuvemOffline oQue="o banco conectado" retratoEm={retratoEm} />)
    expect(html).toContain('último retrato de o banco conectado')
    expect(html).toContain(formatarDataHora(retratoEm))
    expect(html).toContain('não é o saldo de agora')
  })

  it('sem internet e sem retrato: aviso claro, sem travar', () => {
    vi.stubGlobal('navigator', { onLine: false })
    const html = renderToStaticMarkup(<AvisoNuvemOffline oQue="as chaves de IA" retratoEm={null} />)
    expect(html).toContain('precisa da nuvem')
    expect(html).toContain('continua funcionando')
  })

  it('com internet: nenhum aviso', () => {
    vi.stubGlobal('navigator', { onLine: true })
    const html = renderToStaticMarkup(<AvisoNuvemOffline oQue="o banco conectado" retratoEm={123} />)
    expect(html).toBe('')
  })
})
