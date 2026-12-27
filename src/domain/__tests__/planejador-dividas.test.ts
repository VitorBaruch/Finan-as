import { describe, expect, it } from 'vitest'
import {
  ESTADO_PLANO_PADRAO,
  acompanhamento,
  alertasDividas,
  aplicarEstadoPlano,
  calcularMargemSeguranca,
  compararEstrategias,
  estimarEssenciais,
  listarDividas,
  progressoReal,
  renegociacao,
  simularQuitacaoDividas,
  sugerirEssenciais,
  type DividaEntrada,
  type EstadoPlanoDividas,
} from '../planejadorDividas'
import { saldoConta } from '../reports'
import type { Categoria, ContaFinanceira, ItemPatrimonial, Lancamento, LancamentoRecorrente } from '../types'

const referencia = new Date(2026, 11, 26) // 26/12/2026 — meses fechados: set, out, nov/2026

const conta: ContaFinanceira = { id: 1, nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#000' }

/** Plano de contas padrão (seed) sem nenhuma marcação de essencial — o caso do print. */
function categoriasSeed(): Categoria[] {
  const base = { tipo: 'despesa' as const, cor: '#000' }
  return [
    { id: 1, nome: 'Salário', tipo: 'receita', grupo: 'Receitas Fixas', cor: '#000', ordem: 1 },
    { ...base, id: 10, nome: 'Moradia (aluguel/condomínio)', grupo: 'Despesas Fixas', ordem: 10 },
    { ...base, id: 11, nome: 'Contas (água/luz/internet)', grupo: 'Despesas Fixas', ordem: 11 },
    { ...base, id: 12, nome: 'Educação', grupo: 'Despesas Fixas', ordem: 12 },
    { ...base, id: 13, nome: 'Saúde / Plano de Saúde', grupo: 'Despesas Fixas', ordem: 13 },
    { ...base, id: 14, nome: 'Assinaturas', grupo: 'Despesas Fixas', ordem: 14 },
    { ...base, id: 20, nome: 'Alimentação', grupo: 'Despesas Variáveis', ordem: 20 },
    { ...base, id: 21, nome: 'Transporte', grupo: 'Despesas Variáveis', ordem: 21 },
    { ...base, id: 22, nome: 'Lazer', grupo: 'Despesas Variáveis', ordem: 22 },
    { ...base, id: 23, nome: 'Vestuário', grupo: 'Despesas Variáveis', ordem: 23 },
    { ...base, id: 24, nome: 'Outras Despesas', grupo: 'Despesas Variáveis', ordem: 24 },
    { ...base, id: 30, nome: 'Fatura de Cartão', grupo: 'Despesas Financeiras', ordem: 30, financeira: true },
    { ...base, id: 31, nome: 'Empréstimos / Financiamentos', grupo: 'Despesas Financeiras', ordem: 31, financeira: true },
  ]
}

function lanc(parcial: Partial<Lancamento>): Lancamento {
  return { data: '2026-11-10', descricao: 'x', valor: 100, tipo: 'despesa', contaId: 1, status: 'realizado', ...parcial }
}

describe('sugerirEssenciais', () => {
  it('sem marcação nenhuma, sugere moradia/contas/educação/saúde/alimentação/transporte — nunca lazer, vestuário, assinaturas nem financeira', () => {
    const sugestoes = sugerirEssenciais(categoriasSeed(), [], referencia)
    expect(sugestoes.map((s) => s.categoria.nome).sort()).toEqual(
      [
        'Alimentação',
        'Contas (água/luz/internet)',
        'Educação',
        'Moradia (aluguel/condomínio)',
        'Saúde / Plano de Saúde',
        'Transporte',
      ].sort(),
    )
    expect(sugestoes.every((s) => s.motivo.length > 0)).toBe(true)
  })

  it('não sugere de novo categoria já marcada como essencial', () => {
    const categorias = categoriasSeed().map((c) => (c.id === 20 ? { ...c, essencial: true } : c))
    const nomes = sugerirEssenciais(categorias, [], referencia).map((s) => s.categoria.nome)
    expect(nomes).not.toContain('Alimentação')
    expect(nomes).toContain('Moradia (aluguel/condomínio)')
  })

  it('gasto médio divide pelos meses com movimento, não por 3 fixo', () => {
    const sugestoes = sugerirEssenciais(
      categoriasSeed(),
      [
        lanc({ data: '2026-10-10', valor: 600, categoriaId: 20 }),
        lanc({ data: '2026-11-10', valor: 900, categoriaId: 20 }),
        lanc({ data: '2026-12-10', valor: 5000, categoriaId: 20 }), // mês corrente fora da média
      ],
      referencia,
    )
    const alimentacao = sugestoes.find((s) => s.categoria.id === 20)!
    expect(alimentacao.gastoMedioMensal).toBe(750) // (600+900)/2 meses com movimento
  })
})

describe('estimarEssenciais e margem de segurança', () => {
  const lancamentos = [
    lanc({ data: '2026-11-05', valor: 1000, categoriaId: 10 }), // moradia
    lanc({ data: '2026-11-10', valor: 800, categoriaId: 20 }), // alimentação
    lanc({ data: '2026-11-12', valor: 400, categoriaId: 22 }), // lazer não entra
    lanc({ data: '2026-11-01', valor: 4000, tipo: 'receita', categoriaId: 1 }),
  ]

  it('sem marcação, estima pelo gasto real das sugeridas (não fica R$ 0)', () => {
    const estimativa = estimarEssenciais([conta], lancamentos, categoriasSeed(), referencia)
    expect(estimativa.fonte).toBe('estimativa')
    expect(estimativa.valorMensal).toBe(1800)
    expect(estimativa.categoriasConsideradas).toBe(6)
    expect(estimativa.mesesMedia).toBe(1)
  })

  it('com marcação, usa só as marcadas', () => {
    const categorias = categoriasSeed().map((c) => (c.id === 10 ? { ...c, essencial: true } : c))
    const estimativa = estimarEssenciais([conta], lancamentos, categorias, referencia)
    expect(estimativa).toMatchObject({ fonte: 'marcadas', valorMensal: 1000, categoriasConsideradas: 1 })
  })

  it('sem gasto realizado na janela, sem-dados com 0', () => {
    const estimativa = estimarEssenciais([conta], [], categoriasSeed(), referencia)
    expect(estimativa).toMatchObject({ fonte: 'sem-dados', valorMensal: 0 })
  })

  it('conta em moeda estrangeira fica fora da estimativa', () => {
    const contaUSD: ContaFinanceira = { id: 2, nome: 'Dólar', tipo: 'corrente', saldoInicial: 0, cor: '#000', moeda: 'USD' }
    const estimativa = estimarEssenciais(
      [conta, contaUSD],
      [...lancamentos, lanc({ data: '2026-11-06', valor: 9999, categoriaId: 10, contaId: 2 })],
      categoriasSeed(),
      referencia,
    )
    expect(estimativa.valorMensal).toBe(1800)
  })

  it('renda média não dilui por mês vazio: receita em 2 dos 3 meses divide por 2', () => {
    const margem = calcularMargemSeguranca(
      [conta],
      [
        lanc({ data: '2026-09-01', valor: 3000, tipo: 'receita', categoriaId: 1 }),
        // outubro sem receita
        lanc({ data: '2026-11-01', valor: 6000, tipo: 'receita', categoriaId: 1 }),
        lanc({ data: '2026-11-05', valor: 1500, categoriaId: 10 }),
      ],
      categoriasSeed(),
      500,
      referencia,
    )
    expect(margem.rendaLiquidaMedia).toBe(4500) // (3000+6000)/2, não /3
    expect(margem.mesesRenda).toBe(2)
    expect(margem.despesasEssenciais).toBe(1500)
    expect(margem.fonteEssenciais).toBe('estimativa')
    expect(margem.valorMaximoSeguro).toBe(2500) // 4500 - 1500 - 500
  })

  it('sem receita na janela, renda 0 e margem 0 (nunca negativa)', () => {
    const margem = calcularMargemSeguranca([conta], lancamentos.slice(0, 3), categoriasSeed(), 0, referencia)
    expect(margem.rendaLiquidaMedia).toBe(0)
    expect(margem.mesesRenda).toBe(0)
    expect(margem.valorMaximoSeguro).toBe(0)
  })
})

describe('listarDividas', () => {
  const cartao: ContaFinanceira = {
    id: 2, nome: 'Cartão Nubank', tipo: 'cartao', saldoInicial: 0, cor: '#000',
    diaFechamentoFatura: 20, diaVencimentoFatura: 5,
  }
  const itens: ItemPatrimonial[] = [
    { id: 7, nome: 'Empréstimo pessoal', tipo: 'passivo', categoria: 'emprestimo', classificacao: 'circulante', valor: 3000, taxaJurosMensal: 3, valorOriginal: 5000 },
    { id: 8, nome: 'Carro', tipo: 'ativo', categoria: 'veiculo', classificacao: 'nao_circulante', valor: 40000 },
  ]
  const parcelada: LancamentoRecorrente = {
    id: 5, descricao: 'Geladeira', valor: 200, tipo: 'despesa', categoriaId: 24, contaId: 1,
    diaDoMes: 10, dataInicio: '2026-10-10', totalParcelas: 6, ativo: true,
  }
  const lancamentos: Lancamento[] = [
    lanc({ id: 100, data: '2026-12-10', valor: 1000, contaId: 2, categoriaId: 20 }), // fatura do cartão
    lanc({ id: 101, data: '2026-12-05', valor: 300, contaId: 2, status: 'previsto', categoriaId: 20 }), // prevista vencida no cartão: já está na fatura, não duplica
    lanc({ id: 102, data: '2026-12-10', valor: 200, status: 'previsto', recorrenteId: 5, numeroParcela: 3 }), // parcela vencida: entra na parcelada, não como vencida
    lanc({ id: 103, data: '2027-01-10', valor: 200, status: 'previsto', recorrenteId: 5, numeroParcela: 4 }),
    lanc({ id: 104, data: '2026-11-26', valor: 450, status: 'previsto', descricao: 'Aluguel atrasado', categoriaId: 10 }), // vencida de verdade, 30 dias
    lanc({ id: 105, data: '2027-01-15', valor: 900, status: 'previsto', descricao: 'Conta futura', categoriaId: 11 }), // ainda não venceu
  ]

  it('junta patrimônio, cartão, parcelada, vencida e manual sem duplicar', () => {
    const dividas = listarDividas([conta, cartao], lancamentos, itens, [], saldoConta, [parcelada], [
      { id: 'abc', nome: 'Devo pro cunhado', saldoDevedor: 700, taxaJurosMensal: 0, parcelaMensal: 100, vencimento: '2026-12-01' },
    ], referencia)

    const porChave = new Map(dividas.map((d) => [d.chave, d]))
    expect([...porChave.keys()].sort()).toEqual(
      ['conta-2', 'item-7', 'manual-abc', 'parcelada-5', 'vencida-104'].sort(),
    )

    expect(porChave.get('item-7')).toMatchObject({ origem: 'emprestimo', saldoDevedor: 3000, taxaJurosMensal: 3, diasAtraso: 0 })
    expect(porChave.get('conta-2')).toMatchObject({ origem: 'cartao', saldoDevedor: 1000, vencimento: '2027-02-05', diasAtraso: 0 })
    // Parcelada: previstas 200 (dez, vencida) + 200 (jan) + fev e mar ainda não geradas = 800
    expect(porChave.get('parcelada-5')).toMatchObject({
      origem: 'parcelada', saldoDevedor: 800, parcelaMensal: 200, valorOriginal: 1200,
      vencimento: '2026-12-10', diasAtraso: 16,
    })
    expect(porChave.get('vencida-104')).toMatchObject({ origem: 'vencida', saldoDevedor: 450, diasAtraso: 30 })
    expect(porChave.get('manual-abc')).toMatchObject({ origem: 'manual', saldoDevedor: 700, parcelaMensal: 100, diasAtraso: 25 })
  })

  it('parcelada sem nenhum previsto calcula as ocorrências restantes', () => {
    const dividas = listarDividas([conta], [], [], [], saldoConta, [parcelada], [], referencia)
    // out/nov/dez já passaram; restam jan/fev/mar = 3 x 200
    expect(dividas).toHaveLength(1)
    expect(dividas[0]).toMatchObject({ saldoDevedor: 600, vencimento: '2027-01-10', diasAtraso: 0 })
  })

  it('parcelada quitada e cartão sem saldo não entram', () => {
    const quitada: LancamentoRecorrente = { ...parcelada, id: 6, dataInicio: '2026-01-10', totalParcelas: 3 }
    const dividas = listarDividas([conta, cartao], [], [], [], saldoConta, [quitada], [], referencia)
    expect(dividas).toEqual([])
  })
})

function divida(parcial: Partial<DividaEntrada>): DividaEntrada {
  return {
    chave: 'd', nome: 'Dívida', saldoDevedor: 1000, taxaJurosMensal: 0,
    origem: 'manual', diasAtraso: 0, ...parcial,
  }
}

describe('simularQuitacaoDividas', () => {
  const dividas = [
    divida({ chave: 'a', nome: 'Cartão caro', saldoDevedor: 1000, taxaJurosMensal: 10, parcelaMensal: 100, origem: 'cartao' }),
    divida({ chave: 'b', nome: 'Parcelada', saldoDevedor: 500, taxaJurosMensal: 1, parcelaMensal: 50, origem: 'parcelada', valorOriginal: 1000 }),
    divida({ chave: 'c', nome: 'Conta vencida', saldoDevedor: 800, taxaJurosMensal: 2, origem: 'vencida', diasAtraso: 60 }),
  ]

  it('três estratégias quitam, com juros, prazo, data e caixa liberado', () => {
    const avalanche = simularQuitacaoDividas(dividas, 400, 'avalanche', { referencia })
    const bola = simularQuitacaoDividas(dividas, 400, 'bola_de_neve', { referencia })
    const vencida = simularQuitacaoDividas(dividas, 400, 'vencida_primeiro', { referencia })

    for (const r of [avalanche, bola, vencida]) {
      expect(r.quitavel).toBe(true)
      expect(r.totalDividas).toBe(2300)
      expect(r.caixaLiberadoFinal).toBe(150) // 100 + 50 de parcelas que somem
      expect(r.mesesAtePlanoZerado).toBeGreaterThan(0)
      expect(r.dataQuitacao).toMatch(/^2027-\d{2}$/)
      expect(r.plano).toHaveLength(r.mesesAtePlanoZerado!)
      expect(r.plano[0].competencia).toBe('2027-01') // mês 1 = próximo mês
      expect(r.plano.at(-1)!.saldoRestante).toBe(0)
      expect(r.plano.at(-1)!.caixaLiberadoMes).toBe(150)
    }

    // Avalanche paga menos juros que bola de neve; vencida quita a atrasada antes das outras.
    expect(avalanche.totalJurosProjetados).toBeLessThan(bola.totalJurosProjetados)
    const mesC = (r: typeof avalanche) => r.dividas.find((d) => d.chave === 'c')!.mesQuitacao!
    expect(mesC(vencida)).toBeLessThan(mesC(avalanche))
    // Bola de neve quita a menor (b) antes da avalanche.
    const mesB = (r: typeof avalanche) => r.dividas.find((d) => d.chave === 'b')!.mesQuitacao!
    expect(mesB(bola)).toBeLessThan(mesB(avalanche))
    // Progresso real vem do valorOriginal, fora da simulação.
    expect(avalanche.dividas.find((d) => d.chave === 'b')!.progressoReal).toBe(50)
    expect(progressoReal({ saldoDevedor: 250, valorOriginal: 1000 })).toBe(75)
  })

  it('parcela mínima é paga antes da cascata, mesmo fora do foco da estratégia', () => {
    const r = simularQuitacaoDividas(dividas, 400, 'avalanche', { referencia })
    const mes1 = new Map(r.plano[0].pagamentos.map((p) => [p.chave, p.valor]))
    expect(mes1.get('b')).toBe(50) // mínima da parcelada, mesmo com foco no cartão
    expect(mes1.get('a')).toBe(350) // mínima 100 + cascata 250
    expect(mes1.has('c')).toBe(false)
    expect(r.plano[0].totalPago).toBe(400)
  })

  it('orçamento que não cobre todas as mínimas paga na ordem da estratégia', () => {
    const r = simularQuitacaoDividas(dividas, 80, 'avalanche', { referencia })
    const mes1 = new Map(r.plano[0].pagamentos.map((p) => [p.chave, p.valor]))
    expect(mes1.get('a')).toBe(80) // maior taxa recebe a mínima primeiro (parcial)
    expect(mes1.has('b')).toBe(false)
  })

  it('aporte extra mensal e aporte único encurtam o plano', () => {
    const base = simularQuitacaoDividas(dividas, 400, 'avalanche', { referencia })
    const extra = simularQuitacaoDividas(dividas, 400, 'avalanche', { referencia, aporteExtraMensal: 200 })
    const unico = simularQuitacaoDividas(dividas, 400, 'avalanche', { referencia, aporteUnico: 1000, aporteUnicoMes: 1 })
    expect(extra.mesesAtePlanoZerado!).toBeLessThan(base.mesesAtePlanoZerado!)
    expect(unico.mesesAtePlanoZerado!).toBeLessThan(base.mesesAtePlanoZerado!)
    expect(unico.plano[0].totalPago).toBe(1400) // 400 do mês + 1000 do aporte
    expect(extra.totalJurosProjetados).toBeLessThan(base.totalJurosProjetados)
  })

  it('sem margem, não quita e não inventa plano', () => {
    const r = simularQuitacaoDividas(dividas, 0, 'avalanche', { referencia })
    expect(r.quitavel).toBe(false)
    expect(r.mesesAtePlanoZerado).toBeNull()
    expect(r.plano).toEqual([])
  })

  it('plano limita as linhas a 120 meses mesmo sem quitar no horizonte', () => {
    const r = simularQuitacaoDividas([divida({ saldoDevedor: 100000 })], 100, 'avalanche', { referencia })
    expect(r.quitavel).toBe(false)
    expect(r.plano).toHaveLength(120)
  })

  it('sem dívidas, plano zerado', () => {
    const r = simularQuitacaoDividas([], 400, 'bola_de_neve', { referencia })
    expect(r).toMatchObject({ quitavel: true, mesesAtePlanoZerado: 0, totalDividas: 0, plano: [] })
  })
})

describe('compararEstrategias', () => {
  it('recomenda avalanche quando ela economiza juros de verdade, com veredito em pt-BR', () => {
    const { resultados, recomendada, veredito } = compararEstrategias(
      [
        divida({ chave: 'a', nome: 'Cartão', saldoDevedor: 2000, taxaJurosMensal: 12, parcelaMensal: 100 }),
        divida({ chave: 'b', nome: 'Parcelada', saldoDevedor: 600, taxaJurosMensal: 0, parcelaMensal: 100 }),
      ],
      500,
      { referencia },
    )
    expect(resultados).toHaveLength(3)
    expect(recomendada).toBe('avalanche')
    expect(veredito).toContain('avalanche')
    expect(veredito).toContain('R$')
    expect(veredito).toContain('meses')
  })

  it('vencida há mais de 30 dias ganha se custar no máximo 10% de juros a mais', () => {
    const { recomendada, veredito } = compararEstrategias(
      [
        divida({ chave: 'a', nome: 'Outra dívida', saldoDevedor: 1000, taxaJurosMensal: 2.1 }),
        divida({ chave: 'c', nome: 'Conta vencida', saldoDevedor: 1000, taxaJurosMensal: 2, origem: 'vencida', diasAtraso: 60 }),
      ],
      500,
      { referencia },
    )
    expect(recomendada).toBe('vencida_primeiro')
    expect(veredito).toContain('vencida há mais de 30 dias')
  })

  it('veredito honesto sem dívidas e sem margem', () => {
    expect(compararEstrategias([], 500, { referencia }).veredito).toContain('não tem dívidas')
    const semMargem = compararEstrategias([divida({})], 0, { referencia })
    expect(semMargem.veredito).toContain('Sem margem')
    expect(semMargem.resultados.every((r) => !r.quitavel)).toBe(true)
  })

  it('veredito honesto quando o orçamento não cobre os juros', () => {
    const { veredito } = compararEstrategias(
      [divida({ saldoDevedor: 10000, taxaJurosMensal: 15 })],
      100,
      { referencia },
    )
    expect(veredito).toContain('não quita')
    expect(veredito).toContain('renegociar')
  })
})

describe('renegociacao, alertas e acompanhamento', () => {
  it('renegociação com desconto alvo: à vista, economia e 12x sem juros', () => {
    const r = renegociacao(divida({ saldoDevedor: 2000 }), 40)
    expect(r).toEqual({ propostaAVista: 1200, economia: 800, parcelado12x: 100, totalParcelado: 1200 })
    expect(renegociacao(divida({ saldoDevedor: 2000 }), 150).propostaAVista).toBe(0) // desconto limitado a 100%
  })

  it('alertas por faixa de atraso, maior atraso primeiro, sem atraso sem alerta', () => {
    const alertas = alertasDividas([
      divida({ chave: 'ok', nome: 'Em dia', diasAtraso: 0 }),
      divida({ chave: 'a', nome: 'Atraso curto', diasAtraso: 10 }),
      divida({ chave: 'b', nome: 'Atraso médio', diasAtraso: 45 }),
      divida({ chave: 'c', nome: 'Atraso longo', diasAtraso: 120 }),
    ])
    expect(alertas.map((a) => a.chave)).toEqual(['c', 'b', 'a'])
    expect(alertas.find((a) => a.chave === 'a')!.nivel).toBe('atencao')
    expect(alertas.find((a) => a.chave === 'b')!.nivel).toBe('urgente')
    expect(alertas.find((a) => a.chave === 'c')!.texto).toContain(
      'pode ir para o nome sujo se continuar atrasando; renegociar antes costuma sair mais barato',
    )
  })

  it('estado padrão, aplicar estado (excluídas e taxa manual) e acompanhamento do mês', () => {
    const estado: EstadoPlanoDividas = {
      ...ESTADO_PLANO_PADRAO,
      excluidas: ['b'],
      taxasOverride: { a: 8 },
      pagamentos: [
        { chave: 'a', mes: '2026-12', valor: 200, data: '2026-12-10' },
        { chave: 'a', mes: '2026-12', valor: 50.5, data: '2026-12-20' },
        { chave: 'b', mes: '2026-11', valor: 999, data: '2026-11-10' },
      ],
    }
    expect(ESTADO_PLANO_PADRAO).toMatchObject({ estrategia: 'avalanche', aporteUnicoMes: 1, reservaMensal: 0 })

    const aplicadas = aplicarEstadoPlano(
      [divida({ chave: 'a', taxaJurosMensal: 0 }), divida({ chave: 'b' })],
      estado,
    )
    expect(aplicadas).toHaveLength(1)
    expect(aplicadas[0].taxaJurosMensal).toBe(8)

    const acomp = acompanhamento(estado, '2026-12')
    expect(acomp.pagosEsteMes).toHaveLength(2)
    expect(acomp.totalPagoEsteMes).toBe(250.5)
  })
})
