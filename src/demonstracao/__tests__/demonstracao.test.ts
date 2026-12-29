import { describe, expect, it, vi } from 'vitest'
import {
  CHAVE_DEMONSTRACAO_ATIVA,
  CHAVE_DEMONSTRACAO_SNAPSHOT,
  NOME_BANCO_DEMONSTRACAO,
  NOME_BANCO_REAL,
  demonstracaoAtiva,
  nomeBancoAtual,
  prepararEntradaDemonstracao,
  prepararSaidaDemonstracao,
  restaurarPreferenciasDemonstracao,
  type ArmazenamentoLocal,
} from '../modo'
import { contagensDemonstracao, montarDadosDemonstracao } from '../seed'
import {
  RETRATO_DEMONSTRACAO,
  TOTAL_INVESTIMENTOS_BANCO_DEMO,
  bancoAmpliadoDemonstracao,
  estadoBancoDemonstracao,
} from '../retrato'
import { participantesAcerto } from '../../domain/divisaoCasal'

class StorageFalso implements ArmazenamentoLocal {
  private mapa = new Map<string, string>()

  constructor(inicial: Record<string, string> = {}) {
    for (const [chave, valor] of Object.entries(inicial)) this.mapa.set(chave, valor)
  }

  get length() {
    return this.mapa.size
  }

  key(indice: number) {
    return [...this.mapa.keys()][indice] ?? null
  }

  getItem(chave: string) {
    return this.mapa.get(chave) ?? null
  }

  setItem(chave: string, valor: string) {
    this.mapa.set(chave, valor)
  }

  removeItem(chave: string) {
    this.mapa.delete(chave)
  }

  objeto() {
    return Object.fromEntries(this.mapa)
  }
}

const protegido = {
  'sb-projeto-auth-token': 'sessao-real-nao-tocar',
  'financas:autorizacao-offline:v1': 'autorizacao-real',
  'financas:dono-dos-dados': 'dono-real',
  'financas-familiares:biometria-abertura': '1',
  'financas-familiares:fcm-token': 'token-real',
  'financas-familiares:consultor-senha-hash': 'hash-real',
  'financas-familiares:convite-pendente': '{"codigo":"REAL"}',
  'financas-familiares:aceite-pendente': '{"versao":1}',
  'financas:ultima-sync:dono-real': '123',
}

describe('isolamento da demonstração', () => {
  it('entra sem tocar sessão/segurança e sai restaurando exatamente o estado anterior', () => {
    const anterior = {
      ...protegido,
      'financas-familiares:visao': 'Vitor Baruch',
      'financas-familia:modo-simples': '0',
      'financas-familia:limites-cartao': '{"99":5000}',
      'tema-real': 'escuro',
    }
    const storage = new StorageFalso(anterior)

    prepararEntradaDemonstracao(storage, '#/configuracoes', {
      'financas-familia:limites-cartao': '{"4":8000}',
    })

    expect(demonstracaoAtiva(storage)).toBe(true)
    expect(nomeBancoAtual(storage)).toBe(NOME_BANCO_DEMONSTRACAO)
    expect(storage.getItem('financas-familiares:visao')).toBe('casal')
    expect(storage.getItem('financas-familia:limites-cartao')).toBe('{"4":8000}')
    expect(storage.getItem('tema-real')).toBeNull()
    for (const [chave, valor] of Object.entries(protegido)) {
      expect(storage.getItem(chave)).toBe(valor)
    }
    const snapshot = storage.getItem(CHAVE_DEMONSTRACAO_SNAPSHOT) ?? ''
    expect(snapshot).not.toContain('sessao-real-nao-tocar')
    expect(snapshot).not.toContain('token-real')
    expect(snapshot).not.toContain('hash-real')

    // Mexer na demo não pode vazar para o estado guardado.
    storage.setItem('tema-real', 'claro-demo')
    storage.setItem('so-demo', 'x')
    const retorno = prepararSaidaDemonstracao(storage)

    expect(retorno).toBe('#/configuracoes')
    expect(demonstracaoAtiva(storage)).toBe(false)
    expect(nomeBancoAtual(storage)).toBe(NOME_BANCO_REAL)
    expect(storage.objeto()).toEqual(anterior)
  })

  it('restaurar preferências mexe só na demo e preserva snapshot e chaves protegidas', () => {
    const storage = new StorageFalso({ ...protegido, 'tema-real': 'escuro' })
    prepararEntradaDemonstracao(storage, '#/configuracoes', { 'extra-demo': '1' })
    const snapshotAntes = storage.getItem(CHAVE_DEMONSTRACAO_SNAPSHOT)
    storage.setItem('extra-demo', 'mudou')
    storage.setItem('lixo-demo', 'x')

    restaurarPreferenciasDemonstracao(storage, { 'extra-demo': '1' })

    expect(storage.getItem(CHAVE_DEMONSTRACAO_ATIVA)).toBe('1')
    expect(storage.getItem(CHAVE_DEMONSTRACAO_SNAPSHOT)).toBe(snapshotAntes)
    expect(storage.getItem('extra-demo')).toBe('1')
    expect(storage.getItem('lixo-demo')).toBeNull()
    for (const [chave, valor] of Object.entries(protegido)) {
      expect(storage.getItem(chave)).toBe(valor)
    }
  })

  it('com a flag ligada, Supabase nasce nulo e o Dexie nasce no banco separado', async () => {
    const storage = new StorageFalso({ [CHAVE_DEMONSTRACAO_ATIVA]: '1' })
    vi.stubGlobal('localStorage', storage)
    vi.resetModules()
    try {
      const cliente = await import('../../cloud/supabaseClient')
      expect(cliente.demonstracao).toBe(true)
      expect(cliente.nuvemConfigurada).toBe(false)
      expect(cliente.supabase).toBeNull()

      const { db } = await import('../../db/db')
      expect(db.name).toBe(NOME_BANCO_DEMONSTRACAO)

      const sync = await import('../../cloud/sync')
      await expect(sync.drenarOutbox()).resolves.toBe(false)
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})

describe('família fictícia completa', () => {
  const datas = [
    new Date(2026, 11, 29),
    new Date(2027, 0, 1),
    new Date(2027, 1, 28),
    new Date(2028, 1, 29),
    new Date(2027, 6, 15),
  ]

  it.each(datas)('seed relativo, categorizado e com saldos fechando em %s', (hoje) => {
    const dados = montarDadosDemonstracao(hoje)
    const contagens = contagensDemonstracao(dados)
    const hojeStr = dados.hoje

    expect(dados.titulares.map((t) => t.nome)).toEqual(['Marina', 'Rafael', 'Theo', 'Luna'])
    expect(contagens.contas).toBe(11)
    expect(contagens.categorias).toBe(20)
    expect(contagens.regras).toBeGreaterThanOrEqual(45)
    expect(contagens.lancamentos).toBeGreaterThan(400)
    expect(contagens.realizados).toBeGreaterThan(300)
    expect(contagens.previstos).toBeGreaterThan(40)
    expect(contagens.recorrentes).toBe(18)
    expect(contagens.orcamentos).toBe(15)
    expect(contagens.metas).toBe(3)
    expect(contagens.pontoRegistros).toBeGreaterThan(15)
    expect(contagens.freelances).toBeGreaterThanOrEqual(8)
    expect(contagens.academiaProgresso).toBe(12)

    const mesesRealizados = new Set(
      dados.lancamentos.filter((l) => l.status === 'realizado').map((l) => l.data.slice(0, 7)),
    )
    expect(mesesRealizados.size).toBeGreaterThanOrEqual(7)
    expect(dados.lancamentos.some((l) => l.data === hojeStr && l.status === 'realizado')).toBe(true)
    expect(dados.lancamentos.some((l) => l.data > hojeStr && l.status === 'previsto')).toBe(true)
    expect(
      dados.lancamentos.some((l) => l.data < hojeStr && l.status === 'previsto' && l.descricao === 'Taxa de coleta'),
    ).toBe(true)

    const categorias = new Set(dados.categorias.map((c) => c.id))
    const contas = new Set(dados.contas.map((c) => c.id))
    for (const lancamento of dados.lancamentos) {
      expect(lancamento.valor).toBeGreaterThan(0)
      expect(contas.has(lancamento.contaId)).toBe(true)
      if (lancamento.tipo !== 'transferencia') {
        expect(categorias.has(lancamento.categoriaId)).toBe(true)
      }
      if (lancamento.data > hojeStr) expect(lancamento.status).toBe('previsto')
    }

    const chavesRecorrentes = dados.lancamentos
      .filter((l) => l.recorrenteId)
      .map((l) => `${l.recorrenteId}:${l.data}`)
    expect(new Set(chavesRecorrentes).size).toBe(chavesRecorrentes.length)

    const saldosEsperados: Record<number, number> = {
      1: 1800,
      2: 950,
      3: 1100,
      4: -1320,
      5: 3600,
      6: 1300,
      7: 1800,
      8: 3600,
      9: 130,
      10: 260,
      11: 210,
    }
    for (const conta of dados.contas) {
      let saldo = conta.saldoInicial
      for (const lancamento of dados.lancamentos) {
        if (lancamento.status !== 'realizado') continue
        if (lancamento.tipo === 'transferencia') {
          if (lancamento.contaId === conta.id) saldo -= lancamento.valor
          if (lancamento.contaDestinoId === conta.id) saldo += lancamento.valor
        } else if (lancamento.contaId === conta.id) {
          saldo += lancamento.tipo === 'receita' ? lancamento.valor : -lancamento.valor
        }
      }
      expect(Math.round(saldo * 100) / 100).toBe(saldosEsperados[conta.id!])
    }

    const manual = dados.estadoAvancado.investimentos.reduce((soma, i) => soma + i.valorAtual, 0)
    expect(manual).toBe(1500)
    expect(manual + TOTAL_INVESTIMENTOS_BANCO_DEMO).toBe(3600)
    expect(dados.metas.map((m) => m.nome)).toEqual([
      'Reserva de emergência',
      'Viagem em família',
      'Entrada do carro',
    ])
    expect(dados.freelances.some((f) => f.data > hojeStr && !f.pago)).toBe(true)
    expect(dados.pontoRegistros.some((r) => r.tipo === 'folga')).toBe(true)
    expect(dados.pontoRegistros.some((r) => r.tipo === 'atestado')).toBe(true)
    expect(dados.planoDividas[0].dados.dividasManuais[0].nome).toContain('demonstração')
    expect(dados.casalProsperar[0].dados.constituicoes[0].aceites).toEqual(['Marina', 'Rafael'])
  })

  it('filhos são titulares, mas o acerto é só Marina e Rafael', () => {
    expect(
      participantesAcerto(['Luna', 'Marina', 'Rafael', 'Theo'], {
        Marina: 55,
        Rafael: 45,
        Theo: 0,
        Luna: 0,
      }),
    ).toEqual(['Marina', 'Rafael'])
    expect(participantesAcerto(['Ana', 'Beto'], {})).toEqual(['Ana', 'Beto'])
    expect(participantesAcerto(['Ana', 'Beto', 'Caio'], { Ana: 40, Beto: 30, Caio: 30 })).toEqual([])
  })

  it('retrato de nuvem é fictício, rotulado e sem credencial', () => {
    const texto = JSON.stringify(RETRATO_DEMONSTRACAO).toLowerCase()
    expect(texto).toContain('demonstração')
    expect(texto).not.toContain('client secret')
    expect(texto).not.toContain('clientsecret')
    expect(texto).not.toContain('itemid')
    expect(texto).not.toContain('token')
    expect(texto).not.toContain('senha do banco')
    expect(RETRATO_DEMONSTRACAO.familia.membros.map((m) => m.nome)).toEqual([
      'Marina',
      'Rafael',
      'Theo',
      'Luna',
    ])
    expect(estadoBancoDemonstracao(new Date(2026, 11, 29)).tenhoCredencial).toBe(false)
    const ampliado = bancoAmpliadoDemonstracao(new Date(2026, 11, 29))
    expect(ampliado.investimentos.reduce((soma, i) => soma + (i.saldoLiquido ?? 0), 0)).toBe(2100)
    expect(ampliado.faturas[0].total).toBe(1320)
    expect(ampliado.emprestimos.map((e) => e.saldoDevedor)).toEqual([26500, 3800])
  })
})
