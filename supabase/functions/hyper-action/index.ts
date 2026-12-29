/**
 * Edge Function `hyper-action` (nome no painel: `stripe-webhook`) —
 * recebe webhooks do Stripe e atualiza `public.assinaturas`. É a única
 * escrita legítima nessa tabela (service_role, que ignora RLS; usuário
 * comum só lê a própria linha).
 *
 * Origem: função legada deployada fora do repositório (v9, verify_jwt
 * desligado), recuperada do bundle em 2026-12-29 e auditada. O slug real
 * é `hyper-action`; `stripe-webhook` é só o rótulo no painel. Desenho e
 * checklist de ativação em docs/seguranca.md (seção Stripe).
 *
 * COBRANÇA DESLIGADA POR PADRÃO: sem `STRIPE_COBRANCA_ATIVA=true`, a
 * assinatura é conferida e o evento é confirmado (200) sem alterar nada —
 * evento de teste no painel nunca concede plano.
 *
 * Regras de segurança (auditoria 2026-12-29):
 * - verify_jwt=false (o Stripe não tem JWT); a autenticação é a
 *   assinatura HMAC do webhook, com tolerância de 5 min (anti-replay) e
 *   comparação em tempo constante, sobre o corpo cru.
 * - Idempotência durável por event id (tabela
 *   `stripe_eventos_processados`, migração 20261229_stripe_eventos.sql —
 *   aplicar ANTES de republicar com a cobrança ligada). Evento repetido
 *   já concluído = 200 sem reprocessar; falha no meio = 500 e o Stripe
 *   tenta de novo.
 * - Plano NUNCA vem de metadata: é derivado do price_id da assinatura
 *   (allowlist dos secrets STRIPE_PRICE_*). Price desconhecido não
 *   concede nada. A versão legada confiava em metadata.plano com padrão
 *   'premium' e gravava status 'ativa' sem conferir pagamento/status.
 * - Status e período vêm de GET /v1/subscriptions/{id} na API do Stripe
 *   (não do payload do evento, que pode chegar fora de ordem).
 * - user_id da metadata (gravada pelo servidor no checkout) é validado
 *   como UUID e cruzado com a linha existente: se a assinatura já
 *   pertence a outro usuário, nada é alterado.
 * - livemode do evento tem de bater com o modo da chave secreta
 *   (evento de teste não vale em produção e vice-versa).
 * - Teto de corpo, rate limit por IP, sem CORS (quem chama é o Stripe),
 *   erros genéricos e log só com código/tipo — sem PII nem segredo.
 * - service_role usado só em `assinaturas` e `stripe_eventos_processados`.
 *
 * Secrets esperados: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
 * STRIPE_COBRANCA_ATIVA e STRIPE_PRICE_* (os mesmos do checkout).
 * SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetados pelo Supabase.
 */

// ---------------------------------------------------------------------------
// Constantes e helpers puros (testáveis sem rede)
// ---------------------------------------------------------------------------

export const TETO_CORPO_BYTES = 512 * 1024
export const TOLERANCIA_ASSINATURA_SEGUNDOS = 300
export const LIMITE_POR_IP_MINUTO = 240
export const TIPOS_TRATADOS = [
  'checkout.session.completed',
  'customer.subscription.updated',
  'customer.subscription.deleted',
] as const

export function cobrancaAtiva(valor: string | undefined): boolean {
  return valor === 'true'
}

export function modoDaChave(chave: string): 'test' | 'live' | null {
  if (/^(sk|rk)_test_/.test(chave)) return 'test'
  if (/^(sk|rk)_live_/.test(chave)) return 'live'
  return null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function uuidValido(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID_RE.test(valor)
}

export const STATUS_STRIPE_PARA_APP: Record<string, string> = {
  active: 'ativa',
  trialing: 'ativa',
  past_due: 'inadimplente',
  unpaid: 'inadimplente',
  canceled: 'cancelada',
  incomplete_expired: 'cancelada',
  incomplete: 'inativa',
  paused: 'inativa',
}

export function statusDoApp(statusStripe: unknown): string {
  return typeof statusStripe === 'string'
    ? (STATUS_STRIPE_PARA_APP[statusStripe] ?? 'inativa')
    : 'inativa'
}

const ENV_PRECO_PARA_PLANO: [string, string][] = [
  ['STRIPE_PRICE_PREMIUM_MENSAL', 'premium'],
  ['STRIPE_PRICE_PREMIUM_ANUAL', 'premium'],
  ['STRIPE_PRICE_CONSULTOR_MENSAL', 'consultor'],
  ['STRIPE_PRICE_CONSULTOR_ANUAL', 'consultor'],
]

/**
 * Plano derivado do price_id da assinatura contra a allowlist do
 * servidor. Metadata do cliente/evento não participa. Price fora da
 * lista (ex.: criado à mão no painel) retorna null = não concede plano.
 */
export function planoDoPriceId(
  priceId: unknown,
  env: (nome: string) => string | undefined,
): string | null {
  if (typeof priceId !== 'string' || !priceId) return null
  for (const [nomeEnv, plano] of ENV_PRECO_PARA_PLANO) {
    if (env(nomeEnv) === priceId) return plano
  }
  return null
}

export interface AssinaturaStripe {
  id?: string
  status?: string
  customer?: string
  current_period_end?: number
  metadata?: Record<string, unknown>
  items?: { data?: { price?: { id?: string }; current_period_end?: number }[] }
}

/** Price id do primeiro item da assinatura (assinatura de um plano só). */
export function priceIdDaAssinatura(assinatura: AssinaturaStripe): string | null {
  return assinatura.items?.data?.[0]?.price?.id ?? null
}

/** Fim do período: campo da assinatura ou, nas versões novas, do item. */
export function periodoAtualFim(assinatura: AssinaturaStripe): string | null {
  const segundos =
    assinatura.current_period_end ?? assinatura.items?.data?.[0]?.current_period_end
  return typeof segundos === 'number' && segundos > 0
    ? new Date(segundos * 1000).toISOString()
    : null
}

/** Parse do header Stripe-Signature: t=<unix>,v1=<hex>[,v1=<hex>...]. */
export function analisarCabecalhoAssinatura(
  cabecalho: string | null,
): { timestamp: number; assinaturas: string[] } | null {
  if (!cabecalho) return null
  let timestamp = NaN
  const assinaturas: string[] = []
  for (const parte of cabecalho.split(',')) {
    const [chave, valor] = parte.split('=', 2).map((s) => s?.trim())
    if (chave === 't') timestamp = Number(valor)
    if (chave === 'v1' && valor) assinaturas.push(valor)
  }
  if (!Number.isFinite(timestamp) || assinaturas.length === 0) return null
  return { timestamp, assinaturas }
}

function hexParaBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

function iguaisEmTempoConstante(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diferenca = 0
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i]
  return diferenca === 0
}

/**
 * Confere a assinatura do webhook (esquema oficial do Stripe:
 * HMAC-SHA256 de "<timestamp>.<corpo cru>" com o signing secret),
 * incluindo a janela de tolerância contra replay.
 */
export async function assinaturaValida(args: {
  corpoCru: string
  cabecalho: string | null
  segredo: string
  agoraSegundos: number
  toleranciaSegundos?: number
}): Promise<boolean> {
  const analisado = analisarCabecalhoAssinatura(args.cabecalho)
  if (!analisado || !args.segredo) return false
  const tolerancia = args.toleranciaSegundos ?? TOLERANCIA_ASSINATURA_SEGUNDOS
  if (Math.abs(args.agoraSegundos - analisado.timestamp) > tolerancia) return false
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(args.segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const esperado = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      chave,
      new TextEncoder().encode(`${analisado.timestamp}.${args.corpoCru}`),
    ),
  )
  return analisado.assinaturas.some((hex) => {
    const recebida = hexParaBytes(hex)
    return recebida !== null && iguaisEmTempoConstante(esperado, recebida)
  })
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

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

const deno = (globalThis as { Deno?: AmbienteDeno }).Deno
const limitadorIp = new Limitador(LIMITE_POR_IP_MINUTO)

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const env = (nome: string) => deno.env.get(nome)
    const responder = (status: number, corpo: Record<string, unknown>) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })

    if (req.method !== 'POST') return responder(405, { erro: 'use POST' })

    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'sem-ip'
    if (!limitadorIp.permitir(ip, Date.now())) return responder(429, { erro: 'muitas tentativas' })

    const chaveStripe = env('STRIPE_SECRET_KEY') ?? ''
    const segredoWebhook = env('STRIPE_WEBHOOK_SECRET') ?? ''
    const urlSupabase = env('SUPABASE_URL') ?? ''
    const chaveServico = env('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const modo = modoDaChave(chaveStripe)
    if (!modo || !segredoWebhook || !urlSupabase || !chaveServico) {
      console.error('stripe_webhook_config_incompleta')
      return responder(503, { erro: 'indisponível' })
    }

    const bruto = await req.arrayBuffer()
    if (bruto.byteLength > TETO_CORPO_BYTES) return responder(413, { erro: 'pedido grande demais' })
    const corpoCru = new TextDecoder().decode(bruto)

    const ok = await assinaturaValida({
      corpoCru,
      cabecalho: req.headers.get('stripe-signature'),
      segredo: segredoWebhook,
      agoraSegundos: Math.floor(Date.now() / 1000),
    })
    if (!ok) return responder(400, { erro: 'assinatura inválida' })

    let evento: {
      id?: string
      type?: string
      livemode?: boolean
      data?: { object?: Record<string, unknown> }
    }
    try {
      evento = JSON.parse(corpoCru)
    } catch {
      return responder(400, { erro: 'pedido inválido' })
    }
    if (!evento.id || typeof evento.id !== 'string' || !evento.type) {
      return responder(400, { erro: 'pedido inválido' })
    }
    // Evento de teste não vale com chave live (e o contrário também).
    if ((evento.livemode === true) !== (modo === 'live')) {
      console.error('stripe_webhook_modo_divergente', evento.type)
      return responder(200, { recebido: true, ignorado: 'modo-divergente' })
    }
    if (!(TIPOS_TRATADOS as readonly string[]).includes(evento.type)) {
      return responder(200, { recebido: true, ignorado: 'tipo-nao-tratado' })
    }
    // Cobrança desligada: confirma sem conceder/alterar nada.
    if (!cobrancaAtiva(env('STRIPE_COBRANCA_ATIVA'))) {
      return responder(200, { recebido: true, ignorado: 'cobranca-inativa' })
    }

    const cabecalhosServico = {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
      'Content-Type': 'application/json',
    }
    /** REST com service_role. Erro vira exceção só com status (sem corpo). */
    async function rest<T>(caminho: string, init: RequestInit = {}): Promise<T> {
      const resposta = await fetch(`${urlSupabase}/rest/v1/${caminho}`, {
        ...init,
        headers: { ...cabecalhosServico, ...(init.headers as Record<string, string> | undefined) },
      })
      if (!resposta.ok) throw new Error(`rest_${resposta.status}`)
      const texto = await resposta.text()
      return (texto ? JSON.parse(texto) : null) as T
    }

    try {
      // Idempotência: reivindica o event id. Já concluído = duplicado.
      // Reivindicado e não concluído = tentativa anterior caiu no meio;
      // processa de novo (os upserts abaixo são idempotentes).
      const reivindicado = await rest<{ event_id: string }[]>(
        'stripe_eventos_processados?on_conflict=event_id',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify({ event_id: evento.id, tipo: evento.type }),
        },
      )
      if (reivindicado.length === 0) {
        const existentes = await rest<{ concluido: boolean }[]>(
          `stripe_eventos_processados?event_id=eq.${encodeURIComponent(evento.id)}&select=concluido`,
        )
        if (existentes[0]?.concluido) {
          return responder(200, { recebido: true, ignorado: 'duplicado' })
        }
      }

      const objeto = evento.data?.object ?? {}

      // Descobre a assinatura e o usuário a partir do tipo de evento.
      let subscriptionId: string | null = null
      let userIdMetadata: unknown = null
      let customerId: string | null = null
      if (evento.type === 'checkout.session.completed') {
        if (objeto.mode !== 'subscription' || objeto.status !== 'complete') {
          return await concluir(responder, rest, evento.id, 'sessao-nao-assinatura')
        }
        subscriptionId = typeof objeto.subscription === 'string' ? objeto.subscription : null
        customerId = typeof objeto.customer === 'string' ? objeto.customer : null
        const metadata = objeto.metadata as Record<string, unknown> | undefined
        userIdMetadata = metadata?.supabase_user_id ?? objeto.client_reference_id
      } else {
        subscriptionId = typeof objeto.id === 'string' ? objeto.id : null
        customerId = typeof objeto.customer === 'string' ? objeto.customer : null
        const metadata = objeto.metadata as Record<string, unknown> | undefined
        userIdMetadata = metadata?.supabase_user_id
      }
      if (!subscriptionId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) {
        return await concluir(responder, rest, evento.id, 'sem-assinatura')
      }

      // Estado atual direto na API do Stripe (payload pode estar velho).
      const respStripe = await fetch(
        `https://api.stripe.com/v1/subscriptions/${subscriptionId}`,
        {
          headers: {
            Authorization: `Bearer ${chaveStripe}`,
            'Stripe-Version': '2024-06-20',
          },
        },
      )
      if (respStripe.status === 404 && evento.type === 'customer.subscription.deleted') {
        // Assinatura já apagada no Stripe: cancela pela linha existente.
        await rest(`assinaturas?stripe_subscription_id=eq.${subscriptionId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'cancelada',
            updated_at: new Date().toISOString(),
          }),
        })
        return await concluir(responder, rest, evento.id)
      }
      if (!respStripe.ok) throw new Error(`stripe_${respStripe.status}`)
      const assinatura = (await respStripe.json()) as AssinaturaStripe

      const plano = planoDoPriceId(priceIdDaAssinatura(assinatura), env)
      if (!plano) {
        console.error('stripe_webhook_price_desconhecido', evento.type)
        return await concluir(responder, rest, evento.id, 'price-desconhecido')
      }
      const userIdAssinatura = assinatura.metadata?.supabase_user_id
      const userId = uuidValido(userIdAssinatura)
        ? userIdAssinatura
        : uuidValido(userIdMetadata)
          ? userIdMetadata
          : null

      // Linha existente desta assinatura (cruzamento de ownership).
      const existentes = await rest<{ user_id: string }[]>(
        `assinaturas?stripe_subscription_id=eq.${subscriptionId}&select=user_id`,
      )
      const donoExistente = existentes[0]?.user_id ?? null
      if (donoExistente && userId && donoExistente !== userId) {
        console.error('stripe_webhook_dono_divergente', evento.type)
        return await concluir(responder, rest, evento.id, 'dono-divergente')
      }
      const dono = donoExistente ?? userId
      if (!dono) {
        console.error('stripe_webhook_sem_usuario', evento.type)
        return await concluir(responder, rest, evento.id, 'sem-usuario')
      }

      await rest('assinaturas?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({
          user_id: dono,
          stripe_customer_id:
            customerId ?? (typeof assinatura.customer === 'string' ? assinatura.customer : null),
          stripe_subscription_id: subscriptionId,
          status: statusDoApp(assinatura.status),
          plano,
          periodo_atual_fim: periodoAtualFim(assinatura),
          updated_at: new Date().toISOString(),
        }),
      })
      return await concluir(responder, rest, evento.id)
    } catch (e) {
      // Não marca concluído: 500 faz o Stripe reenviar o mesmo event id.
      console.error('stripe_webhook_erro', evento.type, e instanceof Error ? e.message : 'erro')
      return responder(500, { erro: 'erro interno' })
    }
  })
}

/** Marca o evento como concluído e confirma o recebimento. */
async function concluir(
  responder: (status: number, corpo: Record<string, unknown>) => Response,
  rest: <T>(caminho: string, init?: RequestInit) => Promise<T>,
  eventId: string,
  ignorado?: string,
): Promise<Response> {
  await rest(`stripe_eventos_processados?event_id=eq.${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ concluido: true, concluido_em: new Date().toISOString() }),
  })
  return responder(200, ignorado ? { recebido: true, ignorado } : { recebido: true })
}
