import { describe, expect, it } from 'vitest'
import { ehErroColisao, novoIdSeguro, processarIsolado } from './remap'

describe('ehErroColisao', () => {
  it('reconhece o erro de RLS do print (upsert em linha de outro dono)', () => {
    expect(
      ehErroColisao({
        code: '42501',
        message: 'new row violates row-level security policy (USING expression) for table "regras_categorizacao"',
      }),
    ).toBe(true)
    expect(ehErroColisao({ message: 'new row violates row-level security policy' })).toBe(true)
  })

  it('reconhece unique violation e 409', () => {
    expect(ehErroColisao({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe(true)
    expect(ehErroColisao({ code: '409', message: 'Conflict' })).toBe(true)
  })

  it('não confunde outros erros com colisão', () => {
    expect(ehErroColisao({ code: '23503', message: 'insert violates foreign key constraint' })).toBe(false)
    expect(ehErroColisao({ message: 'Failed to fetch' })).toBe(false)
    expect(ehErroColisao(null)).toBe(false)
    expect(ehErroColisao(undefined)).toBe(false)
  })
})

describe('novoIdSeguro', () => {
  it('gera id alto, acima dos ids seed baixos', () => {
    const agora = 1_767_000_000_000
    expect(novoIdSeguro([1, 2, 3, 88], agora)).toBe(agora)
  })

  it('pula ids já ocupados e fica acima do maior existente', () => {
    const agora = 1_767_000_000_000
    expect(novoIdSeguro([agora, agora + 1], agora)).toBe(agora + 2)
    expect(novoIdSeguro([agora + 100], agora)).toBe(agora + 101)
  })

  it('remaps seguidos não colidem entre si', () => {
    const agora = 1_767_000_000_000
    const ids = new Set([1, 2, 3])
    for (let i = 0; i < 20; i++) {
      const novo = novoIdSeguro(ids, agora)
      expect(ids.has(novo)).toBe(false)
      ids.add(novo)
    }
  })
})

describe('processarIsolado', () => {
  it('erro de uma tabela não bloqueia as demais', async () => {
    const feitas: string[] = []
    const { sucessos, falhas } = await processarIsolado(
      ['categorias', 'regras_categorizacao', 'lancamentos'],
      async (tabela) => {
        if (tabela === 'regras_categorizacao') throw new Error('regras_categorizacao: RLS')
        feitas.push(tabela)
      },
    )
    expect(feitas).toEqual(['categorias', 'lancamentos'])
    expect(sucessos).toEqual(['categorias', 'lancamentos'])
    expect(falhas).toEqual([{ item: 'regras_categorizacao', erro: 'regras_categorizacao: RLS' }])
  })

  it('sem erros, nenhuma falha registrada (status final pode ser sincronizado)', async () => {
    const { sucessos, falhas } = await processarIsolado([1, 2], async () => {})
    expect(sucessos).toEqual([1, 2])
    expect(falhas).toEqual([])
  })
})
