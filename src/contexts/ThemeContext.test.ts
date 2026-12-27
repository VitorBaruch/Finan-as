import { describe, expect, it } from 'vitest'
import { proximaAparencia, resolverAparencia, resolverTema } from './ThemeContext'

describe('aparência', () => {
  it('padrão é o Colorido do protótipo', () => {
    expect(resolverAparencia(null)).toBe('colorido')
    expect(resolverAparencia('colorido')).toBe('colorido')
    expect(resolverAparencia('qualquer-coisa')).toBe('colorido')
  })
  it('Essencial só quando escolhido e lembrado', () => {
    expect(resolverAparencia('essencial')).toBe('essencial')
  })
  it('Rock só quando escolhido e lembrado', () => {
    expect(resolverAparencia('rock')).toBe('rock')
  })
  it('Shift+T cicla Colorido, Essencial e Rock', () => {
    expect(proximaAparencia('colorido')).toBe('essencial')
    expect(proximaAparencia('essencial')).toBe('rock')
    expect(proximaAparencia('rock')).toBe('colorido')
  })
})

describe('modo claro/escuro nas duas aparências', () => {
  it('respeita escolha manual', () => {
    expect(resolverTema('light', true)).toBe('light')
    expect(resolverTema('dark', false)).toBe('dark')
  })
  it('auto segue o aparelho', () => {
    expect(resolverTema('system', true)).toBe('dark')
    expect(resolverTema('system', false)).toBe('light')
  })
})
