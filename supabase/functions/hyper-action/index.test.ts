import { describe, expect, it } from 'vitest'
import {
  analisarCabecalhoAssinatura,
  assinaturaValida,
  cobrancaAtiva,
  modoDaChave,
  periodoAtualFim,
  planoDoPriceId,
  priceIdDaAssinatura,
  statusDoApp,
  uuidValido,
} from './index'

const SEGREDO = 'whsec_teste_unitario'
const CORPO = '{"id":"evt_123","type":"checkout.session.completed"}'
const AGORA = 1_700_000_000

async function cabecalhoAssinado(timestamp: number, corpo = CORPO, segredo = SEGREDO) {
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const assinatura = new Uint8Array(
    await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(`${timestamp}.${corpo}`)),
  )
  const hex = [...assinatura].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `t=${timestamp},v1=${hex}`
}

describe('assinatura do webhook', () => {
  it('aceita assinatura correta dentro da tolerância', async () => {
    const cabecalho = await cabecalhoAssinado(AGORA)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(true)
  })

  it('rejeita corpo adulterado, segredo errado e header ausente', async () => {
    const cabecalho = await cabecalhoAssinado(AGORA)
    await expect(
      assinaturaValida({ corpoCru: CORPO + ' ', cabecalho, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(false)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho, segredo: 'whsec_outro', agoraSegundos: AGORA }),
    ).resolves.toBe(false)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho: null, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(false)
  })

  it('rejeita replay fora da janela de 5 minutos', async () => {
    const cabecalho = await cabecalhoAssinado(AGORA - 301)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(false)
    const dentro = await cabecalhoAssinado(AGORA - 299)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho: dentro, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(true)
  })

  it('parse do header tolera v0 e múltiplos v1 (rotação de segredo)', async () => {
    const valido = await cabecalhoAssinado(AGORA)
    const hex = valido.split('v1=')[1]
    const cabecalho = `t=${AGORA},v0=abcd,v1=${'00'.repeat(32)},v1=${hex}`
    expect(analisarCabecalhoAssinatura(cabecalho)?.assinaturas).toHaveLength(2)
    await expect(
      assinaturaValida({ corpoCru: CORPO, cabecalho, segredo: SEGREDO, agoraSegundos: AGORA }),
    ).resolves.toBe(true)
    expect(analisarCabecalhoAssinatura('lixo')).toBeNull()
    expect(analisarCabecalhoAssinatura(null)).toBeNull()
  })
})

describe('plano derivado do price_id (nunca de metadata)', () => {
  const env = (nome: string) =>
    ({
      STRIPE_PRICE_PREMIUM_MENSAL: 'price_prem_m',
      STRIPE_PRICE_PREMIUM_ANUAL: 'price_prem_a',
      STRIPE_PRICE_CONSULTOR_MENSAL: 'price_cons_m',
      STRIPE_PRICE_CONSULTOR_ANUAL: 'price_cons_a',
    })[nome]

  it('mapeia os quatro preços da allowlist', () => {
    expect(planoDoPriceId('price_prem_m', env)).toBe('premium')
    expect(planoDoPriceId('price_prem_a', env)).toBe('premium')
    expect(planoDoPriceId('price_cons_m', env)).toBe('consultor')
    expect(planoDoPriceId('price_cons_a', env)).toBe('consultor')
  })

  it('price desconhecido não concede plano (legado assumia premium)', () => {
    expect(planoDoPriceId('price_criado_a_mao', env)).toBeNull()
    expect(planoDoPriceId(null, env)).toBeNull()
    expect(planoDoPriceId(undefined, env)).toBeNull()
  })

  it('extrai price e período da assinatura (campo novo no item)', () => {
    const assinatura = {
      items: { data: [{ price: { id: 'price_prem_m' }, current_period_end: AGORA }] },
    }
    expect(priceIdDaAssinatura(assinatura)).toBe('price_prem_m')
    expect(periodoAtualFim(assinatura)).toBe(new Date(AGORA * 1000).toISOString())
    expect(periodoAtualFim({ current_period_end: AGORA })).toBe(
      new Date(AGORA * 1000).toISOString(),
    )
    expect(periodoAtualFim({})).toBeNull()
  })
})

describe('status, usuário e flag', () => {
  it('mapeia status do Stripe sem assumir ativa', () => {
    expect(statusDoApp('active')).toBe('ativa')
    expect(statusDoApp('trialing')).toBe('ativa')
    expect(statusDoApp('past_due')).toBe('inadimplente')
    expect(statusDoApp('canceled')).toBe('cancelada')
    expect(statusDoApp('incomplete')).toBe('inativa')
    expect(statusDoApp('desconhecido')).toBe('inativa')
    expect(statusDoApp(undefined)).toBe('inativa')
  })

  it('user_id precisa ser UUID', () => {
    expect(uuidValido('11111111-2222-3333-4444-555555555555')).toBe(true)
    expect(uuidValido('premium')).toBe(false)
    expect(uuidValido(123)).toBe(false)
    expect(uuidValido(null)).toBe(false)
  })

  it('flag desligada por padrão e modo da chave', () => {
    expect(cobrancaAtiva(undefined)).toBe(false)
    expect(cobrancaAtiva('true')).toBe(true)
    expect(modoDaChave('sk_test_x')).toBe('test')
    expect(modoDaChave('sk_live_x')).toBe('live')
    expect(modoDaChave('whsec_x')).toBeNull()
  })
})
