import { describe, expect, it } from 'vitest'
import {
  AJUSTES_TRABALHO_PADRAO,
  calcularMes,
  impostosDoBruto,
  type AjustesTrabalho,
  type RegistroPonto,
} from './ponto'
import {
  avisoEsquecimento,
  cenarioBancoHoras,
  espelhoHolerite,
  perguntasParaRH,
  textoPerguntasRH,
} from './pontoMelhorias'

const ajustes: AjustesTrabalho = { ...AJUSTES_TRABALHO_PADRAO }

// Cartão real de dezembro/2026 do Vitor (21–23/12).
const registrosDezembro: RegistroPonto[] = [
  { data: '2026-12-21', tipo: 'trabalho', entrada: '09:00', saidaAlmoco: '13:17', voltaAlmoco: '14:17', saida: '18:00' },
  { data: '2026-12-22', tipo: 'trabalho', entrada: '07:58', saidaAlmoco: '13:11', voltaAlmoco: '14:11', saida: '17:55' },
  { data: '2026-12-23', tipo: 'trabalho', entrada: '07:57', saidaAlmoco: '13:06', voltaAlmoco: '14:06', saida: '17:48' },
]

describe('cálculo protegido de dezembro', () => {
  it('extras reais fecham líquido R$ 772,52', () => {
    const mes = calcularMes(ajustes, registrosDezembro, '2026-12')
    expect(mes.liquido).toBeCloseTo(772.52, 2)
  })

  it('cenário 2h/dia fecha R$ 946,07', () => {
    const dias = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29', '2026-12-30']
    const registros = dias.map((data) => ({
      data,
      tipo: 'trabalho' as const,
      entrada: '08:00',
      saidaAlmoco: '12:00',
      voltaAlmoco: '13:00',
      saida: '19:00',
    }))
    expect(calcularMes(ajustes, registros, '2026-12').liquido).toBeCloseTo(946.07, 2)
  })
})

describe('perguntas para o RH', () => {
  it('cita corte, extras, DSR, aumento e próximo pagamento com os números reais', () => {
    const fechamento = calcularMes(ajustes, registrosDezembro, '2026-12')
    const perguntas = perguntasParaRH(ajustes, {
      empresaNome: 'LTA Transportes',
      competencia: '2026-12',
      fechamento,
      proximoPagamento: { data: '2027-01-08', valor: 772.52, rotulo: 'Primeiro pagamento' },
    })
    const texto = textoPerguntasRH(ajustes, {
      empresaNome: 'LTA Transportes',
      competencia: '2026-12',
      fechamento,
      proximoPagamento: { data: '2027-01-08', valor: 772.52, rotulo: 'Primeiro pagamento' },
    })
    expect(perguntas.length).toBeGreaterThanOrEqual(5)
    expect(texto).toContain('corte dia 15')
    expect(texto).toContain('corte dia 25')
    expect(texto).toContain('banco de horas')
    expect(texto).toContain('DSR')
    expect(texto).toContain('3.260')
    expect(texto).toContain('08/01')
    expect(texto).toContain('772,52')
  })
})

describe('espelho do holerite', () => {
  it('diferença por linha e no total, ao centavo', () => {
    const espelho = espelhoHolerite(
      [
        { rotulo: 'Salário-base', valor: 802.05 },
        { rotulo: 'Horas extras', valor: 27.74 },
        { rotulo: 'DSR', valor: 5.37 },
        { rotulo: 'INSS', valor: -62.64 },
      ],
      { 'Horas extras': 20, INSS: -60 },
    )
    expect(espelho.linhas.find((l) => l.rotulo === 'Horas extras')?.diferenca).toBeCloseTo(-7.74, 2)
    expect(espelho.linhas.find((l) => l.rotulo === 'INSS')?.diferenca).toBeCloseTo(2.64, 2)
    expect(espelho.totalPrevisto).toBeCloseTo(772.52, 2)
    expect(espelho.diferencaTotal).toBeCloseTo(-5.1, 2)
  })
})

describe('aviso de esquecimento', () => {
  const config = { ativo: true, toleranciaMin: 30 }
  // Segunda-feira 28/12/2026, dia de jornada.
  it('avisa entrada esquecida depois da tolerância', () => {
    const aviso = avisoEsquecimento(ajustes, undefined, new Date(2026, 11, 28, 8, 45), config)
    expect(aviso?.campo).toBe('entrada')
  })
  it('não avisa antes da tolerância nem desligado nem em folga', () => {
    expect(avisoEsquecimento(ajustes, undefined, new Date(2026, 11, 28, 8, 15), config)).toBeNull()
    expect(
      avisoEsquecimento(ajustes, undefined, new Date(2026, 11, 28, 9, 0), { ativo: false, toleranciaMin: 30 }),
    ).toBeNull()
    // 24/12 é folga configurada.
    expect(avisoEsquecimento(ajustes, undefined, new Date(2026, 11, 24, 9, 0), config)).toBeNull()
  })
  it('avisa saída esquecida', () => {
    const registro: RegistroPonto = {
      data: '2026-12-28',
      tipo: 'trabalho',
      entrada: '08:00',
      saidaAlmoco: '12:00',
      voltaAlmoco: '13:00',
    }
    const aviso = avisoEsquecimento(ajustes, registro, new Date(2026, 11, 28, 18, 0), config)
    expect(aviso?.campo).toBe('saida')
  })
})

describe('banco de horas × extra paga', () => {
  it('dezembro: banco tira o valor das extras do mês e vira crédito de horas', () => {
    const fechamento = calcularMes(ajustes, registrosDezembro, '2026-12')
    const cenario = cenarioBancoHoras(fechamento, (bruto) => impostosDoBruto(ajustes, bruto))
    expect(cenario.liquidoExtraPaga).toBeCloseTo(772.52, 2)
    expect(cenario.valorSePaga).toBeCloseTo(33.11, 2) // 27,74 extras + 5,37 DSR
    expect(cenario.liquidoBancoHoras).toBeLessThan(cenario.liquidoExtraPaga)
    expect(cenario.diferencaNoMes).toBeGreaterThan(0)
    expect(cenario.diferencaNoMes).toBeLessThanOrEqual(cenario.valorSePaga)
    expect(cenario.horasDeCredito).toBeCloseTo(1.8, 2) // 1h48 de extras
  })
})
