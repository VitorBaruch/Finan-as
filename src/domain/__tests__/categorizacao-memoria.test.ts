import { describe, expect, it } from 'vitest'
import {
  categorizarPorRegra,
  extrairCnpj,
  extrairPalavraChaveAprendizado,
  mesmoEstabelecimento,
  montarFilaCategorizacao,
  normalizarEstabelecimento,
  planejarAprendizadoCategoria,
  sugerirCategoriaComConfianca,
} from '../categorizacao'
import type { Categoria, Lancamento } from '../types'

const CATEGORIAS: Categoria[] = [
  { id: 10, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1 },
  { id: 20, nome: 'Transporte', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 2 },
  { id: 13, nome: 'Saúde / Plano de Saúde', tipo: 'despesa', grupo: 'Fixas', cor: '#000', ordem: 3 },
  { id: 24, nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 4 },
  { id: 30, nome: 'Lazer', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 5 },
  { id: 40, nome: 'Salário', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 6 },
  { id: 41, nome: 'Outras Receitas', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 7 },
]

const sugerir = (descricao: string, historico: { descricao: string; categoriaId?: number; tipo?: string }[] = [], regras: never[] = []) =>
  sugerirCategoriaComConfianca({ descricao, valor: -150, regras, historico, categorias: CATEGORIAS })

describe('extrairCnpj', () => {
  it('acha CNPJ formatado e corrido quando o dígito verificador confere', () => {
    expect(extrairCnpj('SUPERMERCADO XYZ 11.222.333/0001-81')).toBe('11222333000181')
    expect(extrairCnpj('PIX 11222333000181 XYZ')).toBe('11222333000181')
  })
  it('número qualquer de 14 dígitos não vira CNPJ', () => {
    expect(extrairCnpj('CARTAO 12345678901234')).toBeNull()
    expect(extrairCnpj('SUPERMERCADO XYZ')).toBeNull()
  })
})

describe('normalizarEstabelecimento / mesmoEstabelecimento', () => {
  it('tira ruído do banco e reconhece a mesma loja em descrições diferentes', () => {
    expect(normalizarEstabelecimento('COMPRA CARTAO SUPERMERCADOS XYZ LTDA 1234 SP')).toBe('supermercado xyz')
    expect(mesmoEstabelecimento('SUPERMERCADO XYZ', 'XYZ SUPERMERCADOS 987')).toBe(true) // mesmas palavras, ordem trocada
    expect(mesmoEstabelecimento('XYZ', 'SUPERMERCADO XYZ LTDA')).toBe(true)
    expect(mesmoEstabelecimento('Pix enviado SUPERMERCADO XYZ', 'SUPERMERCADO XYZ 11.222.333/0001-81')).toBe(true)
    expect(mesmoEstabelecimento('SUPERMERCADO XYZ', 'SUPERMERCADO ABC')).toBe(false)
    expect(mesmoEstabelecimento('SUPERMERCADO', 'SUPERMERCADO XYZ')).toBe(false) // só segmento não identifica
  })
})

describe('dicionário brasileiro', () => {
  it('supermercado pelo segmento, sem histórico nenhum', () => {
    const s = sugerir('COMPRA CARTAO SUPERMERCADO BOM PRECO')
    expect(s).toMatchObject({ categoriaId: 10, nivel: 'certa', origem: 'dicionario' })
    expect(s.motivo).toContain('supermercado')
  })
  it('rede conhecida, posto e farmácia', () => {
    expect(sugerir('SHIBATA LOJA 3')).toMatchObject({ categoriaId: 10, origem: 'dicionario' })
    expect(sugerir('POSTO IPIRANGA CENTRO')).toMatchObject({ categoriaId: 20, nivel: 'certa' })
    expect(sugerir('DROGASIL 0456')).toMatchObject({ categoriaId: 13, nivel: 'certa' })
    expect(sugerir('FARMACIA SAO JOAO')).toMatchObject({ categoriaId: 13 })
  })
  it('mercado livre não é supermercado', () => {
    expect(sugerir('MERCADO LIVRE').categoriaId).not.toBe(10)
    expect(sugerir('MERCADO PAGO XYZ').categoriaId).not.toBe(10)
  })
  it('nome desconhecido continua dúvida, sem chutar', () => {
    expect(sugerir('XYZ COMERCIO GERAL')).toMatchObject({ categoriaId: null, nivel: 'duvida' })
  })
})

describe('memória da loja', () => {
  it('mesmo CNPJ já classificado categoriza igual sozinho, mesmo com nome diferente', () => {
    const s = sugerir('XYZ ALIMENTOS 11.222.333/0001-81', [
      { descricao: 'SUPERMERCADO XYZ 11222333000181', categoriaId: 10, tipo: 'despesa' },
    ])
    expect(s).toMatchObject({ categoriaId: 10, nivel: 'certa', origem: 'memoria' })
    expect(s.motivo).toContain('mesmo CNPJ')
  })
  it('mesma loja com variação de nome usa a classificação anterior e explica', () => {
    const s = sugerir('COMPRA CARTAO XYZ LTDA 777', [
      { descricao: 'SUPERMERCADO XYZ', categoriaId: 10, tipo: 'despesa' },
    ])
    expect(s).toMatchObject({ categoriaId: 10, nivel: 'certa', origem: 'memoria' })
    expect(s.motivo).toContain('você já classificou "SUPERMERCADO XYZ" assim')
  })
  it('compra antiga que caiu em Outras Despesas não ensina o erro', () => {
    const s = sugerir('SUPERMERCADO XYZ', [
      { descricao: 'SUPERMERCADO XYZ', categoriaId: 24, tipo: 'despesa' },
      { descricao: 'SUPERMERCADO XYZ', categoriaId: 24, tipo: 'despesa' },
    ])
    // Sem memória válida, quem resolve é o dicionário — não o "Outras" repetido.
    expect(s).toMatchObject({ categoriaId: 10, origem: 'dicionario' })
  })
  it('loja classificada de jeitos diferentes vira dúvida para confirmar', () => {
    const s = sugerir('XYZ 11.222.333/0001-81', [
      { descricao: 'XYZ 11222333000181', categoriaId: 10, tipo: 'despesa' },
      { descricao: 'XYZ 11222333000181', categoriaId: 30, tipo: 'despesa' },
    ])
    expect(s).toMatchObject({ nivel: 'duvida', origem: 'memoria' })
  })
  it('regra da pessoa continua vencendo memória e dicionário', () => {
    const s = sugerirCategoriaComConfianca({
      descricao: 'SUPERMERCADO XYZ',
      valor: -150,
      regras: [{ id: 1, palavraChave: 'supermercado xyz', categoriaId: 30, ativa: true }],
      historico: [{ descricao: 'SUPERMERCADO XYZ', categoriaId: 10, tipo: 'despesa' }],
      categorias: CATEGORIAS,
    })
    expect(s).toMatchObject({ categoriaId: 30, origem: 'regra' })
  })
})

describe('aprender corrigindo', () => {
  it('CNPJ vira a palavra-chave aprendida e casa formatado ou corrido', () => {
    expect(extrairPalavraChaveAprendizado('XYZ 11.222.333/0001-81')).toBe('11222333000181')
    const regras = [{ id: 1, palavraChave: '11222333000181', categoriaId: 10, ativa: true }]
    expect(categorizarPorRegra('OUTRO NOME 11.222.333/0001-81', regras)).toBe(10)
    expect(categorizarPorRegra('OUTRO NOME 11222333000181', regras)).toBe(10)
  })
  it('sem CNPJ, aprende o nome limpo da loja', () => {
    expect(extrairPalavraChaveAprendizado('COMPRA CARTAO SUPERMERCADO XYZ LTDA 123')).toBe('supermercado xyz')
  })
  it('semelhante previsto do mesmo CNPJ entra no plano; realizado antigo não', () => {
    const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
      id: 1, data: '2026-12-20', descricao: 'XYZ 11.222.333/0001-81', valor: 100,
      tipo: 'despesa', categoriaId: 10, contaId: 1, status: 'realizado', ...parcial,
    })
    const plano = planejarAprendizadoCategoria({
      corrigido: { ...lanc({}), categoriaAnteriorId: 24 },
      lancamentos: [
        lanc({}),
        lanc({ id: 2, descricao: 'OUTRO NOME 11222333000181', status: 'previsto', categoriaId: 24, data: '2027-01-05' }),
        lanc({ id: 3, descricao: 'XYZ 11222333000181', status: 'realizado', categoriaId: 24, data: '2026-11-01' }),
      ],
      regras: [],
      categorias: CATEGORIAS,
    })
    expect(plano).toMatchObject({ palavraChave: '11222333000181', regraAcao: 'criar', nivel: 'certa' })
    expect(plano!.semelhantesPendentes.map((s) => s.lancamentoId)).toEqual([2])
    expect(plano!.realizadosSemelhantesIgnorados).toBe(1)
  })
})

describe('fila precisam de você', () => {
  const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
    id: 1, data: '2026-12-20', descricao: 'XYZ COMERCIO', valor: 100, tipo: 'despesa',
    categoriaId: 24, contaId: 1, status: 'realizado', tags: ['banco-conectado'], ...parcial,
  })
  it('agrupa por loja só o automático sem categoria certa', () => {
    const fila = montarFilaCategorizacao({
      lancamentos: [
        lanc({ id: 1 }),
        lanc({ id: 2, data: '2026-12-22', valor: 50 }),
        lanc({ id: 3, descricao: 'SUPERMERCADO ABC', categoriaId: 24 }), // dicionário sugere, ainda na fila até aplicar
        lanc({ id: 4, descricao: 'XYZ COMERCIO', categoriaId: 10 }), // já categorizado: fora
        lanc({ id: 5, descricao: 'MANUAL OUTRAS', tags: undefined }), // manual: fora
      ],
      categorias: CATEGORIAS,
      regras: [],
    })
    expect(fila).toHaveLength(2)
    expect(fila[0]).toMatchObject({ quantidade: 2, total: 150 })
    expect(fila[0].lancamentoIds).toEqual([1, 2])
    expect(fila[1].sugestao).toMatchObject({ categoriaId: 10, origem: 'dicionario' })
  })
})
