import { describe, expect, it } from 'vitest'
import {
  endpointFcm,
  montarLinhaFcm,
  PREFIXO_ENDPOINT_FCM,
  rotaParaAvisoNativo,
} from './pushNativo'

describe('pushNativo', () => {
  it('monta linha FCM compatível com push_subscriptions sem alterar schema', () => {
    const agora = new Date('2026-12-27T12:00:00Z')
    const linha = montarLinhaFcm('user-123', '  token_abc_123  ', agora)

    expect(linha).toEqual({
      user_id: 'user-123',
      endpoint: `${PREFIXO_ENDPOINT_FCM}token_abc_123`,
      p256dh: 'fcm-native',
      auth: 'android',
      aparelho: 'App Android (FCM)',
      atualizada_em: '2026-12-27T12:00:00.000Z',
    })
    expect(endpointFcm('tok')).toBe('fcm://android/tok')
  })

  it('recusa token vazio', () => {
    expect(() => montarLinhaFcm('user-123', '   ')).toThrow()
  })

  it('roteia notificações de vencimento, reunião e ponto para a tela certa', () => {
    expect(rotaParaAvisoNativo({ tipo: 'vencimento' })).toBe('#/vencimentos')
    expect(rotaParaAvisoNativo({ tipo: 'reuniao' })).toBe('#/casal')
    expect(rotaParaAvisoNativo({ tipo: 'ponto' })).toBe('#/meu-trabalho')
    expect(rotaParaAvisoNativo({ url: '/#/casal' })).toBe('#/casal')
    expect(rotaParaAvisoNativo(undefined)).toBe('#/vencimentos')
  })
})

describe('trava do push nativo sem Firebase no build', () => {
  it('flag só liga com true/1 explícito; padrão seguro é desligado', async () => {
    const { interpretarFlagFcm, mensagemErroPushNativo, MENSAGEM_PUSH_NATIVO_INDISPONIVEL } =
      await import('./pushNativo')
    expect(interpretarFlagFcm('true')).toBe(true)
    expect(interpretarFlagFcm(' TRUE ')).toBe(true)
    expect(interpretarFlagFcm('1')).toBe(true)
    expect(interpretarFlagFcm('false')).toBe(false)
    expect(interpretarFlagFcm('')).toBe(false)
    expect(interpretarFlagFcm(undefined)).toBe(false)
    expect(mensagemErroPushNativo(new Error('Default FirebaseApp is not initialized'))).toBe(
      MENSAGEM_PUSH_NATIVO_INDISPONIVEL,
    )
    expect(mensagemErroPushNativo(new Error('plugin is not implemented'))).toBe(
      MENSAGEM_PUSH_NATIVO_INDISPONIVEL,
    )
  })
})
