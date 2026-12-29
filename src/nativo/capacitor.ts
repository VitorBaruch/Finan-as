import { Capacitor } from '@capacitor/core'
import { rotaDeDeepLink } from './deepLink'
import { iniciarListenersPushNativo } from './pushNativo'
import { iniciarCompartilhamentoNativo } from './compartilhamento'
import { hidratarSessaoSegura } from './sessaoSegura'

/**
 * Ponte com o app instalável (Capacitor). No navegador/PWA tudo aqui
 * é no-op: a mesma base de código serve os dois, sem quebrar a Vercel.
 *
 * Biometria: trava opcional de abertura. É proteção do aparelho
 * (quem pegou o celular desbloqueado), não substitui senha da conta
 * nem criptografa o banco local — dito assim na tela também.
 */

export const CHAVE_BIOMETRIA = 'financas-familiares:biometria-abertura'

export function ehNativo(): boolean {
  return Capacitor.isNativePlatform()
}

export function biometriaAtivada(): boolean {
  try {
    return localStorage.getItem(CHAVE_BIOMETRIA) === '1'
  } catch {
    return false
  }
}

export async function biometriaDisponivel(): Promise<boolean> {
  if (!ehNativo()) return false
  try {
    const { NativeBiometric } = await import('@capgo/capacitor-native-biometric')
    const r = await NativeBiometric.isAvailable({ useFallback: true })
    return r.isAvailable
  } catch {
    return false
  }
}

export async function confirmarBiometria(motivo: string): Promise<boolean> {
  if (!ehNativo()) return true
  try {
    const { NativeBiometric } = await import('@capgo/capacitor-native-biometric')
    await NativeBiometric.verifyIdentity({
      reason: motivo,
      title: 'Finanças da Família',
      subtitle: motivo,
      negativeButtonText: 'Cancelar',
      useFallback: true,
      maxAttempts: 3,
    })
    return true
  } catch {
    return false
  }
}

export async function definirBiometria(ativar: boolean): Promise<boolean> {
  if (!ehNativo()) return false
  if (ativar) {
    if (!(await biometriaDisponivel())) return false
    if (!(await confirmarBiometria('Confirmar para ativar a trava do app'))) return false
  } else if (biometriaAtivada() && (await biometriaDisponivel())) {
    // Desativar também confirma: aparelho desbloqueado esquecido não
    // basta para tirar a trava.
    if (!(await confirmarBiometria('Confirmar para desativar a trava do app'))) return false
  }
  try {
    if (ativar) localStorage.setItem(CHAVE_BIOMETRIA, '1')
    else localStorage.removeItem(CHAVE_BIOMETRIA)
    return true
  } catch {
    return false
  }
}

/**
 * Tela de trava em DOM puro, antes do React montar: se a biometria
 * estiver ativa e a pessoa cancelar, o app não abre os dados.
 * Botão de tentar de novo; sem saída lateral (desativar só dentro,
 * depois de confirmar, em Configurações → Segurança do aparelho).
 */
async function travarComBiometria(): Promise<void> {
  if (!biometriaAtivada()) return
  const disponivel = await biometriaDisponivel()
  if (disponivel && (await confirmarBiometria('Desbloquear o Finanças da Família'))) return

  await new Promise<void>((resolve) => {
    const fundo = document.createElement('div')
    fundo.setAttribute('role', 'dialog')
    fundo.setAttribute('aria-label', 'App travado por biometria')
    fundo.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#2a065e;color:#fff;font-family:system-ui,sans-serif;padding:24px;text-align:center'
    fundo.innerHTML =
      '<div style="font-size:22px;font-weight:700">Finanças da Família</div>' +
      (disponivel
        ? '<p style="opacity:.85;max-width:320px;margin:0">App travado. Confirme sua digital, rosto ou PIN do aparelho para abrir. Sem internet também: a trava nunca é contornada.</p>'
        : '<p style="opacity:.85;max-width:340px;margin:0">A trava estava ativada, mas este aparelho não tem mais digital, rosto ou PIN configurado. Configure de novo nas configurações do Android e toque em Desbloquear — ou, se foi você quem removeu, desative a trava abaixo e entre com sua conta.</p>')
    const botao = document.createElement('button')
    botao.textContent = 'Desbloquear'
    botao.style.cssText =
      'min-height:52px;padding:0 28px;border:0;border-radius:999px;background:#fff;color:#2a065e;font-size:16px;font-weight:700'
    botao.onclick = async () => {
      if (await confirmarBiometria('Desbloquear o Finanças da Família')) {
        fundo.remove()
        resolve()
      }
    }
    fundo.appendChild(botao)
    if (!disponivel) {
      // Remover a credencial do aparelho já exige desbloquear e mexer
      // nas configurações do Android; sem esta saída, a trava viraria
      // bloqueio permanente. A conta continua exigindo sessão válida
      // ou autorização offline dentro da validade.
      const desativar = document.createElement('button')
      desativar.textContent = 'Desativar a trava e continuar'
      desativar.style.cssText =
        'min-height:44px;padding:0 20px;border:1px solid #ffffff88;border-radius:999px;background:transparent;color:#fff;font-size:14px;font-weight:600'
      desativar.onclick = () => {
        try { localStorage.removeItem(CHAVE_BIOMETRIA) } catch { /* segue */ }
        fundo.remove()
        resolve()
      }
      fundo.appendChild(desativar)
    }
    document.body.appendChild(fundo)
  })
}

let iniciado = false

export async function iniciarNativo(): Promise<void> {
  if (!ehNativo() || iniciado) return
  iniciado = true
  try {
    const [{ App }, { SplashScreen }, { StatusBar, Style }] = await Promise.all([
      import('@capacitor/app'),
      import('@capacitor/splash-screen'),
      import('@capacitor/status-bar'),
    ])

    await StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
    await StatusBar.setBackgroundColor({ color: '#2a065e' }).catch(() => {})

    const abrirUrl = (url: string) => {
      const rota = rotaDeDeepLink(url)
      if (rota) window.location.hash = rota.slice(1)
    }
    const lancamento = await App.getLaunchUrl().catch(() => null)
    if (lancamento?.url) abrirUrl(lancamento.url)
    await App.addListener('appUrlOpen', (evento) => abrirUrl(evento.url))

    // Hidrata a sessão cifrada do Android Keystore antes do React montar.
    await hidratarSessaoSegura()

    // Listeners de clique em notificações FCM e lembretes locais.
    await iniciarListenersPushNativo()

    // Compartilhamento recebido (ACTION_SEND): cai na prévia.
    await iniciarCompartilhamentoNativo()

    // Botão voltar do Android: volta na navegação interna; na raiz,
    // minimiza em vez de fechar e perder o estado.
    await App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack || window.location.hash.length > 2) window.history.back()
      else void App.minimizeApp()
    })

    // Retrava com biometria ao voltar do segundo plano após 60s fora.
    let saiuEm = 0
    await App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        saiuEm = Date.now()
      } else if (saiuEm > 0 && Date.now() - saiuEm > 60_000) {
        saiuEm = 0
        void travarComBiometria()
      }
    })

    await travarComBiometria()
    await SplashScreen.hide().catch(() => {})
  } catch (erro) {
    console.warn('Ponte nativa não iniciou (app segue como web):', erro)
  }
}
