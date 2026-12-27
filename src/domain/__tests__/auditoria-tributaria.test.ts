import { describe, expect, it } from 'vitest'
import {
  CONFIGURACAO_IMPOSTOS_PADRAO,
  calcularSalarioLiquido,
  migrarConfiguracaoImpostosPadrao2025,
} from '../clt'
import {
  ESTADO_AVANCADO_PADRAO,
  FAIXAS_IRPF_ANUAIS_2025,
  normalizarEstadoAvancado,
} from '../avancadoEstado'
import { calcularCarneLeao, calcularGanhoCapital, simularIrpf } from '../avancadoIrpf'

/**
 * Auditoria tributária 2026 — valores conferidos à mão a partir das fontes
 * oficiais (Portaria MPS/MF 13/2026; Receita Federal, Tributação 2026;
 * Lei 15.270/2025; Lei 8.981/1995, art. 21).
 */

const config = CONFIGURACAO_IMPOSTOS_PADRAO
const irPadrao = ESTADO_AVANCADO_PADRAO.irpf

describe('padrões 2026 rotulados', () => {
  it('CLT: INSS até 8.475,55, IR mensal isento até 2.428,80, simplificado 607,20', () => {
    expect(config.anoReferencia).toBe(2026)
    expect(config.inss.map((f) => f.ateValor)).toEqual([1621, 2902.84, 4354.27, 8475.55])
    expect(config.inss.map((f) => f.aliquota)).toEqual([0.075, 0.09, 0.12, 0.14])
    expect(config.irrf[0]).toEqual({ ateValor: 2428.8, aliquota: 0 })
    expect(config.deducaoPorDependenteIRRF).toBe(189.59)
    expect(config.descontoSimplificadoMensalIRRF).toBe(607.2)
  })

  it('IRPF: ano 2026, base isenta anual 29.145,60, teto simplificado 17.640, tabela mensal real', () => {
    expect(irPadrao.anoReferencia).toBe(2026)
    expect(irPadrao.faixasAnuais[0].ateValor).toBe(29145.6)
    expect(irPadrao.deducaoDependenteAnual).toBe(2275.08)
    expect(irPadrao.limiteEducacaoPorPessoa).toBe(3561.5)
    expect(irPadrao.descontoSimplificadoPct).toBe(20)
    expect(irPadrao.tetoDescontoSimplificado).toBe(17640)
    expect(irPadrao.faixasMensais![0].ateValor).toBe(2428.8)
    expect(irPadrao.deducaoDependenteMensal).toBe(189.59)
  })
})

describe('CLT 2026 (INSS + IRRF com simplificado × deduções + redutor)', () => {
  it('bruto 5.000: INSS 501,51; simplificado vence; redutor zera o IRRF', () => {
    // INSS: 1.621×7,5% + 1.281,84×9% + 1.451,43×12% + 645,73×14% = 501,51
    // Deduções legais 501,51 < simplificado 607,20 → base 4.392,80
    // Tabela: 397,85×7,5% + 924,40×15% + 641,75×22,5% = 312,89
    // Redutor (rendimento ≤ 5.000): 312,89 → IRRF 0
    const r = calcularSalarioLiquido(5000, 0, config)
    expect(r.inss).toBe(501.51)
    expect(r.metodoDeducao).toBe('simplificado')
    expect(r.deducoesLegais).toBe(501.51)
    expect(r.deducaoAplicada).toBe(607.2)
    expect(r.baseIRRF).toBe(4392.8)
    expect(r.irrfAntesRedutor).toBe(312.89)
    expect(r.redutorLei15270).toBe(312.89)
    expect(r.irrf).toBe(0)
    expect(r.liquido).toBe(4498.49)
  })

  it('bruto 7.000: deduções legais vencem; redutor parcial de 46,61', () => {
    // INSS 781,51 > 607,20 → base 6.218,49; tabela = 801,36
    // Redutor: 978,62 − 0,133145×7.000 = 46,605 → 46,61; IRRF 754,75
    const r = calcularSalarioLiquido(7000, 0, config)
    expect(r.inss).toBe(781.51)
    expect(r.metodoDeducao).toBe('deducoes-legais')
    expect(r.baseIRRF).toBe(6218.49)
    expect(r.irrfAntesRedutor).toBe(801.36)
    expect(r.redutorLei15270).toBe(46.61)
    expect(r.irrf).toBe(754.75)
    expect(r.liquido).toBe(5463.74)
  })

  it('bruto 10.000: sem redutor acima de 7.350', () => {
    // INSS 988,09 (teto 8.475,55); base 9.011,91; tabela = 1.569,55
    const r = calcularSalarioLiquido(10000, 0, config)
    expect(r.inss).toBe(988.09)
    expect(r.baseIRRF).toBe(9011.91)
    expect(r.irrfAntesRedutor).toBe(1569.55)
    expect(r.redutorLei15270).toBe(0)
    expect(r.irrf).toBe(1569.55)
    expect(r.liquido).toBe(7442.36)
  })

  it('dependente faz as deduções legais vencerem e o redutor fica limitado ao imposto', () => {
    // Legais: 501,51 + 189,59 = 691,10 > 607,20 → base 4.308,90
    // Tabela = 294,02 < redução máxima 312,89 → redutor = 294,02, IRRF 0
    const r = calcularSalarioLiquido(5000, 1, config)
    expect(r.metodoDeducao).toBe('deducoes-legais')
    expect(r.deducaoDependentes).toBe(189.59)
    expect(r.baseIRRF).toBe(4308.9)
    expect(r.irrfAntesRedutor).toBe(294.02)
    expect(r.redutorLei15270).toBe(294.02)
    expect(r.irrf).toBe(0)
  })
})

describe('IRPF anual 2026 com redutor anual', () => {
  it('renda 60.000 sem deduções: simplificada zera pelo redutor', () => {
    // Simplificada: desconto 12.000 → base 48.000 → tabela 2.694,15
    // Redutor (≤ 60.000): 2.694,15 → imposto 0
    // Completa: base 60.000 → tabela 5.595,34 − 2.694,15 = 2.901,19
    const r = simularIrpf({ ...irPadrao, rendaTributavelAnual: 60000 })
    expect(r.simplificada.desconto).toBe(12000)
    expect(r.simplificada.baseCalculo).toBe(48000)
    expect(r.simplificada.impostoAntesRedutor).toBe(2694.15)
    expect(r.simplificada.redutorLei15270).toBe(2694.15)
    expect(r.simplificada.imposto).toBe(0)
    expect(r.completa.impostoAntesRedutor).toBe(5595.34)
    expect(r.completa.redutorLei15270).toBe(2694.15)
    expect(r.completa.imposto).toBe(2901.19)
    expect(r.melhor).toBe('simplificada')
  })

  it('renda 88.200: teto do simplificado e redutor quase zero (0,02)', () => {
    // Simplificada: desconto no teto 17.640 → base 70.560 → tabela 8.499,34
    // Redutor: 8.429,73 − 0,095575×88.200 = 0,015 → 0,02; imposto 8.499,32
    const r = simularIrpf({ ...irPadrao, rendaTributavelAnual: 88200 })
    expect(r.simplificada.desconto).toBe(17640)
    expect(r.simplificada.baseCalculo).toBe(70560)
    expect(r.simplificada.impostoAntesRedutor).toBe(8499.34)
    expect(r.simplificada.redutorLei15270).toBe(0.02)
    expect(r.simplificada.imposto).toBe(8499.32)
    expect(r.completa.impostoAntesRedutor).toBe(13350.34)
    expect(r.completa.imposto).toBe(13350.32)
  })
})

describe('ganho de capital progressivo por faixa', () => {
  it('lucro de 6 milhões: 5 mi a 15% + 1 mi a 17,5% = 925.000', () => {
    const gc = calcularGanhoCapital({
      ...irPadrao,
      ganhoCapital: { ...irPadrao.ganhoCapital, valorVenda: 7000000, custoAquisicao: 1000000 },
    })
    expect(gc.lucro).toBe(6000000)
    expect(gc.imposto).toBe(925000)
    expect(gc.detalhePorFaixa).toEqual([
      { de: 0, ate: 5000000, valorNaFaixa: 5000000, aliquotaPct: 15, imposto: 750000 },
      { de: 5000000, ate: 10000000, valorNaFaixa: 1000000, aliquotaPct: 17.5, imposto: 175000 },
    ])
    expect(gc.aliquotaEfetivaPct).toBe(15.42)
    expect(gc.isencoesExplicadas.join(' ')).toContain('440.000')
  })

  it('isento marcado zera o imposto, mas o detalhe por faixa continua visível', () => {
    const gc = calcularGanhoCapital({
      ...irPadrao,
      ganhoCapital: {
        ...irPadrao.ganhoCapital,
        valorVenda: 300000,
        custoAquisicao: 200000,
        isento: true,
      },
    })
    expect(gc.imposto).toBe(0)
    expect(gc.detalhePorFaixa[0].imposto).toBe(15000)
  })
})

describe('carnê-leão na tabela mensal real, com dependente e redutor', () => {
  it('receita 8.000, livro-caixa 1.000, INSS 500, 1 dependente', () => {
    // Rendimento 7.000; base 7.000 − 500 − 189,59 = 6.310,41
    // Tabela mensal: 826,64; redutor 978,62 − 0,133145×7.000 = 46,61
    const cl = calcularCarneLeao({
      ...irPadrao,
      carneLeao: {
        receitaMensalFreelance: 8000,
        despesasLivroCaixaMensal: 1000,
        inssMensal: 500,
        dependentes: 1,
      },
    })
    expect(cl.rendimentoTributavelMensal).toBe(7000)
    expect(cl.deducaoDependentes).toBe(189.59)
    expect(cl.baseMensal).toBe(6310.41)
    expect(cl.impostoAntesRedutor).toBe(826.64)
    expect(cl.redutorLei15270).toBe(46.61)
    expect(cl.impostoMensal).toBe(780.03)
    expect(cl.contaAberta.length).toBeGreaterThan(5)
  })

  it('rendimento de 5.000 sem deduções: redutor limitado a 312,89', () => {
    // Base 5.000 → tabela mensal 466,28 − 312,89 = 153,39
    const cl = calcularCarneLeao({
      ...irPadrao,
      carneLeao: {
        receitaMensalFreelance: 5000,
        despesasLivroCaixaMensal: 0,
        inssMensal: 0,
        dependentes: 0,
      },
    })
    expect(cl.impostoAntesRedutor).toBe(466.28)
    expect(cl.redutorLei15270).toBe(312.89)
    expect(cl.impostoMensal).toBe(153.39)
  })
})

describe('migração do estado antigo 2025 → 2026', () => {
  it('IRPF padrão 2025 vira 2026 sem apagar as entradas do usuário', () => {
    const antigo = {
      ...ESTADO_AVANCADO_PADRAO,
      aposentadoria: {
        ...ESTADO_AVANCADO_PADRAO.aposentadoria,
        tetoInssMensal: 8157.41,
        pisoInssMensal: 1518,
      },
      irpf: {
        anoReferencia: 2025,
        rendaTributavelAnual: 60000,
        inssAnual: 6000,
        dependentes: 1,
        deducaoDependenteAnual: 2275.08,
        saudeAnual: 3000,
        educacaoAnual: 0,
        limiteEducacaoPorPessoa: 3561.5,
        pgblAnual: 0,
        outrasDeducoes: 0,
        descontoSimplificadoPct: 20,
        tetoDescontoSimplificado: 16754.34,
        irRetidoFonteAnual: 1000,
        faixasAnuais: FAIXAS_IRPF_ANUAIS_2025,
        ganhoCapital: { valorVenda: 300000, custoAquisicao: 200000, aliquotaPct: 15, isento: false },
        carneLeao: { receitaMensalFreelance: 8000, despesasLivroCaixaMensal: 1000, inssMensal: 500 },
      },
    }
    const migrado = normalizarEstadoAvancado(antigo)
    expect(migrado.irpf.anoReferencia).toBe(2026)
    expect(migrado.irpf.faixasAnuais[0].ateValor).toBe(29145.6)
    expect(migrado.irpf.faixasMensais![0].ateValor).toBe(2428.8)
    expect(migrado.irpf.tetoDescontoSimplificado).toBe(17640)
    // Entradas do usuário preservadas:
    expect(migrado.irpf.rendaTributavelAnual).toBe(60000)
    expect(migrado.irpf.inssAnual).toBe(6000)
    expect(migrado.irpf.dependentes).toBe(1)
    expect(migrado.irpf.saudeAnual).toBe(3000)
    expect(migrado.irpf.ganhoCapital.valorVenda).toBe(300000)
    expect(migrado.irpf.carneLeao.receitaMensalFreelance).toBe(8000)
    expect(migrado.irpf.carneLeao.dependentes).toBe(0)
    expect(migrado.aposentadoria.tetoInssMensal).toBe(8475.55)
    expect(migrado.aposentadoria.pisoInssMensal).toBe(1621)
  })

  it('tabelas editadas à mão (ano 2025 customizado) não são sobrescritas', () => {
    const customizado = {
      irpf: {
        ...irPadrao,
        anoReferencia: 2025,
        rendaTributavelAnual: 50000,
        faixasAnuais: [
          { ateValor: 30000, aliquota: 0 },
          { ateValor: null, aliquota: 0.2 },
        ],
        tetoDescontoSimplificado: 10000,
      },
    }
    const normalizado = normalizarEstadoAvancado(customizado)
    expect(normalizado.irpf.anoReferencia).toBe(2025)
    expect(normalizado.irpf.faixasAnuais).toEqual(customizado.irpf.faixasAnuais)
    expect(normalizado.irpf.tetoDescontoSimplificado).toBe(10000)
    expect(normalizado.irpf.rendaTributavelAnual).toBe(50000)
  })

  it('configuração CLT padrão 2025 vira 2026; editada é preservada', () => {
    const padrao2025 = {
      id: 7,
      anoReferencia: 2025,
      inss: [
        { ateValor: 1518, aliquota: 0.075 },
        { ateValor: 2793.88, aliquota: 0.09 },
        { ateValor: 4190.83, aliquota: 0.12 },
        { ateValor: 8157.41, aliquota: 0.14 },
      ],
      irrf: [
        { ateValor: 2259.2, aliquota: 0 },
        { ateValor: 2826.65, aliquota: 0.075 },
        { ateValor: 3751.05, aliquota: 0.15 },
        { ateValor: 4664.68, aliquota: 0.225 },
        { ateValor: null, aliquota: 0.275 },
      ],
      deducaoPorDependenteIRRF: 189.59,
    }
    const migrada = migrarConfiguracaoImpostosPadrao2025(padrao2025)
    expect(migrada.id).toBe(7)
    expect(migrada.anoReferencia).toBe(2026)
    expect(migrada.inss[3].ateValor).toBe(8475.55)
    expect(migrada.descontoSimplificadoMensalIRRF).toBe(607.2)

    const editada = { ...padrao2025, deducaoPorDependenteIRRF: 200 }
    expect(migrarConfiguracaoImpostosPadrao2025(editada)).toBe(editada)
  })
})
