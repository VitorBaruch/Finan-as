import { describe, expect, it } from 'vitest'
import {
  AJUSTES_TRABALHO_PADRAO,
  importarBackupPontoAntigo,
  type AjustesTrabalho,
  type RegistroPonto,
} from './ponto'
import {
  cenariosDeCorte,
  diasDeAtraso,
  ficaParaMesSeguinte,
  montarBackupPonto,
  montarResumoTrabalho,
  simularCorte,
  tetoRealistaMeta,
} from './pontoParidade'

const ajustes: AjustesTrabalho = { ...AJUSTES_TRABALHO_PADRAO }

function diaCom2hExtras(data: string): RegistroPonto {
  return {
    data,
    tipo: 'trabalho',
    entrada: '08:00',
    saidaAlmoco: '12:00',
    voltaAlmoco: '13:00',
    saida: '19:00',
  }
}

const registrosDezembro = [
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
].map(diaCom2hExtras)

describe('simularCorte', () => {
  it('total líquido é o mesmo em qualquer corte; só muda quando cai', () => {
    const cenarios = cenariosDeCorte(ajustes, [], '2027-01', '2027-01-10', {
      extrasPorDiaUtil: 2,
      incluirSabado: false,
    })
    expect(cenarios.map((c) => c.corte)).toEqual([25, 28, 30])
    const totais = cenarios.map((c) => c.totalLiquido)
    expect(Math.max(...totais) - Math.min(...totais)).toBeLessThan(0.01)
    // Corte mais tarde = mais cai no salário, menos fica para o seguinte.
    expect(cenarios[2].caiNoSalario).toBeGreaterThan(cenarios[0].caiNoSalario)
    expect(cenarios[2].ficaParaSeguinte).toBeLessThan(cenarios[0].ficaParaSeguinte)
    for (const c of cenarios) {
      expect(c.caiNoSalario + c.ficaParaSeguinte + c.adiantamento).toBeCloseTo(c.totalLiquido, 6)
    }
  })

  it('"e se eu fizer X extras": mais extras futuras, total maior; sábado soma', () => {
    const sem = simularCorte(ajustes, [], '2027-01', '2027-01-10', 25, {
      extrasPorDiaUtil: 0,
      incluirSabado: false,
    })
    const duas = simularCorte(ajustes, [], '2027-01', '2027-01-10', 25, {
      extrasPorDiaUtil: 2,
      incluirSabado: false,
    })
    const comSabado = simularCorte(ajustes, [], '2027-01', '2027-01-10', 25, {
      extrasPorDiaUtil: 2,
      incluirSabado: true,
    })
    expect(duas.totalLiquido).toBeGreaterThan(sem.totalLiquido)
    expect(comSabado.totalLiquido).toBeGreaterThan(duas.totalLiquido)
  })

  it('dezembro/2026 com registros reais fecha o total em R$ 946,07', () => {
    const cenario = simularCorte(ajustes, registrosDezembro, '2026-12', '2026-12-31', 31, {
      extrasPorDiaUtil: 2,
      incluirSabado: true,
    })
    expect(cenario.totalLiquido).toBeCloseTo(946.07, 2)
    expect(cenario.ficaParaSeguinte).toBeCloseTo(0, 6)
  })
})

describe('ficaParaMesSeguinte e teto da meta', () => {
  it('extras depois do corte ficam para o seguinte, com DSR', () => {
    const fica = ficaParaMesSeguinte(ajustes, [diaCom2hExtras('2027-01-28')], '2027-01')
    expect(fica.de).toBe('2027-01-26')
    expect(fica.extraMin).toBe(120)
    expect(fica.total).toBeGreaterThan(fica.valorExtra)
    const nada = ficaParaMesSeguinte(ajustes, [diaCom2hExtras('2027-01-20')], '2027-01')
    expect(nada.total).toBe(0)
  })

  it('meta acima do teto realista é sinalizada; sugestão de dezembro é 900', () => {
    const teto = tetoRealistaMeta(ajustes, registrosDezembro, [], '2026-12', '2026-12-25')
    expect(teto.sugestao).toBe(900)
    expect(teto.metaAcimaDoTeto).toBe(false)
    const absurda = tetoRealistaMeta(
      { ...ajustes, metaMes: 5000 },
      registrosDezembro,
      [],
      '2026-12',
      '2026-12-25',
    )
    expect(absurda.metaAcimaDoTeto).toBe(true)
    expect(absurda.teto).toBeLessThan(5000)
  })
})

describe('resumo, CSV e cópia de segurança', () => {
  it('resumo copiável e CSV trazem fechamento, cortes e freelance', () => {
    const { texto, csv } = montarResumoTrabalho(
      ajustes,
      registrosDezembro,
      [
        {
          data: '2026-12-19',
          cliente: "Millone's Pizza",
          valor: 120,
          recebido: 120,
          transporte: 10,
          alimentacao: 20,
          pago: true,
        },
      ],
      '2026-12',
      '2026-12-31',
      { extrasPorDiaUtil: 2, incluirSabado: false },
    )
    expect(texto).toContain('Líquido estimado do mês')
    expect(texto).toContain('Corte dia 25')
    expect(texto).toContain('Freelance líquido do mês')
    expect(csv).toContain('Data;Tipo;Entrada')
    expect(csv).toContain('21/12/2026;trabalho;08:00')
    expect(csv).toContain("Millone's Pizza")
  })

  it('cópia de segurança do ponto restaura pela própria importação, sem perder atraso', () => {
    const backup = montarBackupPonto(ajustes, registrosDezembro, [], [
      {
        dataPagamento: '2027-01-08',
        dataRecebimento: '2027-01-11',
        competencia: '2026-12',
        tipo: 'excepcional',
        valorPrevisto: 946.07,
        valorReal: 900,
      },
    ])
    const restaurado = importarBackupPontoAntigo(backup)
    expect(restaurado).not.toBeNull()
    expect(restaurado!.registros).toHaveLength(6)
    expect(restaurado!.ajustes.salarioBase).toBe(2260.33)
    expect(restaurado!.confirmacoes[0]).toMatchObject({
      dataPagamento: '2027-01-08',
      dataRecebimento: '2027-01-11',
      valorReal: 900,
    })
  })

  it('diasDeAtraso: positivo atrasou, negativo adiantou', () => {
    expect(diasDeAtraso('2027-01-08', '2027-01-11')).toBe(3)
    expect(diasDeAtraso('2027-01-08', '2027-01-08')).toBe(0)
    expect(diasDeAtraso('2027-01-08', '2027-01-07')).toBe(-1)
    expect(diasDeAtraso('2027-01-08', undefined)).toBeNull()
  })
})
