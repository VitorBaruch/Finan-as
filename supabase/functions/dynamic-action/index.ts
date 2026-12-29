/**
 * Edge Function `dynamic-action` (nome no painel: `criar-checkout`) —
 * cria uma sessão de Checkout do Stripe para o plano/ciclo escolhido e
 * devolve a URL de redirecionamento.
 *
 * Origem: função legada deployada fora do repositório (v10, verify_jwt
 * ligado), recuperada do bundle em 2026-12-29 e auditada. O slug real é
 * `dynamic-action`; o nome `criar-checkout` é só o rótulo no painel.
 * Desenho e checklist de ativação em docs/seguranca.md (seção Stripe).
 *
 * COBRANÇA DESLIGADA POR PADRÃO: sem `STRIPE_COBRANCA_ATIVA=true` nos
 * secrets, responde 503 e não fala com o Stripe. Não ativar sem decisão
 * do dono (CNPJ/conta Stripe live, preços de produção, termos).
 *
 * Regras de segurança (auditoria 2026-12-29):
 * - Autenticação obrigatória: verify_jwt=true no gateway E getUser aqui
 *   dentro. O user_id sai da sessão, nunca do corpo/metadata do cliente.
 * - Plano/ciclo são allowlist fechada; o price_id vem só de secret do
 *   servidor (STRIPE_PRICE_*), nunca do cliente nem hardcoded no repo.
 * - CORS restrito à allowlist de origens (env STRIPE_ALLOWED_ORIGINS,
 *   padrão: só o domínio atual do app). success/cancel_url usam apenas
 *   origem validada — a versão legada usava o header Origin cru.
 * - Teto de corpo, rate limit por IP e por usuário (memória do isolate,
 *   limite honesto: não é global entre isolates).
 * - Sem service_role: a checagem de assinatura existente usa o JWT do
 *   próprio usuário (RLS só deixa ver a própria linha de `assinaturas`).
 * - Idempotency-Key derivada de usuário+plano+ciclo+hora evita sessão
 *   duplicada em clique duplo/retry.
 * - Erros genéricos para o cliente; log só com código, sem PII/segredo.
 *
 * Secrets esperados: STRIPE_SECRET_KEY, STRIPE_COBRANCA_ATIVA,
 * STRIPE_PRICE_PREMIUM_MENSAL, STRIPE_PRICE_PREMIUM_ANUAL,
 * STRIPE_PRICE_CONSULTOR_MENSAL, STRIPE_PRICE_CONSULTOR_ANUAL e,
 * opcional, STRIPE_ALLOWED_ORIGINS. SUPABASE_URL e SUPABASE_ANON_KEY são
 * injetados pelo Supabase.
 */

// ---------------------------------------------------------------------------
// Constantes e helpers puros (testáveis sem rede)
// ---------------------------------------------------------------------------

export const PLANOS = ['premium', 'consultor'] as const
export const CICLOS = ['mensal', 'anual'] as const
export type Plano = (typeof PLANOS)[number]
export type Ciclo = (typeof CICLOS)[number]

export const ORIGEM_PADRAO = 'https://financas-da-familia-gules.vercel.app'
export const TETO_CORPO_BYTES = 4096
export const LIMITE_POR_IP_MINUTO = 30
export const LIMITE_POR_USUARIO_MINUTO = 10

/** Feature flag: só o literal 'true' liga. Qualquer outra coisa = desligado. */
export function cobrancaAtiva(valor: string | undefined): boolean {
  return valor === 'true'
}

/** Allowlist de origens: env separada por vírgula, só https, sem path. */
export function origensPermitidas(env: string | undefined): string[] {
  const lista = (env ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))
  return lista.length > 0 ? lista : [ORIGEM_PADRAO]
}

/** Origem validada para CORS e URLs de retorno; fora da lista, a primeira. */
export function origemValidada(origem: string | null, permitidas: string[]): string {
  return origem && permitidas.includes(origem) ? origem : permitidas[0]
}

export function planoCicloValidos(
  plano: unknown,
  ciclo: unknown,
): { plano: Plano; ciclo: Ciclo } | null {
  if (
    typeof plano === 'string' &&
    typeof ciclo === 'string' &&
    (PLANOS as readonly string[]).includes(plano) &&
    (CICLOS as readonly string[]).includes(ciclo)
  ) {
    return { plano: plano as Plano, ciclo: ciclo as Ciclo }
  }
  return null
}

const ENV_PRECO: Record<Plano, Record<Ciclo, string>> = {
  premium: { mensal: 'STRIPE_PRICE_PREMIUM_MENSAL', anual: 'STRIPE_PRICE_PREMIUM_ANUAL' },
  consultor: { mensal: 'STRIPE_PRICE_CONSULTOR_MENSAL', anual: 'STRIPE_PRICE_CONSULTOR_ANUAL' },
}

/** Price ID só do servidor (secret), com formato conferido. */
export function precoDoServidor(
  plano: Plano,
  ciclo: Ciclo,
  env: (nome: string) => string | undefined,
): string | null {
  const valor = env(ENV_PRECO[plano][ciclo]) ?? ''
  return /^price_[A-Za-z0-9]+$/.test(valor) ? valor : null
}

/** Modo da chave secreta: 'test' | 'live' | null (formato inválido). */
export function modoDaChave(chave: string): 'test' | 'live' | null {
  if (/^(sk|rk)_test_/.test(chave)) return 'test'
  if (/^(sk|rk)_live_/.test(chave)) return 'live'
  return null
}

/** Assinatura que impede abrir outro checkout (evita cobrança duplicada). */
export function assinaturaBloqueiaCheckout(status: string | null | undefined): boolean {
  return status === 'ativa' || status === 'inadimplente'
}

/** Rate limit simples por janela fixa de 1 minuto (memória do isolate). */
export class Limitador {
  private contagens = new Map<string, { janela: number; total: number }>()
  private limitePorMinuto: number
  constructor(limitePorMinuto: number) {
    this.limitePorMinuto = limitePorMinuto
  }
  permitir(chave: string, agoraMs: number): boolean {
    const janela = Math.floor(agoraMs / 60_000)
    const atual = this.contagens.get(chave)
    if (!atual || atual.janela !== janela) {
      this.contagens.set(chave, { janela, total: 1 })
      if (this.contagens.size > 10_000) this.contagens.clear()
      return true
    }
    atual.total += 1
    return atual.total <= this.limitePorMinuto
  }
}

/** Corpo da sessão de checkout (form-encoded da API do Stripe). */
export function montarCorpoCheckout(args: {
  priceId: string
  userId: string
  email?: string
  plano: Plano
  origem: string
}): URLSearchParams {
  const corpo = new URLSearchParams()
  corpo.set('mode', 'subscription')
  corpo.set('line_items[0][price]', args.priceId)
  corpo.set('line_items[0][quantity]', '1')
  corpo.set('client_reference_id', args.userId)
  // Metadata gravada pelo servidor a partir da sessão autenticada. O
  // webhook NÃO confia nela para plano (deriva do price_id); ela serve
  // só para atribuir a assinatura ao usuário, com conferências extras.
  corpo.set('metadata[supabase_user_id]', args.userId)
  corpo.set('subscription_data[metadata][supabase_user_id]', args.userId)
  if (args.email) corpo.set('customer_email', args.email)
  corpo.set('success_url', `${args.origem}/#/planos?assinatura=sucesso`)
  corpo.set('cancel_url', `${args.origem}/#/planos?assinatura=cancelado`)
  return corpo
}

/** URL devolvida pelo Stripe só é repassada se for https do próprio Stripe. */
export function urlCheckoutSegura(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.hostname === 'checkout.stripe.com' ? url : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

const deno = (globalThis as { Deno?: AmbienteDeno }).Deno
const limitadorIp = new Limitador(LIMITE_POR_IP_MINUTO)
const limitadorUsuario = new Limitador(LIMITE_POR_USUARIO_MINUTO)

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const env = (nome: string) => deno.env.get(nome)
    const permitidas = origensPermitidas(env('STRIPE_ALLOWED_ORIGINS'))
    const origemReq = req.headers.get('origin')
    const origem = origemValidada(origemReq, permitidas)
    const cors: Record<string, string> = {
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
    }
    // Só ecoa a origem se ela estiver na allowlist (nunca '*' nem crua).
    if (origemReq && permitidas.includes(origemReq)) {
      cors['Access-Control-Allow-Origin'] = origemReq
    }
    const responder = (status: number, corpo: Record<string, unknown>) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
      })

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return responder(405, { erro: 'use POST' })

    // Feature flag primeiro: desligado, nada de Stripe nem de banco.
    if (!cobrancaAtiva(env('STRIPE_COBRANCA_ATIVA'))) {
      return responder(503, { erro: 'cobrança ainda não está ativa' })
    }

    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'sem-ip'
    if (!limitadorIp.permitir(ip, Date.now())) {
      return responder(429, { erro: 'muitas tentativas, tente de novo em instantes' })
    }

    const chaveStripe = env('STRIPE_SECRET_KEY') ?? ''
    const urlSupabase = env('SUPABASE_URL') ?? ''
    const chaveAnon = env('SUPABASE_ANON_KEY') ?? ''
    if (!modoDaChave(chaveStripe) || !urlSupabase || !chaveAnon) {
      console.error('stripe_checkout_config_incompleta')
      return responder(503, { erro: 'cobrança indisponível no momento' })
    }

    // Corpo com teto, antes de qualquer parse.
    const bruto = await req.arrayBuffer()
    if (bruto.byteLength > TETO_CORPO_BYTES) return responder(413, { erro: 'pedido grande demais' })
    let dados: Record<string, unknown> = {}
    try {
      dados = JSON.parse(new TextDecoder().decode(bruto)) as Record<string, unknown>
    } catch {
      return responder(400, { erro: 'pedido inválido' })
    }
    const escolha = planoCicloValidos(dados.plano, dados.ciclo)
    if (!escolha) return responder(400, { erro: 'plano ou ciclo inválido' })
    const priceId = precoDoServidor(escolha.plano, escolha.ciclo, env)
    if (!priceId) {
      console.error('stripe_checkout_preco_nao_configurado', escolha.plano, escolha.ciclo)
      return responder(503, { erro: 'cobrança indisponível no momento' })
    }

    // Autenticação: token do usuário conferido no Auth (verify_jwt do
    // gateway é a primeira barreira; esta é a que vale para ownership).
    const autorizacao = req.headers.get('authorization') ?? ''
    const token = autorizacao.toLowerCase().startsWith('bearer ') ? autorizacao.slice(7) : ''
    if (!token) return responder(401, { erro: 'não autenticado' })
    let usuario: { id: string; email?: string } | null = null
    try {
      const resp = await fetch(`${urlSupabase}/auth/v1/user`, {
        headers: { apikey: chaveAnon, Authorization: `Bearer ${token}` },
      })
      if (resp.ok) usuario = (await resp.json()) as { id: string; email?: string }
    } catch {
      usuario = null
    }
    if (!usuario?.id) return responder(401, { erro: 'não autenticado' })

    if (!limitadorUsuario.permitir(usuario.id, Date.now())) {
      return responder(429, { erro: 'muitas tentativas, tente de novo em instantes' })
    }

    try {
      // Já assinante? Lê a própria linha via RLS com o JWT do usuário —
      // sem service_role nesta função.
      const respAssinatura = await fetch(
        `${urlSupabase}/rest/v1/assinaturas?user_id=eq.${usuario.id}&select=status,plano`,
        { headers: { apikey: chaveAnon, Authorization: `Bearer ${token}` } },
      )
      if (respAssinatura.ok) {
        const linhas = (await respAssinatura.json()) as { status?: string; plano?: string }[]
        if (linhas.length > 0 && assinaturaBloqueiaCheckout(linhas[0].status)) {
          return responder(409, { erro: 'você já tem uma assinatura ativa' })
        }
      }

      // Idempotência: mesma pessoa+plano+ciclo na mesma hora = mesma
      // sessão (clique duplo/retry não cria checkout duplicado).
      const hora = new Date().toISOString().slice(0, 13)
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`${usuario.id}|${escolha.plano}|${escolha.ciclo}|${hora}`),
      )
      const idempotencyKey = [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')

      const respStripe = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${chaveStripe}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Stripe-Version': '2024-06-20',
          'Idempotency-Key': idempotencyKey,
        },
        body: montarCorpoCheckout({
          priceId,
          userId: usuario.id,
          email: usuario.email,
          plano: escolha.plano,
          origem,
        }).toString(),
      })
      if (!respStripe.ok) {
        console.error('stripe_checkout_recusado', respStripe.status)
        return responder(502, { erro: 'não foi possível iniciar o pagamento agora' })
      }
      const sessao = (await respStripe.json()) as { url?: unknown }
      const url = urlCheckoutSegura(sessao.url)
      if (!url) {
        console.error('stripe_checkout_url_invalida')
        return responder(502, { erro: 'não foi possível iniciar o pagamento agora' })
      }
      return responder(200, { url })
    } catch {
      console.error('stripe_checkout_erro_interno')
      return responder(500, { erro: 'não foi possível iniciar o pagamento agora' })
    }
  })
}
