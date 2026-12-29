import { describe, expect, it } from 'vitest'
import { cacarVazamentos } from '../cacaVazamentos'
import { detectarAssinaturas } from '../assinaturas'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

let seq = 0
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: ++seq, data: '2026-12-10', descricao: 'Netflix', valor: 40,
  tipo: 'despesa', categoriaId: 1, contaId: 9, status: 'realizado', ...parcial,
})
const meses = (descricao: string, valor: number, datas: string[], extra: Partial<Lancamento> = {}) =>
  datas.map((data) => lanc({ descricao, valor, data, ...extra }))
const HOJE = '2026-12-29'
const contas: ContaFinanceira[] = [
  { id: 9, nome: 'Cartão Nubank', tipo: 'cartao', saldoInicial: 0, cor: '#000', diaFechamentoFatura: 20, diaVencimentoFatura: 5 },
  { id: 2, nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#111' },
]
const categorias: Categoria[] = [
  { id: 1, nome: 'Assinaturas', tipo: 'despesa', grupo: 'Lazer', cor: '#000', ordem: 1 },
  { id: 2, nome: 'Alimentação', tipo: 'despesa', grupo: 'Casa', cor: '#111', ordem: 2 },
]

describe('cacarVazamentos', () => {
  it('agrega sinais e conta economia uma vez por assinatura', () => {
    // Netflix com aumento E decisão revisar: economia é o valor cheio uma vez,
    // não aumento + valor cheio.
    const dados = [
      ...meses('Netflix', 30, ['2026-10-10', '2026-11-10']),
      lanc({ descricao: 'Netflix', valor: 40, data: '2026-12-10' }),
    ]
    const [netflix] = detectarAssinaturas(dados, { hoje: HOJE, contas })
    const resultado = cacarVazamentos({
      hoje: HOJE, contas, categorias, lancamentos: dados,
      opcoesAssinaturas: { decisoes: { [netflix.chave]: 'revisar' } },
    })
    expect(resultado.itens.some((i) => i.tipo === 'aumento_assinatura')).toBe(true)
    expect(resultado.itens.some((i) => i.tipo === 'assinatura_para_revisar')).toBe(true)
    expect(resultado.economiaPotencialMensalCentavos).toBe(4000)
    expect(resultado.economiaPotencialAnualCentavos).toBe(48000)
    const contados = resultado.itens.filter((i) => i.contadaNaEconomia)
    expect(contados).toHaveLength(1)
  })

  it('duplicidade conta só uma das duas, sem somar revisão das duas', () => {
    const dados = [
      ...meses('Netflix', 40, ['2026-11-10', '2026-12-10'], { contaId: 9 }),
      ...meses('Netflix.com', 40, ['2026-11-12', '2026-12-12'], { contaId: 2 }),
    ]
    const resultado = cacarVazamentos({ hoje: HOJE, contas, categorias, lancamentos: dados })
    const duplicidades = resultado.itens.filter((i) => i.tipo === 'duplicidade_parecida')
    expect(duplicidades).toHaveLength(1)
    expect(resultado.economiaPotencialMensalCentavos).toBe(4000)
  })

  it('categoria fora do padrão soma só quando não há assinatura contada nela', () => {
    const dados = [
      // Alimentação: média 500, mês atual 900 (diferença 400).
      lanc({ descricao: 'Mercado A', valor: 500, categoriaId: 2, contaId: 2, data: '2026-10-05' }),
      lanc({ descricao: 'Mercado B', valor: 500, categoriaId: 2, contaId: 2, data: '2026-11-05' }),
      lanc({ descricao: 'Mercado C', valor: 900, categoriaId: 2, contaId: 2, data: '2026-12-05' }),
    ]
    const resultado = cacarVazamentos({ hoje: HOJE, contas, categorias, lancamentos: dados })
    const item = resultado.itens.find((i) => i.tipo === 'categoria_fora_padrao')
    expect(item?.contadaNaEconomia).toBe(true)
    expect(resultado.economiaPotencialMensalCentavos).toBe(40000)
  })

  it('parcelamento acabando é alívio, não economia', () => {
    const dados = [
      lanc({ descricao: 'Geladeira (9/10)', valor: 300, data: '2027-01-10', status: 'previsto', numeroParcela: 9 }),
      lanc({ descricao: 'Geladeira (10/10)', valor: 300, data: '2027-02-10', status: 'previsto', numeroParcela: 10 }),
    ]
    const resultado = cacarVazamentos({ hoje: HOJE, contas, categorias, lancamentos: dados })
    expect(resultado.itens.some((i) => i.tipo === 'parcelamento_acabando')).toBe(true)
    expect(resultado.alivioParcelamentosMensalCentavos).toBe(30000)
    expect(resultado.economiaPotencialMensalCentavos).toBe(0)
  })

  it('pós-cancelamento e trial entram com severidade alta no topo', () => {
    const dados = [
      ...meses('Globoplay', 25, ['2026-10-08', '2026-11-08', '2026-12-08']),
      lanc({ descricao: 'Duolingo trial', valor: 0, data: '2026-11-01', contaId: 2 }),
      lanc({ descricao: 'Duolingo', valor: 30, data: '2026-12-01', contaId: 2 }),
      lanc({ descricao: 'Duolingo', valor: 30, data: '2026-12-29', contaId: 2 }),
    ]
    const [globoplay] = detectarAssinaturas(dados, { hoje: HOJE, contas })
      .filter((a) => a.nome === 'Globoplay')
    const resultado = cacarVazamentos({
      hoje: HOJE, contas, categorias, lancamentos: dados,
      opcoesAssinaturas: { decisoes: { [globoplay.chave]: { decisao: 'cancelar', em: '2026-11-20' } } },
    })
    expect(resultado.itens[0].severidade).toBe('alta')
    expect(resultado.itens.some((i) => i.tipo === 'cobranca_apos_cancelamento')).toBe(true)
    expect(resultado.itens.some((i) => i.tipo === 'trial_virou_cobranca')).toBe(true)
    expect(resultado.economiaPotencialMensalCentavos).toBe(2500 + 3000)
  })

  it('revisão guiada tem passos com estado e progresso', () => {
    const resultado = cacarVazamentos({
      hoje: HOJE, contas, categorias,
      lancamentos: meses('Netflix', 40, ['2026-11-10', '2026-12-10']),
      fontesFrescor: [{ nome: 'Nubank', fonte: 'pluggy', atualizadoEm: '2026-12-29T08:00:00.000Z' }],
      agora: '2026-12-29T12:00:00.000Z',
    })
    expect(resultado.passosRevisao.map((p) => p.id)).toEqual([
      'frescor', 'categorizacao', 'assinaturas', 'contas-esperadas', 'cartoes',
    ])
    expect(resultado.progressoRevisao.total).toBe(5)
    expect(resultado.passosRevisao.find((p) => p.id === 'frescor')?.estado).toBe('concluido')
    expect(resultado.resumoTexto).toMatch(/Nenhum vazamento|Economia potencial/)
    // Sub-resultados expostos para UI/MCP/widgets reaproveitarem.
    expect(resultado.assinaturas).toHaveLength(1)
    expect(resultado.centralCartoes.cartoes).toHaveLength(1)
    expect(resultado.contasEsperadas.total).toBeGreaterThan(0)
    expect(resultado.frescor.nivelGeral).toBe('fresco')
  })

  it('vazio honesto: sem dados, sem economia inventada', () => {
    const resultado = cacarVazamentos({ hoje: HOJE, contas: [], categorias: [], lancamentos: [] })
    expect(resultado.itens).toEqual([])
    expect(resultado.economiaPotencialMensalCentavos).toBe(0)
    expect(resultado.resumoTexto).toMatch(/Nenhum vazamento/)
  })
})
