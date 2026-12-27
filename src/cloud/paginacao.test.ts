import { describe, expect, it } from 'vitest'
import { baixarPaginado } from './paginacao'
describe('baixarPaginado', () => {
  it('busca todas as páginas além de 1000', async () => {
    const total = Array.from({ length: 2500 }, (_, i) => i)
    const r = await baixarPaginado(async (de, ate) => ({ data: total.slice(de, ate + 1), error: null }))
    expect(r).toHaveLength(2500)
  })
  it('propaga erro', async () => {
    await expect(baixarPaginado(async () => ({ data: null, error: { message: 'x' } }))).rejects.toThrow('x')
  })
})
