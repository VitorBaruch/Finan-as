/**
 * Edge Function `avisos-vencimento` — aviso diário de vencimento com o
 * app fechado (Web Push de verdade).
 *
 * Quem chama: o agendamento diário (pg_cron + pg_net, ver
 * supabase/migrations/20261225_push_avisos.sql) uma vez por manhã,
 * com o cabeçalho `x-avisos-secret`. Sem esse segredo, nada acontece
 * (verify_jwt fica desligado porque o cron não tem JWT de usuário;
 * a proteção é o segredo compartilhado, guardado só nos secrets do
 * Supabase e no Vault).
 *
 * O que faz, por usuário que ativou avisos em algum aparelho:
 * lê as despesas previstas vencidas (últimos 30 dias), vencendo hoje
 * e vencendo amanhã, monta UMA mensagem em pt-BR e manda para cada
 * aparelho ativado. Aparelho que responde 404/410 (assinatura morta)
 * é apagado da tabela.
 *
 * Protocolo implementado aqui, sem biblioteca externa, só WebCrypto:
 * - VAPID (RFC 8292): JWT ES256 assinado com a chave privada que vive
 *   só no secret VAPID_PRIVATE_KEY.
 * - Criptografia do payload (RFC 8291, aes128gcm): ECDH P-256 +
 *   HKDF-SHA256 + AES-128-GCM. Só o aparelho consegue ler.
 *
 * Secrets esperados (Supabase → Edge Functions → Secrets):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, AVISOS_CRON_SECRET
 * SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetados pelo Supabase.
 *
 * Corpo opcional: { "dryRun": true } monta tudo e conta, sem enviar.
 * A resposta nunca traz descrição de conta — só contagens.
 */

// ---------------------------------------------------------------------------
// Tipos e constantes
// ---------------------------------------------------------------------------

export interface LancamentoAviso {
  descricao: string
  valor: number
  data: string // YYYY-MM-DD
}

export interface MensagemAviso {
  titulo: string
  corpo: string
  tag: string
  url: string
}

export interface AparelhoAviso {
  endpoint: string
  p256dh: string
  auth: string
}

/** Vencida há mais de 30 dias não fica apitando todo dia para sempre. */
export const JANELA_VENCIDAS_DIAS = 30

// ---------------------------------------------------------------------------
// Datas (fuso do usuário: America/Sao_Paulo)
// ---------------------------------------------------------------------------

/** Data de hoje (YYYY-MM-DD) em São Paulo, não em UTC. */
export function hojeSaoPaulo(agora: Date = new Date()): string {
  // en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora)
}

export function somarDiasIso(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia + dias))
  return data.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// Montagem da mensagem (função pura, testada)
// ---------------------------------------------------------------------------

/** R$ 1.234,56 sem depender de ICU do runtime. */
export function formatBRLSimples(valor: number): string {
  const sinal = valor < 0 ? '-' : ''
  const [inteiro, centavos] = Math.abs(valor).toFixed(2).split('.')
  const comPontos = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${sinal}R$ ${comPontos},${centavos}`
}

function resumoGrupo(itens: LancamentoAviso[]): string {
  const total = itens.reduce((soma, l) => soma + Number(l.valor), 0)
  const nomes = itens
    .slice(0, 2)
    .map((l) => l.descricao)
    .join(', ')
  const resto = itens.length > 2 ? ` e mais ${itens.length - 2}` : ''
  const conta = itens.length === 1 ? '1 conta' : `${itens.length} contas`
  return `${conta} · ${formatBRLSimples(total)} (${nomes}${resto})`
}

/**
 * Uma mensagem só por manhã, juntando vencidas / hoje / amanhã.
 * Retorna null quando não há nada para avisar (nenhum push é enviado).
 * Espera só despesas previstas já filtradas; mesmo assim ignora o que
 * estiver fora da janela, por segurança.
 */
export function montarMensagemAviso(
  lancamentos: LancamentoAviso[],
  hojeIso: string,
): MensagemAviso | null {
  const amanhaIso = somarDiasIso(hojeIso, 1)
  const limiteVencidas = somarDiasIso(hojeIso, -JANELA_VENCIDAS_DIAS)
  const ordenados = [...lancamentos].sort((a, b) => a.data.localeCompare(b.data))

  const vencidas = ordenados.filter((l) => l.data < hojeIso && l.data >= limiteVencidas)
  const hoje = ordenados.filter((l) => l.data === hojeIso)
  const amanha = ordenados.filter((l) => l.data === amanhaIso)
  if (vencidas.length + hoje.length + amanha.length === 0) return null

  const partes: string[] = []
  if (vencidas.length > 0) partes.push(`Vencidas: ${resumoGrupo(vencidas)}.`)
  if (hoje.length > 0) partes.push(`Vencem hoje: ${resumoGrupo(hoje)}.`)
  if (amanha.length > 0) partes.push(`Vencem amanhã: ${resumoGrupo(amanha)}.`)

  const titulo =
    vencidas.length > 0
      ? 'Contas vencidas esperando você'
      : hoje.length > 0
        ? 'Contas vencem hoje'
        : 'Contas vencem amanhã'

  return {
    titulo,
    corpo: partes.join(' '),
    // Tag com a data: reenvio no mesmo dia substitui, não empilha.
    tag: `vencimentos-${hojeIso}`,
    url: '/#/vencimentos',
  }
}

// ---------------------------------------------------------------------------
// Base64url
// ---------------------------------------------------------------------------

export function bytesParaBase64Url(bytes: Uint8Array): string {
  let binario = ''
  for (const byte of bytes) binario += String.fromCharCode(byte)
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlParaBytes(texto: string): Uint8Array {
  const normalizado = texto.replace(/-/g, '+').replace(/_/g, '/')
  const comPadding = normalizado + '='.repeat((4 - (normalizado.length % 4)) % 4)
  const binario = atob(comPadding)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

function textoParaBase64Url(texto: string): string {
  return bytesParaBase64Url(new TextEncoder().encode(texto))
}

// ---------------------------------------------------------------------------
// VAPID (RFC 8292): JWT ES256
// ---------------------------------------------------------------------------

/**
 * Monta o JWT VAPID para o serviço de push do endpoint.
 * `chavePublica` é o ponto P-256 sem compressão (65 bytes) em base64url;
 * `chavePrivada` é o escalar d (32 bytes) em base64url.
 */
export async function criarJwtVapid(
  endpoint: string,
  chavePublica: string,
  chavePrivada: string,
  subject: string,
  agoraSegundos: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const publica = base64UrlParaBytes(chavePublica)
  if (publica.length !== 65 || publica[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY inválida (esperado ponto P-256 de 65 bytes)')
  }
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesParaBase64Url(publica.slice(1, 33)),
    y: bytesParaBase64Url(publica.slice(33, 65)),
    d: chavePrivada,
  }
  const chave = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const cabecalho = textoParaBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const corpo = textoParaBase64Url(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: agoraSegundos + 12 * 60 * 60,
      sub: subject,
    }),
  )
  const assinatura = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    new TextEncoder().encode(`${cabecalho}.${corpo}`),
  )
  // WebCrypto já devolve r||s (formato do JWT), sem conversão DER.
  return `${cabecalho}.${corpo}.${bytesParaBase64Url(new Uint8Array(assinatura))}`
}

// ---------------------------------------------------------------------------
// Criptografia do payload (RFC 8291, aes128gcm)
// ---------------------------------------------------------------------------

async function hkdf(
  salt: Uint8Array,
  material: Uint8Array,
  info: Uint8Array,
  bytes: number,
): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey('raw', material as BufferSource, 'HKDF', false, [
    'deriveBits',
  ])
  const derivado = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
    chave,
    bytes * 8,
  )
  return new Uint8Array(derivado)
}

function concatenar(...partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((soma, p) => soma + p.length, 0)
  const saida = new Uint8Array(total)
  let posicao = 0
  for (const parte of partes) {
    saida.set(parte, posicao)
    posicao += parte.length
  }
  return saida
}

/**
 * Criptografa o texto para o aparelho dono de p256dh/auth.
 * Retorna salt || rs || idlen || chave efêmera || texto cifrado,
 * pronto para o corpo da requisição ao serviço de push.
 */
export async function criptografarPayload(
  aparelho: AparelhoAviso,
  texto: string,
): Promise<Uint8Array> {
  const chaveCliente = base64UrlParaBytes(aparelho.p256dh)
  const segredoAuth = base64UrlParaBytes(aparelho.auth)

  const parEfemero = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const chaveServidor = new Uint8Array(
    await crypto.subtle.exportKey('raw', parEfemero.publicKey),
  )
  const publicaCliente = await crypto.subtle.importKey(
    'raw',
    chaveCliente as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const segredoCompartilhado = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: publicaCliente },
      parEfemero.privateKey,
      256,
    ),
  )

  // IKM = HKDF(salt=auth, ikm=segredo ECDH, info="WebPush: info\0"||cliente||servidor)
  const infoChave = concatenar(
    new TextEncoder().encode('WebPush: info\0'),
    chaveCliente,
    chaveServidor,
  )
  const ikm = await hkdf(segredoAuth, segredoCompartilhado, infoChave, 32)

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(
    salt,
    ikm,
    new TextEncoder().encode('Content-Encoding: aes128gcm\0'),
    16,
  )
  const nonce = await hkdf(
    salt,
    ikm,
    new TextEncoder().encode('Content-Encoding: nonce\0'),
    12,
  )

  // Delimitador 0x02 = último registro (sem padding extra).
  const claro = concatenar(new TextEncoder().encode(texto), new Uint8Array([0x02]))
  const chaveAes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, [
    'encrypt',
  ])
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce as BufferSource, tagLength: 128 },
      chaveAes,
      claro as BufferSource,
    ),
  )

  const cabecalho = new Uint8Array(16 + 4 + 1)
  cabecalho.set(salt, 0)
  new DataView(cabecalho.buffer).setUint32(16, 4096) // rs: tamanho do registro
  cabecalho[20] = chaveServidor.length
  return concatenar(cabecalho, chaveServidor, cifrado)
}

/** Envia um push Web Push (VAPID). Retorna o status HTTP do serviço de push. */
export async function enviarPush(
  aparelho: AparelhoAviso,
  mensagem: MensagemAviso,
  vapid: { publica: string; privada: string; subject: string },
): Promise<number> {
  const jwt = await criarJwtVapid(aparelho.endpoint, vapid.publica, vapid.privada, vapid.subject)
  const corpo = await criptografarPayload(aparelho, JSON.stringify(mensagem))
  const resposta = await fetch(aparelho.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.publica}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      // 12h: aviso da manhã que só entrega no dia seguinte perdeu o sentido.
      TTL: '43200',
      Urgency: 'normal',
      Topic: 'vencimentos',
    },
    body: corpo as BodyInit,
  })
  return resposta.status
}

// ---------------------------------------------------------------------------
// Firebase Cloud Messaging HTTP v1 (Android nativo, fcm://android/<token>)
// ---------------------------------------------------------------------------

export const PREFIXO_FCM = 'fcm://android/'

export interface ContaServicoFcm {
  project_id: string
  client_email: string
  private_key: string
}

export function ehEndpointFcm(endpoint: string): boolean {
  return endpoint.startsWith(PREFIXO_FCM) && endpoint.length > PREFIXO_FCM.length
}

export function extrairTokenFcm(endpoint: string): string {
  return endpoint.slice(PREFIXO_FCM.length)
}

function pemParaDer(pem: string): Uint8Array {
  const limpo = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '')
  const binario = atob(limpo)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

/**
 * Monta um JWT RS256 para trocar por access_token OAuth2 do Google (FCM v1).
 * A chave privada vem só do secret FCM_SERVICE_ACCOUNT_JSON no Supabase.
 */
export async function criarJwtOAuthFcm(
  conta: ContaServicoFcm,
  agoraSegundos: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'pkcs8',
    pemParaDer(conta.private_key) as BufferSource,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const cabecalho = textoParaBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const corpo = textoParaBase64Url(
    JSON.stringify({
      iss: conta.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: agoraSegundos,
      exp: agoraSegundos + 3600,
    }),
  )
  const assinatura = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    chave,
    new TextEncoder().encode(`${cabecalho}.${corpo}`),
  )
  return `${cabecalho}.${corpo}.${bytesParaBase64Url(new Uint8Array(assinatura))}`
}

async function obterAccessTokenFcm(conta: ContaServicoFcm): Promise<string> {
  const assertion = await criarJwtOAuthFcm(conta)
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  if (!resp.ok) throw new Error(`OAuth FCM falhou (${resp.status})`)
  const json = (await resp.json()) as { access_token?: string }
  if (!json.access_token) throw new Error('OAuth FCM sem access_token')
  return json.access_token
}

/** Envia uma notificação FCM HTTP v1 para um aparelho Android. Retorna status HTTP. */
export async function enviarPushFcm(
  tokenFcm: string,
  mensagem: MensagemAviso & { tipo?: 'vencimento' | 'reuniao' | 'ponto' },
  projectId: string,
  accessToken: string,
): Promise<number> {
  const canal = mensagem.tipo === 'reuniao' || mensagem.tipo === 'ponto' ? 'lembretes' : 'vencimentos'
  const resposta = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: tokenFcm,
          notification: {
            title: mensagem.titulo,
            body: mensagem.corpo,
          },
          android: {
            ttl: '43200s',
            collapse_key: mensagem.tag,
            notification: {
              channel_id: canal,
              tag: mensagem.tag,
              icon: 'ic_stat_financas',
              color: '#2A065E',
            },
          },
          data: {
            url: mensagem.url,
            tag: mensagem.tag,
            tipo: mensagem.tipo ?? 'vencimento',
          },
        },
      }),
    },
  )
  return resposta.status
}

// ---------------------------------------------------------------------------
// Handler (só roda no Deno do Supabase; nos testes este bloco não executa)
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

function segredosIguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diferenca = 0
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diferenca === 0
}

async function consultarRest<T>(
  base: string,
  chaveServico: string,
  caminho: string,
): Promise<T> {
  const resposta = await fetch(`${base}/rest/v1/${caminho}`, {
    headers: { apikey: chaveServico, Authorization: `Bearer ${chaveServico}` },
  })
  if (!resposta.ok) throw new Error(`consulta falhou (${resposta.status})`)
  return (await resposta.json()) as T
}

const deno = (globalThis as { Deno?: AmbienteDeno }).Deno

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const responder = (status: number, corpo: Record<string, unknown>) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })

    if (req.method !== 'POST') return responder(405, { erro: 'use POST' })

    const segredoEsperado = deno.env.get('AVISOS_CRON_SECRET') ?? ''
    const segredoRecebido = req.headers.get('x-avisos-secret') ?? ''
    if (!segredoEsperado || !segredosIguais(segredoRecebido, segredoEsperado)) {
      return responder(401, { erro: 'não autorizado' })
    }

    const urlSupabase = deno.env.get('SUPABASE_URL') ?? ''
    const chaveServico = deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const vapid = {
      publica: deno.env.get('VAPID_PUBLIC_KEY') ?? '',
      privada: deno.env.get('VAPID_PRIVATE_KEY') ?? '',
      subject: deno.env.get('VAPID_SUBJECT') ?? '',
    }
    if (!urlSupabase || !chaveServico || !vapid.publica || !vapid.privada || !vapid.subject) {
      return responder(500, { erro: 'configuração incompleta no servidor' })
    }

    let dryRun = false
    try {
      const corpo = (await req.json()) as { dryRun?: unknown }
      dryRun = corpo?.dryRun === true
    } catch {
      // Sem corpo = envio normal (é assim que o cron chama).
    }

    const hojeIso = hojeSaoPaulo()
    const amanhaIso = somarDiasIso(hojeIso, 1)
    const limiteVencidas = somarDiasIso(hojeIso, -JANELA_VENCIDAS_DIAS)

    interface LinhaAparelho extends AparelhoAviso {
      user_id: string
    }
    interface LinhaLancamento extends LancamentoAviso {
      user_id: string
      privado_de?: string | null
    }

    let aparelhos: LinhaAparelho[]
    let lancamentos: LinhaLancamento[]
    try {
      aparelhos = await consultarRest<LinhaAparelho[]>(
        urlSupabase,
        chaveServico,
        'push_subscriptions?select=user_id,endpoint,p256dh,auth&limit=1000',
      )
      lancamentos = await consultarRest<LinhaLancamento[]>(
        urlSupabase,
        chaveServico,
        'lancamentos?select=user_id,descricao,valor,data,privado_de' +
          '&tipo=eq.despesa&status=eq.previsto' +
          `&data=gte.${limiteVencidas}&data=lte.${amanhaIso}` +
          '&order=data.asc&limit=5000',
      )
    } catch {
      return responder(502, { erro: 'não foi possível ler os dados' })
    }

    const porUsuario = new Map<string, LinhaLancamento[]>()
    for (const lancamento of lancamentos) {
      // Conta privada avisa só quem a marcou — nunca o dono do espaço
      // nem o cônjuge. Sem privado_de, avisa o dono dos dados.
      const destinatario = lancamento.privado_de ?? lancamento.user_id
      const lista = porUsuario.get(destinatario) ?? []
      lista.push(lancamento)
      porUsuario.set(destinatario, lista)
    }

    let contaFcm: ContaServicoFcm | null = null
    const fcmJsonBruto = deno.env.get('FCM_SERVICE_ACCOUNT_JSON') ?? ''
    if (fcmJsonBruto) {
      try {
        const parsed = JSON.parse(fcmJsonBruto) as Partial<ContaServicoFcm>
        if (parsed.project_id && parsed.client_email && parsed.private_key) {
          contaFcm = {
            project_id: parsed.project_id,
            client_email: parsed.client_email,
            private_key: parsed.private_key,
          }
        }
      } catch {
        contaFcm = null
      }
    }

    let accessTokenFcm: string | null = null
    let usuariosAvisados = 0
    let enviados = 0
    let enviadosFcm = 0
    let fcmNaoConfigurado = 0
    let expiradosRemovidos = 0
    let falhas = 0

    for (const aparelho of aparelhos) {
      const mensagem = montarMensagemAviso(porUsuario.get(aparelho.user_id) ?? [], hojeIso)
      if (!mensagem) continue
      if (dryRun) {
        if (ehEndpointFcm(aparelho.endpoint)) enviadosFcm += 1
        else enviados += 1
        continue
      }
      try {
        let status: number
        if (ehEndpointFcm(aparelho.endpoint)) {
          if (!contaFcm) {
            fcmNaoConfigurado += 1
            continue
          }
          if (!accessTokenFcm) {
            accessTokenFcm = await obterAccessTokenFcm(contaFcm)
          }
          status = await enviarPushFcm(
            extrairTokenFcm(aparelho.endpoint),
            { ...mensagem, tipo: 'vencimento' },
            contaFcm.project_id,
            accessTokenFcm,
          )
        } else {
          status = await enviarPush(aparelho, mensagem, vapid)
        }

        if (status >= 200 && status < 300) {
          if (ehEndpointFcm(aparelho.endpoint)) enviadosFcm += 1
          else enviados += 1
        } else if (status === 404 || status === 410) {
          // Assinatura morta (app desinstalado, permissão revogada): apaga.
          const remocao = await fetch(
            `${urlSupabase}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(aparelho.endpoint)}`,
            {
              method: 'DELETE',
              headers: { apikey: chaveServico, Authorization: `Bearer ${chaveServico}` },
            },
          )
          if (remocao.ok) expiradosRemovidos += 1
          else falhas += 1
        } else {
          falhas += 1
        }
      } catch {
        falhas += 1
      }
    }
    usuariosAvisados = new Set(
      aparelhos
        .filter((a) => montarMensagemAviso(porUsuario.get(a.user_id) ?? [], hojeIso))
        .map((a) => a.user_id),
    ).size

    return responder(200, {
      dia: hojeIso,
      dryRun,
      aparelhos: aparelhos.length,
      usuariosComAviso: usuariosAvisados,
      enviados,
      enviadosFcm,
      fcmNaoConfigurado,
      expiradosRemovidos,
      falhas,
    })
  })
}
