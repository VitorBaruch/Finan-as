import { describe, expect, it } from 'vitest'
import { ehErroReferenciaOrfa, planejarReparo, type ContextoReparo } from './reparo'

const seedRegras = [
  { palavraChave: 'uber', categoriaNome: 'Transporte' },
  { palavraChave: 'ifood', categoriaNome: 'Alimentação' },
]
const seedCategorias = [
  { nome: 'Transporte', tipo: 'despesa' as const, grupo: 'Despesas Variáveis', cor: '#f59e0b', ordem: 21 },
  { nome: 'Alimentação', tipo: 'despesa' as const, grupo: 'Despesas Variáveis', cor: '#d97706', ordem: 20 },
]

function ctx(parcial: Partial<ContextoReparo> = {}): ContextoReparo {
  return {
    locais: { categorias: [], contas: [], recorrentes: [] },
    idsNaNuvem: { categorias: new Set(), contas: new Set(), recorrentes: new Set() },
    seedRegras,
    seedCategorias,
    ...parcial,
  }
}

describe('ehErroReferenciaOrfa', () => {
  it('reconhece o 23503 do print', () => {
    expect(
      ehErroReferenciaOrfa({
        code: '23503',
        message:
          'insert or update on table "regras_categorizacao" violates foreign key constraint "regras_categorizacao_categoria_id_fkey"',
      }),
    ).toBe(true)
    expect(ehErroReferenciaOrfa({ message: 'violates foreign key constraint "x"' })).toBe(true)
  })

  it('não confunde colisão nem rede', () => {
    expect(ehErroReferenciaOrfa({ code: '42501', message: 'row-level security' })).toBe(false)
    expect(ehErroReferenciaOrfa({ message: 'Failed to fetch' })).toBe(false)
    expect(ehErroReferenciaOrfa(null)).toBe(false)
  })
})

describe('planejarReparo — regras (caso do print)', () => {
  it('regra seed órfã religa para a categoria padrão existente no aparelho', () => {
    const acoes = planejarReparo(
      'regras_categorizacao',
      { id: 90, palavraChave: 'uber', categoriaId: 999, ativa: true },
      ctx({ locais: { categorias: [{ id: 21, nome: 'Transporte', tipo: 'despesa' }] } }),
    )
    expect(acoes).toEqual([
      expect.objectContaining({ tipo: 'religar', campo: 'categoriaId', de: 999, para: 21 }),
    ])
  })

  it('regra seed órfã sem a categoria no aparelho recria a categoria padrão', () => {
    const acoes = planejarReparo(
      'regras_categorizacao',
      { id: 90, palavraChave: 'ifood', categoriaId: 999, ativa: true },
      ctx(),
    )
    expect(acoes).toEqual([
      expect.objectContaining({
        tipo: 'criar-categoria',
        campo: 'categoriaId',
        nome: 'Alimentação',
        tipoCategoria: 'despesa',
        grupo: 'Despesas Variáveis',
      }),
    ])
  })

  it('regra desconhecida órfã é descartada (só ela)', () => {
    const acoes = planejarReparo(
      'regras_categorizacao',
      { id: 91, palavraChave: 'xyzqw', categoriaId: 999, ativa: true },
      ctx(),
    )
    expect(acoes).toEqual([expect.objectContaining({ tipo: 'descartar-linha' })])
  })

  it('regra íntegra não gera ação; alvo local fora da nuvem sobe antes', () => {
    const locais = { categorias: [{ id: 21, nome: 'Transporte', tipo: 'despesa' }] }
    expect(
      planejarReparo(
        'regras_categorizacao',
        { id: 1, palavraChave: 'uber', categoriaId: 21 },
        ctx({ locais, idsNaNuvem: { categorias: new Set([21]) } }),
      ),
    ).toEqual([])
    expect(
      planejarReparo('regras_categorizacao', { id: 1, palavraChave: 'uber', categoriaId: 21 }, ctx({ locais })),
    ).toEqual([expect.objectContaining({ tipo: 'subir-alvo', alvo: 'categorias', id: 21 })])
  })

  it('cópia seed religa para equivalente já na nuvem; forçado idem após 23503', () => {
    const locais = {
      categorias: [
        { id: 5, nome: 'Transporte', tipo: 'despesa' },
        { id: 500, nome: 'Transporte', tipo: 'despesa' },
      ],
    }
    const idsNaNuvem = { categorias: new Set([500]) }
    for (const forcar of [false, true]) {
      expect(
        planejarReparo(
          'regras_categorizacao',
          { id: 1, palavraChave: 'uber', categoriaId: 5 },
          ctx({ locais, idsNaNuvem, forcar }),
        ),
      ).toEqual([expect.objectContaining({ tipo: 'religar', para: 500 })])
    }
  })
})

describe('planejarReparo — lançamento nunca é descartado', () => {
  it('categoria órfã ganha fallback visível; conta órfã idem', () => {
    const acoes = planejarReparo(
      'lancamentos',
      { id: 7, tipo: 'despesa', categoriaId: 999, contaId: 888 },
      ctx(),
    )
    expect(acoes).toEqual([
      expect.objectContaining({ tipo: 'criar-categoria', nome: 'A classificar', tipoCategoria: 'despesa' }),
      expect.objectContaining({ tipo: 'criar-conta', nome: 'Conta a classificar' }),
    ])
  })

  it('receita órfã ganha fallback de receita; transferência anula categoria', () => {
    expect(
      planejarReparo('lancamentos', { id: 7, tipo: 'receita', categoriaId: 999, contaId: 1 }, ctx({
        locais: { contas: [{ id: 1, nome: 'Carteira', tipo: 'carteira' }] },
        idsNaNuvem: { contas: new Set([1]) },
      })),
    ).toEqual([expect.objectContaining({ tipo: 'criar-categoria', tipoCategoria: 'receita' })])
    expect(
      planejarReparo(
        'lancamentos',
        { id: 7, tipo: 'transferencia', categoriaId: 999, contaId: 1, contaDestinoId: 777, recorrenteId: 666 },
        ctx({
          locais: { contas: [{ id: 1, nome: 'Carteira', tipo: 'carteira' }] },
          idsNaNuvem: { contas: new Set([1]) },
        }),
      ),
    ).toEqual([
      expect.objectContaining({ tipo: 'anular', campo: 'categoriaId' }),
      expect.objectContaining({ tipo: 'anular', campo: 'contaDestinoId' }),
      expect.objectContaining({ tipo: 'anular', campo: 'recorrenteId' }),
    ])
  })

  it('lançamento sem categoria (válido) não gera ação', () => {
    expect(
      planejarReparo('lancamentos', { id: 7, tipo: 'despesa', contaId: 1 }, ctx({
        locais: { contas: [{ id: 1, nome: 'Carteira', tipo: 'carteira' }] },
        idsNaNuvem: { contas: new Set([1]) },
      })),
    ).toEqual([])
  })
})

describe('planejarReparo — demais tabelas', () => {
  it('recorrente/orçamento/meta órfãos ganham fallback, nunca descarte', () => {
    expect(
      planejarReparo('recorrentes', { id: 1, tipo: 'despesa', categoriaId: 9, contaId: 8 }, ctx()),
    ).toEqual([
      expect.objectContaining({ tipo: 'criar-categoria' }),
      expect.objectContaining({ tipo: 'criar-conta' }),
    ])
    expect(planejarReparo('orcamentos', { id: 1, categoriaId: 9 }, ctx())).toEqual([
      expect.objectContaining({ tipo: 'criar-categoria', nome: 'A classificar' }),
    ])
    expect(planejarReparo('metas', { id: 1, contaId: 8 }, ctx())).toEqual([
      expect.objectContaining({ tipo: 'criar-conta' }),
    ])
  })

  it('categorias permitidas da conta são filtradas para as existentes', () => {
    const acoes = planejarReparo(
      'contas',
      { id: 1, nome: 'Cartão', tipo: 'cartao', categoriasPermitidasIds: [21, 999] },
      ctx({
        locais: { categorias: [{ id: 21, nome: 'Transporte', tipo: 'despesa' }] },
        idsNaNuvem: { categorias: new Set([21]) },
      }),
    )
    expect(acoes).toEqual([
      expect.objectContaining({ tipo: 'filtrar-array', campo: 'categoriasPermitidasIds', manter: [21] }),
    ])
  })

  it('forçado sem equivalente: regra seed recria categoria em vez de subir alvo que a FK recusou', () => {
    const acoes = planejarReparo(
      'regras_categorizacao',
      { id: 1, palavraChave: 'uber', categoriaId: 5 },
      ctx({
        locais: { categorias: [{ id: 5, nome: 'Transporte', tipo: 'despesa' }] },
        forcar: true,
      }),
    )
    // Recria a categoria padrão (id novo no executor) — nunca religar para
    // o id que a FK acabou de recusar, nem descartar regra seed conhecida.
    expect(acoes).toEqual([
      expect.objectContaining({ tipo: 'criar-categoria', nome: 'Transporte' }),
    ])
  })
})
