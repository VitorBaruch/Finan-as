import { describe, expect, it } from 'vitest'
import { mesclarConcessoesOAuth, previaLegivel, type ConcessaoOAuthLocal, type GrantOAuthAuth } from './mcpChaves'

const local = (over: Partial<ConcessaoOAuthLocal> = {}): ConcessaoOAuthLocal => ({
  client_id: 'cliente-1',
  nome_declarado: 'Gemini',
  host_declarado: 'gemini.google.com',
  escopos: ['leitura'],
  revogada_em: null,
  ultimo_uso_em: null,
  criada_em: '2026-12-29T12:00:00Z',
  ...over,
})
const grant = (over: Partial<GrantOAuthAuth> = {}): GrantOAuthAuth => ({
  clientId: 'cliente-1',
  nome: 'Gemini',
  uri: null,
  scopes: ['openid', 'email'],
  grantedAt: '2026-12-28T12:00:00Z',
  ...over,
})

describe('mesclarConcessoesOAuth', () => {
  it('grant antigo sem preferência local é legado só leitura', () => {
    const [c] = mesclarConcessoesOAuth([grant()], [])
    expect(c).toMatchObject({ clientId: 'cliente-1', legada: true, escrita: false, revogada: false, noAuth: true })
  })

  it('preferência local manda no escopo e casa com o grant', () => {
    const [c] = mesclarConcessoesOAuth([grant()], [local({ escopos: ['leitura', 'escrita_confirmada'] })])
    expect(c).toMatchObject({ legada: false, escrita: true, noAuth: true, hostDeclarado: 'gemini.google.com' })
  })

  it('revogada local aparece revogada e sem escrita, mesmo com grant no Auth', () => {
    const [c] = mesclarConcessoesOAuth(
      [grant()],
      [local({ escopos: ['leitura', 'escrita_confirmada'], revogada_em: '2026-12-29T13:00:00Z' })],
    )
    expect(c).toMatchObject({ revogada: true, escrita: false, noAuth: true })
  })

  it('sem listGrants no SDK (null), lista só o registro local sem inventar Auth', () => {
    const lista = mesclarConcessoesOAuth(null, [local()])
    expect(lista).toHaveLength(1)
    expect(lista[0].noAuth).toBeNull()
  })

  it('registro local sem grant correspondente não some da lista', () => {
    const lista = mesclarConcessoesOAuth([], [local()])
    expect(lista[0]).toMatchObject({ noAuth: false, legada: false })
  })
})

describe('previaLegivel', () => {
  it('lancar_texto mostra valor, categoria, conta e baixa de previsto', () => {
    const linhas = previaLegivel({
      ferramenta: 'lancar_texto',
      previa: {
        descricao: 'Uber', valor: 25.9, tipo: 'despesa', categoria: 'Transporte',
        conta: 'Nubank', titular: 'Vitor', data: '2026-12-29',
        possivel_baixa_de_previsto: { id: 7, descricao: 'Uber', valor: 25.9, vencimento: '2026-12-29' },
      },
    })
    expect(linhas[0]).toContain('Uber')
    expect(linhas[0]).toContain('25,90')
    expect(linhas.join(' ')).toContain('Dá baixa no previsto')
  })

  it('editar_lancamento mostra só o que muda, antes → depois', () => {
    const linhas = previaLegivel({
      ferramenta: 'editar_lancamento',
      previa: {
        id: 1, apaga: false,
        antes: { descricao: 'Mercado', valor: 100, data: '2026-12-20', categoria: 'Mercado', status: 'realizado' },
        depois: { descricao: 'Mercado', valor: 120.5, data: '2026-12-20', categoria: 'Alimentação', status: 'realizado' },
      },
    })
    expect(linhas.some((l) => l.startsWith('Valor:') && l.includes('120,50'))).toBe(true)
    expect(linhas.some((l) => l.startsWith('Categoria:'))).toBe(true)
    expect(linhas.some((l) => l.startsWith('Descrição:'))).toBe(false)
    expect(linhas).toContain('Nada é apagado.')
  })

  it('bater_ponto mostra batida, hora e avisos', () => {
    const linhas = previaLegivel({
      ferramenta: 'bater_ponto',
      previa: {
        data: '2026-12-29', batida: 'entrada', hora: '08:00',
        batidas_existentes: { entrada: null, almoco: null, retorno: null, saida: null },
        avisos: ['Folga cadastrada em Meu trabalho para este dia.'],
      },
    })
    expect(linhas[0]).toContain('Entrada')
    expect(linhas[0]).toContain('08:00')
    expect(linhas.join(' ')).toContain('Folga cadastrada')
  })

  it('marcar_pago avisa quando já estava realizado', () => {
    const linhas = previaLegivel({
      ferramenta: 'marcar_pago',
      previa: { id: 2, descricao: 'Aluguel', valor: 1000, vencimento: '2026-12-10', data_pagamento: '2026-12-29', ja_estava_realizado: true },
    })
    expect(linhas.join(' ')).toContain('Já estava marcado como realizado')
  })
})
