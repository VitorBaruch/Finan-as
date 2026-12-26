import { describe, expect, it } from 'vitest'
import { formatarTamanho } from './backupAutomatico'

describe('formatarTamanho', () => {
  it('bytes, KB e MB legíveis em pt-BR', () => {
    expect(formatarTamanho(512)).toBe('512 B')
    expect(formatarTamanho(2048)).toBe('2,0 KB')
    expect(formatarTamanho(340 * 1024)).toBe('340 KB')
    expect(formatarTamanho(1.2 * 1024 * 1024)).toBe('1,2 MB')
    expect(formatarTamanho(25 * 1024 * 1024)).toBe('25 MB')
  })

  it('sem tamanho conhecido mostra travessão', () => {
    expect(formatarTamanho(null)).toBe('—')
    expect(formatarTamanho(undefined)).toBe('—')
    expect(formatarTamanho(-1)).toBe('—')
  })
})
