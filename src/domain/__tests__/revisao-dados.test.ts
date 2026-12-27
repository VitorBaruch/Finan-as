import { describe, expect, it } from 'vitest'
import {
  agruparCategoriasSemLimite,
  detectarContasDuplicadas,
  detectarLancamentosProvaveisDuplicados,
  detectarPixEntrePessoas,
  ehMovimentoEntrePessoas,
  pessoaDoPix,
  revisarDados,
  saldosComPessoas,
  sugerirNaturezaPix,
  tagsClassificacaoEntrePessoas,
} from '../revisaoDados'
import { calcularDRE } from '../reports'
import { calcularLivrePorDia } from '../livrePorDia'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  id: 1, data: '2026-12-10', descricao: 'x', valor: 100, tipo: 'despesa',
  contaId: 1, status: 'realizado', ...p,
})
const cat = (p: Partial<Categoria>): Categoria => ({
  id: 1, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1, ...p,
})
const conta = (p: Partial<ContaFinanceira>): ContaFinanceira => ({
  id: 1, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#000', ...p,
})

describe('auditoria Gemini 2ª rodada — duplicidades', () => {
  it('Alimentação duplicada agrupa no sem_limite e é detectada', () => {
    const categorias = [cat({ id: 10 }), cat({ id: 31, nome: ' alimentação ' })]
    const lancamentos = [
      lanc({ id: 1, categoriaId: 10, valor: 200.28 }),
      lanc({ id: 2, categoriaId: 31, valor: 153.95 }),
    ]
    const semLimite = agruparCategoriasSemLimite(categorias, [], lancamentos, '2026-12')
    expect(semLimite).toHaveLength(1)
    expect(semLimite[0]).toMatchObject({ categoria: 'Alimentação', duplicada: true, projetado: 354.23 })
    expect(semLimite[0].categoriaIds).toEqual([10, 31])
    expect(revisarDados([], categorias, lancamentos).categoriasDuplicadas).toHaveLength(1)
  })

  it('contas de seed duplicadas (Carteira 1/27, Conta Corrente 2/28) são detectadas; arquivada fora', () => {
    const contas = [
      conta({ id: 1 }), conta({ id: 27 }),
      conta({ id: 2, nome: 'Conta Corrente', tipo: 'corrente' }),
      conta({ id: 28, nome: 'Conta Corrente', tipo: 'corrente' }),
      conta({ id: 29, nome: 'Nubank', tipo: 'corrente' }),
      conta({ id: 30, arquivada: true }),
    ]
    const grupos = detectarContasDuplicadas(contas)
    expect(grupos.map((g) => g.nome).sort()).toEqual(['Carteira', 'Conta Corrente'])
  })

  it('aluguel triplicado vira um grupo provável, sem apagar nada', () => {
    const lancamentos = [
      lanc({ id: 353, data: '2026-12-10', descricao: 'Pix para Alberta Cecília', valor: 600, categoriaId: 5 }),
      lanc({ id: 409, data: '2026-12-26', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 418, data: '2026-12-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
    ]
    const grupos = detectarLancamentosProvaveisDuplicados(lancamentos)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].lancamentos.map((l) => l.id)).toEqual([353, 418, 409])
    expect(grupos[0].temPrevistoERealizado).toBe(true)
  })

  it('recorrência mensal legítima em meses diferentes não é duplicidade', () => {
    const lancamentos = [
      lanc({ id: 1, data: '2026-11-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 2, data: '2026-12-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
    ]
    expect(detectarLancamentosProvaveisDuplicados(lancamentos)).toHaveLength(0)
  })

  it('livre negativo expõe déficit e livre seguro travado em 0', () => {
    const contas = [conta({ id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0 })]
    const lancamentos = [
      lanc({ id: 1, data: '2027-01-08', descricao: 'Salário', valor: 772.52, tipo: 'receita', status: 'previsto' }),
      lanc({ id: 2, data: '2026-12-20', descricao: 'Contas', valor: 2946.43, status: 'previsto' }),
    ]
    const r = calcularLivrePorDia(contas, lancamentos, new Date(2026, 11, 27))
    expect(r.livre).toBe(-2173.91)
    expect(r.livrePorDia).toBeLessThan(0)
    expect(r.livrePorDiaSeguro).toBe(0)
    expect(r.deficitAteReceita).toBe(2173.91)
  })
})

describe('Pix entre pessoas da família', () => {
  const pixNicole = [
    lanc({ id: 1, data: '2026-12-03', descricao: 'Pix recebido de Nicole', valor: 1610, tipo: 'receita', categoriaId: 90 }),
    lanc({ id: 2, data: '2026-12-05', descricao: 'Pix enviado para Nicole', valor: 832, categoriaId: 91 }),
  ]
  const pixMae = [
    lanc({ id: 3, data: '2026-12-02', descricao: 'Pix recebido de Celia Maria Sirino', valor: 510, tipo: 'receita', categoriaId: 90 }),
    lanc({ id: 4, data: '2026-12-20', descricao: 'Pix enviado para Celia Maria Sirino', valor: 250, categoriaId: 91 }),
  ]

  it('detecta vai-e-vem e sugere acerto para titular, empréstimo para fora', () => {
    const achados = detectarPixEntrePessoas([...pixNicole, ...pixMae])
    expect(achados).toHaveLength(2)
    const nicole = achados.find((a) => a.pessoa === 'Nicole')!
    expect(nicole).toMatchObject({ recebido: 1610, enviado: 832, liquido: 778 })
    expect(sugerirNaturezaPix(nicole, ['Vitor Baruch', 'Nicole']).natureza).toBe('acerto')
    const mae = achados.find((a) => a.pessoa.startsWith('Celia'))!
    expect(sugerirNaturezaPix(mae, ['Vitor Baruch', 'Nicole']).natureza).toBe('emprestimo')
    expect(pessoaDoPix('Compra no mercado')).toBeNull()
  })

  it('acerto classificado sai do DRE; empréstimo vira dívida e devolução abate', () => {
    const categorias = [
      cat({ id: 90, nome: 'Outras Receitas', tipo: 'receita' }),
      cat({ id: 91, nome: 'Outras Despesas' }),
    ]
    const classificados = [
      { ...pixNicole[0], tags: tagsClassificacaoEntrePessoas(pixNicole[0], 'acerto', 'Nicole') },
      { ...pixNicole[1], tags: tagsClassificacaoEntrePessoas(pixNicole[1], 'acerto', 'Nicole') },
      { ...pixMae[0], tags: tagsClassificacaoEntrePessoas(pixMae[0], 'emprestimo', 'Celia Maria Sirino') },
      { ...pixMae[1], tags: tagsClassificacaoEntrePessoas(pixMae[1], 'devolucao', 'Celia Maria Sirino') },
    ]
    expect(classificados.every(ehMovimentoEntrePessoas)).toBe(true)
    const dre = calcularDRE(classificados, categorias, '2026-12')
    expect(dre.totalReceitas).toBe(0)
    expect(dre.totalDespesas).toBe(0)

    const saldos = saldosComPessoas(classificados)
    const mae = saldos.find((s) => s.pessoa.startsWith('Celia'))!
    expect(mae.deveParaPessoa).toBe(260)
    expect(mae.saldoEmprestimo).toBe(-260)
    expect(mae.texto).toContain('deve para')
    const nicole = saldos.find((s) => s.pessoa === 'Nicole')!
    expect(nicole).toMatchObject({ acertoRecebido: 1610, acertoEnviado: 832, saldoEmprestimo: 0 })
  })
})
