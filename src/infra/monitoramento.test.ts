import { describe, expect, it } from 'vitest'
import { sanitizarMensagem, sanitizarRota } from './monitoramento'

describe('monitoramento sem dado pessoal', () => {
  it('tira e-mail, valor, documento, uuid e token da mensagem', () => {
    const s = sanitizarMensagem(
      'Falha para maria@exemplo.com no lançamento R$ 1.234,56 cpf 123.456.789-09 id 550e8400-e29b-41d4-a716-446655440000 token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura',
    )
    expect(s).not.toContain('maria@exemplo.com')
    expect(s).not.toContain('1.234')
    expect(s).not.toContain('123.456')
    expect(s).not.toContain('550e8400')
    expect(s).not.toContain('eyJ')
    expect(s).toContain('[email]')
    expect(s).toContain('[valor]')
  })

  it('URL perde query e ids do caminho', () => {
    const s = sanitizarMensagem('GET https://exemplo.supabase.co/rest/v1/lancamentos?id=eq.42&select=* falhou')
    expect(s).not.toContain('eq.42')
    expect(s).not.toContain('select')
  })

  it('rota perde query e ids', () => {
    expect(sanitizarRota('#/lancamentos?busca=mercado')).toBe('#/lancamentos')
    expect(sanitizarRota('#/contas/123/editar')).toBe('#/contas/[id]/editar')
  })

  it('mensagem é truncada', () => {
    expect(sanitizarMensagem('x'.repeat(1000)).length).toBeLessThanOrEqual(300)
  })
})
