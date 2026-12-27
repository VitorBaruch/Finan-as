import { describe, expect, it } from 'vitest'
import { freelanceAReceber, type Freelance } from './ponto'
import {
  compararServicos,
  datasRecorrentes,
  encaixesLivres,
  mesFraco,
  metaEmServicos,
  precoCerto,
  resumoClientes,
  servicoLiquido,
  textoOrcamento,
  PERFIL_PRESTADOR_PADRAO,
} from './prestadorServico'

const f = (parcial: Partial<Freelance>): Freelance => ({
  data: '2026-12-10', cliente: 'Maria', valor: 200, recebido: 0,
  transporte: 20, alimentacao: 0, pago: false, ...parcial,
})

describe('prestador de serviço — mesma base, sem duplicar', () => {
  it('planejado é a receber uma vez; pago sai do a receber e entra uma vez no líquido', () => {
    const planejado = f({ id: 1 })
    expect(freelanceAReceber(planejado)).toBe(200)
    const pago = { ...planejado, pago: true, recebido: 200 }
    expect(freelanceAReceber(pago)).toBe(0)
    expect(servicoLiquido(pago)).toBe(180)
    // Meta conta o mesmo registro uma vez só em cada estado.
    const perfil = { ...PERFIL_PRESTADOR_PADRAO, metaMes: 1000, regime: 'nenhum' as const }
    const antes = metaEmServicos([planejado], {}, perfil, '2026-12', '2026-12-10')
    expect(antes.aReceberMes).toBe(200)
    expect(antes.jaLiquidoMes).toBe(0)
    const depois = metaEmServicos([pago], {}, perfil, '2026-12', '2026-12-10')
    expect(depois.aReceberMes).toBe(0)
    expect(depois.jaLiquidoMes).toBe(180)
  })

  it('meta em serviços usa diária média real', () => {
    const historico = [
      f({ id: 1, data: '2026-11-05', pago: true, recebido: 200 }),
      f({ id: 2, data: '2026-11-12', pago: true, recebido: 200 }),
    ]
    const perfil = { ...PERFIL_PRESTADOR_PADRAO, metaMes: 1800, regime: 'nenhum' as const }
    const meta = metaEmServicos(historico, {}, perfil, '2026-12', '2026-12-01')
    expect(meta.diariaMediaLiquida).toBe(180)
    expect(meta.servicosNecessarios).toBe(10)
    expect(meta.diasUteisRestantes).toBeGreaterThan(20)
  })

  it('preço certo: diária maior longe rende menos por hora que menor perto', () => {
    const perfil = { ...PERFIL_PRESTADOR_PADRAO, regime: 'nenhum' as const }
    const longe = precoCerto({ preco: 200, material: 0, transporte: 40, alimentacao: 0, horasServico: 8, deslocamentoMin: 120 }, perfil)
    const perto = precoCerto({ preco: 170, material: 0, transporte: 10, alimentacao: 0, horasServico: 8, deslocamentoMin: 30 }, perfil)
    expect(longe.liquido).toBe(160)
    expect(perto.liquido).toBe(160)
    expect(compararServicos(longe, perto)).toBe('b')
  })

  it('MEI rateia o DAS; carnê-leão usa alíquota', () => {
    const mei = precoCerto({ preco: 200, material: 50, transporte: 0, alimentacao: 0, horasServico: 4, deslocamentoMin: 0 }, PERFIL_PRESTADOR_PADRAO, 20)
    expect(mei.imposto).toBeCloseTo(86.05 / 20, 2)
    const carne = precoCerto(
      { preco: 1000, material: 0, transporte: 0, alimentacao: 0, horasServico: 8, deslocamentoMin: 0 },
      { ...PERFIL_PRESTADOR_PADRAO, regime: 'carne-leao', aliquotaCarneLeaoPct: 10 },
    )
    expect(carne.imposto).toBe(100)
  })

  it('clientes, mês fraco, encaixes e recorrência sem duplicar', () => {
    const lista = [
      f({ id: 1, data: '2026-10-05', pago: true, recebido: 200 }),
      f({ id: 2, data: '2026-11-05', pago: true, recebido: 400, cliente: 'João' }),
      f({ id: 3, data: '2026-12-01', pago: false }),
    ]
    const clientes = resumoClientes(lista, { 1: { material: 30, deslocamentoMin: 0 } }, '2026-12-10')
    expect(clientes[0].cliente).toBe('João')
    expect(clientes.find((c) => c.cliente === 'Maria')?.atrasados).toBe(1)
    const fraco = mesFraco(lista, {})
    expect(fraco.mesesComHistorico).toBe(2)
    expect(fraco.reservaSugerida).toBeGreaterThan(0)
    expect(encaixesLivres(lista, '2026-12-07', 7)).not.toContain('2026-12-05')
    const datas = datasRecorrentes([f({ cliente: 'Maria', data: '2026-12-08' })], 'Maria', 2, '2026-12-07', 3)
    expect(datas).not.toContain('2026-12-08')
    expect(datas.length).toBe(3)
  })

  it('orçamento compartilhável', () => {
    const texto = textoOrcamento({ cliente: 'Maria', descricao: 'Faxina completa', preco: 200, materialIncluso: false, validadeDias: 7, formaPagamento: 'Pix no dia' })
    expect(texto).toContain('Maria')
    expect(texto).toContain('200')
  })
})

describe('precificação sugerida integrada', () => {
  const casa = {
    contasFixasMes: 2000, variavelEssencialMes: 1000, custoMes: 3000,
    fonteVariavel: 'media-essencial' as const, metasMensal: 500,
  }
  const perfilCpf = {
    ...PERFIL_PRESTADOR_PADRAO, modo: 'cpf' as const, regime: 'mei' as const,
    dasMensal: 100, diasTrabalhaveisMes: 20, ocupacaoPct: 50, servicosPorDia: 1,
    materialMedio: 30, transporteMedio: 20, alimentacaoMedia: 0, margemPct: 20,
    horasPorServico: 8, deslocamentoMinPadrao: 60,
  }

  it('CPF usa custos reais da casa + metas + DAS, sem duplicar', async () => {
    const { precificacaoSugerida } = await import('./prestadorServico')
    const r = precificacaoSugerida(perfilCpf, casa)
    expect(r.necessidadeMinima).toBe(3100) // 3000 casa + 100 DAS
    expect(r.necessidadeMeta).toBe(3600) // + 500 metas
    expect(r.servicosOcupacao).toBe(10) // 20 dias × 50%
    // faturamento meta = 3600 + 50×10 custos por serviço = 4100 → 410/serviço
    expect(r.faturamentoMeta).toBe(4100)
    expect(r.precoMeta).toBe(410)
    expect(r.precoMinimo).toBe(360)
    expect(r.precoComMargem).toBe(512.5) // 410 / (1-0,20)
    expect(r.precoHoraMeta).toBeCloseTo(410 / 9, 2)
    expect(r.sensibilidade.map((s) => s.ocupacaoPct)).toEqual([50, 70, 90])
    expect(r.sensibilidade[2].precoMeta).toBeLessThan(r.sensibilidade[0].precoMeta)
  })

  it('empresa soma custos manuais e não duplica a casa dentro do pró-labore', async () => {
    const { precificacaoSugerida } = await import('./prestadorServico')
    const empresa = {
      ...perfilCpf, modo: 'empresa' as const, proLaboreMensal: 4000,
      casaIncluidaNoProLabore: true,
      custosEmpresa: { aluguel: 1000, funcionario: 2000, impostos: 300, ferramentas: 100, depreciacao: 100, outros: 0 },
    }
    const r = precificacaoSugerida(empresa, casa)
    expect(r.custosEmpresaMes).toBe(3500)
    expect(r.impostoFixoMes).toBe(0) // DAS já está nos custos manuais
    expect(r.necessidadeMinima).toBe(7500) // 3500 + 4000, casa NÃO soma de novo
    const fora = precificacaoSugerida({ ...empresa, casaIncluidaNoProLabore: false }, casa)
    expect(fora.necessidadeMinima).toBe(10500) // aí sim soma os 3000 da casa
    // pró-labore 0 sugere pelo custo da casa, uma vez só nos dois modos
    const sugerido = precificacaoSugerida({ ...empresa, proLaboreMensal: 0 }, casa)
    expect(sugerido.proLaboreEfetivo).toBe(3000)
    expect(sugerido.necessidadeMinima).toBe(6500)
    const sugeridoFora = precificacaoSugerida({ ...empresa, proLaboreMensal: 0, casaIncluidaNoProLabore: false }, casa)
    expect(sugeridoFora.necessidadeMinima).toBe(6500)
  })

  it('carnê-leão entra com gross-up e sem custo de casa usa a meta com aviso', async () => {
    const { precificacaoSugerida } = await import('./prestadorServico')
    const carne = precificacaoSugerida(
      { ...perfilCpf, regime: 'carne-leao' as const, aliquotaCarneLeaoPct: 10, materialMedio: 0, transporteMedio: 0 },
      { ...casa, metasMensal: 0 },
    )
    expect(carne.necessidadeMeta).toBe(3000)
    expect(carne.faturamentoMeta).toBeCloseTo(3000 / 0.9, 2)
    const semCasa = precificacaoSugerida(
      { ...perfilCpf, metaMes: 4000 },
      { contasFixasMes: 0, variavelEssencialMes: 0, custoMes: 0, fonteVariavel: 'nenhuma' as const, metasMensal: 0 },
    )
    expect(semCasa.necessidadeMinima).toBe(4100) // meta 4000 + DAS 100
    expect(semCasa.avisos.join(' ')).toContain('custos reais')
  })
})
