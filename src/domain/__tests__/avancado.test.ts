import { describe, expect, it } from 'vitest'
import {
  ESTADO_AVANCADO_PADRAO,
  normalizarEstadoAvancado,
  type InvestimentoAvancado,
} from '../avancadoEstado'
import { resumirInvestimentos } from '../avancadoInvestimentos'
import {
  calcularAposentadoriaAvancado,
  compararPgblVgbl,
  estimarInss,
} from '../avancadoAposentadoria'
import { calcularCarneLeao, calcularGanhoCapital, simularIrpf } from '../avancadoIrpf'
import { resumirProtecao } from '../avancadoProtecao'
import {
  cenarioEmpresa,
  cenarioFilho,
  cenarioFinanciarVsAlugar,
  cenarioTrocarEmprego,
} from '../avancadoCenarios'
import {
  detectarGastoForaPadrao,
  linhasExportacaoAvancado,
  progressoEnvelopes,
} from '../avancadoAlertas'
import type { Categoria, Lancamento } from '../types'

const inv = (p: Partial<InvestimentoAvancado>): InvestimentoAvancado => ({
  id: 'x', nome: 'Item', tipo: 'renda-fixa', instituicao: 'Banco A',
  valorAplicado: 0, valorAtual: 0, objetivo: '', vencimento: '', dataAplicacao: '',
  ...p,
})

describe('investimentos consolidados', () => {
  it('soma, rentabilidade simples, alocação e vencimentos próximos', () => {
    const r = resumirInvestimentos(
      [
        inv({ valorAplicado: 10000, valorAtual: 11000, objetivo: 'Reserva', vencimento: '2027-01-15' }),
        inv({ valorAplicado: 5000, valorAtual: 4500, objetivo: 'Aposentadoria', tipo: 'acoes-fii', instituicao: 'Corretora B' }),
        inv({ valorAplicado: 1000, valorAtual: 1000, vencimento: '2026-12-01' }),
      ],
      '2026-12-27',
    )
    expect(r.totalAplicado).toBe(16000)
    expect(r.totalAtual).toBe(16500)
    expect(r.ganho).toBe(500)
    expect(r.rentabilidadeSimplesPct).toBe(3.1)
    expect(r.porObjetivo[0]).toMatchObject({ rotulo: 'Reserva', valorAtual: 11000 })
    expect(r.vencimentosProximos.map((v) => v.diasParaVencer)).toEqual([-26, 19])
    expect(r.semObjetivo).toBe(1)
    expect(r.maiorConcentracaoPct).toBeGreaterThan(50)
  })

  it('sem aplicado, rentabilidade é null (não inventa percentual)', () => {
    expect(resumirInvestimentos([inv({ valorAtual: 100 })], '2026-12-27').rentabilidadeSimplesPct).toBeNull()
    expect(resumirInvestimentos([], '2026-12-27').totalAtual).toBe(0)
  })
})

describe('aposentadoria', () => {
  const base = ESTADO_AVANCADO_PADRAO.aposentadoria

  it('INSS estimado: coeficiente 60% + 2%/ano acima de 20, entre piso e teto', () => {
    const r = estimarInss({ ...base, salarioContribuicaoMensal: 5000, anosContribuicao: 30 })
    expect(r.coeficientePct).toBe(80)
    expect(r.beneficioMensal).toBe(4000)
    const teto = estimarInss({ ...base, salarioContribuicaoMensal: 99999, anosContribuicao: 40 })
    expect(teto.beneficioMensal).toBe(base.tetoInssMensal)
    const manual = estimarInss({ ...base, inssManualMensal: 3200 })
    expect(manual).toMatchObject({ beneficioMensal: 3200, manual: true })
  })

  it('aporte necessário cobre a lacuna entre renda desejada e INSS', () => {
    const r = calcularAposentadoriaAvancado({
      ...base, idadeAtual: 40, idadeAlvo: 60, rendaDesejadaMensal: 6000,
      inssManualMensal: 3000, patrimonioAtual: 0, retornoRealAnualPct: 0, anosRenda: 20,
    })
    expect(r.anosAteAposentar).toBe(20)
    expect(r.lacunaMensal).toBe(3000)
    expect(r.patrimonioAlvo).toBe(3000 * 12 * 20)
    expect(r.aporteMensalNecessario).toBe(3000)
  })

  it('PGBL só ganha com declaração completa; na simplificada o VGBL vence', () => {
    const comum = {
      ...base, rendaBrutaTributavelAnual: 120000, aportePrevidenciaAnual: 14400,
      aliquotaMarginalPct: 27.5, anosAportePrevidencia: 20, retornoRealAnualPct: 4,
      aliquotaResgatePct: 10,
    }
    const completa = compararPgblVgbl({ ...comum, declaracaoCompleta: true })
    expect(completa.limiteDedutivelAnual).toBe(14400)
    expect(completa.economiaFiscalAnual).toBe(3960)
    expect(completa.melhor).toBe('pgbl')
    const simplificada = compararPgblVgbl({ ...comum, declaracaoCompleta: false })
    expect(simplificada.economiaFiscalAnual).toBe(0)
    expect(simplificada.melhor).toBe('vgbl')
    expect(simplificada.irResgateVgbl).toBeLessThan(simplificada.irResgatePgbl)
  })
})

describe('IRPF', () => {
  const base = ESTADO_AVANCADO_PADRAO.irpf

  it('completa vence quando as deduções passam do desconto simplificado', () => {
    const r = simularIrpf({
      ...base, rendaTributavelAnual: 120000, inssAnual: 10000, saudeAnual: 20000,
      irRetidoFonteAnual: 5000,
    })
    expect(r.melhor).toBe('completa')
    expect(r.completa.baseCalculo).toBe(90000)
    expect(r.simplificada.desconto).toBe(17640) // teto 2026, não 20% cheio
    expect(r.economiaDaMelhor).toBeGreaterThan(0)
    expect(r.avisos.join(' ')).toContain('não é um contador')
  })

  it('simplificada vence sem deduções; PGBL deduz no máximo 12%', () => {
    const r = simularIrpf({ ...base, rendaTributavelAnual: 60000, pgblAnual: 20000 })
    expect(r.completa.pgblDedutivel).toBe(7200)
    expect(r.melhor).toBe('simplificada')
  })

  it('ganho de capital e carnê-leão', () => {
    const ir = {
      ...base,
      ganhoCapital: { valorVenda: 300000, custoAquisicao: 200000, aliquotaPct: 15, isento: false },
      carneLeao: { receitaMensalFreelance: 8000, despesasLivroCaixaMensal: 1000, inssMensal: 500 },
    }
    expect(calcularGanhoCapital(ir)).toMatchObject({ lucro: 100000, imposto: 15000 })
    expect(calcularGanhoCapital({ ...ir, ganhoCapital: { ...ir.ganhoCapital, isento: true } }).imposto).toBe(0)
    const cl = calcularCarneLeao(ir)
    expect(cl.baseMensal).toBe(6500)
    expect(cl.impostoMensal).toBeGreaterThan(0)
    expect(cl.impostoAnualEstimado).toBeCloseTo(cl.impostoMensal * 12, 2)
  })
})

describe('proteção e sucessão', () => {
  it('gap de vida e lacunas de beneficiário/documento', () => {
    const r = resumirProtecao(
      {
        ...ESTADO_AVANCADO_PADRAO.protecao,
        necessidadeMensalFamilia: 5000, rendaQuemFicaMensal: 2000, anosDependencia: 10,
        seguros: [
          { id: '1', tipo: 'vida', seguradora: 'Seg', pessoa: 'Eu', capital: 100000, premioMensal: 80, beneficiario: '', vencimento: '2027-01-10' },
        ],
        bens: [{ id: '2', nome: 'Casa', tipo: 'imóvel', valor: 400000, ondeEsta: '', beneficiario: '' }],
        documentos: [{ id: '3', nome: 'Escritura', ondeEsta: 'Gaveta', quemSabe: '' }],
      },
      '2026-12-27',
    )
    // (5000-2000)*12*10 = 360000 necessários; 100000 já existe.
    expect(r.capitalNecessario).toBe(360000)
    expect(r.gapVida).toBe(260000)
    expect(r.totalBens).toBe(400000)
    expect(r.segurosVencendo).toHaveLength(1)
    expect(r.lacunas.join(' ')).toContain('sem beneficiário')
    expect(r.lacunas.join(' ')).toContain('invalidez')
  })
})

describe('cenários de evento de vida', () => {
  const cen = ESTADO_AVANCADO_PADRAO.cenarios

  it('trocar de emprego: ganho mensal, transição e payback', () => {
    const r = cenarioTrocarEmprego({
      ...cen.emprego, salarioAtual: 4000, beneficiosAtual: 500, salarioNovo: 5500,
      beneficiosNovo: 500, custoExtraMensal: 300, mesesSemRenda: 1, mesesAvaliacao: 24,
    })
    expect(r.pacoteAtualMensal).toBe(4500)
    expect(r.ganhoMensal).toBe(1200)
    expect(r.impactoTransicao).toBe(4500)
    expect(r.paybackMeses).toBe(4)
    expect(r.valeFinanceiramente).toBe(true)
  })

  it('financiar × alugar devolve patrimônios comparáveis', () => {
    const r = cenarioFinanciarVsAlugar({
      ...cen.imovel, valorImovel: 400000, entrada: 80000, aluguelMensal: 2000,
      anosFinanciamento: 30,
    })
    expect(r.valorFinanciado).toBe(320000)
    expect(r.parcelaMensal).toBeGreaterThan(2000)
    expect(r.patrimonioFinanciando).toBeGreaterThan(400000)
    expect(r.patrimonioAlugando).toBeGreaterThan(80000)
    expect(['financiar', 'alugar']).toContain(r.melhor)
  })

  it('filho e empresa: reserva necessária e payback', () => {
    const filho = cenarioFilho({
      ...cen.filho, custoUnico: 5000, custoMensal: 800, anosCusto: 18,
      quedaRendaMensal: 2000, mesesQuedaRenda: 6, beneficioMensal: 500, reservaAtual: 10000,
    })
    expect(filho.custoTotalPeriodo).toBe(5000 + 800 * 12 * 18)
    expect(filho.reservaNecessaria).toBe(5000 + 2000 * 6 - 500 * 6)
    expect(filho.faltamReserva).toBe(4000)

    const empresa = cenarioEmpresa({
      ...cen.empresa, investimentoInicial: 30000, receitaMensalEsperada: 9000,
      custosMensais: 6000, rendaAtualASubstituir: 4000, mesesParaEmplacar: 12,
    })
    expect(empresa.resultadoMensalEsperado).toBe(3000)
    expect(empresa.paybackMeses).toBe(10)
    expect(empresa.reservaNecessaria).toBe(30000 + 4000 * 12 - 3000 * 12)
  })
})

describe('alertas, envelopes e exportação', () => {
  const categorias: Categoria[] = [
    { id: 1, nome: 'Mercado', tipo: 'despesa', grupo: 'Casa', cor: '#000', ordem: 1 },
    { id: 2, nome: 'Lazer', tipo: 'despesa', grupo: 'Vida', cor: '#000', ordem: 2 },
  ]
  const lanc = (data: string, valor: number, categoriaId = 1): Lancamento => ({
    data, descricao: 'x', valor, tipo: 'despesa', categoriaId, contaId: 1, status: 'realizado',
  })

  it('alerta só com base de 2+ meses e diferença que vale olhar', () => {
    const lancamentos = [
      lanc('2026-10-05', 1000), lanc('2026-11-05', 1000), lanc('2026-12-05', 2000),
      lanc('2026-11-06', 100, 2), lanc('2026-12-06', 500, 2), // lazer: base de 1 mês, sem alerta
    ]
    const alertas = detectarGastoForaPadrao(lancamentos, categorias, '2026-12-27', {
      sensibilidadePct: 50, minimoReais: 100, mesesBase: 6,
    })
    expect(alertas).toHaveLength(1)
    expect(alertas[0]).toMatchObject({ categoria: 'Mercado', percentualAcima: 100, diferenca: 1000 })
  })

  it('envelope soma o gasto realizado do mês e marca estouro', () => {
    const [p] = progressoEnvelopes(
      [{ id: 'e1', nome: 'Mercado', limiteMensal: 1500, categoriaId: 1 }],
      [lanc('2026-12-05', 1800), lanc('2026-11-05', 900)],
      '2026-12',
    )
    expect(p.gastoMes).toBe(1800)
    expect(p.restante).toBe(-300)
    expect(p.status).toBe('estourado')
  })

  it('normalização completa estado parcial e exportação gera abas', () => {
    const estado = normalizarEstadoAvancado({ investimentos: [inv({ nome: 'CDB' })] })
    expect(estado.aposentadoria.idadeAlvo).toBe(60)
    expect(estado.irpf.faixasAnuais.length).toBeGreaterThan(0)
    const abas = linhasExportacaoAvancado(estado)
    expect(Object.keys(abas)).toContain('Investimentos')
    expect(abas.Investimentos[0].Nome).toBe('CDB')
    expect(normalizarEstadoAvancado(null).envelopes).toEqual([])
  })
})
