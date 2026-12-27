import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  base64UrlParaBytes,
  bytesParaBase64Url,
  criarJwtVapid,
  criptografarPayload,
  ehEndpointFcm,
  enviarPush,
  enviarPushFcm,
  extrairTokenFcm,
  formatBRLSimples,
  hojeSaoPaulo,
  montarMensagemAviso,
  somarDiasIso,
} from './index'

describe('montarMensagemAviso', () => {
  const hoje = '2026-12-26'

  it('junta vencidas, hoje e amanhã numa mensagem só', () => {
    const mensagem = montarMensagemAviso(
      [
        { descricao: 'Aluguel', valor: 1000, data: '2026-12-20' },
        { descricao: 'Luz', valor: 150.5, data: '2026-12-26' },
        { descricao: 'Internet', valor: 120, data: '2026-12-27' },
        { descricao: 'Faculdade', valor: 400, data: '2026-12-30' },
      ],
      hoje,
    )
    expect(mensagem?.titulo).toBe('Contas vencidas esperando você')
    expect(mensagem?.corpo).toContain('Vencidas: 1 conta · R$ 1.000,00 (Aluguel).')
    expect(mensagem?.corpo).toContain('Vencem hoje: 1 conta · R$ 150,50 (Luz).')
    expect(mensagem?.corpo).toContain('Vencem amanhã: 1 conta · R$ 120,00 (Internet).')
    expect(mensagem?.corpo).not.toContain('Faculdade')
    expect(mensagem?.tag).toBe('vencimentos-2026-12-26')
    expect(mensagem?.url).toBe('/#/vencimentos')
  })

  it('sem nada na janela, nenhum aviso', () => {
    expect(montarMensagemAviso([], hoje)).toBeNull()
    expect(
      montarMensagemAviso([{ descricao: 'Longe', valor: 10, data: '2027-02-01' }], hoje),
    ).toBeNull()
  })

  it('vencida há mais de 30 dias não apita para sempre', () => {
    expect(
      montarMensagemAviso([{ descricao: 'Esquecida', valor: 10, data: '2026-11-01' }], hoje),
    ).toBeNull()
    // 30 dias exatos ainda avisa.
    expect(
      montarMensagemAviso([{ descricao: 'Limite', valor: 10, data: '2026-11-26' }], hoje),
    ).not.toBeNull()
  })

  it('título acompanha o grupo mais urgente e resume grupo grande', () => {
    const soAmanha = montarMensagemAviso(
      [{ descricao: 'Internet', valor: 120, data: '2026-12-27' }],
      hoje,
    )
    expect(soAmanha?.titulo).toBe('Contas vencem amanhã')

    const muitas = Array.from({ length: 5 }, (_, i) => ({
      descricao: `Conta ${i + 1}`,
      valor: 10,
      data: hoje,
    }))
    const mensagem = montarMensagemAviso(muitas, hoje)
    expect(mensagem?.titulo).toBe('Contas vencem hoje')
    expect(mensagem?.corpo).toContain('5 contas · R$ 50,00')
    expect(mensagem?.corpo).toContain('e mais 3')
  })
})

describe('datas e moeda', () => {
  it('hoje em São Paulo, não em UTC', () => {
    // 2026-12-26T01:30Z ainda é 25/12 às 22:30 em São Paulo.
    expect(hojeSaoPaulo(new Date('2026-12-26T01:30:00Z'))).toBe('2026-12-25')
    expect(hojeSaoPaulo(new Date('2026-12-26T12:00:00Z'))).toBe('2026-12-26')
  })

  it('soma dias virando mês e ano', () => {
    expect(somarDiasIso('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDiasIso('2026-12-26', -30)).toBe('2026-11-26')
  })

  it('formata real com ponto de milhar e vírgula', () => {
    expect(formatBRLSimples(1234567.8)).toBe('R$ 1.234.567,80')
    expect(formatBRLSimples(0)).toBe('R$ 0,00')
  })
})

describe('base64url', () => {
  it('ida e volta sem padding', () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255])
    const texto = bytesParaBase64Url(bytes)
    expect(texto).not.toContain('=')
    expect(base64UrlParaBytes(texto)).toEqual(bytes)
  })
})

describe('JWT VAPID', () => {
  it('assina ES256 com aud do endpoint e exp de 12h', async () => {
    const par = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )
    const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))
    const jwk = await crypto.subtle.exportKey('jwk', par.privateKey)

    const agora = 1_800_000_000
    const jwt = await criarJwtVapid(
      'https://fcm.googleapis.com/fcm/send/abc',
      bytesParaBase64Url(publica),
      jwk.d!,
      'https://exemplo.app',
      agora,
    )
    const [cabecalho, corpo, assinatura] = jwt.split('.')
    expect(JSON.parse(new TextDecoder().decode(base64UrlParaBytes(cabecalho)))).toEqual({
      typ: 'JWT',
      alg: 'ES256',
    })
    expect(JSON.parse(new TextDecoder().decode(base64UrlParaBytes(corpo)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: agora + 12 * 60 * 60,
      sub: 'https://exemplo.app',
    })
    const valido = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      par.publicKey,
      base64UrlParaBytes(assinatura) as BufferSource,
      new TextEncoder().encode(`${cabecalho}.${corpo}`),
    )
    expect(valido).toBe(true)
  })
})

describe('criptografia do payload (aes128gcm)', () => {
  it('o aparelho consegue descriptografar o que o servidor cifrou', async () => {
    // Aparelho de mentira: par ECDH + segredo auth, como o navegador gera.
    const parAparelho = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )
    const publicaAparelho = new Uint8Array(
      await crypto.subtle.exportKey('raw', parAparelho.publicKey),
    )
    const auth = crypto.getRandomValues(new Uint8Array(16))

    const texto = JSON.stringify({ titulo: 'Contas vencem hoje', corpo: 'Luz · R$ 150,50' })
    const cifrado = await criptografarPayload(
      {
        endpoint: 'https://push.exemplo/abc',
        p256dh: bytesParaBase64Url(publicaAparelho),
        auth: bytesParaBase64Url(auth),
      },
      texto,
    )

    // Descriptografia do lado do aparelho (RFC 8291), independente do código
    // de produção além do formato: salt(16) rs(4) idlen(1) chave servidor(65).
    const salt = cifrado.slice(0, 16)
    const tamanhoChave = cifrado[20]
    const chaveServidor = cifrado.slice(21, 21 + tamanhoChave)
    const dados = cifrado.slice(21 + tamanhoChave)

    const publicaServidor = await crypto.subtle.importKey(
      'raw',
      chaveServidor as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    )
    const segredo = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: publicaServidor },
        parAparelho.privateKey,
        256,
      ),
    )
    const hkdf = async (sal: Uint8Array, material: Uint8Array, info: Uint8Array, n: number) => {
      const chave = await crypto.subtle.importKey(
        'raw',
        material as BufferSource,
        'HKDF',
        false,
        ['deriveBits'],
      )
      return new Uint8Array(
        await crypto.subtle.deriveBits(
          {
            name: 'HKDF',
            hash: 'SHA-256',
            salt: sal as BufferSource,
            info: info as BufferSource,
          },
          chave,
          n * 8,
        ),
      )
    }
    const infoChave = new Uint8Array([
      ...new TextEncoder().encode('WebPush: info\0'),
      ...publicaAparelho,
      ...chaveServidor,
    ])
    const ikm = await hkdf(auth, segredo, infoChave, 32)
    const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
    const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)
    const chaveAes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, [
      'decrypt',
    ])
    const claro = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce as BufferSource, tagLength: 128 },
        chaveAes,
        dados as BufferSource,
      ),
    )
    // Último byte é o delimitador 0x02.
    expect(claro[claro.length - 1]).toBe(0x02)
    expect(new TextDecoder().decode(claro.slice(0, -1))).toBe(texto)
  })
})

describe('enviarPush', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posta criptografado com VAPID, TTL e tópico, sem texto aberto', async () => {
    const parVapid = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )
    const publica = bytesParaBase64Url(
      new Uint8Array(await crypto.subtle.exportKey('raw', parVapid.publicKey)),
    )
    const jwk = await crypto.subtle.exportKey('jwk', parVapid.privateKey)
    const parAparelho = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )

    let capturado: { url: string; init: RequestInit } | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        capturado = { url, init }
        return new Response(null, { status: 201 })
      }),
    )

    const status = await enviarPush(
      {
        endpoint: 'https://push.exemplo/abc',
        p256dh: bytesParaBase64Url(
          new Uint8Array(await crypto.subtle.exportKey('raw', parAparelho.publicKey)),
        ),
        auth: bytesParaBase64Url(crypto.getRandomValues(new Uint8Array(16))),
      },
      {
        titulo: 'Contas vencem hoje',
        corpo: 'Luz · R$ 150,50',
        tag: 'vencimentos-2026-12-26',
        url: '/#/vencimentos',
      },
      { publica, privada: jwk.d!, subject: 'https://exemplo.app' },
    )

    expect(status).toBe(201)
    expect(capturado!.url).toBe('https://push.exemplo/abc')
    const cabecalhos = capturado!.init.headers as Record<string, string>
    expect(cabecalhos.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/)
    expect(cabecalhos.Authorization).toContain(`k=${publica}`)
    expect(cabecalhos['Content-Encoding']).toBe('aes128gcm')
    expect(cabecalhos.TTL).toBe('43200')
    const corpo = capturado!.init.body as Uint8Array
    // Cabeçalho aes128gcm (86 bytes) + texto cifrado; nada legível.
    expect(corpo.length).toBeGreaterThan(86)
    expect(new TextDecoder().decode(corpo)).not.toContain('Luz')
  })
})

describe('FCM HTTP v1 (Android nativo)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('distingue endpoint FCM de Web Push sem alterar tabela', () => {
    expect(ehEndpointFcm('fcm://android/token_xyz')).toBe(true)
    expect(extrairTokenFcm('fcm://android/token_xyz')).toBe('token_xyz')
    expect(ehEndpointFcm('https://fcm.googleapis.com/fcm/send/abc')).toBe(false)
    expect(ehEndpointFcm('fcm://android/')).toBe(false)
  })

  it('posta payload FCM v1 com canal, tag e rota de destino', async () => {
    let capturado: { url: string; init: RequestInit } | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        capturado = { url, init }
        return new Response(JSON.stringify({ name: 'projects/p/messages/1' }), { status: 200 })
      }),
    )

    const status = await enviarPushFcm(
      'token_android_123',
      {
        titulo: 'Contas vencem hoje',
        corpo: '1 conta · R$ 150,50 (Luz)',
        tag: 'vencimentos-2026-12-27',
        url: '/#/vencimentos',
        tipo: 'vencimento',
      },
      'meu-projeto-fcm',
      'ya29.access_token_teste',
    )

    expect(status).toBe(200)
    expect(capturado!.url).toBe(
      'https://fcm.googleapis.com/v1/projects/meu-projeto-fcm/messages:send',
    )
    const body = JSON.parse(capturado!.init.body as string) as {
      message: { token: string; android: { notification: { channel_id: string } }; data: { tipo: string; url: string } }
    }
    expect(body.message.token).toBe('token_android_123')
    expect(body.message.android.notification.channel_id).toBe('vencimentos')
    expect(body.message.data.tipo).toBe('vencimento')
    expect(body.message.data.url).toBe('/#/vencimentos')
  })
})
