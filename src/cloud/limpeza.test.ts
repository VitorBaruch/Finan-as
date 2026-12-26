import { describe, expect, it } from 'vitest'
import {
  aplicarLimpezaLocal,
  deveAplicarLimpeza,
  linhaSobreviveALimpeza,
  ORDEM_EXCLUSAO_SERVIDOR,
  TABELAS_LIMPEZA,
  TABELAS_PRESERVADAS_NA_LIMPEZA,
  type TabelaLocalLimpeza,
} from './limpeza'
import type { TabelaNuvem } from './mapping'

const MARCA = '2026-12-26T14:00:00.000Z'

function tabelaFake(linhas: Record<string, unknown>[]): TabelaLocalLimpeza & { linhas: Record<string, unknown>[] } {
  const estado = { linhas: [...linhas] }
  return {
    get linhas() {
      return estado.linhas
    },
    async toArray() {
      return [...estado.linhas]
    },
    async bulkDelete(ids: number[]) {
      estado.linhas = estado.linhas.filter((l) => !ids.includes(Number(l.id)))
    },
  }
}

describe('começar do zero — escopo', () => {
  it('escopo é só dado financeiro: lançamentos, recorrentes, orçamentos, metas, patrimônio', () => {
    expect([...TABELAS_LIMPEZA].sort()).toEqual(
      ['itens_patrimoniais', 'lancamentos', 'metas', 'orcamentos', 'recorrentes'].sort(),
    )
    expect([...ORDEM_EXCLUSAO_SERVIDOR].sort()).toEqual([...TABELAS_LIMPEZA].sort())
  })

  it('regra do Vitor: regras de categorização e estrutura nunca entram no escopo', () => {
    for (const preservada of TABELAS_PRESERVADAS_NA_LIMPEZA) {
      expect(TABELAS_LIMPEZA).not.toContain(preservada)
    }
    expect(TABELAS_PRESERVADAS_NA_LIMPEZA).toContain('regras_categorizacao')
    expect(TABELAS_PRESERVADAS_NA_LIMPEZA).toContain('categorias')
    expect(TABELAS_PRESERVADAS_NA_LIMPEZA).toContain('contas')
  })
})

describe('começar do zero — marca', () => {
  it('sem marca no servidor, não aplica', () => {
    expect(deveAplicarLimpeza(null, null)).toBe(false)
    expect(deveAplicarLimpeza(undefined, MARCA)).toBe(false)
    expect(deveAplicarLimpeza('data-invalida', null)).toBe(false)
  })

  it('marca nova neste aparelho aplica; mesma marca de novo, não', () => {
    expect(deveAplicarLimpeza(MARCA, null)).toBe(true)
    expect(deveAplicarLimpeza(MARCA, MARCA)).toBe(false)
    expect(deveAplicarLimpeza(MARCA, '2026-12-26T15:00:00.000Z')).toBe(false)
    expect(deveAplicarLimpeza('2026-12-27T14:00:00.000Z', MARCA)).toBe(true)
  })

  it('linha criada depois da marca sobrevive; antiga ou sem carimbo sai', () => {
    expect(linhaSobreviveALimpeza({ id: 1, criadoEmLocal: '2026-12-26T14:00:01.000Z' }, MARCA)).toBe(true)
    expect(linhaSobreviveALimpeza({ id: 2, criadoEmLocal: '2026-12-20T10:00:00.000Z' }, MARCA)).toBe(false)
    expect(linhaSobreviveALimpeza({ id: 3 }, MARCA)).toBe(false)
  })
})

describe('começar do zero — limpeza local', () => {
  it('apaga só o financeiro antigo e preserva categorias, contas, regras e ajustes', async () => {
    const tabelas: Partial<Record<TabelaNuvem, ReturnType<typeof tabelaFake>>> = {
      lancamentos: tabelaFake([
        { id: 1, descricao: 'teste antigo' },
        { id: 2, descricao: 'novo pós-marca', criadoEmLocal: '2026-12-26T16:00:00.000Z' },
      ]),
      recorrentes: tabelaFake([{ id: 1 }]),
      orcamentos: tabelaFake([{ id: 1 }, { id: 2 }]),
      metas: tabelaFake([{ id: 1 }]),
      itens_patrimoniais: tabelaFake([{ id: 1 }]),
      // Estrutura que facilita a vida: tem que sobreviver intacta.
      categorias: tabelaFake([{ id: 1, nome: 'Mercado' }, { id: 2, nome: 'Salário' }]),
      contas: tabelaFake([{ id: 1, nome: 'Nubank' }]),
      regras_categorizacao: tabelaFake([
        { id: 1, palavraChave: 'mercado', categoriaId: 1 },
        { id: 2, palavraChave: 'uber', categoriaId: 1 },
      ]),
      ajustes_trabalho: tabelaFake([{ id: 1, salarioBase: 2260.33 }]),
    }

    const removidas = await aplicarLimpezaLocal(tabelas, MARCA)

    expect(removidas).toEqual({
      lancamentos: 1,
      recorrentes: 1,
      orcamentos: 2,
      metas: 1,
      itens_patrimoniais: 1,
    })
    // Lançamento criado depois da marca fica para subir no sync.
    expect(tabelas.lancamentos!.linhas.map((l) => l.id)).toEqual([2])
    expect(tabelas.recorrentes!.linhas).toEqual([])
    expect(tabelas.orcamentos!.linhas).toEqual([])
    expect(tabelas.metas!.linhas).toEqual([])
    expect(tabelas.itens_patrimoniais!.linhas).toEqual([])
    // Estrutura intacta, linha a linha.
    expect(tabelas.categorias!.linhas).toHaveLength(2)
    expect(tabelas.contas!.linhas).toHaveLength(1)
    expect(tabelas.regras_categorizacao!.linhas).toHaveLength(2)
    expect(tabelas.ajustes_trabalho!.linhas).toHaveLength(1)
  })

  it('tabela ausente no aparelho não quebra a limpeza', async () => {
    await expect(aplicarLimpezaLocal({}, MARCA)).resolves.toEqual({})
  })
})
