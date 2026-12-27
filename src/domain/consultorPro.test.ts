import { describe, expect, it } from 'vitest'
import {
  PERFIL_PRO_PADRAO,
  avisoBloqueioRecomendacao,
  avisosAgenda,
  evolucaoComparavel,
  linkVideoValido,
  podeRecomendarInvestimento,
  prepararReuniao,
  proximasCobrancas,
  resumoEvolucao,
  resumoFunil,
  validarPerfilPro,
  type PerfilPro,
} from './consultorPro'
import type { Lancamento } from './types'

const perfil = (parcial: Partial<PerfilPro>): PerfilPro => ({
  ...PERFIL_PRO_PADRAO,
  escopo: 'Organizo orçamento e dívidas.',
  remuneracao: 'Honorário mensal da família.',
  ...parcial,
})

describe('trava de recomendação de investimento', () => {
  it('só consultor CVM com registro pode recomendar', () => {
    expect(podeRecomendarInvestimento(perfil({ tipoAtuacao: 'educador' }))).toBe(false)
    expect(podeRecomendarInvestimento(perfil({ tipoAtuacao: 'planejador' }))).toBe(false)
    expect(podeRecomendarInvestimento(perfil({ tipoAtuacao: 'assessor' }))).toBe(false)
    expect(podeRecomendarInvestimento(perfil({ tipoAtuacao: 'consultor_cvm' }))).toBe(false)
    expect(
      podeRecomendarInvestimento(perfil({ tipoAtuacao: 'consultor_cvm', registroCvm: '12345' })),
    ).toBe(true)
  })

  it('aviso explica o bloqueio em linguagem simples', () => {
    expect(avisoBloqueioRecomendacao(perfil({ tipoAtuacao: 'educador' }))).toContain('CVM')
    expect(avisoBloqueioRecomendacao(perfil({ tipoAtuacao: 'consultor_cvm' }))).toContain('registro')
  })

  it('valida perfil: CVM exige registro, registro fora do CVM não passa, escopo/remuneração obrigatórios', () => {
    expect(validarPerfilPro(perfil({ tipoAtuacao: 'consultor_cvm' }))).toContain('registro')
    expect(validarPerfilPro(perfil({ registroCvm: '123' }))).toContain('só faz sentido')
    expect(validarPerfilPro(perfil({ escopo: ' ' }))).toContain('escopo')
    expect(validarPerfilPro(perfil({ remuneracao: '' }))).toContain('remunerado')
    expect(validarPerfilPro(perfil({}))).toBeNull()
    expect(
      validarPerfilPro(perfil({ tipoAtuacao: 'consultor_cvm', registroCvm: 'CVM 123' })),
    ).toBeNull()
  })

  it('link de vídeo precisa ser https (vazio pode)', () => {
    expect(linkVideoValido('')).toBe(true)
    expect(linkVideoValido('https://meet.google.com/abc-defg-hij')).toBe(true)
    expect(linkVideoValido('http://meet.google.com/abc')).toBe(false)
    expect(linkVideoValido('não é link')).toBe(false)
  })
})

describe('cobrança recorrente manual', () => {
  it('gera os próximos meses pulando competência já lançada', () => {
    const cobrancas = proximasCobrancas({
      periodicidade: 'mensal',
      valor: 300,
      diaVencimento: 10,
      aPartirDe: '2026-12-27',
      quantidade: 3,
      competenciasExistentes: ['2027-01'],
    })
    expect(cobrancas.map((c) => c.competencia)).toEqual(['2027-02', '2027-03', '2027-04'])
    expect(cobrancas[0].vencimento).toBe('2027-02-10')
  })

  it('se o vencimento deste mês ainda não passou, começa nele', () => {
    const cobrancas = proximasCobrancas({
      periodicidade: 'trimestral',
      valor: 900,
      diaVencimento: 28,
      aPartirDe: '2026-12-27',
      quantidade: 2,
      competenciasExistentes: [],
    })
    expect(cobrancas.map((c) => c.vencimento)).toEqual(['2026-12-28', '2027-03-28'])
  })

  it('pagamento único gera uma cobrança e não repete se já existe', () => {
    const base = {
      periodicidade: 'unica' as const,
      valor: 500,
      diaVencimento: 5,
      aPartirDe: '2026-12-27',
      quantidade: 6,
    }
    expect(proximasCobrancas({ ...base, competenciasExistentes: [] })).toHaveLength(1)
    expect(
      proximasCobrancas({ ...base, competenciasExistentes: ['2027-01'] }),
    ).toHaveLength(0)
  })
})

describe('funil de interessados', () => {
  it('conta etapas e conversão só entre fechados', () => {
    const resumo = resumoFunil([
      { etapa: 'novo' },
      { etapa: 'diagnostico' },
      { etapa: 'cliente' },
      { etapa: 'cliente' },
      { etapa: 'perdido' },
    ])
    expect(resumo.porEtapa.cliente).toBe(2)
    expect(resumo.ativos).toBe(2)
    expect(resumo.conversao).toBeCloseTo(2 / 3)
    expect(resumoFunil([]).conversao).toBeNull()
  })
})

function lanc(parcial: Partial<Lancamento>): Lancamento {
  return {
    data: '2026-12-05',
    descricao: 'x',
    valor: 100,
    tipo: 'despesa',
    categoriaId: 1,
    contaId: 1,
    status: 'realizado',
    ...parcial,
  }
}

describe('evolução realizado × planejado', () => {
  const lancamentos = [
    lanc({ data: '2026-11-05', tipo: 'receita', valor: 5000 }),
    lanc({ data: '2026-11-10', valor: 4000 }),
    lanc({ data: '2026-12-05', tipo: 'receita', valor: 5000 }),
    lanc({ data: '2026-12-10', valor: 3000 }),
    lanc({ data: '2026-12-20', valor: 500, status: 'previsto' }),
    lanc({ data: '2026-12-15', tipo: 'transferencia', valor: 999 }),
  ]
  const orcamentos = [{ categoriaId: 1, valorLimite: 3500 }]

  it('mesma régua em 3/6/12 meses, transferência fora, teto comparado', () => {
    const tres = evolucaoComparavel(lancamentos, orcamentos, 3, '2026-12-27')
    expect(tres.map((l) => l.mes)).toEqual(['2026-10', '2026-11', '2026-12'])
    const dezembro = tres[2]
    expect(dezembro.receitaReal).toBe(5000)
    expect(dezembro.despesaReal).toBe(3000)
    expect(dezembro.despesaPlan).toBe(3500)
    expect(dezembro.resultadoReal).toBe(2000)
    expect(dezembro.resultadoPlan).toBe(1500)
    expect(dezembro.usoDoTeto).toBeCloseTo(3000 / 3500)
    expect(dezembro.acumulado).toBe(3000)
    expect(evolucaoComparavel(lancamentos, orcamentos, 12, '2026-12-27')).toHaveLength(12)
    expect(evolucaoComparavel(lancamentos, [], 6, '2026-12-27')[5].usoDoTeto).toBeNull()
  })

  it('resumo conta meses no azul e melhor/pior mês com movimento', () => {
    const resumo = resumoEvolucao(evolucaoComparavel(lancamentos, orcamentos, 3, '2026-12-27'))
    expect(resumo.mesesNoAzul).toBe(2)
    expect(resumo.resultadoTotal).toBe(3000)
    expect(resumo.melhorMes?.mes).toBe('2026-12')
    expect(resumo.piorMes?.mes).toBe('2026-11')
  })
})

describe('agenda e preparação', () => {
  it('avisa reunião em 24h e esperando confirmação', () => {
    const avisos = avisosAgenda(
      [
        { quando: '2026-12-28T10:00:00', status: 'agendada' as const, confirmacao: 'pendente' as const },
        { quando: '2027-01-10T10:00:00', status: 'agendada' as const, confirmacao: 'confirmada' as const },
        { quando: '2026-12-20T10:00:00', status: 'realizada' as const, confirmacao: 'confirmada' as const },
      ],
      '2026-12-27T11:00:00',
    )
    expect(avisos.proxima?.quando).toBe('2026-12-28T10:00:00')
    expect(avisos.emBreve).toHaveLength(1)
    expect(avisos.esperandoConfirmacao).toHaveLength(1)
  })

  it('preparação traz o que mudou, alertas e pauta editável numerada', () => {
    const evolucao = evolucaoComparavel(
      [
        lanc({ data: '2026-11-05', tipo: 'receita', valor: 5000 }),
        lanc({ data: '2026-11-10', valor: 4500 }),
        lanc({ data: '2026-12-05', tipo: 'receita', valor: 5000 }),
        lanc({ data: '2026-12-10', valor: 3000 }),
      ],
      [{ categoriaId: 1, valorLimite: 3500 }],
      3,
      '2026-12-27',
    )
    const prep = prepararReuniao({
      nomeFamilia: 'Família Teste',
      evolucao,
      alertas: [{ titulo: 'Fatura alta', descricao: 'passa a renda', urgencia: 'alta' }],
      plano: [
        { titulo: 'Segurar delivery', status: 'combinado' },
        { titulo: 'Lançar todo dia', status: 'cumprido' },
      ],
      vencidasQtd: 1,
      vencidasValor: 200,
      diasSemLancar: 9,
      honorariosAtrasados: 300,
    })
    expect(prep.mudancas[0]).toContain('Resultado')
    expect(prep.mudancas.some((m) => m.includes('Gasto caiu'))).toBe(true)
    expect(prep.alertas.some((a) => a.includes('Fatura alta'))).toBe(true)
    expect(prep.alertas.some((a) => a.includes('Honorário atrasado'))).toBe(true)
    expect(prep.pauta).toContain('1. Como foi o mês')
    expect(prep.pauta).toContain('Segurar delivery')
  })
})
