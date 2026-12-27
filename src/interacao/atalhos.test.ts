import { describe, expect, it } from 'vitest'
import { classificarTecla, filtrarItens } from './atalhos'

const base = { emCampo: false, sequenciaG: false }

describe('atalhos de teclado', () => {
  it('Ctrl/Cmd+K abre a busca mesmo digitando; Esc fecha', () => {
    expect(classificarTecla({ ...base, key: 'k', ctrlKey: true, emCampo: true })).toEqual({ tipo: 'busca' })
    expect(classificarTecla({ ...base, key: 'K', metaKey: true })).toEqual({ tipo: 'busca' })
    expect(classificarTecla({ ...base, key: 'Escape', emCampo: true })).toEqual({ tipo: 'fechar' })
  })

  it('não dispara atalho digitando em campo', () => {
    expect(classificarTecla({ ...base, key: 'n', emCampo: true })).toBeNull()
    expect(classificarTecla({ ...base, key: 't', emCampo: true })).toBeNull()
    expect(classificarTecla({ ...base, key: '?', emCampo: true })).toBeNull()
  })

  it('ações principais', () => {
    expect(classificarTecla({ ...base, key: 'n' })).toEqual({ tipo: 'novo-lancamento' })
    expect(classificarTecla({ ...base, key: '+' })).toEqual({ tipo: 'novo-lancamento' })
    expect(classificarTecla({ ...base, key: 'r' })).toEqual({ tipo: 'nova-receita' })
    expect(classificarTecla({ ...base, key: 'm' })).toEqual({ tipo: 'menu' })
    expect(classificarTecla({ ...base, key: 'b', ctrlKey: true })).toEqual({ tipo: 'menu' })
    expect(classificarTecla({ ...base, key: 't' })).toEqual({ tipo: 'tema' })
    expect(classificarTecla({ ...base, key: 'T', shiftKey: true })).toEqual({ tipo: 'aparencia' })
    expect(classificarTecla({ ...base, key: '?' })).toEqual({ tipo: 'ajuda' })
  })

  it('sequência G + letra navega; letra fora da sequência não faz nada', () => {
    expect(classificarTecla({ ...base, key: 'g' })).toEqual({ tipo: 'aguardar-sequencia' })
    expect(classificarTecla({ ...base, key: 'h', sequenciaG: true })).toEqual({ tipo: 'navegar', rota: '/' })
    expect(classificarTecla({ ...base, key: 'v', sequenciaG: true })).toEqual({ tipo: 'navegar', rota: '/vencimentos' })
    expect(classificarTecla({ ...base, key: 'i', sequenciaG: true })).toEqual({ tipo: 'navegar', rota: '/investimentos' })
    expect(classificarTecla({ ...base, key: 'z', sequenciaG: true })).toBeNull()
  })

  it('não rouba combinações do navegador', () => {
    expect(classificarTecla({ ...base, key: 'n', ctrlKey: true })).toBeNull()
    expect(classificarTecla({ ...base, key: 't', altKey: true })).toBeNull()
  })

  it('busca da palette ignora acento e caixa', () => {
    const itens = [
      { label: 'Orçamento', grupo: 'Principal' },
      { label: 'DRE', grupo: 'Relatórios' },
      { label: 'Fluxo de Caixa', grupo: 'Relatórios' },
    ]
    expect(filtrarItens(itens, 'orcamento').map((i) => i.label)).toEqual(['Orçamento'])
    expect(filtrarItens(itens, 'relatorios').length).toBe(2)
    expect(filtrarItens(itens, '')).toEqual(itens)
  })
})
