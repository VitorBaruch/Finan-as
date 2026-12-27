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
