import { Capacitor } from '@capacitor/core'
import { supabase } from '../cloud/supabaseClient'
import {
  ativarPushNativo,
  desativarPushNativo,
  verificarEstadoPushNativo,
} from '../nativo/pushNativo'

/**
 * Avisos de vencimento com o app fechado (Web Push).
 *
 * Como funciona, sem nome técnico na tela:
 * 1. A pessoa toca em "Ativar avisos neste aparelho" e aceita a
 *    permissão do navegador.
 * 2. O navegador cria uma assinatura daquele aparelho; guardamos o
 *    endereço dela e as chaves públicas na conta (tabela
 *    push_subscriptions, RLS dono-apenas).
 * 3. Toda manhã o servidor (Edge Function avisos-vencimento) manda
 *    um aviso criptografado para cada aparelho ativado; o service
 *    worker mostra a notificação mesmo com o app fechado.
 *
 * Exige login: sem conta não há onde guardar o aparelho nem de onde
 * ler os vencimentos no servidor. Sem login, valem só os avisos
 * locais de notificacoes.ts (app aberto).
 *
 * iPhone/iPad: só funciona com o app na tela inicial (iOS 16.4+).
 * Na aba do Safari não existe PushManager — o estado vira
 * 'precisa-tela-inicial' com a instrução honesta.
 */

export type EstadoAvisos =
  | 'verificando'
  | 'nao-ativado'
  | 'ativando'
  | 'ativo'
  | 'bloqueado'
  | 'precisa-tela-inicial'
  | 'precisa-login'
  | 'sem-suporte'
  | 'indisponivel'

/** Chave pública VAPID do build. É pública por desenho; a privada vive só no servidor. */
export const CHAVE_PUBLICA_AVISOS =
  (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? ''

export interface AmbienteAvisos {
  userAgent: string
  /** App aberto pelo ícone da tela inicial (standalone). */
  instalado: boolean
  temNotificacao: boolean
  temServiceWorker: boolean
  temPushManager: boolean
}

export type SuporteAvisos = 'ok' | 'precisa-tela-inicial' | 'sem-suporte'

export function ehIOS(userAgent: string): boolean {
  return /iPhone|iPad|iPod/.test(userAgent)
}

/** Função pura: este aparelho/navegador consegue receber aviso com app fechado? */
export function suporteAvisos(ambiente: AmbienteAvisos): SuporteAvisos {
  if (ehIOS(ambiente.userAgent) && !ambiente.instalado) return 'precisa-tela-inicial'
  if (!ambiente.temNotificacao || !ambiente.temServiceWorker || !ambiente.temPushManager) {
    // iOS antigo ou Safari sem instalar cai aqui também; a instrução da
    // tela inicial é a mais útil quando é iPhone/iPad.
    return ehIOS(ambiente.userAgent) ? 'precisa-tela-inicial' : 'sem-suporte'
  }
  return 'ok'
}

export interface FatosAvisos {
  suporte: SuporteAvisos
  permissao: 'granted' | 'denied' | 'default' | 'unsupported'
  temAssinaturaNesteAparelho: boolean
  logado: boolean
  configurado: boolean
}

/** Função pura: dos fatos do aparelho para o estado que a tela mostra. */
export function resolverEstadoAvisos(fatos: FatosAvisos): EstadoAvisos {
  if (fatos.suporte === 'precisa-tela-inicial') return 'precisa-tela-inicial'
  if (fatos.suporte === 'sem-suporte') return 'sem-suporte'
  if (!fatos.configurado) return 'indisponivel'
  if (fatos.permissao === 'denied') return 'bloqueado'
  if (fatos.temAssinaturaNesteAparelho && fatos.permissao === 'granted') return 'ativo'
  if (!fatos.logado) return 'precisa-login'
  return 'nao-ativado'
}

/** Nome amigável do aparelho para a pessoa reconhecer na conta. */
export function nomeAparelho(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return 'iPhone'
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/Android/.test(userAgent)) return 'Celular Android'
  if (/Windows/.test(userAgent)) return 'Computador Windows'
  if (/Macintosh|Mac OS/.test(userAgent)) return 'Mac'
  if (/Linux/.test(userAgent)) return 'Computador Linux'
  return 'Este aparelho'
}

/** base64url (chave VAPID) → bytes, formato que o navegador pede. */
export function base64UrlParaBytes(texto: string): Uint8Array {
  const normalizado = texto.replace(/-/g, '+').replace(/_/g, '/')
  const comPadding = normalizado + '='.repeat((4 - (normalizado.length % 4)) % 4)
  const binario = atob(comPadding)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

/** Chave pública VAPID válida = ponto P-256 sem compressão (65 bytes, começa 0x04). */
export function chavePublicaValida(chave: string): boolean {
  try {
    const bytes = base64UrlParaBytes(chave)
    return bytes.length === 65 && bytes[0] === 0x04
  } catch {
    return false
  }
}

function ambienteAtual(): AmbienteAvisos {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  const standalone =
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(display-mode: standalone)').matches) ||
    (nav as Navigator & { standalone?: boolean } | undefined)?.standalone === true
  return {
    userAgent: nav?.userAgent ?? '',
    instalado: Boolean(standalone),
    temNotificacao: typeof window !== 'undefined' && 'Notification' in window,
    temServiceWorker: Boolean(nav && 'serviceWorker' in nav),
    temPushManager: typeof window !== 'undefined' && 'PushManager' in window,
  }
}

async function registroServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registro = await navigator.serviceWorker.getRegistration()
  if (registro) return registro
  // Produção registra no carregamento (registrarSw.ts); se ainda não
  // registrou, espera o ready com prazo para não travar a tela.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, rejeitar) =>
      window.setTimeout(() => rejeitar(new Error('service worker não pronto')), 5000),
    ),
  ])
}

async function assinaturaAtual(): Promise<PushSubscription | null> {
  try {
    const registro = await registroServiceWorker()
    return await registro.pushManager.getSubscription()
  } catch {
    return null
  }
}

/** Estado atual para a tela. Não pede permissão nem cria assinatura. */
export async function verificarEstadoAvisos(logado: boolean): Promise<EstadoAvisos> {
  if (Capacitor.isNativePlatform()) {
    return verificarEstadoPushNativo(logado)
  }
  const suporte = suporteAvisos(ambienteAtual())
  const configurado = Boolean(supabase) && chavePublicaValida(CHAVE_PUBLICA_AVISOS)
  if (suporte !== 'ok' || !configurado) {
    return resolverEstadoAvisos({
      suporte,
      permissao: 'default',
      temAssinaturaNesteAparelho: false,
      logado,
      configurado,
    })
  }
  const assinatura = await assinaturaAtual()
  return resolverEstadoAvisos({
    suporte,
    permissao: Notification.permission,
    temAssinaturaNesteAparelho: assinatura !== null,
    logado,
    configurado,
  })
}

export interface LinhaAparelho {
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  aparelho: string
  atualizada_em: string
}

/** Monta a linha da tabela a partir da assinatura do navegador. Pura. */
export function linhaDoAparelho(
  usuarioId: string,
  assinatura: { endpoint?: string; keys?: { p256dh?: string; auth?: string } },
  userAgent: string,
  agora: Date = new Date(),
): LinhaAparelho {
  const p256dh = assinatura.keys?.p256dh
  const auth = assinatura.keys?.auth
  if (!assinatura.endpoint || !p256dh || !auth) {
    throw new Error('O navegador não entregou os dados deste aparelho.')
  }
  return {
    user_id: usuarioId,
    endpoint: assinatura.endpoint,
    p256dh,
    auth,
    aparelho: nomeAparelho(userAgent),
    atualizada_em: agora.toISOString(),
  }
}

/**
 * Ativa os avisos neste aparelho. SÓ a partir de gesto do usuário
 * (o pedido de permissão exige). Lança Error com mensagem pronta
 * para a tela quando algo impede.
 */
export async function ativarAvisosNesteAparelho(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await ativarPushNativo()
    return
  }
  const suporte = suporteAvisos(ambienteAtual())
  if (suporte === 'precisa-tela-inicial') {
    throw new Error(
      'No iPhone/iPad, primeiro adicione o app à tela inicial (Compartilhar → Adicionar à Tela de Início), abra por lá e tente de novo.',
    )
  }
  if (suporte === 'sem-suporte') {
    throw new Error('Este navegador não consegue receber avisos com o app fechado.')
  }
  if (!supabase || !chavePublicaValida(CHAVE_PUBLICA_AVISOS)) {
    throw new Error('Avisos ainda não configurados neste app. Tente numa versão mais nova.')
  }
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) {
    throw new Error('Entre na sua conta primeiro: é nela que este aparelho fica guardado.')
  }

  const permissao = await Notification.requestPermission()
  if (permissao !== 'granted') {
    throw new Error(
      'Permissão negada. Sem ela o aparelho não mostra avisos; dá para liberar nas configurações do navegador.',
    )
  }

  const registro = await registroServiceWorker()
  let assinatura = await registro.pushManager.getSubscription()
  const jaExistia = assinatura !== null
  if (!assinatura) {
    assinatura = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlParaBytes(CHAVE_PUBLICA_AVISOS) as BufferSource,
    })
  }

  const linha = linhaDoAparelho(usuario.id, assinatura.toJSON(), navigator.userAgent)
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(linha, { onConflict: 'endpoint' })
  if (error) {
    // Não deixa assinatura órfã fingindo que está ativo: desfaz a que
    // acabamos de criar (a que já existia pode ser de uso anterior).
    if (!jaExistia) await assinatura.unsubscribe().catch(() => false)
    throw new Error(
      'Não consegui guardar este aparelho na sua conta. Confira a internet e tente de novo.',
    )
  }
}

/** Desativa neste aparelho: apaga da conta e cancela a assinatura local. */
export async function desativarAvisosNesteAparelho(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await desativarPushNativo()
    return
  }
  const assinatura = await assinaturaAtual()
  if (!assinatura) return
  if (supabase) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', assinatura.endpoint)
    if (error) {
      throw new Error('Não consegui desativar agora. Confira a internet e tente de novo.')
    }
  }
  await assinatura.unsubscribe()
}
