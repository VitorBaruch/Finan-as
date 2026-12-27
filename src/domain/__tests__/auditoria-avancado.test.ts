import { describe, expect, it } from 'vitest'
import { ESTADO_AVANCADO_PADRAO, type InvestimentoAvancado } from '../avancadoEstado'
import {
  aliquotaRegressivaPrevidenciaPct,
  calcularAposentadoriaAvancado,
  compararPgblVgbl,
  estimarInss,
} from '../avancadoAposentadoria'
import {
  aliquotaIrRendaFixaPct,
  resumirInvestimentos,
  type InvestimentoAvancadoEstendido,
} from '../avancadoInvestimentos'
import {
  cenarioEmpresa,
  cenarioFilho,
  cenarioFinanciarVsAlugar,
  cenarioTrocarEmprego,
} from '../avancadoCenarios'
import { resumirProtecao } from '../avancadoProtecao'
import { compararFinanciamento, simularAmortizacao } from '../financiamentoComparativo'

const baseApos = ESTADO_AVANCADO_PADRAO.aposentadoria
const cen = ESTADO_AVANCADO_PADRAO.cenarios
const inv = (
  p: Partial<InvestimentoAvancadoEstendido>,
): InvestimentoAvancadoEstendido => ({
  id: 'x', nome: 'Item', tipo: 'renda-fixa', instituicao: 'Banco A',
  valorAplicado: 0, valorAtual: 0, objetivo: '', vencimento: '',
  dataAplicacao: '', ...p,
})

describe('auditoria: INSS coeficiente por sexo/limiar', () => {
  it('mulher soma 2%/ano acima de 15; homem acima de 20', () => {
    // Média 5.000, 20 anos: mulher 60+2×5=70% → 3.500; homem 60% → 3.000.
    const mulher = estimarInss({
      ...baseApos, salarioContribuicaoMensal: 5000, anosContribuicao: 20,
      sexoInss: 'feminino',
    })
    expect(mulher.coeficientePct).toBe(70)
    expect(mulher.beneficioMensal).toBe(3500)
    expect(mulher.anosLimiarCoeficiente).toBe(15)
    const homem = estimarInss({
      ...baseApos, salarioContribuicaoMensal: 5000, anosContribuicao: 20,
      sexoInss: 'masculino',
    })
    expect(homem.coeficientePct).toBe(60)
    expect(homem.beneficioMensal).toBe(3000)
    // Sem premissa de sexo, o padrão antigo (20) é preservado.
    expect(
      estimarInss({ ...baseApos, salarioContribuicaoMensal: 5000, anosContribuicao: 30 })
        .coeficientePct,
    ).toBe(80)
  })

  it('limiar editável vence o sexo e o coeficiente trava em 100%', () => {
    const r = estimarInss({
      ...baseApos, salarioContribuicaoMensal: 5000, anosContribuicao: 35,
      sexoInss: 'feminino', anosLimiarCoeficienteInss: 20,
    })
    expect(r.anosLimiarCoeficiente).toBe(20)
    expect(r.coeficientePct).toBe(90) // 60 + 2×15
    const teto = estimarInss({
      ...baseApos, salarioContribuicaoMensal: 5000, anosContribuicao: 50,
      sexoInss: 'feminino',
    })
    expect(teto.coeficientePct).toBe(100)
  })
})

describe('auditoria: aposentadoria real × nominal e sensibilidade', () => {
  it('retorno real derivado de nominal e inflação, sem misturar moedas', () => {
    // (1,10 / 1,05) − 1 = 4,7619% real.
    const r = calcularAposentadoriaAvancado({
      ...baseApos, idadeAtual: 40, idadeAlvo: 60, rendaDesejadaMensal: 6000,
      inssManualMensal: 3000, anosRenda: 20, retornoRealAnualPct: 99,
      retornoNominalAnualPct: 10, inflacaoAnualPct: 5,
    })
    expect(r.retornoRealAnualPctUsado).toBe(4.76)
    expect(r.sensibilidadeRetorno.map((s) => s.retornoRealAnualPct)).toEqual([
      2.76, 3.76, 4.76, 5.76, 6.76,
    ])
    // Retorno maior ⇒ aporte necessário menor (monotônico).
    const aportes = r.sensibilidadeRetorno.map((s) => s.aporteMensalNecessario)
    expect(aportes).toEqual([...aportes].sort((a, b) => b - a))
  })

  it('tradução nominal pela inflação premissa', () => {
    // Lacuna 3.000 × 12 × 20 anos a retorno real 0 = alvo 720.000 de hoje.
    // Inflação 10% por 20 anos: ×1,1^20 = 6,7275 → 4.843.799,96 nominais.
    const r = calcularAposentadoriaAvancado({
      ...baseApos, idadeAtual: 40, idadeAlvo: 60, rendaDesejadaMensal: 6000,
      inssManualMensal: 3000, anosRenda: 20, retornoRealAnualPct: 0,
      inflacaoAnualPct: 10,
    })
    expect(r.patrimonioAlvo).toBe(720000)
    expect(r.aporteMensalNecessario).toBe(3000)
    expect(r.patrimonioAlvoNominal).toBeCloseTo(4843799.96, 2)
    // Aporte nominal no último ano: 3.000 × 1,1^19 = 18.347,73.
    expect(r.aporteNominalUltimoAnoMensal).toBeCloseTo(18347.73, 2)
    expect(r.retornoNominalAnualPctImplicito).toBe(10)
  })
})

describe('auditoria: PGBL × VGBL regressiva completa', () => {
  it('faixas por prazo, com fronteiras exatas', () => {
    expect(aliquotaRegressivaPrevidenciaPct(0)).toBe(35)
    expect(aliquotaRegressivaPrevidenciaPct(2)).toBe(35)
    expect(aliquotaRegressivaPrevidenciaPct(2.01)).toBe(30)
    expect(aliquotaRegressivaPrevidenciaPct(4)).toBe(30)
    expect(aliquotaRegressivaPrevidenciaPct(6)).toBe(25)
    expect(aliquotaRegressivaPrevidenciaPct(8)).toBe(20)
    expect(aliquotaRegressivaPrevidenciaPct(10)).toBe(15)
    expect(aliquotaRegressivaPrevidenciaPct(10.01)).toBe(10)
  })

  it('cada aporte tributado pela sua idade no resgate', () => {
    // 12 aportes de 10.000 no fim de cada ano, retorno 0, resgate no fim:
    // idades 11..0 → alíquotas 10,15,15,20,20,25,25,30,30,35,35,35 (soma
    // 295%) → IR do PGBL = 10.000 × 2,95 = 29.500. VGBL: ganho 0 → IR 0.
    // Completa: deduz 10.000/ano (limite 12% de 100.000 = 12.000) a 27,5%
    // → economia 2.750/ano, 33.000 no total.
    const comum = {
      ...baseApos, rendaBrutaTributavelAnual: 100000,
      aportePrevidenciaAnual: 10000, aliquotaMarginalPct: 27.5,
      anosAportePrevidencia: 12, retornoRealAnualPct: 0,
    }
    const completa = compararPgblVgbl({ ...comum, declaracaoCompleta: true })
    expect(completa.valorFinalBruto).toBe(120000)
    expect(completa.irResgatePgbl).toBe(29500)
    expect(completa.irResgateVgbl).toBe(0)
    expect(completa.economiaFiscalTotal).toBe(33000)
    expect(completa.liquidoPgbl).toBe(123500)
    expect(completa.liquidoVgbl).toBe(120000)
    expect(completa.melhor).toBe('pgbl')
    expect(completa.aliquotaEfetivaPgblPct).toBeCloseTo(24.58, 2)

    const simplificada = compararPgblVgbl({ ...comum, declaracaoCompleta: false })
    expect(simplificada.liquidoPgbl).toBe(90500)
    expect(simplificada.melhor).toBe('vgbl')
  })

  it('carregamento, administração, economia reinvestida e regime manual', () => {
    const comum = {
      ...baseApos, rendaBrutaTributavelAnual: 100000,
      aportePrevidenciaAnual: 10000, aliquotaMarginalPct: 27.5,
      declaracaoCompleta: true, retornoRealAnualPct: 0,
    }
    // Carregamento 10%: entram 9.000 de cada aporte.
    const carreg = compararPgblVgbl({
      ...comum, anosAportePrevidencia: 1, carregamentoPrevidenciaPct: 10,
    })
    expect(carreg.aporteLiquidoAnual).toBe(9000)
    expect(carreg.valorFinalBruto).toBe(9000)
    // Administração 10% a.a., 2 aportes retorno 0: 10.000×0,9 + 10.000.
    const admin = compararPgblVgbl({
      ...comum, anosAportePrevidencia: 2, taxaAdminPrevidenciaAnualPct: 10,
    })
    expect(admin.valorFinalBruto).toBe(19000)
    // Economia 2.750/ano reinvestida a 10% por 2 anos: 2.750×1,1+2.750.
    const reinvestida = compararPgblVgbl({
      ...comum, anosAportePrevidencia: 2, retornoRealAnualPct: 10,
      reinvestirEconomiaFiscal: true,
    })
    expect(reinvestida.economiaFiscalTotal).toBe(5500)
    expect(reinvestida.economiaFiscalReinvestida).toBe(5775)
    // Regime manual: alíquota única informada sobre o total do PGBL.
    const manual = compararPgblVgbl({
      ...comum, anosAportePrevidencia: 1, regimeTributacaoPrevidencia: 'manual',
      aliquotaResgatePct: 10,
    })
    expect(manual.irResgatePgbl).toBe(1000)
  })
})

describe('auditoria: investimentos CAGR, ganho real, IR e FGC', () => {
  it('CAGR por data, ganho real vs inflação e IR regressivo', () => {
    // 10.000 → 12.100 em 730 dias (2 anos): CAGR = √1,21 − 1 = 10% a.a.
    // Inflação 5% a.a.: aplicado corrigido 10.000×1,05² = 11.025;
    // ganho real 1.075. IR: 730 dias > 720 → 15% sobre 2.100 = 315.
    const r = resumirInvestimentos(
      [inv({ valorAplicado: 10000, valorAtual: 12100, dataAplicacao: '2024-12-27' })],
      '2026-12-27',
      180,
      { inflacaoAnualPct: 5 },
    )
    expect(r.detalhes[0].diasAplicado).toBe(730)
    expect(r.detalhes[0].cagrAnualPct).toBe(10)
    expect(r.cagrCarteiraAnualPct).toBe(10)
    expect(r.aplicadoCorrigidoInflacao).toBe(11025)
    expect(r.ganhoReal).toBe(1075)
    expect(r.detalhes[0].aliquotaIrPct).toBe(15)
    expect(r.irEstimadoTotal).toBe(315)
    expect(r.totalLiquidoEstimado).toBe(11785)
  })

  it('faixas do IR de renda fixa e item isento fora da estimativa', () => {
    expect(aliquotaIrRendaFixaPct(180)).toBe(22.5)
    expect(aliquotaIrRendaFixaPct(181)).toBe(20)
    expect(aliquotaIrRendaFixaPct(360)).toBe(20)
    expect(aliquotaIrRendaFixaPct(361)).toBe(17.5)
    expect(aliquotaIrRendaFixaPct(720)).toBe(17.5)
    expect(aliquotaIrRendaFixaPct(721)).toBe(15)
    const r = resumirInvestimentos(
      [inv({
        valorAplicado: 10000, valorAtual: 11000, dataAplicacao: '2026-01-01',
        isentoIr: true,
      })],
      '2026-12-27',
    )
    expect(r.detalhes[0].aliquotaIrPct).toBeNull()
    expect(r.irEstimadoTotal).toBe(0)
    // Sem data, sem CAGR (não inventa prazo).
    const semData = resumirInvestimentos(
      [inv({ valorAplicado: 10000, valorAtual: 11000 })],
      '2026-12-27',
    )
    expect(semData.detalhes[0].cagrAnualPct).toBeNull()
    expect(semData.cagrCarteiraAnualPct).toBeNull()
  })

  it('FGC: alerta acima de 250 mil por instituição/conglomerado', () => {
    const r = resumirInvestimentos(
      [
        inv({ id: '1', valorAplicado: 200000, valorAtual: 200000 }),
        inv({ id: '2', valorAplicado: 100000, valorAtual: 100000 }),
        // Tesouro não é coberto pelo FGC: não soma no alerta.
        inv({ id: '3', tipo: 'tesouro', valorAplicado: 500000, valorAtual: 500000 }),
        // Mesmo conglomerado, instituições diferentes: somam.
        inv({
          id: '4', instituicao: 'Banco B', conglomerado: 'Grupo X',
          valorAplicado: 150000, valorAtual: 150000,
        }),
        inv({
          id: '5', instituicao: 'Banco C', conglomerado: 'Grupo X',
          valorAplicado: 150000, valorAtual: 150000,
        }),
      ],
      '2026-12-27',
    )
    expect(r.alertasFgc).toHaveLength(2)
    expect(r.alertasFgc[0]).toMatchObject({
      instituicao: 'Banco A', valorCoberto: 300000, excedente: 50000,
    })
    expect(r.alertasFgc[1]).toMatchObject({
      instituicao: 'Grupo X', valorCoberto: 300000, excedente: 50000,
    })
  })
})

describe('auditoria: SAC × Price mês a mês', () => {
  it('valores manuais: 120.000 em 12 meses a 1% ao mês', () => {
    // Price: parcela = 120.000×0,01/(1−1,01^−12) = 10.661,85;
    // total 127.942,26 (juros 7.942,26, a menos de centavos de ajuste).
    const price = simularAmortizacao(120000, 12, 1, { sistema: 'price' })
    expect(price.primeiraPrestacaoSemSeguro).toBeCloseTo(10661.85, 2)
    expect(price.totalAmortizacao).toBe(120000)
    expect(price.totalJuros).toBeCloseTo(7942.26, 1)
    expect(price.linhas[11].saldoFinal).toBe(0)
    // SAC: amortização 10.000/mês; 1ª parcela 10.000+1.200=11.200;
    // última 10.000+100=10.100; juros = 1% × (120k+…+10k) = 7.800.
    const sac = simularAmortizacao(120000, 12, 1, { sistema: 'sac' })
    expect(sac.primeiraPrestacaoSemSeguro).toBe(11200)
    expect(sac.ultimaPrestacaoSemSeguro).toBe(10100)
    expect(sac.totalJuros).toBe(7800)
    expect(sac.totalPrestacoes).toBe(127800)
    expect(sac.resumoAnual).toHaveLength(1)
    expect(sac.resumoAnual[0].saldoDevedorFimAno).toBe(0)
    // Seguro/taxas entram na prestação, não amortizam.
    const comSeguro = simularAmortizacao(120000, 12, 1, {
      sistema: 'sac', seguroTaxasMensais: 100,
    })
    expect(comSeguro.linhas[0].prestacao).toBe(11300)
    expect(comSeguro.totalSeguroTaxas).toBe(1200)
    expect(comSeguro.totalPrestacoes).toBe(129000)
    // Comparativo à vista × parcelado reaproveita a tabela SAC.
    const comp = compararFinanciamento(120000, 0, 12, 1, 0, { sistema: 'sac' })
    expect(comp.parcela).toBe(11200)
    expect(comp.totalParcelado).toBe(127800)
    expect(comp.vantagem).toBe('a_vista')
  })
})

describe('auditoria: financiar × alugar simétrico e conta aberta', () => {
  it('aluguel maior que a parcela sai do investido (antes era ignorado)', () => {
    // Imóvel à vista (entrada = valor): financiar custa 0/mês; alugar
    // custa 1.000/mês por 12 meses sem retorno → investido cai de
    // 100.000 para 88.000. O cálculo antigo mantinha 100.000.
    const r = cenarioFinanciarVsAlugar({
      ...cen.imovel, valorImovel: 100000, entrada: 100000, aluguelMensal: 1000,
      reajusteAluguelAnualPct: 0, valorizacaoImovelAnualPct: 0,
      custosCompraPct: 0, retornoInvestimentoAnualPct: 0, anosFinanciamento: 1,
      taxaDescontoAnualPct: 10,
    })
    expect(r.patrimonioFinanciando).toBe(100000)
    expect(r.patrimonioAlugando).toBe(88000)
    expect(r.melhor).toBe('financiar')
    expect(r.resumoAnual[0].investidoAlugandoFimAno).toBe(88000)
    // Valor presente a 10% por 1 ano.
    expect(r.valorPresenteFinanciando).toBeCloseTo(90909.09, 2)
    expect(r.valorPresenteAlugando).toBe(80000)
  })

  it('SAC com seguro, IPTU, condomínio e manutenção nas premissas', () => {
    // 120.000 SAC 12 meses a 1% a.m. direto; seguro 100/mês; IPTU
    // 1.200/ano (100/mês); condomínio 200/mês; manutenção 1% do valor
    // ao ano (100/mês). Custo do proprietário: 400/mês, 4.800 no ano.
    const r = cenarioFinanciarVsAlugar({
      ...cen.imovel, valorImovel: 120000, entrada: 0, aluguelMensal: 0,
      reajusteAluguelAnualPct: 0, valorizacaoImovelAnualPct: 0,
      custosCompraPct: 0, retornoInvestimentoAnualPct: 0, anosFinanciamento: 1,
      sistemaAmortizacao: 'sac', taxaFinanciamentoMensalPct: 1,
      seguroTaxasMensais: 100, iptuAnual: 1200, condominioMensal: 200,
      manutencaoAnualPctValor: 1,
    })
    expect(r.sistemaAmortizacao).toBe('sac')
    expect(r.parcelaMensal).toBe(11300) // 11.200 + seguro
    expect(r.ultimaParcelaMensal).toBe(10200)
    expect(r.totalJuros).toBe(7800)
    expect(r.totalSeguroTaxas).toBe(1200)
    expect(r.totalCustosProprietario).toBe(4800)
    // Prestação média SAC (11.200+10.100)/2 + seguro 100 + custos 400.
    expect(r.resumoAnual[0].custoMensalFinanciando).toBe(11150)
    // Alugando paga condomínio (premissa padrão), sem aluguel nem IPTU.
    expect(r.resumoAnual[0].custoMensalAlugando).toBe(200)
    expect(r.resumoAnual).toHaveLength(1)
  })
})

describe('auditoria: emprego líquido, FGTS e demissão', () => {
  it('pacote líquido, FGTS à parte e multa de 40% como cenário', () => {
    const r = cenarioTrocarEmprego({
      ...cen.emprego, salarioAtual: 4000, salarioAtualLiquido: 3200,
      beneficiosAtual: 500, salarioNovo: 5500, salarioNovoLiquido: 4300,
      beneficiosNovo: 500, custoExtraMensal: 300, mesesSemRenda: 1,
      mesesAvaliacao: 24, saldoFgtsAtual: 50000,
    })
    expect(r.usandoLiquido).toBe(true)
    expect(r.pacoteAtualMensal).toBe(3700)
    expect(r.pacoteNovoMensal).toBe(4500)
    expect(r.ganhoMensal).toBe(800)
    // FGTS 8% sobre o bruto, fora do pacote.
    expect(r.fgtsMensalAtual).toBe(320)
    expect(r.fgtsMensalNovo).toBe(440)
    expect(r.fgtsNovoNoPeriodo).toBe(440 * 24)
    // Demissão sem justa causa: multa 40% de 50.000 = 20.000.
    expect(r.demissaoSemJustaCausa.multaFgts).toBe(20000)
    expect(r.demissaoSemJustaCausa.totalSaqueEstimado).toBe(70000)
    // Sem o cenário, a transição é 1 mês do pacote atual.
    expect(r.impactoTransicao).toBe(3700)
    const demitido = cenarioTrocarEmprego({
      ...cen.emprego, salarioAtual: 4000, salarioAtualLiquido: 3200,
      beneficiosAtual: 500, salarioNovo: 5500, salarioNovoLiquido: 4300,
      beneficiosNovo: 500, custoExtraMensal: 300, mesesSemRenda: 1,
      mesesAvaliacao: 24, saldoFgtsAtual: 50000,
      cenarioDemissaoSemJustaCausa: true,
    })
    // 3.700 de transição − 70.000 de saque → reserva zero.
    expect(demitido.impactoTransicao).toBe(0)
  })
})

describe('auditoria: filho com inflação e empresa com impostos/pró-labore', () => {
  it('custo do filho reajustado e em valor presente', () => {
    // 1.000/mês por 2 anos, inflação 10%: 12.000 + 13.200 = 25.200
    // nominal; VP (desconto = inflação): 12.000 + 13.200/1,1 = 24.000.
    const r = cenarioFilho({
      ...cen.filho, custoUnico: 0, custoMensal: 1000, anosCusto: 2,
      inflacaoAnualPct: 10,
    })
    expect(r.custoTotalPeriodo).toBe(25200)
    expect(r.custoTotalValorPresente).toBe(24000)
    expect(r.custoMensalUltimoAno).toBe(1100)
  })

  it('impostos % da receita e pró-labore separados do lucro', () => {
    // Receita 10.000 − custos 6.000 − impostos 10% (1.000) − pró-labore
    // 2.000 − encargos 10% do pró-labore (200) = resultado 800.
    // Renda do dono: 2.000 + 800 = 2.800.
    const r = cenarioEmpresa({
      ...cen.empresa, investimentoInicial: 8000, receitaMensalEsperada: 10000,
      custosMensais: 6000, rendaAtualASubstituir: 4000, mesesParaEmplacar: 12,
      impostosPctReceita: 10, proLaboreMensal: 2000, encargosProLaborePct: 10,
    })
    expect(r.impostosMensais).toBe(1000)
    expect(r.resultadoMensalEsperado).toBe(800)
    expect(r.rendaTotalDonoMensal).toBe(2800)
    expect(r.margemResultadoPct).toBe(8)
    expect(r.ganhoSobreRendaAtual).toBe(-1200)
    expect(r.paybackMeses).toBe(10)
    // Reserva: 8.000 + 4.000×12 − 2.800×12 = 22.400.
    expect(r.reservaNecessaria).toBe(22400)
  })
})

describe('auditoria: proteção ITCMD, inventário e gap de invalidez', () => {
  const protecaoBase = {
    ...ESTADO_AVANCADO_PADRAO.protecao,
    necessidadeMensalFamilia: 5000, rendaQuemFicaMensal: 2000,
    anosDependencia: 10,
    seguros: [
      {
        id: '1', tipo: 'vida' as const, seguradora: 'Seg', pessoa: 'Eu',
        capital: 100000, premioMensal: 80, beneficiario: 'Família',
        vencimento: '',
      },
      {
        id: '2', tipo: 'invalidez' as const, seguradora: 'Seg', pessoa: 'Eu',
        capital: 100000, premioMensal: 40, beneficiario: 'Eu', vencimento: '',
      },
    ],
    bens: [{
      id: '3', nome: 'Casa', tipo: 'imóvel', valor: 400000,
      ondeEsta: 'Gaveta', beneficiario: 'Família',
    }],
  }

  it('ITCMD por alíquota editável + custos de inventário', () => {
    // Base 400.000; ITCMD 4% = 16.000; inventário 2% = 8.000;
    // líquido para a família: 400.000 − 24.000 = 376.000.
    const r = resumirProtecao(
      { ...protecaoBase, aliquotaItcmdPct: 4, custosInventarioPct: 2 },
      '2026-12-27',
    )
    expect(r.sucessao.baseItcmd).toBe(400000)
    expect(r.sucessao.itcmdEstimado).toBe(16000)
    expect(r.sucessao.custosInventario).toBe(8000)
    expect(r.sucessao.totalCustosSucessao).toBe(24000)
    expect(r.sucessao.liquidoEstimadoParaFamilia).toBe(376000)
    // Acima do teto constitucional de 8%, limita e sinaliza.
    const acima = resumirProtecao(
      { ...protecaoBase, aliquotaItcmdPct: 12 },
      '2026-12-27',
    )
    expect(acima.sucessao.aliquotaItcmdPct).toBe(8)
    expect(acima.sucessao.aliquotaLimitadaAoTeto).toBe(true)
    expect(acima.sucessao.itcmdEstimado).toBe(32000)
  })

  it('gap de invalidez separado do gap de vida', () => {
    // Invalidez: necessidade 5.000 − benefício 1.000 = 4.000/mês × 12 ×
    // 10 anos = 480.000 + adaptação 20.000 = 500.000 necessários;
    // cobertura atual 100.000 → faltam 400.000.
    const r = resumirProtecao(
      {
        ...protecaoBase, necessidadeInvalidezMensal: 5000,
        beneficioInvalidezMensal: 1000, anosInvalidez: 10,
        custosAdaptacaoInvalidez: 20000,
      },
      '2026-12-27',
    )
    expect(r.capitalNecessarioInvalidez).toBe(500000)
    expect(r.gapInvalidez).toBe(400000)
    expect(r.lacunas.join(' ')).toContain('invalidez')
    // Vida segue a conta antiga: (5.000−2.000)×12×10 = 360.000 − 100.000.
    expect(r.gapVida).toBe(260000)
  })
})

// Garante que o tipo base continua aceito nas funções estendidas.
const _compat: InvestimentoAvancado = inv({})
void _compat
