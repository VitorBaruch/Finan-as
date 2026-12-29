import { describe, expect, it } from 'vitest'
import {
  contasEsperadasDoMes, evidenciaDebitoAutomatico, maiorAtrasoDias, proximaReceitaConhecida,
} from '../contasEsperadas'
import type { Lancamento, LancamentoRecorrente } from '../types'

let seq = 0
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: ++seq, data: '2026-12-10', descricao: 'Conta de luz', valor: 180,
  tipo: 'despesa', categoriaId: 1, contaId: 2, status: 'realizado', ...parcial,
})
const rec = (parcial: Partial<LancamentoRecorrente>): LancamentoRecorrente => ({
  id: 1, descricao: 'Aluguel', valor: 1200, tipo: 'despesa', categoriaId: 1,
  contaId: 2, diaDoMes: 5, dataInicio: '2026-01-05', ativo: true, ...parcial,
})
const HOJE = '2026-12-29'

describe('contasEsperadasDoMes', () => {
  it('progresso resolvidas/total com recorrente cadastrada e histórico', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [rec({})],
      lancamentos: [
        lanc({ descricao: 'Aluguel', valor: 1200, data: '2026-12-05', recorrenteId: 1 }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-10-10', contaId: 9 }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-11-10', contaId: 9 }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-12-10', contaId: 9 }),
        lanc({ descricao: 'Internet fibra', valor: 100, data: '2026-12-20', status: 'previsto' }),
      ],
    })
    expect(resultado.total).toBe(3)
    expect(resultado.resolvidas).toBe(2)
    expect(resultado.percentualResolvido).toBe(67)
    expect(resultado.itens.find((i) => i.descricao === 'Aluguel')?.estado).toBe('resolvida')
    expect(resultado.itens.find((i) => i.descricao === 'Internet fibra')?.estado).toBe('vencida')
    expect(resultado.totalFaltanteCentavos).toBe(10000)
  })

  it('faltante: esperada, data passou, nenhum lançamento chegou', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [rec({ id: 2, descricao: 'Conta de água', valor: 90, diaDoMes: 15 })],
      lancamentos: [],
    })
    const [item] = resultado.itens
    expect(item.estado).toBe('faltante')
    expect(item.faltante).toBe(true)
    expect(item.dataEsperadaISO).toBe('2026-12-15')
    expect(resultado.faltantes).toBe(1)
    expect(maiorAtrasoDias(resultado)).toBe(14)
  })

  it('pendente futura não é vencida nem faltante; mês virando funciona', () => {
    const resultado = contasEsperadasDoMes({
      hoje: '2026-12-29', mes: '2027-01',
      recorrentes: [rec({ diaDoMes: 31 })],
      lancamentos: [],
    })
    expect(resultado.itens[0].estado).toBe('pendente')
    expect(resultado.itens[0].dataEsperadaISO).toBe('2027-01-31')
    const fevereiro = contasEsperadasDoMes({
      hoje: '2027-01-29', mes: '2027-02',
      recorrentes: [rec({ diaDoMes: 31 })],
      lancamentos: [],
    })
    expect(fevereiro.itens[0].dataEsperadaISO).toBe('2027-02-28')
  })

  it('valor anormal contra o histórico', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      lancamentos: [
        lanc({ descricao: 'Conta de luz Enel', valor: 180, data: '2026-10-12' }),
        lanc({ descricao: 'Conta de luz Enel', valor: 190, data: '2026-11-12' }),
        lanc({ descricao: 'Conta de luz Enel', valor: 320, data: '2026-12-12' }),
      ],
    })
    const item = resultado.itens.find((i) => i.descricao.includes('Enel'))
    expect(item?.resolvida).toBe(true)
    expect(item?.valorAnormal).toBe(true)
    expect(item?.sinais.some((s) => s.tipo === 'valor_anormal')).toBe(true)
  })

  it('débito automático só com evidência textual, nunca só por existir recorrência', () => {
    const semEvidencia = contasEsperadasDoMes({
      hoje: HOJE, recorrentes: [rec({})], lancamentos: [],
    })
    expect(semEvidencia.itens[0].debitoAutomatico).toBe(false)
    expect(semEvidencia.itens[0].evidenciaDebitoAutomatico).toBeNull()

    const comTag = contasEsperadasDoMes({
      hoje: HOJE,
      lancamentos: [
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-11-10', tags: ['debito-automatico'] }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-12-10', tags: ['debito-automatico'] }),
      ],
    })
    expect(comTag.itens[0].debitoAutomatico).toBe(true)

    expect(evidenciaDebitoAutomatico({ descricao: 'Débito automático Enel' })).toMatch(/descrição/)
    expect(evidenciaDebitoAutomatico({ descricao: 'Enel', observacao: 'pago em débito automático' })).toMatch(/observação/)
    expect(evidenciaDebitoAutomatico({ descricao: 'Enel' })).toBeNull()
    // Descrição da recorrência cadastrada também é evidência; existência, não.
    const pelaRecorrente = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [rec({ descricao: 'Débito automático condomínio' })],
      lancamentos: [],
    })
    expect(pelaRecorrente.itens[0].debitoAutomatico).toBe(true)
  })

  it('não duplica conta que é recorrente cadastrada e também histórico', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [rec({ id: 3, descricao: 'Netflix', valor: 40, diaDoMes: 10, contaId: 9 })],
      lancamentos: [
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-11-10', contaId: 9 }),
        lanc({ descricao: 'Netflix', valor: 40, data: '2026-12-10', contaId: 9, recorrenteId: 3 }),
      ],
    })
    expect(resultado.itens.filter((i) => i.descricao === 'Netflix')).toHaveLength(1)
    expect(resultado.itens[0].origem).toBe('recorrente_cadastrada')
  })

  it('comprometido até a próxima receita sem dupla contagem', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [
        rec({ id: 4, descricao: 'Salário', valor: 3000, tipo: 'receita', diaDoMes: 5 }),
        rec({ id: 5, descricao: 'Condomínio', valor: 500, diaDoMes: 2 }),
      ],
      lancamentos: [
        // Previsto antes da receita (05/01): entra uma vez só.
        lanc({ descricao: 'Condomínio', valor: 500, data: '2027-01-02', status: 'previsto', recorrenteId: 5 }),
        lanc({ descricao: 'Mercado previsto', valor: 300, data: '2027-01-03', status: 'previsto' }),
        // Depois da receita: fora.
        lanc({ descricao: 'Viagem', valor: 900, data: '2027-01-20', status: 'previsto' }),
      ],
    })
    const c = resultado.comprometidoAteProximaReceita
    expect(c.proximaReceita?.dataISO).toBe('2027-01-05')
    expect(c.proximaReceita?.origem).toBe('recorrente_cadastrada')
    expect(c.previstoCentavos).toBe(80000)
    expect(c.totalCentavos).toBe(80000)
    expect(c.semReceitaPrevista).toBe(false)
  })

  it('sem receita prevista: limite é o fim do mês e o fato é declarado', () => {
    const resultado = contasEsperadasDoMes({
      hoje: '2026-12-10',
      lancamentos: [lanc({ descricao: 'Boleto', valor: 200, data: '2026-12-20', status: 'previsto' })],
    })
    const c = resultado.comprometidoAteProximaReceita
    expect(c.semReceitaPrevista).toBe(true)
    expect(c.proximaReceita).toBeNull()
    expect(c.dataLimiteISO).toBe('2026-12-31')
    expect(c.totalCentavos).toBe(20000)
  })

  it('proximaReceitaConhecida escolhe a mais cedo entre previsto e recorrente', () => {
    const receita = proximaReceitaConhecida({
      hoje: HOJE,
      recorrentes: [rec({ tipo: 'receita', descricao: 'Salário', valor: 3000, diaDoMes: 5 })],
      lancamentos: [
        lanc({ descricao: 'Freelance', valor: 400, tipo: 'receita', data: '2027-01-02', status: 'previsto' }),
      ],
    })
    expect(receita?.descricao).toBe('Freelance')
    expect(receita?.valorCentavos).toBe(40000)
  })

  it('parcelada cadastrada encerrada não é esperada de novo', () => {
    const resultado = contasEsperadasDoMes({
      hoje: HOJE,
      recorrentes: [rec({ descricao: 'Geladeira', valor: 300, dataInicio: '2026-08-10', diaDoMes: 10, totalParcelas: 3 })],
      lancamentos: [],
    })
    expect(resultado.itens).toEqual([])
    expect(resultado.percentualResolvido).toBe(0)
  })
})
