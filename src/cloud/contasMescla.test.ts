import { describe, expect, it } from 'vitest'
import {
  aplicarMesclasNasLinhas,
  mesclarListasMesclas,
  resolverContaMesclada,
  resolverReferenciasConta,
} from './contasMescla'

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
    async get(id: number) {
      return estado.linhas.find((l) => l.id === id)
    },
    async put(linha: Record<string, unknown>) {
      const i = estado.linhas.findIndex((l) => l.id === linha.id)
      if (i >= 0) estado.linhas[i] = linha
      else estado.linhas.push(linha)
    },
    async delete(id: number) {
      estado.linhas = estado.linhas.filter((l) => l.id !== id)
    },
  }
}

describe('mesclar contas — anti-ressurreição', () => {
  it('move lançamentos/recorrentes/metas para a conta que fica e apaga a duplicada', async () => {
    const tabelas = {
      contas: tabelaFake([
        { id: 12, nome: 'Nubank', titular: 'Vitor Baruch', saldoInicial: 0.64 },
        { id: 29, nome: 'MeuPluggy (Pluggy)', titular: 'Vitor Baruch', saldoInicial: 0.64 },
      ]),
      lancamentos: tabelaFake([
        { id: 1, descricao: 'pluggy', contaId: 29, valor: 10 },
        { id: 2, descricao: 'manual', contaId: 12, valor: 20 },
        { id: 3, descricao: 'transferência', contaId: 27, contaDestinoId: 29, valor: 30 },
      ]),
      recorrentes: tabelaFake([{ id: 1, descricao: 'Internet', contaId: 29 }]),
      metas: tabelaFake([{ id: 1, nome: 'Reserva', contaId: 29 }]),
    }

    const resultado = await aplicarMesclasNasLinhas(tabelas, [{ deId: 29, paraId: 12 }])

    expect(resultado).toEqual({ lancamentos: 2, recorrentes: 1, metas: 1, contaRemovida: true })
    expect(tabelas.contas.linhas.map((c) => c.id)).toEqual([12])
    // Saldo inicial NÃO soma aqui: quem soma é a operação de mesclar,
    // uma vez; nos outros aparelhos o somado desce da nuvem.
    expect(tabelas.contas.linhas[0].saldoInicial).toBe(0.64)
    expect(tabelas.lancamentos.linhas.map((l) => l.contaId)).toEqual([12, 12, 27])
    expect(tabelas.lancamentos.linhas[2].contaDestinoId).toBe(12)
    // Nenhum lançamento apagado.
    expect(tabelas.lancamentos.linhas).toHaveLength(3)
  })

  it('sem mescla, nada muda; cadeia resolve até a conta final', async () => {
    expect(resolverContaMesclada(29, [{ deId: 29, paraId: 12 }, { deId: 12, paraId: 28 }])).toBe(28)
    expect(resolverContaMesclada(12, [])).toBe(12)
    const ciclo = [{ deId: 1, paraId: 2 }, { deId: 2, paraId: 1 }]
    expect(resolverContaMesclada(1, ciclo)).toBe(1)
    expect(mesclarListasMesclas([{ deId: 29, paraId: 12 }], [{ deId: 29, paraId: 28 }])).toEqual([
      { deId: 29, paraId: 28 },
    ])
  })

  it('linha de tabela sem conta não é tocada', () => {
    const linha = { id: 1, nome: 'Mercado' }
    expect(resolverReferenciasConta('categorias', linha, 'dono-sem-mescla')).toBe(linha)
  })
})
