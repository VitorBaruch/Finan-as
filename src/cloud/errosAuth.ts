/**
 * Tradução honesta dos erros do Supabase Auth para pt-BR.
 *
 * Regras:
 * - Anti-enumeração: nunca confirmamos se um e-mail tem conta ou não.
 *   Cadastro com e-mail já usado e recuperação de senha respondem de forma
 *   genérica ("se este e-mail..."), e login errado não diz qual campo errou.
 * - Limite de envio: dizemos que é espera, não erro da pessoa, e quanto
 *   esperar quando o servidor informa os segundos.
 * - Senha fraca: explicamos a regra inteira (a mesma configurada no
 *   Supabase Auth: mín. 12, minúscula + maiúscula + número + símbolo).
 * - Erro desconhecido vira mensagem genérica em pt-BR; o texto cru em
 *   inglês do servidor não vaza para a tela.
 */

export type AcaoErroAuth = 'reenviar-confirmacao' | 'entrar' | 'recuperar-senha' | 'aguardar'

export interface ErroAuthTraduzido {
  mensagem: string
  acao?: AcaoErroAuth
  /** Segundos de espera informados pelo servidor (rate limit), se houver. */
  aguardarSegundos?: number
}

export class ErroAuth extends Error {
  readonly acao?: AcaoErroAuth
  readonly aguardarSegundos?: number
  constructor(traduzido: ErroAuthTraduzido) {
    super(traduzido.mensagem)
    this.name = 'ErroAuth'
    this.acao = traduzido.acao
    this.aguardarSegundos = traduzido.aguardarSegundos
  }
}

export const REGRA_SENHA =
  'A senha precisa ter pelo menos 12 caracteres, com letra minúscula, letra maiúscula, número e símbolo (ex.: ! @ # $ %).'

/** Validação local da senha (mesma regra do servidor). Retorna o problema ou null. */
export function problemaComSenha(senha: string): string | null {
  const faltas: string[] = []
  if (senha.length < 12) faltas.push('pelo menos 12 caracteres')
  if (!/[a-z]/.test(senha)) faltas.push('uma letra minúscula')
  if (!/[A-Z]/.test(senha)) faltas.push('uma letra maiúscula')
  if (!/[0-9]/.test(senha)) faltas.push('um número')
  if (!/[^A-Za-z0-9]/.test(senha)) faltas.push('um símbolo (ex.: ! @ # $ %)')
  if (faltas.length === 0) return null
  return `Senha fraca: falta ${faltas.join(', ')}. ${REGRA_SENHA}`
}

interface ErroSupabaseLike {
  message?: string
  code?: string
  status?: number
}

export function traduzirErroAuth(erro: ErroSupabaseLike | string): ErroAuthTraduzido {
  const bruto = typeof erro === 'string' ? erro : (erro.message ?? '')
  const codigo = typeof erro === 'string' ? '' : (erro.code ?? '')
  const status = typeof erro === 'string' ? undefined : erro.status
  const texto = `${codigo} ${bruto}`.toLowerCase()

  // Espera entre pedidos do mesmo e-mail: o servidor diz os segundos.
  const espera = bruto.match(/only request this after (\d+) seconds?/i)
  if (espera) {
    const segundos = Number(espera[1])
    return {
      mensagem: `Você acabou de pedir um e-mail. Aguarde ${segundos} segundo${segundos === 1 ? '' : 's'} antes de pedir outro — o link anterior continua valendo, confira a caixa de entrada e o spam.`,
      acao: 'aguardar',
      aguardarSegundos: segundos,
    }
  }

  // Limite de envio do projeto (hoje baixo: serviço de e-mail padrão do
  // Supabase). Não é culpa da pessoa; é esperar e tentar de novo.
  if (
    codigo === 'over_email_send_rate_limit' ||
    codigo === 'over_request_rate_limit' ||
    /email rate limit|rate limit exceeded|too many requests/.test(texto) ||
    status === 429
  ) {
    return {
      mensagem:
        'Muitos e-mails foram pedidos em pouco tempo e o envio entrou em pausa. Aguarde alguns minutos e tente de novo uma única vez — pedir várias vezes seguidas só prolonga a espera. Se um link já chegou, ele continua valendo.',
      acao: 'aguardar',
    }
  }

  if (codigo === 'email_not_confirmed' || /email not confirmed/.test(texto)) {
    return {
      mensagem:
        'Seu e-mail ainda não foi confirmado. Abra o link de confirmação que enviamos (confira também o spam) ou peça um novo abaixo.',
      acao: 'reenviar-confirmacao',
    }
  }

  // Conta já existe: resposta genérica, sem confirmar que o e-mail tem conta.
  if (
    codigo === 'user_already_exists' ||
    codigo === 'email_exists' ||
    /user already registered|already been registered|email address is already/.test(texto)
  ) {
    return {
      mensagem:
        'Não foi possível criar uma conta nova com este e-mail. Se você já tem conta, use "Entrar" ou "Esqueci minha senha". Se acabou de se cadastrar, confira o link de confirmação no e-mail (e no spam).',
      acao: 'entrar',
    }
  }

  if (
    codigo === 'weak_password' ||
    /password should be at least|password is too weak|should contain at least one character of each|password.*too short/.test(texto)
  ) {
    return { mensagem: `Senha fraca. ${REGRA_SENHA}` }
  }

  if (codigo === 'same_password' || /new password should be different/.test(texto)) {
    return { mensagem: 'A nova senha precisa ser diferente da senha atual.' }
  }

  // Anti-enumeração também no login: não dizemos se foi e-mail ou senha.
  if (codigo === 'invalid_credentials' || /invalid login credentials/.test(texto)) {
    return {
      mensagem: 'E-mail ou senha incorretos. Confira os dois e tente de novo; se esqueceu a senha, use "Esqueci minha senha".',
      acao: 'recuperar-senha',
    }
  }

  if (/unable to validate email address|invalid email|email address.*invalid/.test(texto)) {
    return { mensagem: 'Este e-mail não parece válido. Confira se digitou certo (ex.: nome@provedor.com).' }
  }

  // Serviço de e-mail padrão do Supabase só entrega para a equipe do projeto.
  if (/email address not authorized/.test(texto)) {
    return {
      mensagem:
        'O envio de e-mails do app ainda está em modo de teste e não consegue entregar para este endereço. Avise quem cuida do app para ativar o envio próprio (SMTP) — sem isso, cadastro e recuperação por e-mail ficam limitados.',
    }
  }

  if (/signups? (are|is) disabled|signup.*disabled/.test(texto)) {
    return { mensagem: 'Novos cadastros estão pausados no momento. Se você já tem conta, use "Entrar".', acao: 'entrar' }
  }

  if (codigo === 'otp_expired' || /token has expired|link is invalid|invalid.*expired/.test(texto)) {
    return {
      mensagem: 'Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha" (ou reenvie a confirmação) e use o link mais recente.',
      acao: 'recuperar-senha',
    }
  }

  if (/failed to fetch|network|load failed/.test(texto)) {
    return { mensagem: 'Sem conexão com o servidor agora. Confira sua internet e tente de novo.' }
  }

  return { mensagem: 'Algo deu errado e não foi possível completar agora. Tente de novo em instantes.' }
}
