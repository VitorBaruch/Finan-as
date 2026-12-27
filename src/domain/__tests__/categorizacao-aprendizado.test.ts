import { describe, expect, it } from 'vitest'
import {
  categorizarPorRegra,
  extrairPalavraChaveAprendizado,
  planejarAprendizadoCategoria,
  sugerirCategoriaComConfianca,
} from '../categorizacao'
import type { Categoria, ContaFinanceira, Lancamento, RegraCategorizacao } from '../types'

const CATEGORIAS: Categoria[] = [
  { id: 10, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1 },
  { id: 20, nome: 'Transporte', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 2 },
  { id: 24, nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 3 },
  { id: 30, nome: 'Lazer', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 4 },
]

const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: 1,
  data: '2026-12-20',
  descricao: 'POSTO IPIRANGA 1234',
  valor: 200,
  tipo: 'despesa',
  categoriaId: 20,
  contaId: 1,
  status: 'realizado',
  ...parcial,
})

/** Lançamento importado que caiu em "Outras Despesas" e foi corrigido para Transporte. */
const corrigido = { ...lanc({}), categoriaAnteriorId: 24 }

describe('extrairPalavraChaveAprendizado', () => {
  it('pega as duas primeiras palavras significativas, sem número nem ruído do banco', () => {
    expect(extrairPalavraChaveAprendizado('POSTO IPIRANGA 1234')).toBe('posto ipiranga')
    expect(extrairPalavraChaveAprendizado('PIX ENVIADO - JOAO SILVA')).toBe('joao silva')
    expect(extrairPalavraChaveAprendizado('Compra no débito MERCADO LIVRE')).toBe('mercado livre')
    expect(extrairPalavraChaveAprendizado('Farmácia São Paulo')).toBe('farmacia sao')
  })

  it('descrição genérica demais não vira regra', () => {
    expect(extrairPalavraChaveAprendizado('PIX 12345')).toBeNull()
    expect(extrairPalavraChaveAprendizado('Pagamento')).toBeNull()
  })
})

describe('regra mais específica vence a genérica', () => {
  const regras: RegraCategorizacao[] = [
    { id: 1, palavraChave: 'posto', categoriaId: 10, ativa: true },
    { id: 2, palavraChave: 'posto ipiranga', categoriaId: 20, ativa: true },
  ]

  it('categorizarPorRegra usa a mais longa que casa, não a primeira da lista', () => {
    expect(categorizarPorRegra('POSTO IPIRANGA CENTRO', regras)).toBe(20)
    expect(categorizarPorRegra('POSTO SHELL', regras)).toBe(10)
  })

  it('sugerirCategoriaComConfianca também, com confiança de regra', () => {
    const sugestao = sugerirCategoriaComConfianca({
      descricao: 'POSTO IPIRANGA CENTRO',
      valor: -200,
      regras,
      historico: [],
      categorias: CATEGORIAS,
    })
    expect(sugestao).toMatchObject({ categoriaId: 20, nivel: 'certa', origem: 'regra' })
    expect(sugestao.motivo).toContain('posto ipiranga')
  })
})

describe('planejarAprendizadoCategoria', () => {
  it('sem correção de verdade não aprende nada', () => {
    const base = { lancamentos: [lanc({})], regras: [], categorias: CATEGORIAS }
    expect(planejarAprendizadoCategoria({ ...base, corrigido: { ...lanc({}), categoriaAnteriorId: 20 } })).toBeNull()
    expect(
      planejarAprendizadoCategoria({
        ...base,
        corrigido: { ...lanc({ tipo: 'transferencia', categoriaId: undefined }), categoriaAnteriorId: 24 },
      }),
    ).toBeNull()
  })

  it('cria regra específica nova sem apagar a genérica que apontava para outra categoria', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [lanc({})],
      regras: [{ id: 1, palavraChave: 'posto', categoriaId: 10, ativa: true }],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ palavraChave: 'posto ipiranga', regraAcao: 'criar', nivel: 'certa' })
    expect(plano!.confianca).toBeGreaterThanOrEqual(0.85)
  })

  it('se já existia regra certa para a descrição, não cria duplicada', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [lanc({})],
      regras: [{ id: 1, palavraChave: 'posto', categoriaId: 20, ativa: true }],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ palavraChave: 'posto', regraAcao: 'nenhuma' })
    expect(plano!.regraExistente?.id).toBe(1)
  })

  it('regra específica errada (a que causou o erro) é atualizada, não duplicada', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [lanc({})],
      regras: [{ id: 7, palavraChave: 'posto ipiranga', categoriaId: 24, ativa: true }],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ regraAcao: 'atualizar' })
    expect(plano!.regraExistente).toMatchObject({ id: 7, categoriaId: 24 })
  })

  it('regra de mesma palavra-chave desligada é religada na categoria corrigida', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [lanc({})],
      regras: [{ id: 7, palavraChave: 'Posto Ipiranga', categoriaId: 20, ativa: false }],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ regraAcao: 'atualizar' })
    expect(plano!.regraExistente).toMatchObject({ id: 7, ativa: false })
  })

  it('descrição genérica: nenhuma regra, mas semelhantes exatos previstos ainda são oferecidos', () => {
    const generico = { ...lanc({ descricao: 'PIX 12345' }), categoriaAnteriorId: 24 }
    const plano = planejarAprendizadoCategoria({
      corrigido: generico,
      lancamentos: [
        lanc({ descricao: 'PIX 12345' }),
        lanc({ id: 2, descricao: 'PIX 12345', status: 'previsto', categoriaId: 24, data: '2027-01-10' }),
      ],
      regras: [],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ palavraChave: null, regraAcao: 'nenhuma', nivel: 'duvida' })
    expect(plano!.semelhantesPendentes.map((s) => s.lancamentoId)).toEqual([2])
  })

  it('semelhantes: só previstos entram; realizado antigo é contado, nunca incluído', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [
        lanc({}),
        // Previsto parecido, ainda na categoria errada: entra para confirmação.
        lanc({ id: 2, descricao: 'POSTO IPIRANGA CENTRO', status: 'previsto', categoriaId: 24, data: '2027-01-05' }),
        // Previsto sem categoria: entra.
        lanc({ id: 3, descricao: 'Posto Ipiranga', status: 'previsto', categoriaId: undefined, data: '2027-01-03' }),
        // Realizado antigo parecido: NUNCA entra, só é contado.
        lanc({ id: 4, descricao: 'POSTO IPIRANGA', status: 'realizado', categoriaId: 24, data: '2026-11-01' }),
        // Previsto já na categoria nova: nada a fazer.
        lanc({ id: 5, descricao: 'POSTO IPIRANGA', status: 'previsto', categoriaId: 20, data: '2027-01-07' }),
        // Previsto de outro tipo / outra descrição: fora.
        lanc({ id: 6, descricao: 'POSTO IPIRANGA', status: 'previsto', categoriaId: 24, tipo: 'receita' }),
        lanc({ id: 7, descricao: 'Mercado Central', status: 'previsto', categoriaId: 24 }),
      ],
      regras: [],
      categorias: CATEGORIAS,
    })
    expect(plano!.semelhantesPendentes.map((s) => s.lancamentoId)).toEqual([3, 2]) // ordenado por data
    expect(plano!.semelhantesPendentes[0]).toMatchObject({ categoriaAnteriorId: undefined, nivel: 'certa' })
    expect(plano!.semelhantesPendentes[1]).toMatchObject({ categoriaAnteriorId: 24, nivel: 'certa' })
    expect(plano!.realizadosSemelhantesIgnorados).toBe(1)
  })

  it('semelhante com regra própria mais específica apontando para outra categoria fica de fora', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [
        lanc({}),
        lanc({ id: 2, descricao: 'POSTO IPIRANGA SHELL', status: 'previsto', categoriaId: 24 }),
      ],
      regras: [{ id: 9, palavraChave: 'posto ipiranga shell', categoriaId: 30, ativa: true }],
      categorias: CATEGORIAS,
    })
    expect(plano!.semelhantesPendentes).toEqual([])
  })

  it('semelhante em conta restrita que não aceita a categoria nova fica de fora', () => {
    const contas: ContaFinanceira[] = [
      { id: 1, nome: 'Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#000' },
      { id: 2, nome: 'VR', tipo: 'carteira', saldoInicial: 0, cor: '#000', categoriasPermitidasIds: [10] },
    ]
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [
        lanc({}),
        lanc({ id: 2, descricao: 'POSTO IPIRANGA', status: 'previsto', categoriaId: 24, contaId: 2 }),
        lanc({ id: 3, descricao: 'POSTO IPIRANGA', status: 'previsto', categoriaId: 24, contaId: 1 }),
      ],
      regras: [],
      categorias: CATEGORIAS,
      contas,
    })
    expect(plano!.semelhantesPendentes.map((s) => s.lancamentoId)).toEqual([3])
  })

  it('previsto de recorrência é marcado para a tela avisar que só muda esta ocorrência', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido,
      lancamentos: [
        lanc({}),
        lanc({ id: 2, descricao: 'POSTO IPIRANGA', status: 'previsto', categoriaId: 24, recorrenteId: 5 }),
      ],
      regras: [],
      categorias: CATEGORIAS,
    })
    expect(plano!.semelhantesPendentes[0]).toMatchObject({ lancamentoId: 2, deRecorrencia: true })
  })

  it('palavra-chave genérica sozinha aprende com confiança média, não alta', () => {
    const plano = planejarAprendizadoCategoria({
      corrigido: { ...lanc({ descricao: 'Loja', categoriaId: 30 }), categoriaAnteriorId: 24 },
      lancamentos: [lanc({ descricao: 'Loja', categoriaId: 30 })],
      regras: [],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ palavraChave: 'loja', regraAcao: 'criar', nivel: 'provavel' })
  })
})
