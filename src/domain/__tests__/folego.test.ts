import { describe, expect, it } from 'vitest'
import { calcularFolego } from '../folego'
import type { Categoria, ContaFinanceira, Lancamento, LancamentoRecorrente } from '../types'

const hoje = new Date(2026, 11, 25) // 25/12/2026
const conta: ContaFinanceira = { id: 1, nome: 'Conta', tipo: 'corrente', saldoInicial: 2000, cor: '#000' }
const mercado: Categoria = { id: 10, nome: 'Mercado', tipo: 'despesa', grupo: 'Essencial', cor: '#0f0', ordem: 1, essencial: true }
const lazer: Categoria = { id: 11, nome: 'Lazer', tipo: 'despesa', grupo: 'Variável', cor: '#f00', ordem: 2 }
const salarioCat: Categoria = { id: 20, nome: 'Salário', tipo: 'receita', grupo: 'Renda', cor: '#00f', ordem: 1 }

function lanc(parcial: Partial<Lancamento>): Lancamento {
  return { data: '2026-11-10', descricao: 'x', valor: 100, tipo: 'despesa', contaId: 1, status: 'realizado', ...parcial }
}
const aluguel: LancamentoRecorrente = {
  id: 1, descricao: 'Aluguel', valor: 1200, tipo: 'despesa', categoriaId: 10, contaId: 1,
  diaDoMes: 5, dataInicio: '2026-01-05', ativo: true,
}

describe('calcularFolego', () => {
  it('custo do mês = fixas + média essencial dos meses fechados, sem duplicar recorrência nem lazer', () => {
    const f = calcularFolego([conta], [mercado, lazer], [
      lanc({ data: '2026-10-10', valor: 900, categoriaId: 10 }),
      lanc({ data: '2026-11-10', valor: 1100, categoriaId: 10 }),
      lanc({ data: '2026-11-12', valor: 500, categoriaId: 11 }), // lazer não é essencial
      lanc({ data: '2026-11-05', valor: 1200, categoriaId: 10, recorrenteId: 1 }), // fixa já contada
      lanc({ data: '2026-12-10', valor: 3000, categoriaId: 10 }), // mês corrente fora da média
    ], [aluguel], [], hoje)
    expect(f.contasFixasMes).toBe(1200)
    expect(f.variavelEssencialMes).toBe(1000) // (900+1100)/2 meses com movimento
    expect(f.custoMes).toBe(2200)
    expect(f.fonteVariavel).toBe('media-essencial')
  })

  it('necessidade sem receita é o total que sai em 30 dias; com receita, o maior buraco (timing)', () => {
    const f = calcularFolego([conta], [mercado, salarioCat], [
      lanc({ data: '2026-11-10', valor: 600, categoriaId: 10 }),
      // salário previsto só no fim da janela: não paga o aluguel do dia 5
      lanc({ data: '2027-01-20', valor: 3000, tipo: 'receita', categoriaId: 20, status: 'previsto' }),
    ], [aluguel], [], hoje)
    // sai: aluguel 1200 (05/01) + variável 600 espalhado = 1800
    expect(f.necessidadeSemReceita).toBe(1800)
    // buraco máximo antes do salário: tudo que saiu até 19/01 ≈ 1200 + 600*26/30
    expect(f.necessidadeComReceita).toBeGreaterThan(1700)
    expect(f.necessidadeComReceita).toBeLessThan(1800)
    expect(f.receitasPrevistas30d).toBe(3000)
  })

  it('receita prevista cedo reduz a necessidade de verdade', () => {
    const f = calcularFolego([conta], [mercado, salarioCat], [
      lanc({ data: '2026-11-10', valor: 600, categoriaId: 10 }),
      lanc({ data: '2026-12-28', valor: 3000, tipo: 'receita', categoriaId: 20, status: 'previsto' }),
    ], [aluguel], [], hoje)
    expect(f.necessidadeComReceita).toBeLessThan(200) // só o variável de 3 dias antes do salário
  })

  it('cenário +25% multiplica o que sai e mostra quanto falta vs saldo', () => {
    const f = calcularFolego([conta], [mercado], [
      lanc({ data: '2026-11-10', valor: 600, categoriaId: 10 }),
    ], [aluguel], [], hoje)
    const c25 = f.cenarios.find((c) => c.percentual === 25)!
    expect(c25.necessidadeSemReceita).toBe(2250) // 1800 * 1,25
    expect(c25.falta).toBe(850) // 2250 - saldo 1400 (2000 - 600 já gasto)
    expect(f.cenarios.map((c) => c.percentual)).toEqual([10, 25, 50])
  })

  it('dias de fôlego e metas de reserva com sobra média', () => {
    const f = calcularFolego([conta], [mercado, salarioCat], [
      lanc({ data: '2026-11-10', valor: 600, categoriaId: 10 }),
      lanc({ data: '2026-11-05', valor: 2600, tipo: 'receita', categoriaId: 20 }),
      lanc({ data: '2026-11-05', valor: 1200, categoriaId: 10, recorrenteId: 1 }),
    ], [aluguel], [], hoje)
    // custo 1800/mês = 60/dia; saldo 2000 (saldoInicial, lançamentos antigos já... )
    expect(f.custoMes).toBe(1800)
    expect(f.diasFolego).toBe(Math.floor(f.saldoDisponivel / 60))
    const meta3 = f.metas.find((m) => m.meses === 3)!
    expect(meta3.valor).toBe(5400)
    expect(f.sobraMediaMes).toBe(800) // 2600 - 1800
    expect(meta3.mesesParaChegar).toBe(Math.ceil(meta3.falta / 800))
  })

  it('sem categoria essencial, variável vem do orçamento; sem nada, avisa fonte nenhuma', () => {
    const comOrc = calcularFolego([conta], [lazer], [], [], [{ id: 1, categoriaId: 11, valorLimite: 700 }], hoje)
    expect(comOrc.variavelEssencialMes).toBe(700)
    expect(comOrc.fonteVariavel).toBe('orcamento')
    const semNada = calcularFolego([conta], [lazer], [], [], [], hoje)
    expect(semNada.custoMes).toBe(0)
    expect(semNada.fonteVariavel).toBe('nenhuma')
    expect(semNada.tom).toBe('warn')
  })

  it('despesa prevista vencida entra como saída de hoje, sem duplicar fixa gerada', () => {
    const f = calcularFolego([conta], [mercado], [
      lanc({ data: '2026-12-20', valor: 300, categoriaId: 10, status: 'previsto' }), // vencida
      lanc({ data: '2027-01-05', valor: 1200, categoriaId: 10, status: 'previsto', recorrenteId: 1 }),
    ], [aluguel], [], hoje)
    expect(f.previstasExtras30d).toBe(300)
    expect(f.necessidadeSemReceita).toBe(1500) // 1200 fixa + 300 vencida
  })
})
