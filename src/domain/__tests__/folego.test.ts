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

  it('despesa prevista vencida entra como saída de hoje, rotulada como atrasada', () => {
    const f = calcularFolego([conta], [mercado], [
      lanc({ data: '2026-12-20', valor: 300, categoriaId: 10, status: 'previsto' }), // vencida
      lanc({ data: '2027-01-05', valor: 1200, categoriaId: 10, status: 'previsto', recorrenteId: 1 }),
      lanc({ data: '2027-01-10', valor: 200, categoriaId: 10, status: 'previsto' }), // futura
    ], [aluguel], [], hoje)
    expect(f.atrasadas30d).toBe(300)
    expect(f.previstasExtras30d).toBe(200) // só a futura; vencida não mistura
    expect(f.necessidadeSemReceita).toBe(1700) // 1200 fixa + 300 atrasada + 200 futura
    expect(f.linhas.find((l) => l.rotulo.includes('atrasadas'))?.valor).toBe(300)
  })

  it('parcela finita é separada da fixa eterna sem mudar o custo do mês', () => {
    const tv: LancamentoRecorrente = {
      id: 2, descricao: 'TV', valor: 300, tipo: 'despesa', categoriaId: 11, contaId: 1,
      diaDoMes: 10, dataInicio: '2026-10-10', totalParcelas: 10, ativo: true,
    }
    const f = calcularFolego([conta], [mercado, lazer], [], [aluguel, tv], [], hoje)
    expect(f.contasFixasMes).toBe(1500)
    expect(f.contasFixasEternasMes).toBe(1200)
    expect(f.parcelasTemporariasMes).toBe(300)
    expect(f.custoMes).toBe(1500)
    expect(f.parcelasTemporarias).toEqual([
      {
        descricao: 'TV', valor: 300, parcelaAtual: 3, totalParcelas: 10,
        ultimaParcela: '2027-07-10', mesesRestantes: 8,
      },
    ])
    const linhaParcelas = f.linhas.find((l) => l.rotulo.includes('Parcelas'))
    expect(linhaParcelas?.valor).toBe(300)
    expect(linhaParcelas?.detalhe).toContain('TV: parcela 3 de 10')
    expect(linhaParcelas?.detalhe).toContain('10/07/2027')
    expect(f.linhas.find((l) => l.rotulo.includes('fixas que se repetem'))?.valor).toBe(1200)
    expect(f.necessidadeSemReceita).toBe(1500) // aluguel 05/01 + TV 10/01
  })

  it('parcelada na última parcela não gera ocorrência no mês seguinte', () => {
    const acabando: LancamentoRecorrente = {
      id: 2, descricao: 'Geladeira', valor: 300, tipo: 'despesa', categoriaId: 11, contaId: 1,
      diaDoMes: 5, dataInicio: '2026-10-05', totalParcelas: 3, ativo: true,
    }
    const f = calcularFolego([conta], [mercado, lazer], [], [acabando], [], hoje)
    // Custo do mês ainda conta a parcela de dezembro (última, dia 5 já passou)…
    expect(f.contasFixasMes).toBe(300)
    expect(f.parcelasTemporarias[0]).toMatchObject({ parcelaAtual: 3, mesesRestantes: 1, ultimaParcela: '2026-12-05' })
    // …mas 05/01 não é parcela nenhuma: necessidade não cobra de novo.
    expect(f.necessidadeSemReceita).toBe(0)
  })

  it('prevista manual futura que duplica a ocorrência da fixa não conta duas vezes', () => {
    const manual = lanc({ data: '2027-01-05', valor: 1200, categoriaId: 10, status: 'previsto' })
    const f = calcularFolego([conta], [mercado], [manual], [aluguel], [], hoje)
    expect(f.previstasExtras30d).toBe(0)
    expect(f.necessidadeSemReceita).toBe(1200) // só a fixa

    // Segunda manual igual: uma ocorrência absorve uma manual; a outra é
    // um segundo gasto de verdade e continua contando.
    const duas = calcularFolego([conta], [mercado], [manual, { ...manual }], [aluguel], [], hoje)
    expect(duas.previstasExtras30d).toBe(1200)
    expect(duas.necessidadeSemReceita).toBe(2400)
  })

  it('manual com categoria ou data diferente da ocorrência conta normalmente', () => {
    const outraCategoria = calcularFolego([conta], [mercado, lazer], [
      lanc({ data: '2027-01-05', valor: 1200, categoriaId: 11, status: 'previsto' }),
    ], [aluguel], [], hoje)
    expect(outraCategoria.previstasExtras30d).toBe(1200)
    expect(outraCategoria.necessidadeSemReceita).toBe(2400)

    const outraData = calcularFolego([conta], [mercado], [
      lanc({ data: '2027-01-06', valor: 1200, categoriaId: 10, status: 'previsto' }),
    ], [aluguel], [], hoje)
    expect(outraData.previstasExtras30d).toBe(1200)
    expect(outraData.necessidadeSemReceita).toBe(2400)

    const outroValor = calcularFolego([conta], [mercado], [
      lanc({ data: '2027-01-05', valor: 1250, categoriaId: 10, status: 'previsto' }),
    ], [aluguel], [], hoje)
    expect(outroValor.previstasExtras30d).toBe(1250)
    expect(outroValor.necessidadeSemReceita).toBe(2450)
  })
})

describe('auditoria Gemini 4ª rodada — fôlego', () => {
  it('estresse não multiplica atrasada e centavos fecham sem/com receita', () => {
    const f = calcularFolego([conta], [mercado, salarioCat], [
      lanc({ data: '2026-11-10', valor: 1000, categoriaId: 10 }), // variável 1000 (fração de centavo/dia)
      lanc({ data: '2026-12-10', valor: 1468, categoriaId: 10, status: 'previsto', descricao: 'Boleto vencido' }),
      lanc({ data: '2027-01-08', valor: 772.52, tipo: 'receita', categoriaId: 20, status: 'previsto' }),
      lanc({ data: '2027-01-20', valor: 2000, categoriaId: 10, status: 'previsto', descricao: 'Conta grande depois da receita' }),
    ], [], [], new Date(2026, 11, 27))
    expect(f.atrasadas30d).toBe(1468)
    for (const c of f.cenarios) {
      // sem receita − receitas previstas = com receita (buraco no fim), ao centavo
      expect(Math.round((c.necessidadeSemReceita - f.receitasPrevistas30d) * 100))
        .toBe(Math.round(c.necessidadeComReceita * 100))
    }
    const c50 = f.cenarios.find((c) => c.percentual === 50)!
    // atrasada fixa 1468 + variável 1000*1,5; sem multiplicar a atrasada
    expect(c50.necessidadeSemReceita).toBe(1468 + 1500 + 3000) // atrasada fixa + variável e prevista ×1,5
  })
})
