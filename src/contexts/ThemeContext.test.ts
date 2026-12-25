import { describe, expect, it } from 'vitest'
import { resolverAparencia, resolverTema } from './ThemeContext'

describe('aparência', () => {
  it('padrão é o Colorido do protótipo', () => {
    expect(resolverAparencia(null)).toBe('colorido')
    expect(resolverAparencia('colorido')).toBe('colorido')
    expect(resolverAparencia('qualquer-coisa')).toBe('colorido')
  })
  it('Essencial só quando escolhido e lembrado', () => {
    expect(resolverAparencia('essencial')).toBe('essencial')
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
