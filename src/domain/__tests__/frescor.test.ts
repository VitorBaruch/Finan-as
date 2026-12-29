import { describe, expect, it } from 'vitest'
import { avaliarFrescor, fonteDoLancamento, pendenciasCategorizacao } from '../frescor'
import type { Categoria, Lancamento } from '../types'

let seq = 0
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: ++seq, data: '2026-12-28', descricao: 'Compra', valor: 50,
  tipo: 'despesa', categoriaId: 1, contaId: 2, status: 'realizado', ...parcial,
})
const AGORA = '2026-12-29T12:00:00.000Z'
const categorias: Categoria[] = [
  { id: 1, nome: 'Alimentação', tipo: 'despesa', grupo: 'Casa', cor: '#000', ordem: 1 },
  { id: 99, nome: 'Outras despesas', tipo: 'despesa', grupo: 'Outros', cor: '#999', ordem: 99 },
]

describe('fonteDoLancamento', () => {
  it('distingue Pluggy, notificação provisória, importação e manual', () => {
    expect(fonteDoLancamento({ tags: ['banco-conectado'] })).toEqual({ fonte: 'pluggy', provisoria: false })
    expect(fonteDoLancamento({ tags: ['notificacao-banco', 'provisorio-aguardando-pluggy'] }))
      .toEqual({ fonte: 'notificacao', provisoria: true })
    // Conciliado: origem notificação, estado já é do banco.
    expect(fonteDoLancamento({ tags: ['notificacao-banco', 'banco-conectado'] }))
      .toEqual({ fonte: 'pluggy', provisoria: false })
    expect(fonteDoLancamento({ observacao: 'Importado do extrato' }).fonte).toBe('importacao')
    expect(fonteDoLancamento({})).toEqual({ fonte: 'manual', provisoria: false })
  })
})

describe('avaliarFrescor', () => {
  it('idade, nível e banco atrasado a partir de carimbos informados', () => {
    const frescor = avaliarFrescor({
      agora: AGORA, lancamentos: [],
      fontes: [
        { contaId: 2, nome: 'Nubank', fonte: 'pluggy', atualizadoEm: '2026-12-24T12:00:00.000Z' },
        { nome: 'Manual', fonte: 'manual', atualizadoEm: '2026-12-29T10:00:00.000Z' },
      ],
    })
    const pluggy = frescor.fontes.find((f) => f.fonte === 'pluggy')!
    expect(pluggy.idadeHoras).toBe(120)
    expect(pluggy.nivel).toBe('atrasado')
    expect(frescor.bancoAtrasado).toBe(true)
    expect(frescor.nivelGeral).toBe('atrasado')
    expect(frescor.mensagem).toMatch(/uma vez por dia/)
    expect(frescor.atualizadoEmMaisRecente).toBe('2026-12-29T10:00:00.000Z')
  })

  it('fresco dentro de 36h, atenção até 96h, sem carimbo é sem_dado', () => {
    const frescor = avaliarFrescor({
      agora: AGORA, lancamentos: [],
      fontes: [
        { nome: 'A', fonte: 'pluggy', atualizadoEm: '2026-12-28T12:00:00.000Z' },
        { nome: 'B', fonte: 'pluggy', atualizadoEm: '2026-12-26T12:00:00.000Z' },
        { nome: 'C', fonte: 'pluggy', atualizadoEm: null },
      ],
    })
    expect(frescor.fontes.find((f) => f.nome === 'A')?.nivel).toBe('fresco')
    expect(frescor.fontes.find((f) => f.nome === 'B')?.nivel).toBe('atencao')
    expect(frescor.fontes.find((f) => f.nome === 'C')?.nivel).toBe('sem_dado')
    expect(frescor.fontes.find((f) => f.nome === 'C')?.idadeHoras).toBeNull()
  })

  it('carimbo futuro é sinalizado, não vira idade negativa silenciosa', () => {
    const frescor = avaliarFrescor({
      agora: AGORA, lancamentos: [],
      fontes: [{ nome: 'Banco', fonte: 'pluggy', atualizadoEm: '2027-01-05T12:00:00.000Z' }],
    })
    expect(frescor.fontes[0].carimboFuturo).toBe(true)
    expect(frescor.fontes[0].nivel).toBe('atencao')
  })

  it('sem fontes informadas, deriva por conta do lançamento mais recente', () => {
    const frescor = avaliarFrescor({
      agora: AGORA, categorias,
      contas: [{ id: 2, nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#000' }],
      lancamentos: [
        lanc({ data: '2026-12-20', tags: ['banco-conectado'] }),
        lanc({ data: '2026-12-28', tags: ['banco-conectado'] }),
      ],
    })
    expect(frescor.fontes).toHaveLength(1)
    expect(frescor.fontes[0].nome).toBe('Conta Corrente')
    expect(frescor.fontes[0].fonte).toBe('pluggy')
    expect(frescor.fontes[0].idadeDias).toBe(1)
  })

  it('provisórios de notificação contados com total e mais antigo', () => {
    const frescor = avaliarFrescor({
      agora: AGORA, categorias,
      lancamentos: [
        lanc({ valor: 30, data: '2026-12-27', tags: ['notificacao-banco', 'provisorio-aguardando-pluggy'] }),
        lanc({ valor: 45.5, data: '2026-12-28', tags: ['notificacao-banco', 'provisorio-aguardando-pluggy'] }),
        lanc({ valor: 100, data: '2026-12-28', tags: ['banco-conectado'] }),
      ],
    })
    expect(frescor.provisorios.quantidade).toBe(2)
    expect(frescor.provisorios.totalCentavos).toBe(7550)
    expect(frescor.provisorios.maisAntigoISO).toBe('2026-12-27')
  })

  it('pendências de categorização reutilizam a fila existente', () => {
    const pendencias = pendenciasCategorizacao(
      [
        lanc({ descricao: 'LOJA XYZ', categoriaId: 99, tags: ['banco-conectado'], valor: 70 }),
        lanc({ descricao: 'LOJA XYZ', categoriaId: 99, tags: ['banco-conectado'], valor: 30, data: '2026-12-27' }),
        lanc({ descricao: 'Mercado', categoriaId: 1, tags: ['banco-conectado'], valor: 200 }),
        // Manual em "Outras" foi escolha da pessoa: fora da fila.
        lanc({ descricao: 'Manual', categoriaId: 99, valor: 10 }),
      ],
      categorias,
    )
    expect(pendencias.quantidadeLancamentos).toBe(2)
    expect(pendencias.quantidadeGrupos).toBe(1)
    expect(pendencias.totalCentavos).toBe(10000)
    expect(pendencias.maisAntigaISO).toBe('2026-12-27')
  })
})
