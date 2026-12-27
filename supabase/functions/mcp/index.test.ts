import { afterEach, describe, expect, it, vi } from 'vitest'
import { FERRAMENTAS, hojeSaoPaulo, metadadosRecurso, sha256Hex, tratarMcp } from './index'

function req(corpo: unknown, auth?: string): Request {
  return new Request('https://exemplo.test/functions/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(corpo),
  })
}

describe('MCP Finanças da Família', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('handshake com chave pessoal: initialize negocia protocolo e tools/list responde', async () => {
    ;(globalThis as any).Deno = { env: { get: (n: string) => n === 'SUPABASE_URL' ? 'https://exemplo.supabase.co' : 'service' } }
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(
      String(url).includes('mcp_chaves?chave_hash')
        ? [{ id: 'k1', user_id: 'u1', escopos: ['leitura', 'escrita_confirmada'] }]
        : [],
    ), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const auth = 'Bearer ffmcp_chave-de-teste-com-mais-de-trinta-caracteres'
    const init = await tratarMcp(req({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, auth))
    expect(init.status).toBe(200)
    expect((await init.json()).result.protocolVersion).toBe('2025-06-18')
    const lista = await tratarMcp(req({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, auth))
    expect(lista.status).toBe(200)
    expect((await lista.json()).result.tools.map((t: any) => t.name)).toContain('livre_por_dia')
    delete (globalThis as any).Deno
  })

  it('sem token, initialize responde 401 com descoberta OAuth (Gemini/Claude)', async () => {
    const r = await tratarMcp(req({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }))
    expect(r.status).toBe(401)
    const desafio = r.headers.get('www-authenticate') ?? ''
    expect(desafio).toContain('resource_metadata=')
    expect(desafio).toContain('/.well-known/oauth-protected-resource')
    expect(desafio).toContain('scope="openid email"')
    const j = await r.json()
    expect(JSON.stringify(j)).not.toContain('livre_por_dia')
  })

  it('descoberta RFC 9728 aponta o Supabase Auth, sem vazar dado', async () => {
    const r = await tratarMcp(new Request('https://exemplo.test/functions/v1/mcp/.well-known/oauth-protected-resource'))
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.resource).toContain('/functions/v1/mcp')
    expect(j.authorization_servers[0]).toContain('/auth/v1')
    expect(j.scopes_supported).toEqual(['openid', 'email'])
    expect(metadadosRecurso().bearer_methods_supported).toEqual(['header'])
  })

  it('sem chave, tools/list é recusado com o mesmo desafio', async () => {
    const r = await tratarMcp(req({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))
    expect(r.status).toBe(401)
    expect(r.headers.get('www-authenticate')).toContain('resource_metadata=')
  })

  it('ferramentas têm anotações de leitura/escrita para o Gemini', () => {
    for (const f of FERRAMENTAS) {
      expect(f.annotations.destructiveHint).toBe(false)
      expect(f.annotations.openWorldHint).toBe(false)
    }
    expect(FERRAMENTAS.find((f) => f.name === 'livre_por_dia')!.annotations.readOnlyHint).toBe(true)
    expect(FERRAMENTAS.find((f) => f.name === 'lancar_texto')!.annotations.readOnlyHint).toBe(false)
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
