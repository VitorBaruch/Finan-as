import { describe, expect, it } from 'vitest'
import { centralDeCartoes, faturaAtualReais } from '../centralCartoes'
import type { ContaFinanceira, Lancamento } from '../types'

let seq = 0
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: ++seq, data: '2026-12-10', descricao: 'Compra', valor: 100,
  tipo: 'despesa', categoriaId: 1, contaId: 9, status: 'realizado', ...parcial,
})
const cartao = (parcial: Partial<ContaFinanceira>): ContaFinanceira => ({
  id: 9, nome: 'Cartão Nubank', tipo: 'cartao', saldoInicial: 0, cor: '#000',
  diaFechamentoFatura: 20, diaVencimentoFatura: 5, ...parcial,
})
const HOJE = '2026-12-29' // competência atual: 2027-01 (fechou dia 20)

describe('centralDeCartoes', () => {
  it('todos os cartões, próxima fatura/fechamento/vencimento', () => {
    const central = centralDeCartoes({
      hoje: HOJE,
      contas: [cartao({}), cartao({ id: 10, nome: 'Cartão Inter', diaFechamentoFatura: 28, diaVencimentoFatura: 10 })],
      lancamentos: [
        lanc({ descricao: 'Mercado', valor: 500, data: '2026-12-10' }), // fatura 2026-12
        lanc({ descricao: 'Farmácia', valor: 120, data: '2026-12-25' }), // fatura 2027-01
        lanc({ descricao: 'Livro', valor: 80, data: '2026-12-15', contaId: 10 }),
      ],
    })
    expect(central.cartoes).toHaveLength(2)
    const nubank = central.cartoes.find((c) => c.contaId === 9)!
    expect(nubank.competenciaAtual).toBe('2027-01')
    expect(nubank.faturaAtual?.totalCentavos).toBe(12000)
    expect(nubank.faturaAnterior?.totalCentavos).toBe(50000)
    expect(nubank.proximoFechamentoISO).toBe('2027-01-20')
    expect(nubank.proximoVencimentoISO).toBe('2027-02-05')
    expect(faturaAtualReais(nubank)).toBe(120)
    expect(central.proximoVencimento).not.toBeNull()
  })

  it('limite só quando fornecido por parâmetro; sem limite, null honesto', () => {
    const dados = {
      hoje: HOJE,
      contas: [cartao({})],
      lancamentos: [lanc({ descricao: 'Farmácia', valor: 120, data: '2026-12-25' })],
    }
    const semLimite = centralDeCartoes(dados).cartoes[0]
    expect(semLimite.limiteCentavos).toBeNull()
    expect(semLimite.disponivelCentavos).toBeNull()
    expect(semLimite.percentualLimite).toBeNull()
    expect(centralDeCartoes(dados).cartoesSemLimiteInformado).toBe(1)

    const comLimite = centralDeCartoes({
      ...dados, limitesCentavosPorContaId: { 9: 100000 },
    }).cartoes[0]
    expect(comLimite.limiteCentavos).toBe(100000)
    expect(comLimite.comprometidoCentavos).toBe(12000)
    expect(comLimite.disponivelCentavos).toBe(88000)
    expect(comLimite.percentualLimite).toBe(12)

    const limiteZero = centralDeCartoes({
      ...dados, limitesCentavosPorContaId: new Map([[9, 0]]),
    }).cartoes[0]
    expect(limiteZero.limiteCentavos).toBe(0)
    expect(limiteZero.percentualLimite).toBeNull()
  })

  it('fatura ausente é null, não zero inventado; dias não configurados são marcados', () => {
    const central = centralDeCartoes({
      hoje: HOJE,
      contas: [cartao({ diaFechamentoFatura: undefined, diaVencimentoFatura: undefined })],
      lancamentos: [],
    })
    const c = central.cartoes[0]
    expect(c.faturaAtual).toBeNull()
    expect(c.fechamentoConfigurado).toBe(false)
    expect(c.vencimentoConfigurado).toBe(false)
    expect(central.proximoVencimento?.totalCentavos).toBeNull()
  })

  it('parceladas futuras agrupadas e comprometimento dos próximos meses', () => {
    const central = centralDeCartoes({
      hoje: HOJE, mesesComprometimento: 3,
      contas: [cartao({})],
      lancamentos: [
        lanc({ descricao: 'Geladeira (8/10)', valor: 300, data: '2027-01-10', status: 'previsto', numeroParcela: 8 }),
        lanc({ descricao: 'Geladeira (9/10)', valor: 300, data: '2027-02-10', status: 'previsto', numeroParcela: 9 }),
        lanc({ descricao: 'Geladeira (10/10)', valor: 300, data: '2027-03-10', status: 'previsto', numeroParcela: 10 }),
        lanc({ descricao: 'Mercado', valor: 200, data: '2026-12-25' }),
      ],
    })
    const c = central.cartoes[0]
    expect(c.parceladasFuturas).toHaveLength(1)
    expect(c.parceladasFuturas[0].parcelasRestantes).toBe(3)
    expect(c.parceladasFuturas[0].totalRestanteCentavos).toBe(90000)
    expect(c.parceladasFuturas[0].ultimaParcelaISO).toBe('2027-03-10')
    expect(c.totalParceladasFuturasCentavos).toBe(90000)
    // Competência 2027-01: mercado realizado (25/12) + parcela de 10/01.
    const jan = c.comprometimentoProximosMeses.find((m) => m.competencia === '2027-01')!
    expect(jan.totalCentavos).toBe(50000)
    expect(jan.parceladasCentavos).toBe(30000)
    expect(jan.realizadoCentavos).toBe(20000)
    expect(c.comprometimentoProximosMeses).toHaveLength(3)
  })

  it('assinaturas por cartão somadas sem misturar com parceladas', () => {
    const central = centralDeCartoes({
      hoje: HOJE,
      contas: [cartao({}), cartao({ id: 10, nome: 'Cartão Inter' })],
      lancamentos: [
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-11-10' }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-12-10' }),
        lanc({ descricao: 'Spotify', valor: 22, data: '2026-11-12', contaId: 10 }),
        lanc({ descricao: 'Spotify', valor: 22, data: '2026-12-12', contaId: 10 }),
      ],
    })
    const nubank = central.cartoes.find((c) => c.contaId === 9)!
    const inter = central.cartoes.find((c) => c.contaId === 10)!
    expect(nubank.assinaturas.map((a) => a.nome)).toEqual(['Netflix'])
    expect(nubank.assinaturasMensalCentavos).toBe(4000)
    expect(inter.assinaturasMensalCentavos).toBe(2200)
    expect(central.totalAssinaturasMensalCentavos).toBe(6200)
    const dez = nubank.comprometimentoProximosMeses[0]
    expect(dez.competencia).toBe('2027-01')
  })

  it('arquivado entra marcado por padrão e sai quando pedido', () => {
    const contas = [cartao({}), cartao({ id: 11, nome: 'Cartão antigo', arquivada: true })]
    expect(centralDeCartoes({ hoje: HOJE, contas, lancamentos: [] }).cartoes).toHaveLength(2)
    const semArquivados = centralDeCartoes({
      hoje: HOJE, contas, lancamentos: [], excluirArquivados: true,
    })
    expect(semArquivados.cartoes).toHaveLength(1)
  })
})
