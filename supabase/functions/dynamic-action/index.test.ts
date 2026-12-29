import { describe, expect, it } from 'vitest'
import {
  Limitador,
  assinaturaBloqueiaCheckout,
  cobrancaAtiva,
  modoDaChave,
  montarCorpoCheckout,
  origemValidada,
  origensPermitidas,
  planoCicloValidos,
  precoDoServidor,
  urlCheckoutSegura,
} from './index'

describe('feature flag de cobrança', () => {
  it('desligada por padrão; só o literal true liga', () => {
    expect(cobrancaAtiva(undefined)).toBe(false)
    expect(cobrancaAtiva('')).toBe(false)
    expect(cobrancaAtiva('1')).toBe(false)
    expect(cobrancaAtiva('TRUE')).toBe(false)
    expect(cobrancaAtiva('true')).toBe(true)
  })
})

describe('origens (CORS e URLs de retorno)', () => {
  it('padrão é só o domínio atual do app', () => {
    expect(origensPermitidas(undefined)).toEqual([
      'https://financas-da-familia-gules.vercel.app',
    ])
  })

  it('env aceita só origens https sem path', () => {
    expect(
      origensPermitidas('https://app.exemplo.com, http://inseguro.com, https://x.com/path'),
    ).toEqual(['https://app.exemplo.com'])
  })

  it('origem fora da lista nunca é usada (legado usava o header cru)', () => {
    const permitidas = origensPermitidas(undefined)
    expect(origemValidada('https://site-do-atacante.example', permitidas)).toBe(permitidas[0])
    expect(origemValidada(null, permitidas)).toBe(permitidas[0])
    expect(origemValidada(permitidas[0], permitidas)).toBe(permitidas[0])
  })
})

describe('plano, ciclo e preço só do servidor', () => {
  it('allowlist fechada de plano/ciclo', () => {
    expect(planoCicloValidos('premium', 'mensal')).toEqual({ plano: 'premium', ciclo: 'mensal' })
    expect(planoCicloValidos('consultor', 'anual')).toEqual({ plano: 'consultor', ciclo: 'anual' })
    expect(planoCicloValidos('basico', 'mensal')).toBeNull()
    expect(planoCicloValidos('premium', 'semanal')).toBeNull()
    expect(planoCicloValidos({ plano: 'premium' }, 'mensal')).toBeNull()
    expect(planoCicloValidos(undefined, undefined)).toBeNull()
  })

  it('price_id vem do secret e precisa ter formato válido', () => {
    const env = (nome: string) =>
      nome === 'STRIPE_PRICE_PREMIUM_MENSAL' ? 'price_abc123' : undefined
    expect(precoDoServidor('premium', 'mensal', env)).toBe('price_abc123')
    expect(precoDoServidor('premium', 'anual', env)).toBeNull()
    expect(precoDoServidor('premium', 'mensal', () => 'prod_abc')).toBeNull()
    expect(precoDoServidor('premium', 'mensal', () => 'price_abc;drop')).toBeNull()
  })

  it('modo da chave secreta', () => {
    expect(modoDaChave('sk_test_123')).toBe('test')
    expect(modoDaChave('sk_live_123')).toBe('live')
    expect(modoDaChave('pk_live_123')).toBeNull()
    expect(modoDaChave('')).toBeNull()
  })
})

describe('checkout', () => {
  it('assinatura ativa/inadimplente bloqueia novo checkout', () => {
    expect(assinaturaBloqueiaCheckout('ativa')).toBe(true)
    expect(assinaturaBloqueiaCheckout('inadimplente')).toBe(true)
    expect(assinaturaBloqueiaCheckout('cancelada')).toBe(false)
    expect(assinaturaBloqueiaCheckout('inativa')).toBe(false)
    expect(assinaturaBloqueiaCheckout(null)).toBe(false)
  })

  it('corpo usa price do servidor e user_id da sessão, sem plano em metadata', () => {
    const corpo = montarCorpoCheckout({
      priceId: 'price_abc123',
      userId: '11111111-2222-3333-4444-555555555555',
      email: 'pessoa@exemplo.com',
      plano: 'premium',
      origem: 'https://financas-da-familia-gules.vercel.app',
    })
    expect(corpo.get('mode')).toBe('subscription')
    expect(corpo.get('line_items[0][price]')).toBe('price_abc123')
    expect(corpo.get('client_reference_id')).toBe('11111111-2222-3333-4444-555555555555')
    expect(corpo.get('metadata[supabase_user_id]')).toBe('11111111-2222-3333-4444-555555555555')
    expect(corpo.get('metadata[plano]')).toBeNull()
    expect(corpo.get('success_url')).toContain('/#/planos?assinatura=sucesso')
  })

  it('só repassa URL https do checkout.stripe.com', () => {
    expect(urlCheckoutSegura('https://checkout.stripe.com/c/pay/abc')).toContain('stripe.com')
    expect(urlCheckoutSegura('https://checkout.stripe.com.evil.example/')).toBeNull()
    expect(urlCheckoutSegura('http://checkout.stripe.com/')).toBeNull()
    expect(urlCheckoutSegura(null)).toBeNull()
  })
})

describe('rate limit', () => {
  it('bloqueia acima do limite na janela e libera na seguinte', () => {
    const limitador = new Limitador(2)
    const t = 1_700_000_000_000
    expect(limitador.permitir('u1', t)).toBe(true)
    expect(limitador.permitir('u1', t)).toBe(true)
    expect(limitador.permitir('u1', t)).toBe(false)
    expect(limitador.permitir('u2', t)).toBe(true)
    expect(limitador.permitir('u1', t + 61_000)).toBe(true)
  })
})
