import { describe, expect, it } from 'vitest'
import {
  analisarItemIdsTexto,
  resumoBancoHoje,
  rotuloStatusBanco,
  validarFormularioBanco,
  type EstadoBancoConectado,
} from './bancoConectado'

const estadoBase: EstadoBancoConectado = {
  conexoes: [],
  contas: [],
  ultimaSincronizacao: null,
  tenhoCredencial: false,
}

function comConexao(status: 'pendente' | 'conectado' | 'erro' | 'desconectado'): EstadoBancoConectado {
  return {
    ...estadoBase,
    tenhoCredencial: status !== 'desconectado',
    conexoes: [
      {
        id: 'c1',
        userId: 'u1',
        instituicao: 'Nubank',
        titular: 'Vitor',
        status,
        ultimaSincronizacao: '2026-12-26T12:00:00.000Z',
        ultimoErro: status === 'erro' ? 'O banco pediu uma nova autorização.' : null,
        ehMinha: true,
      },
    ],
    ultimaSincronizacao: {
      origem: 'agendado',
      status: 'sucesso',
      novas: 3,
      conciliadas: 1,
      erro: null,
      iniciadaEm: '2026-12-26T12:00:00.000Z',
    },
  }
}

describe('resumoBancoHoje', () => {
  it('sem banco conectado, a Hoje não mostra card', () => {
    expect(resumoBancoHoje(null).mostrar).toBe(false)
    expect(resumoBancoHoje(estadoBase).mostrar).toBe(false)
    expect(resumoBancoHoje(comConexao('desconectado')).mostrar).toBe(false)
  })

  it('conectado mostra banco, última vez e o aviso de até 1 dia', () => {
    const resumo = resumoBancoHoje(comConexao('conectado'))
    expect(resumo.mostrar).toBe(true)
    expect(resumo.tom).toBe('good')
    expect(resumo.texto).toContain('Nubank')
    expect(resumo.texto).toContain('até 1 dia')
  })

  it('erro aparece com a explicação, sem esconder', () => {
    const resumo = resumoBancoHoje(comConexao('erro'))
    expect(resumo.tom).toBe('bad')
    expect(resumo.texto).toContain('nova autorização')
  })

  it('pendente avisa que está na primeira sincronização', () => {
    expect(resumoBancoHoje(comConexao('pendente')).tom).toBe('warn')
  })
})

describe('formulário de conexão', () => {
  it('analisa itemIds um por linha, sem repetir', () => {
    expect(analisarItemIdsTexto('aaa-bbb\nccc-ddd, aaa-bbb')).toEqual(['aaa-bbb', 'ccc-ddd'])
  })

  it('valida credencial e limite de 5 conexões', () => {
    expect(validarFormularioBanco({ clientId: '', clientSecret: 'x', itemIdsTexto: 'a' })).toMatch(
      /Client ID/,
    )
    expect(validarFormularioBanco({ clientId: 'x', clientSecret: '', itemIdsTexto: 'a' })).toMatch(
      /Client Secret/,
    )
    expect(validarFormularioBanco({ clientId: 'x', clientSecret: 'y', itemIdsTexto: '' })).toMatch(
      /itemId/,
    )
    const seis = Array.from({ length: 6 }, (_, i) => `item${i}`).join('\n')
    expect(
      validarFormularioBanco({ clientId: 'x', clientSecret: 'y', itemIdsTexto: seis }),
    ).toMatch(/5/)
    expect(
      validarFormularioBanco({ clientId: 'x', clientSecret: 'y', itemIdsTexto: 'item-1' }),
    ).toBeNull()
  })

  it('rótulos de status em português simples', () => {
    expect(rotuloStatusBanco('conectado')).toBe('Conectado')
    expect(rotuloStatusBanco('erro')).toBe('Precisa de atenção')
  })
})
