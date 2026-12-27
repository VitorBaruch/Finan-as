import { describe, expect, it } from 'vitest'
import { FERRAMENTAS, hojeSaoPaulo, sha256Hex, tratarMcp } from './index'

function req(corpo: unknown, auth?: string): Request {
  return new Request('https://exemplo.test/functions/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(corpo),
  })
}

describe('MCP Finanças da Família', () => {
  it('initialize responde protocolo e instruções de segurança', async () => {
    const r = await tratarMcp(req({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }))
    const j = await r.json()
    expect(j.result.protocolVersion).toBeTruthy()
    expect(j.result.instructions).toContain('Nunca recomende investimento')
    expect(j.result.instructions).toContain('confirmar=true')
  })

  it('sem chave, tools/list é recusado', async () => {
    const r = await tratarMcp(req({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))
    expect(r.status).toBe(401)
  })

  it('ferramentas de leitura e escrita confirmada existem, sem apagar nem mover dinheiro', () => {
    const nomes = FERRAMENTAS.map((f) => f.name)
    expect(nomes).toEqual([
      'livre_por_dia', 'vencimentos', 'orcamento', 'folego', 'dividas',
      'casal_acerto', 'meu_trabalho_resumo', 'investimentos_resumo',
      'lancar_texto', 'marcar_pago', 'bater_ponto',
    ])
    for (const escrita of ['lancar_texto', 'marcar_pago', 'bater_ponto']) {
      const f = FERRAMENTAS.find((x) => x.name === escrita)!
      expect(JSON.stringify(f.inputSchema)).toContain('confirmar')
    }
    expect(nomes.join(' ')).not.toMatch(/apagar|excluir|transferir|pagar_boleto|investir/)
  })

  it('hash da chave é SHA-256 hex estável', async () => {
    const h = await sha256Hex('ffmcp_teste')
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(await sha256Hex('ffmcp_teste')).toBe(h)
  })

  it('hoje em São Paulo usa o fuso certo', () => {
    // 2026-12-28T01:30Z = 2026-12-27 22:30 em São Paulo (-03).
    expect(hojeSaoPaulo(new Date('2026-12-28T01:30:00Z'))).toEqual({ data: '2026-12-27', hora: '22:30' })
  })
})
