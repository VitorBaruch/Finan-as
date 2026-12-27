import { Capacitor } from '@capacitor/core'
import { supabase } from '../cloud/supabaseClient'
import type { EstadoAvisos } from '../pwa/avisosPush'

/**
 * Push nativo (Firebase Cloud Messaging) e lembretes locais no Android.
 *
 * Sem alterar o esquema do Supabase:
 * - Usa a tabela existente `push_subscriptions` (RLS dono-apenas) com o
 *   endpoint no formato `fcm://android/<token>`, `p256dh = 'fcm-native'` e
 *   `auth = 'android'`.
 * - A Edge Function `avisos-vencimento` diferencia `https://` (Web Push)
 *   de `fcm://android/` (FCM HTTP v1), sem duplicar envio no mesmo aparelho.
 * - No PWA/navegador este módulo não é acionado; o Web Push segue intocado.
 */

/**
 * O push nativo só pode ser acionado num build que incluiu o
 * `google-services.json` do Firebase. Sem ele, o FirebaseApp não
 * inicializa e `PushNotifications.register()`/`unregister()` derrubam
 * o aplicativo no Android com exceção nativa — que nenhum try/catch
 * em JavaScript captura (foi o fechamento ao tocar em "Ativar avisos"
 * no APK 1.1.0, compilado sem o arquivo).
 *
 * Por isso o caminho é travado por configuração de build: quem compila
 * o Android com o `google-services.json` presente define
 * `VITE_FCM_CONFIGURADO=true` no ambiente do build web. Sem isso, a
 * tela explica a indisponibilidade em vez de fechar o app. Na dúvida,
 * o padrão seguro é desligado.
 */
export function interpretarFlagFcm(valor: string | undefined): boolean {
  const limpo = (valor ?? '').trim().toLowerCase()
  return limpo === 'true' || limpo === '1'
}

export const PUSH_NATIVO_CONFIGURADO = interpretarFlagFcm(
  import.meta.env.VITE_FCM_CONFIGURADO as string | undefined,
)

export const MENSAGEM_PUSH_NATIVO_INDISPONIVEL =
  'Avisos com o app fechado ainda não estão ligados nesta versão do aplicativo Android: falta concluir a configuração do Firebase. O app continua avisando ao abrir, e nada foi perdido.'

export const PREFIXO_ENDPOINT_FCM = 'fcm://android/'
const CHAVE_TOKEN_FCM = 'financas-familiares:fcm-token'
const CHAVE_LEMBRETES_LOCAIS = 'financas-familiares:lembretes-nativos'

/** Traduz falha do plugin nativo para texto que a pessoa entende. Pura. */
export function mensagemErroPushNativo(erro: unknown): string {
  const texto = erro instanceof Error ? erro.message : String(erro ?? '')
  if (/not implemented|unavailable|not available|firebase/i.test(texto)) {
    return MENSAGEM_PUSH_NATIVO_INDISPONIVEL
  }
  if (texto.trim()) return texto
  return 'Não consegui ativar os avisos neste aparelho agora. Tente de novo.'
}

export type TipoAvisoNativo = 'vencimento' | 'reuniao' | 'ponto'

export interface ConfigLembretesNativos {
  reuniaoAtiva: boolean
  /** Dia da semana (1=Domingo .. 7=Sábado no Capacitor LocalNotifications). Padrão: 1 (Domingo). */
  reuniaoDiaSemana: number
  reuniaoHora: number
  reuniaoMinuto: number
  pontoAtivo: boolean
  pontoHora: number
  pontoMinuto: number
}

export const CONFIG_LEMBRETES_PADRAO: ConfigLembretesNativos = {
  reuniaoAtiva: false,
  reuniaoDiaSemana: 1, // Domingo
  reuniaoHora: 19,
  reuniaoMinuto: 0,
  pontoAtivo: false,
  pontoHora: 18,
  pontoMinuto: 15,
}

const ID_LEMBRETE_REUNIAO = 9101
const ID_LEMBRETE_PONTO = 9102

export function endpointFcm(token: string): string {
  return `${PREFIXO_ENDPOINT_FCM}${token.trim()}`
}

export function rotaParaAvisoNativo(dados: Record<string, unknown> | undefined): string {
  const url = typeof dados?.url === 'string' ? dados.url : ''
  if (url.startsWith('/#/')) return url.slice(1)
  if (url.startsWith('#/')) return url
  const tipo = typeof dados?.tipo === 'string' ? dados.tipo : ''
  if (tipo === 'reuniao') return '#/casal'
  if (tipo === 'ponto') return '#/meu-trabalho'
  return '#/vencimentos'
}

export function montarLinhaFcm(
  usuarioId: string,
  token: string,
  agora: Date = new Date(),
): {
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  aparelho: string
  atualizada_em: string
} {
  const limpo = token.trim()
  if (!limpo) throw new Error('O aparelho não entregou o token de notificação.')
  return {
    user_id: usuarioId,
    endpoint: endpointFcm(limpo),
    p256dh: 'fcm-native',
    auth: 'android',
    aparelho: 'App Android (FCM)',
    atualizada_em: agora.toISOString(),
  }
}

function lerTokenLocal(): string | null {
  try {
    return localStorage.getItem(CHAVE_TOKEN_FCM)
  } catch {
    return null
  }
}

function salvarTokenLocal(token: string | null): void {
  try {
    if (token) localStorage.setItem(CHAVE_TOKEN_FCM, token)
    else localStorage.removeItem(CHAVE_TOKEN_FCM)
  } catch {
    // Ignora
  }
}

export async function verificarEstadoPushNativo(logado: boolean): Promise<EstadoAvisos> {
  if (!Capacitor.isNativePlatform()) return 'sem-suporte'
  // Sem Firebase no build, nem consultar o plugin: estado honesto é
  // indisponível, e o botão de ativar nem aparece.
  if (!PUSH_NATIVO_CONFIGURADO) return 'indisponivel'
  if (!supabase) return 'indisponivel'
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications')
    const perm = await PushNotifications.checkPermissions()
    if (perm.receive === 'denied') return 'bloqueado'
    if (perm.receive === 'granted' && lerTokenLocal()) return 'ativo'
    if (!logado) return 'precisa-login'
    return 'nao-ativado'
  } catch {
    return 'indisponivel'
  }
}

export async function ativarPushNativo(): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Push nativo disponível apenas no aplicativo instalado.')
  }
  if (!PUSH_NATIVO_CONFIGURADO) {
    // Nunca chamar register() sem FirebaseApp: é exceção nativa e
    // fecha o app. Explicar é o comportamento correto aqui.
    throw new Error(MENSAGEM_PUSH_NATIVO_INDISPONIVEL)
  }
  if (!supabase) {
    throw new Error('Avisos ainda não configurados neste app.')
  }
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) {
    throw new Error('Entre na sua conta primeiro: é nela que este aparelho fica guardado.')
  }

  const { PushNotifications } = await import('@capacitor/push-notifications').catch((e) => {
    throw new Error(mensagemErroPushNativo(e))
  })
  let perm
  try {
    perm = await PushNotifications.checkPermissions()
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions()
    }
  } catch (e) {
    throw new Error(mensagemErroPushNativo(e))
  }
  if (perm.receive !== 'granted') {
    throw new Error(
      'Permissão negada. Sem ela o aparelho não mostra avisos; libere nas configurações do Android.',
    )
  }

  // Cria canais Android para separar vencimentos, reunião e ponto.
  await garantirCanaisNotificacao().catch(() => {})

  const token = await new Promise<string>((resolve, reject) => {
    let finalizado = false
    const timer = window.setTimeout(() => {
      if (finalizado) return
      finalizado = true
      reject(
        new Error(
          'Não recebi o token do Firebase neste aparelho. Verifique se o google-services.json foi incluído no build e se há internet.',
        ),
      )
    }, 12_000)

    void PushNotifications.addListener('registration', (t) => {
      if (finalizado) return
      finalizado = true
      window.clearTimeout(timer)
      resolve(t.value)
    })

    void PushNotifications.addListener('registrationError', (err) => {
      if (finalizado) return
      finalizado = true
      window.clearTimeout(timer)
      reject(new Error(err?.error || 'Falha ao registrar notificações no aparelho.'))
    })

    void PushNotifications.register().catch((err) => {
      if (finalizado) return
      finalizado = true
      window.clearTimeout(timer)
      reject(err instanceof Error ? err : new Error('Falha ao registrar notificações.'))
    })
  })

  const linha = montarLinhaFcm(usuario.id, token)
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(linha, { onConflict: 'endpoint' })
  if (error) {
    throw new Error(
      'Não consegui guardar este aparelho na sua conta. Confira a internet e tente de novo.',
    )
  }

  salvarTokenLocal(token)
  return token
}

export async function desativarPushNativo(): Promise<void> {
  const token = lerTokenLocal()
  if (token && supabase) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpointFcm(token))
    if (error) {
      throw new Error('Não consegui desativar agora. Confira a internet e tente de novo.')
    }
  }
  salvarTokenLocal(null)
  // unregister() também chama o FirebaseMessaging: sem Firebase no
  // build, chamá-lo fecharia o app do mesmo jeito que register().
  if (!PUSH_NATIVO_CONFIGURADO) return
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications')
    await PushNotifications.unregister().catch(() => {})
  } catch {
    // Ignora se indisponível
  }
}

async function garantirCanaisNotificacao(): Promise<void> {
  const { PushNotifications } = await import('@capacitor/push-notifications')
  await PushNotifications.createChannel({
    id: 'vencimentos',
    name: 'Avisos de vencimento',
    description: 'Contas vencidas, vencendo hoje e amanhã',
    importance: 4,
    visibility: 1,
  })
  await PushNotifications.createChannel({
    id: 'lembretes',
    name: 'Reunião financeira e ponto',
    description: 'Lembretes de reunião da família e esquecimento de ponto',
    importance: 3,
    visibility: 1,
  })
}

let listenersIniciados = false

/**
 * Conecta cliques em notificações FCM e locais para abrir a tela correta
 * (Vencimentos, Casal ou Meu Trabalho). Chamado em `iniciarNativo()`.
 */
export async function iniciarListenersPushNativo(): Promise<void> {
  if (!Capacitor.isNativePlatform() || listenersIniciados) return
  listenersIniciados = true
  // Separados de propósito: falha num plugin não pode derrubar o outro,
  // e o listener de push só entra quando o Firebase está no build.
  if (PUSH_NATIVO_CONFIGURADO) {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications')
      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const rota = rotaParaAvisoNativo(action.notification.data as Record<string, unknown>)
        window.location.hash = rota.slice(1)
      })
    } catch {
      // Ignora se o plugin não estiver disponível
    }
  }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const rota = rotaParaAvisoNativo(action.notification.extra as Record<string, unknown>)
      window.location.hash = rota.slice(1)
    })
  } catch {
    // Ignora se o plugin não estiver disponível
  }
}

export function lerConfigLembretesNativos(): ConfigLembretesNativos {
  try {
    const bruto = localStorage.getItem(CHAVE_LEMBRETES_LOCAIS)
    if (!bruto) return { ...CONFIG_LEMBRETES_PADRAO }
    const parsed = JSON.parse(bruto) as Partial<ConfigLembretesNativos>
    return { ...CONFIG_LEMBRETES_PADRAO, ...parsed }
  } catch {
    return { ...CONFIG_LEMBRETES_PADRAO }
  }
}

/**
 * Agenda ou cancela lembretes locais recorrentes de reunião financeira e
 * esquecimento de ponto, usando agendamento inexato (sem SCHEDULE_EXACT_ALARM).
 */
export async function salvarLembretesNativos(config: ConfigLembretesNativos): Promise<void> {
  try {
    localStorage.setItem(CHAVE_LEMBRETES_LOCAIS, JSON.stringify(config))
  } catch {
    // Ignora
  }
  if (!Capacitor.isNativePlatform()) return

  const { LocalNotifications } = await import('@capacitor/local-notifications')
  let perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted' && (config.reuniaoAtiva || config.pontoAtivo)) {
    perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') {
      throw new Error('Libere a permissão de notificações para ativar os lembretes.')
    }
  }

  await LocalNotifications.cancel({
    notifications: [{ id: ID_LEMBRETE_REUNIAO }, { id: ID_LEMBRETE_PONTO }],
  }).catch(() => {})

  const agendar: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = []

  if (config.reuniaoAtiva) {
    agendar.push({
      id: ID_LEMBRETE_REUNIAO,
      title: 'Hora da reunião financeira da casa',
      body: 'Revise juntos o livre por dia, vencimentos e metas da semana.',
      channelId: 'lembretes',
      extra: { tipo: 'reuniao', url: '/#/casal' },
      schedule: {
        on: {
          weekday: config.reuniaoDiaSemana,
          hour: config.reuniaoHora,
          minute: config.reuniaoMinuto,
        },
        repeats: true,
        allowWhileIdle: false,
      },
    })
  }

  if (config.pontoAtivo) {
    agendar.push({
      id: ID_LEMBRETE_PONTO,
      title: 'Lembrete de ponto',
      body: 'Conferiu se marcou sua entrada e saída de hoje em Meu Trabalho?',
      channelId: 'lembretes',
      extra: { tipo: 'ponto', url: '/#/meu-trabalho' },
      schedule: {
        on: {
          hour: config.pontoHora,
          minute: config.pontoMinuto,
        },
        repeats: true,
        allowWhileIdle: false,
      },
    })
  }

  if (agendar.length > 0) {
    await LocalNotifications.schedule({ notifications: agendar })
  }
}
