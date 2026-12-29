/**
 * Captcha do login/cadastro/recuperação — pronto, mas DESLIGADO.
 *
 * Sem `VITE_CAPTCHA_SITE_KEY` (padrão hoje) nada muda: nenhum script
 * de terceiro é pedido, nenhum widget aparece e o Supabase Auth
 * recebe as chamadas como sempre. Para ligar um dia, na ordem
 * (detalhe em docs/escala-seguranca-prontidao.md):
 * 1. Criar a conta grátis no provedor (Turnstile ou hCaptcha) e o
 *    widget para o domínio do app — a chave do site é pública, o
 *    segredo fica só no painel do Supabase, nunca neste código.
 * 2. Definir VITE_CAPTCHA_PROVEDOR + VITE_CAPTCHA_SITE_KEY no build
 *    e publicar (o widget passa a aparecer e mandar o token).
 * 3. Só então ativar o captcha no Supabase Auth com o segredo.
 * Inverter 2 e 3 tranca o login de todo mundo: o servidor passa a
 * exigir um token que a tela ainda não manda.
 *
 * O token vai em `options.captchaToken` das chamadas do supabase-js
 * (entrar, cadastrar, recuperar senha, reenviar confirmação e as
 * reautenticações de trocar senha/excluir conta). Token é de uso
 * único: depois de cada tentativa o widget reinicia.
 */

export type ProvedorCaptcha = 'turnstile' | 'hcaptcha'

export interface ConfigCaptcha {
  provedor: ProvedorCaptcha
  /** Chave pública do site (não é segredo). */
  siteKey: string
}

export const URL_SCRIPT_CAPTCHA: Record<ProvedorCaptcha, string> = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js?render=explicit',
}

/** Lê a configuração do ambiente; sem chave válida = desligado (null). */
export function lerConfigCaptcha(env: {
  VITE_CAPTCHA_PROVEDOR?: string
  VITE_CAPTCHA_SITE_KEY?: string
}): ConfigCaptcha | null {
  const siteKey = env.VITE_CAPTCHA_SITE_KEY?.trim()
  if (!siteKey) return null
  const provedor = env.VITE_CAPTCHA_PROVEDOR?.trim().toLowerCase()
  if (provedor !== 'turnstile' && provedor !== 'hcaptcha') return null
  return { provedor, siteKey }
}

/** Configuração deste build (null = captcha desligado, o padrão). */
export const captchaConfigurado: ConfigCaptcha | null = lerConfigCaptcha({
  VITE_CAPTCHA_PROVEDOR: import.meta.env.VITE_CAPTCHA_PROVEDOR as string | undefined,
  VITE_CAPTCHA_SITE_KEY: import.meta.env.VITE_CAPTCHA_SITE_KEY as string | undefined,
})

/** O pai usa para barrar o envio sem token quando o captcha está ligado. */
export function captchaExigeToken(token: string | null): boolean {
  return captchaConfigurado !== null && !token
}

export const MENSAGEM_CAPTCHA = 'Complete a verificação anti-robô acima para continuar.'
