import { describe, expect, it } from 'vitest'
import {
  atrasoRetryMs,
  coalescerOperacao,
  novaOperacaoOutbox,
  ordenarOperacoes,
  processarOutbox,
  type LojaOutbox,
  type OperacaoOutbox,
} from './outbox'
import { podeEscrever, type MinhaFamilia } from './familia'

const DONO = 'dono-1'
const AGORA = new Date('2026-12-28T12:00:00-03:00').getTime()

function op(tabela: OperacaoOutbox['tabela'], registroId: number, operacao: 'upsert' | 'delete', id: number) {
  return { ...novaOperacaoOutbox({ donoId: DONO, usuarioId: DONO, tabela, registroId, operacao, agora: AGORA + id }), id }
}

/** Loja em memória que simula o Dexie: serializar = fechar e reabrir o app. */
function lojaMemoria(iniciais: OperacaoOutbox[] = []) {
  let linhas = iniciais.map((o) => ({ ...o }))
  const loja: LojaOutbox = {
    listar: async (donoId) => linhas.filter((o) => o.donoId === donoId).map((o) => ({ ...o })),
    remover: async (id) => { linhas = linhas.filter((o) => o.id !== id) },
    atualizar: async (id, mudancas) => {
      linhas = linhas.map((o) => (o.id === id ? { ...o, ...mudancas } : o))
    },
  }
  return {
    loja,
    restantes: () => linhas,
    /** Fecha o app: só o que estava gravado (JSON) sobrevive. */
    reiniciar: () => lojaMemoria(JSON.parse(JSON.stringify(linhas)) as OperacaoOutbox[]),
  }
}

describe('outbox durável', () => {
  it('coalesce edição repetida e exclusão depois de editar, mantendo a posição', () => {
    const primeira = op('lancamentos', 10, 'upsert', 1)
    const editada = coalescerOperacao(primeira, op('lancamentos', 10, 'upsert', 99), AGORA + 5000)
    expect(editada.id).toBe(1)
    expect(editada.criadoEm).toBe(primeira.criadoEm)
    const excluida = coalescerOperacao(editada, op('lancamentos', 10, 'delete', 100), AGORA + 6000)
    expect(excluida.operacao).toBe('delete')
    expect(excluida.id).toBe(1)
    const recriada = coalescerOperacao(excluida, op('lancamentos', 10, 'upsert', 101), AGORA + 7000)
    expect(recriada.operacao).toBe('upsert')
  })

  it('ordena upserts pelas referências e exclusões na ordem inversa', () => {
    const fila = ordenarOperacoes([
      op('lancamentos', 1, 'upsert', 1),
      op('categorias', 2, 'upsert', 2),
      op('contas', 3, 'upsert', 3),
      op('categorias', 4, 'delete', 4),
      op('lancamentos', 5, 'delete', 5),
    ])
    expect(fila.map((o) => `${o.operacao}:${o.tabela}`)).toEqual([
      'upsert:categorias',
      'upsert:contas',
      'upsert:lancamentos',
      'delete:lancamentos',
      'delete:categorias',
    ])
  })

  it('sobrevive fechar o app e sobe ao reconectar, sem duplicar', async () => {
    const antes = lojaMemoria([op('lancamentos', 10, 'upsert', 1), op('lancamentos', 11, 'delete', 2)])
    const depois = antes.reiniciar()
    const enviadas: string[] = []
    const resultado = await processarOutbox(depois.loja, DONO, async (o) => {
      enviadas.push(`${o.operacao}:${o.registroId}`)
    }, { agora: AGORA + 10_000 })
    expect(resultado).toMatchObject({ enviadas: 2, restantes: 0, erro: null })
    expect(enviadas).toEqual(['upsert:10', 'delete:11'])
    expect(depois.restantes()).toHaveLength(0)
    // Repetir a drenagem (reconexão dupla) não envia nada de novo.
    const deNovo = await processarOutbox(depois.loja, DONO, async () => {
      throw new Error('não deveria enviar')
    }, { agora: AGORA + 20_000 })
    expect(deNovo.enviadas).toBe(0)
  })

  it('edição offline que falha fica gravada com backoff e sobe depois (conflito: última escrita vence)', async () => {
    const memoria = lojaMemoria([op('lancamentos', 10, 'upsert', 1)])
    let tentativas = 0
    const falhou = await processarOutbox(memoria.loja, DONO, async () => {
      tentativas += 1
      throw new Error('Failed to fetch')
    }, { agora: AGORA })
    expect(falhou.restantes).toBe(1)
    expect(memoria.restantes()[0].tentativas).toBe(1)
    expect(memoria.restantes()[0].proximaTentativaEm).toBe(AGORA + atrasoRetryMs(1))
    // Antes do backoff, não martela a rede.
    const cedo = await processarOutbox(memoria.loja, DONO, async () => { tentativas += 1 }, { agora: AGORA + 1000 })
    expect(cedo.enviadas).toBe(0)
    expect(tentativas).toBe(1)
    // Reconectou depois do backoff: a edição offline sobe por último e vence.
    const valores: string[] = []
    const ok = await processarOutbox(memoria.loja, DONO, async () => { valores.push('edição offline') }, { agora: AGORA + 60_000 })
    expect(ok.restantes).toBe(0)
    expect(valores).toEqual(['edição offline'])
  })

  it('para na primeira falha para preservar referências', async () => {
    const memoria = lojaMemoria([op('categorias', 1, 'upsert', 1), op('lancamentos', 2, 'upsert', 2)])
    const enviadas: number[] = []
    const resultado = await processarOutbox(memoria.loja, DONO, async (o) => {
      enviadas.push(o.registroId)
      throw new Error('sem rede')
    }, { agora: AGORA })
    expect(enviadas).toEqual([1])
    expect(resultado.restantes).toBe(2)
  })

  it('backoff cresce e tem teto de 5 minutos', () => {
    expect(atrasoRetryMs(1)).toBe(5_000)
    expect(atrasoRetryMs(2)).toBe(15_000)
    expect(atrasoRetryMs(3)).toBe(45_000)
    expect(atrasoRetryMs(99)).toBe(300_000)
  })

  it('família só-ver não escreve (nem enfileira)', () => {
    const base: MinhaFamilia = {
      familiaId: 'f1', donoUserId: DONO, meuAcesso: 'so_ver', souDono: false, membros: [], conviteAtivo: null,
    }
    expect(podeEscrever(base)).toBe(false)
    expect(podeEscrever({ ...base, meuAcesso: 'pode_lancar' })).toBe(true)
    expect(podeEscrever(null)).toBe(true)
  })
})
