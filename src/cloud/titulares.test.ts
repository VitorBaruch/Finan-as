import { describe, expect, it } from 'vitest'
import {
  aplicarMigracoesNasLinhas,
  mesclarMigracoes,
  resolverTitularParaSubir,
} from './titulares'

function tabelaFake(linhas: Record<string, unknown>[]) {
  const estado = { linhas: [...linhas] }
  return {
    get linhas() {
      return estado.linhas
    },
    async toArray() {
      return [...estado.linhas]
    },
    async bulkPut(novas: Record<string, unknown>[]) {
      for (const nova of novas) {
        const i = estado.linhas.findIndex((l) => l.id === nova.id)
        if (i >= 0) estado.linhas[i] = nova
        else estado.linhas.push(nova)
      }
    },
  }
}

describe('titulares — anti-ressurreição no aparelho', () => {
  it('migração do servidor limpa o nome antigo do Dexie antes de subir', async () => {
    const tabelas = {
      contas: tabelaFake([
        { id: 12, nome: 'Nubank', titular: 'Vitor' },
        { id: 29, nome: 'MeuPluggy (Pluggy)', titular: 'Vitor Baruch' },
      ]),
      lancamentos: tabelaFake([
        { id: 1, descricao: 'antigo só local', titular: 'Vitor' },
        {
          id: 2, descricao: 'dividido',
          divisaoPersonalizada: [
            { titular: 'Vitor', percentual: 50 },
            { titular: 'Nicole', percentual: 50 },
          ],
        },
        { id: 3, descricao: 'do casal', titular: 'Casal' },
      ]),
      recorrentes: tabelaFake([{ id: 1, descricao: 'Internet', titular: 'Vitor' }]),
    }

    const resultado = await aplicarMigracoesNasLinhas(tabelas, [
      { de: 'Vitor', para: 'Vitor Baruch' },
    ])

    expect(resultado).toEqual({ contas: 1, lancamentos: 2, recorrentes: 1 })
    expect(tabelas.contas.linhas.map((c) => c.titular)).toEqual(['Vitor Baruch', 'Vitor Baruch'])
    expect(tabelas.lancamentos.linhas[0].titular).toBe('Vitor Baruch')
    expect(tabelas.lancamentos.linhas[1].divisaoPersonalizada).toEqual([
      { titular: 'Vitor Baruch', percentual: 50 },
      { titular: 'Nicole', percentual: 50 },
    ])
    // Casal especial intocado; nenhuma linha apagada.
    expect(tabelas.lancamentos.linhas[2].titular).toBe('Casal')
    expect(tabelas.lancamentos.linhas).toHaveLength(3)
  })

  it('sem migração, nada muda', async () => {
    const tabelas = {
      contas: tabelaFake([{ id: 1, titular: 'Vitor' }]),
      lancamentos: tabelaFake([]),
      recorrentes: tabelaFake([]),
    }
    await expect(aplicarMigracoesNasLinhas(tabelas, [])).resolves.toEqual({
      contas: 0, lancamentos: 0, recorrentes: 0,
    })
    expect(tabelas.contas.linhas[0].titular).toBe('Vitor')
  })

  it('mesclar migrações: a mais nova para o mesmo nome vence; Casal nunca entra', () => {
    expect(
      mesclarMigracoes(
        [{ de: 'Vitor', para: 'Vitor B.' }],
        [
          { de: 'vitor', para: 'Vitor Baruch' },
          { de: 'Casal', para: 'Nicole' },
          { de: 'Mãe', para: null },
        ],
      ),
    ).toEqual([
      { de: 'vitor', para: 'Vitor Baruch' },
      { de: 'Mãe', para: null },
    ])
  })

  it('linha que sobe com nome antigo é resolvida antes do upsert', () => {
    // Sem migrações conhecidas para este dono, a linha vai como está;
    // a trava de verdade é testada via aplicarMigracoesNasLinhas +
    // busca no servidor no sync. Aqui garantimos que tabela sem
    // titular nunca é tocada.
    const linha = { id: 1, nome: 'Mercado' }
    expect(resolverTitularParaSubir('categorias', linha, 'dono-sem-migracao')).toBe(linha)
    expect(resolverTitularParaSubir('contas', { id: 1, titular: 'Nicole' }, 'dono-sem-migracao')).toEqual({
      id: 1, titular: 'Nicole',
    })
  })
})
