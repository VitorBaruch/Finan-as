import { describe, expect, it } from 'vitest'
import { backupExternoDevido, proximoBackupDevido } from './backupAgendado'

const agora = new Date('2026-12-29T12:00:00Z')

describe('backup externo agendado local', () => {
  it('desligado nunca vence', () => {
    expect(backupExternoDevido({ frequencia: 'desligado', ultimoEm: null }, agora)).toBe(false)
    expect(proximoBackupDevido({ frequencia: 'desligado', ultimoEm: '2026-01-01T00:00:00Z' })).toBeNull()
  })

  it('ligado e nunca fez = vencido já', () => {
    expect(backupExternoDevido({ frequencia: 'semanal', ultimoEm: null }, agora)).toBe(true)
  })

  it('semanal vence depois de 7 dias, mensal depois de 30', () => {
    const ultimo = '2026-12-20T12:00:00Z'
    expect(backupExternoDevido({ frequencia: 'semanal', ultimoEm: ultimo }, agora)).toBe(true)
    expect(backupExternoDevido({ frequencia: 'mensal', ultimoEm: ultimo }, agora)).toBe(false)
    expect(proximoBackupDevido({ frequencia: 'mensal', ultimoEm: ultimo })?.toISOString())
      .toBe('2027-01-19T12:00:00.000Z')
  })

  it('data inválida não quebra: trata como vencido', () => {
    expect(backupExternoDevido({ frequencia: 'semanal', ultimoEm: 'lixo' }, agora)).toBe(true)
  })
})
