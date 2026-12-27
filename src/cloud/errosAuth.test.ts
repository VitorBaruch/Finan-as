import { describe, expect, it } from 'vitest'
import { problemaComSenha, traduzirErroAuth } from './errosAuth'

describe('problemaComSenha (regra: mín. 8, minúscula+maiúscula+número+símbolo)', () => {
  it('aceita senha dentro da regra', () => {
    expect(problemaComSenha('Familia2026!')).toBeNull()
  })

  it('aponta cada falta sem aceitar atalho', () => {
    expect(problemaComSenha('curta')).toContain('pelo menos 12 caracteres')
    expect(problemaComSenha('so-minuscula1!')).toContain('letra maiúscula')
    expect(problemaComSenha('SO-MAIUSCULA1!')).toContain('letra minúscula')
    expect(problemaComSenha('SemNumero!aqui')).toContain('um número')
    expect(problemaComSenha('SemSimbolo123')).toContain('um símbolo')
  })
})

describe('traduzirErroAuth', () => {
  it('login errado não revela se foi e-mail ou senha', () => {
    const r = traduzirErroAuth({ message: 'Invalid login credentials', code: 'invalid_credentials' })
    expect(r.mensagem).toContain('E-mail ou senha incorretos')
    expect(r.acao).toBe('recuperar-senha')
  })

  it('e-mail não confirmado oferece reenvio', () => {
    const r = traduzirErroAuth({ message: 'Email not confirmed', code: 'email_not_confirmed' })
    expect(r.mensagem).toContain('ainda não foi confirmado')
    expect(r.acao).toBe('reenviar-confirmacao')
  })

  it('conta já existe responde genérico (anti-enumeração)', () => {
    for (const erro of [
      { message: 'User already registered', code: 'user_already_exists' },
      { message: 'Email address is already registered', code: 'email_exists' },
    ]) {
      const r = traduzirErroAuth(erro)
      expect(r.mensagem).not.toMatch(/este e-mail já|já está cadastrad/i)
      expect(r.mensagem).toContain('Se você já tem conta')
      expect(r.acao).toBe('entrar')
    }
  })

  it('limite de envio explica a espera', () => {
    const r = traduzirErroAuth({ message: 'email rate limit exceeded', code: 'over_email_send_rate_limit', status: 429 })
    expect(r.mensagem).toContain('Aguarde alguns minutos')
    expect(r.acao).toBe('aguardar')
  })

  it('espera entre pedidos usa os segundos do servidor', () => {
    const r = traduzirErroAuth({
      message: 'For security purposes, you can only request this after 47 seconds.',
      code: 'over_email_send_rate_limit',
    })
    expect(r.aguardarSegundos).toBe(47)
    expect(r.mensagem).toContain('47 segundos')
  })

  it('senha fraca explica a regra inteira', () => {
    for (const erro of [
      { message: 'Password should be at least 8 characters.', code: 'weak_password' },
      { message: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789, !@#$%^&*()', code: 'weak_password' },
    ]) {
      const r = traduzirErroAuth(erro)
      expect(r.mensagem).toContain('12 caracteres')
      expect(r.mensagem).toContain('minúscula')
      expect(r.mensagem).toContain('maiúscula')
      expect(r.mensagem).toContain('número')
      expect(r.mensagem).toContain('símbolo')
    }
  })

  it('serviço de e-mail em modo de teste é dito com todas as letras', () => {
    const r = traduzirErroAuth({ message: 'Email address not authorized' })
    expect(r.mensagem).toContain('modo de teste')
    expect(r.mensagem).toContain('SMTP')
  })

  it('erro desconhecido não vaza inglês cru', () => {
    const r = traduzirErroAuth({ message: 'Unexpected failure: internal_error_xyz' })
    expect(r.mensagem).not.toContain('internal_error_xyz')
    expect(r.mensagem).toContain('Tente de novo')
  })
})
