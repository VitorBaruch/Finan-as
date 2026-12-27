import { describe, expect, it } from 'vitest'
import {
  analisarItemIdsTexto,
  errosFormularioBanco,
  resumoBancoHoje,
  rotuloStatusBanco,
  textoResultadoSyncBanco,
  validarFormularioBanco,
  valorCampoBanco,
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

describe('textoResultadoSyncBanco (botão da Hoje e Configurações)', () => {
  const base = {
    ok: true, novas: 0, conciliadas: 0, atualizadas: 0, ignoradas: 0,
    erros: [], investimentos: 0, faturas: 0, emprestimos: 0, avisos: [],
  }

  it('nada novo avisa do prazo de até 1 dia, sem parecer erro', () => {
    const r = textoResultadoSyncBanco(base)
    expect(r.tipo).toBe('ok')
    expect(r.texto).toContain('nada novo')
    expect(r.texto).toContain('até 1 dia')
  })

  it('com novidade conta novos e conciliados; erro aparece como erro', () => {
    expect(textoResultadoSyncBanco({ ...base, novas: 2, conciliadas: 1 }).texto).toContain(
      '2 lançamento(s) novo(s), 1 conciliado(s)',
    )
    const erro = textoResultadoSyncBanco({ ...base, ok: false, erros: ['Banco fora do ar.'] })
    expect(erro).toEqual({ tipo: 'erro', texto: 'Banco fora do ar.' })
  })
})

describe('formulário de conexão', () => {
  it('analisa itemIds um por linha, sem repetir', () => {
    expect(analisarItemIdsTexto('aaa-bbb\nccc-ddd, aaa-bbb')).toEqual(['aaa-bbb', 'ccc-ddd'])
  })

  it('valida credencial e limite de 5 conexões', () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'
    const secret = 'segredo-de-teste-123'
    expect(validarFormularioBanco({ clientId: '', clientSecret: secret, itemIdsTexto: id })).toMatch(
      /Client ID/,
    )
    expect(validarFormularioBanco({ clientId: id, clientSecret: '', itemIdsTexto: id })).toMatch(
      /Client Secret/,
    )
    expect(validarFormularioBanco({ clientId: id, clientSecret: secret, itemIdsTexto: '' })).toMatch(
      /itemId/,
    )
    const seis = Array.from({ length: 6 }, (_, i) => `item-${i}-abcdefgh`).join('\n')
    expect(
      validarFormularioBanco({ clientId: id, clientSecret: secret, itemIdsTexto: seis }),
    ).toMatch(/5/)
    expect(
      validarFormularioBanco({ clientId: id, clientSecret: secret, itemIdsTexto: id }),
    ).toBeNull()
  })

  it('campo preenchido na tela vence estado vazio (autofill/colagem sem avisar o React)', () => {
    // Caso Nicole: Client ID visível colado, estado vazio, validação
    // acusava "cole o Client ID". No clique, o valor da tela é a verdade.
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    expect(valorCampoBanco('', uuid)).toBe(uuid)
    expect(valorCampoBanco(uuid, '')).toBe(uuid)
    expect(valorCampoBanco('', null)).toBe('')
    expect(
      validarFormularioBanco({
        clientId: valorCampoBanco('', uuid),
        clientSecret: valorCampoBanco('', 'segredo-de-teste-123'),
        itemIdsTexto: valorCampoBanco('', uuid),
      }),
    ).toBeNull()
  })

  it('erro vai para o campo certo, com colagem suja limpa', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    // Rótulo junto, aspas e caractere invisível não são a credencial.
    expect(
      errosFormularioBanco({
        clientId: `Client ID: "${uuid}"\u200B`,
        clientSecret: ' segredo-de-teste-123 ',
        itemIdsTexto: `itemId: ${uuid}`,
      }),
    ).toEqual({})
    const erros = errosFormularioBanco({ clientId: '', clientSecret: '', itemIdsTexto: '' })
    expect(erros.clientId).toMatch(/Client ID/)
    expect(erros.clientSecret).toMatch(/Client Secret/)
    expect(erros.itemIds).toMatch(/itemId/)
  })

  it('rótulos de status em português simples', () => {
    expect(rotuloStatusBanco('conectado')).toBe('Conectado')
    expect(rotuloStatusBanco('erro')).toBe('Precisa de atenção')
  })
})
