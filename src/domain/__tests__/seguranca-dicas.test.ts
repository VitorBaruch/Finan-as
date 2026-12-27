import { describe, expect, it } from 'vitest'
import {
  PREFERENCIAS_SEGURANCA_PADRAO,
  checklistProtecao,
  dicaParaMostrar,
  dispensarDica,
  emailSegurancaDevido,
  type PreferenciasSeguranca,
} from '../segurancaDicas'

const base: PreferenciasSeguranca = { ...PREFERENCIAS_SEGURANCA_PADRAO }

describe('dicas de segurança — rotação e dispensa', () => {
  it('primeira vez mostra a primeira dica; entendi espaça ~30 dias', () => {
    const dica = dicaParaMostrar(base, '2026-12-26')
    expect(dica?.id).toBe('senha-unica')
    const depois = dispensarDica(base, dica!.id, 'entendi', '2026-12-26')
    expect(dicaParaMostrar(depois, '2026-12-27')).toBeNull()
    expect(dicaParaMostrar(depois, '2027-01-24')).toBeNull()
    expect(dicaParaMostrar(depois, '2027-01-25')?.id).toBe('celular-email')
  })

  it('não mostrar de novo tira da rotação para sempre', () => {
    let prefs = dispensarDica(base, 'senha-unica', 'nunca', '2026-12-26')
    expect(dicaParaMostrar(prefs, '2027-02-01')?.id).toBe('celular-email')
    prefs = dispensarDica(prefs, 'celular-email', 'nunca', '2027-02-01')
    prefs = dispensarDica(prefs, 'golpe-link', 'nunca', '2027-03-05')
    expect(dicaParaMostrar(prefs, '2027-04-10')?.id).toBe('vazamento-empresas')
    prefs = dispensarDica(prefs, 'vazamento-empresas', 'nunca', '2027-04-10')
    prefs = dispensarDica(prefs, 'authenticator', 'nunca', '2027-05-11')
    expect(dicaParaMostrar(prefs, '2028-01-01')).toBeNull()
  })

  it('entendi volta no próximo ciclo da rotação', () => {
    let prefs = base
    const ordem: string[] = []
    let hoje = '2026-12-26'
    for (let i = 0; i < 6; i++) {
      const dica = dicaParaMostrar(prefs, hoje)
      ordem.push(dica!.id)
      prefs = dispensarDica(prefs, dica!.id, 'entendi', hoje)
      const data = new Date(`${hoje}T12:00:00Z`)
      data.setUTCDate(data.getUTCDate() + 31)
      hoje = data.toISOString().slice(0, 10)
    }
    expect(ordem).toEqual([
      'senha-unica',
      'celular-email',
      'golpe-link',
      'vazamento-empresas',
      'authenticator',
      'senha-unica',
    ])
  })

  it('e-mail mensal: só com SMTP ativo, opção ligada e um por mês', () => {
    expect(emailSegurancaDevido(base, '2026-12-26', false)).toBe(false)
    expect(emailSegurancaDevido(base, '2026-12-26', true)).toBe(true)
    expect(emailSegurancaDevido({ ...base, emailMensal: false }, '2026-12-26', true)).toBe(false)
    const enviado = { ...base, ultimoEmailEm: '2026-12-26' }
    expect(emailSegurancaDevido(enviado, '2027-01-10', true)).toBe(false)
    expect(emailSegurancaDevido(enviado, '2027-01-25', true)).toBe(true)
  })

  it('checklist não inventa estado: desconhecido é null, manual é da pessoa', () => {
    const itens = checklistProtecao(
      base,
      { pushAtivo: null, bancoConectado: false },
      '2026-12-26',
    )
    const porId = Object.fromEntries(itens.map((i) => [i.id, i]))
    expect(porId['senha'].feito).toBeNull()
    expect(porId['push'].feito).toBeNull()
    expect(porId['backup'].feito).toBe(false)
    expect(porId['banco-leitura'].feito).toBeNull()
    expect(porId['bloqueio-tela'].feito).toBeNull()
    expect(porId['bloqueio-tela'].manual).toBe(true)
    expect(porId['mfa'].feito).toBeNull()

    const feitos = checklistProtecao(
      { ...base, checklistManual: { 'bloqueio-tela': true } },
      {
        senhaTrocadaEm: '2026-12-26',
        pushAtivo: true,
        backupBaixadoEm: '2026-12-20',
        bancoConectado: true,
        mfaAtivo: true,
      },
      '2026-12-26',
    )
    expect(feitos.every((i) => i.feito === true || i.id === 'email-protegido')).toBe(true)
  })
})
