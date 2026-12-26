import { describe, expect, it } from 'vitest'
import {
  INTERVALO_CHECAGEM_MS,
  JANELA_RECARGA_MS,
  deveAvisarNovaVersao,
  podeChecarAtualizacao,
  podeRecarregarPorChunkAusente,
} from './atualizacao'

describe('deveAvisarNovaVersao', () => {
  it('avisa quando já havia SW controlando e o novo instalou', () => {
    expect(deveAvisarNovaVersao({ tinhaControlador: true, estadoNovo: 'installed' })).toBe(true)
  })

  it('não avisa na primeira instalação (sem controlador anterior)', () => {
    expect(deveAvisarNovaVersao({ tinhaControlador: false, estadoNovo: 'installed' })).toBe(false)
  })

  it('não avisa enquanto o novo ainda está instalando', () => {
    expect(deveAvisarNovaVersao({ tinhaControlador: true, estadoNovo: 'installing' })).toBe(false)
    expect(deveAvisarNovaVersao({ tinhaControlador: true, estadoNovo: null })).toBe(false)
  })
})

describe('podeChecarAtualizacao', () => {
  it('primeira checagem sempre pode', () => {
    expect(podeChecarAtualizacao(null, 1_000_000)).toBe(true)
  })

  it('segura checagens repetidas dentro do intervalo (voltar à aba toda hora)', () => {
    const agora = 1_000_000
    expect(podeChecarAtualizacao(agora - 1_000, agora)).toBe(false)
    expect(podeChecarAtualizacao(agora - INTERVALO_CHECAGEM_MS, agora)).toBe(true)
    expect(podeChecarAtualizacao(agora - INTERVALO_CHECAGEM_MS - 1, agora)).toBe(true)
  })
})

describe('podeRecarregarPorChunkAusente', () => {
  it('recarrega na primeira vez que um chunk some', () => {
    expect(podeRecarregarPorChunkAusente(null, 1_000_000)).toBe(true)
  })

  it('não entra em loop se recarregar não resolveu', () => {
    const agora = 1_000_000
    expect(podeRecarregarPorChunkAusente(agora - 5_000, agora)).toBe(false)
    expect(podeRecarregarPorChunkAusente(agora - JANELA_RECARGA_MS, agora)).toBe(true)
  })
})
