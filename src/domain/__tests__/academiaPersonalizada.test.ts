import { describe, expect, it } from 'vitest'
import {
  diagnosticarCasa,
  compararDiagnosticos,
  gerarAulasCasa,
  montarResumoCasaAcademia,
  ordenarTrilhaCasa,
  simularAulaCasa,
  type EntradaResumoCasa,
} from '../academiaPersonalizada'
import { AULAS, TOTAL_AULAS_ZERO, TRILHA_ZERO } from '../academiaConteudo'
import { calcularProgressoAcademia } from '../academiaProgresso'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

const hoje = new Date(2026, 11, 25) // 25/12/2026

const conta: ContaFinanceira = { id: 1, nome: 'Conta', tipo: 'corrente', saldoInicial: 3000, cor: '#000' }
const cartao: ContaFinanceira = {
  id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#111',
  diaFechamentoFatura: 20, diaVencimentoFatura: 27,
}
const mercado: Categoria = { id: 10, nome: 'Mercado', tipo: 'despesa', grupo: 'Essencial', cor: '#0f0', ordem: 1, essencial: true }
const salarioCat: Categoria = { id: 20, nome: 'Salário', tipo: 'receita', grupo: 'Renda', cor: '#00f', ordem: 1 }

function lanc(parcial: Partial<Lancamento>): Lancamento {
  return { data: '2026-12-10', descricao: 'x', valor: 100, tipo: 'despesa', contaId: 1, status: 'realizado', ...parcial }
}

function entrada(parcial: Partial<EntradaResumoCasa> = {}): EntradaResumoCasa {
  return {
    contas: [conta, cartao],
    lancamentos: [],
    categorias: [mercado, salarioCat],
    orcamentos: [],
    metas: [],
    itensPatrimoniais: [],
    hoje,
    ...parcial,
  }
}

/** Casa apertada: vencida, fatura alta, mês negativo e fôlego curto. */
function casaVermelha() {
  return montarResumoCasaAcademia(
    entrada({
      contas: [{ ...conta, saldoInicial: 500 }, cartao],
      lancamentos: [
        lanc({ data: '2026-11-10', valor: 1500, categoriaId: 10 }), // essencial mês fechado
        lanc({ data: '2026-12-05', valor: 2000, tipo: 'receita', categoriaId: 20 }),
        lanc({ data: '2026-12-10', valor: 2400, categoriaId: 10 }),
        lanc({ data: '2026-12-12', valor: 1800, contaId: 2, categoriaId: 10 }), // fatura
        lanc({ data: '2026-12-01', valor: 600, categoriaId: 10, status: 'previsto' }), // vencida
      ],
    }),
  )
}

describe('montarResumoCasaAcademia', () => {
  it('sem dados é honesto: sem nota, sem fôlego inventado', () => {
    const r = montarResumoCasaAcademia(entrada())
    expect(r.temDados).toBe(false)
    expect(r.saude).toBe('sem-dados')
    expect(r.nota).toBeNull()
    expect(r.folegoDias).toBeNull()
    expect(r.folegoContas25Dias).toBeNull()
    expect(r.livrePorDia).toBeNull()
    expect(r.motivos.length).toBeGreaterThan(0)
  })

  it('casa apertada fica vermelha com motivos e números reais', () => {
    const r = casaVermelha()
    expect(r.temDados).toBe(true)
    expect(r.saude).toBe('vermelho')
    expect(r.nota).not.toBeNull()
    expect(r.nota!).toBeLessThan(4)
    expect(r.vencidasQtd).toBe(1)
    expect(r.vencidasValor).toBe(600)
    expect(r.faturaCartao).toBe(1800)
    expect(r.receitaMes).toBe(2000)
    expect(r.despesaMes).toBe(4200) // 2400 + 1800 do cartão, realizado no mês
    expect(r.resultadoMes).toBe(-2200)
    expect(r.dividasTotal).toBe(2400) // fatura + vencida
    expect(r.motivos.some((m) => m.includes('vencida'))).toBe(true)
  })

  it('fôlego com contas +25% é menor que o fôlego atual', () => {
    const r = montarResumoCasaAcademia(
      entrada({
        contas: [{ ...conta, saldoInicial: 6000 }],
        lancamentos: [
          lanc({ data: '2026-11-10', valor: 1500, categoriaId: 10 }),
          lanc({ data: '2026-12-05', valor: 4000, tipo: 'receita', categoriaId: 20 }),
        ],
      }),
    )
    expect(r.folegoDias).not.toBeNull()
    expect(r.folegoContas25Dias).not.toBeNull()
    expect(r.folegoContas25Dias!).toBeLessThan(r.folegoDias!)
  })
})

describe('gerarAulasCasa e ordenarTrilhaCasa', () => {
  it('gera pelo menos 8 aulas cobrindo os temas pedidos', () => {
    const aulas = gerarAulasCasa(casaVermelha())
    expect(aulas.length).toBeGreaterThanOrEqual(8)
    const temas = aulas.map((a) => a.tema)
    for (const tema of ['folego', 'livre-por-dia', 'dre', 'orcamento', 'dividas', 'reserva', 'casal', 'salario']) {
      expect(temas).toContain(tema)
    }
    expect(new Set(aulas.map((a) => a.slug)).size).toBe(aulas.length)
    for (const aula of aulas) {
      expect(aula.conteudo.length).toBeGreaterThanOrEqual(2)
      expect(aula.missao.ctaTo.startsWith('/')).toBe(true)
    }
  })

  it('sem dados, as aulas orientam lançar/importar sem inventar número', () => {
    const r = montarResumoCasaAcademia(entrada())
    const aulas = gerarAulasCasa(r)
    const texto = aulas.flatMap((a) => a.conteudo).join(' ')
    expect(texto).toContain('não inventa número')
    expect(aulas[0].numeros.every((n) => n.valor === 'Sem dado ainda')).toBe(true)
    const ordenadas = ordenarTrilhaCasa(aulas, r)
    expect(ordenadas[0].tema).toBe('comecar')
  })

  it('vermelho ordena dívidas/cartão/vencidas primeiro; verde começa por reserva', () => {
    const r = casaVermelha()
    const ordenadas = ordenarTrilhaCasa(gerarAulasCasa(r), r)
    expect(ordenadas[0].tema).toBe('dividas')

    const verde = { ...r, saude: 'verde' as const }
    expect(ordenarTrilhaCasa(gerarAulasCasa(verde), verde)[0].tema).toBe('reserva')

    const amarelo = { ...r, saude: 'amarelo' as const }
    expect(ordenarTrilhaCasa(gerarAulasCasa(amarelo), amarelo)[0].tema).toBe('orcamento')
  })

  it('ordenar não altera o array original', () => {
    const r = casaVermelha()
    const aulas = gerarAulasCasa(r)
    const antes = aulas.map((a) => a.slug)
    ordenarTrilhaCasa(aulas, r)
    expect(aulas.map((a) => a.slug)).toEqual(antes)
  })
})

describe('simularAulaCasa', () => {
  it('guardar por mês estima meses para um e três meses de reserva', () => {
    const r = { ...casaVermelha(), despesaMes: 3000 }
    const s = simularAulaCasa('guardar-mes', r, 500)
    expect(s.texto).toContain('6 meses') // 3000/500
    expect(s.texto).toContain('18 meses') // 9000/500
  })

  it('contas +25% reduz o fôlego na simulação', () => {
    const r = { ...casaVermelha(), folegoDias: 40, despesaMes: 3000 }
    const s = simularAulaCasa('contas-mais', r, 25)
    expect(s.texto).toContain('40 dias')
    expect(s.texto).toContain('32 dias')
  })

  it('quitar cartão rotula juros como estimativa e não promete', () => {
    const r = casaVermelha() // fatura 1800
    const s = simularAulaCasa('quitar-cartao', r, 300)
    expect(s.texto).toContain('6 meses') // sem juros
    expect(s.texto).toContain('estimativa')
    expect(s.texto).toContain('Sem promessa')
  })

  it('pagamento que não cobre o juro estimado avisa que a dívida não cai', () => {
    const r = casaVermelha()
    const s = simularAulaCasa('quitar-cartao', r, 100) // juro estimado: 180/mês
    expect(s.texto).toContain('não cai')
  })

  it('atraso de salário compara com o fôlego', () => {
    const r = { ...casaVermelha(), despesaMes: 3000, folegoDias: 3 }
    const s = simularAulaCasa('atraso-salario', r, 10)
    expect(s.texto).toContain('não cobre')
  })

  it('sem dados, simuladores não inventam número', () => {
    const r = montarResumoCasaAcademia(entrada())
    for (const tipo of ['guardar-mes', 'contas-mais', 'quitar-cartao', 'atraso-salario'] as const) {
      const s = simularAulaCasa(tipo, r, 100)
      expect(s.texto).not.toMatch(/R\$\s?\d/)
    }
  })
})

describe('diagnóstico e comparação', () => {
  it('diagnostica casa vermelha com próximo passo nas vencidas', () => {
    const d = diagnosticarCasa(casaVermelha())
    expect(d.nota).not.toBeNull()
    expect(d.faixa).toContain('vermelho')
    expect(d.proximoPasso).toContain('vencida')
    expect(d.motivos.length).toBeGreaterThan(0)
  })

  it('sem dados, diagnóstico não tem nota', () => {
    const d = diagnosticarCasa(montarResumoCasaAcademia(entrada()))
    expect(d.nota).toBeNull()
    expect(d.faixa).toBe('Sem dados ainda')
  })

  it('compara primeiro diagnóstico, alta, queda e estabilidade', () => {
    const atual = { nota: 6, faixa: 'Casa no amarelo: atenção', motivos: [], proximoPasso: 'Guardar.' }
    expect(compararDiagnosticos(null, atual)).toContain('Primeiro diagnóstico')
    expect(compararDiagnosticos({ ...atual, nota: 4 }, atual)).toContain('subiu')
    expect(compararDiagnosticos({ ...atual, nota: 8 }, atual)).toContain('caiu')
    expect(compararDiagnosticos({ ...atual, nota: 6.2 }, atual)).toContain('estável')
  })
})

describe('TRILHA_ZERO (modo B)', () => {
  it('tem 8 módulos, pelo menos 18 aulas e slugs únicos', () => {
    expect(TRILHA_ZERO).toHaveLength(8)
    expect(TOTAL_AULAS_ZERO).toBeGreaterThanOrEqual(18)
    const slugs = TRILHA_ZERO.flatMap((m) => m.aulas.map((a) => a.slug))
    expect(slugs).toHaveLength(TOTAL_AULAS_ZERO)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(new Set(TRILHA_ZERO.map((m) => m.slug)).size).toBe(8)
  })

  it('mantém os slugs existentes de AULAS na trilha', () => {
    const slugsZero = new Set(TRILHA_ZERO.flatMap((m) => m.aulas.map((a) => a.slug)))
    for (const aula of AULAS) expect(slugsZero.has(aula.slug)).toBe(true)
  })

  it('maioria das aulas tem quiz e exemplos são rotulados como fictícios', () => {
    const aulas = TRILHA_ZERO.flatMap((m) => m.aulas)
    const comQuiz = aulas.filter((a) => (a.quiz?.length ?? 0) > 0)
    expect(comQuiz.length).toBeGreaterThan(aulas.length / 2)
    for (const aula of aulas) {
      if (aula.exemplo) expect(aula.exemplo.startsWith('Exemplo fictício:')).toBe(true)
      for (const q of aula.quiz ?? []) {
        expect(q.respostaCorreta).toBeGreaterThanOrEqual(0)
        expect(q.respostaCorreta).toBeLessThan(q.opcoes.length)
      }
    }
  })
})

describe('calcularProgressoAcademia', () => {
  it('conta por modo, soma XP sem duplicar aula e só certifica trilha zero completa', () => {
    const registros = [
      { modo: 'zero', aulaSlug: 'a', status: 'concluida', xp: 10 },
      { modo: 'zero', aulaSlug: 'a', status: 'concluida', xp: 15 }, // refazer: vale o maior
      { modo: 'zero', aulaSlug: 'b', status: 'em-andamento', xp: 10 },
      { modo: 'casa', aulaSlug: 'casa-folego', status: 'concluida', xp: 20 },
    ]
    const p = calcularProgressoAcademia(registros, 2, 9)
    expect(p.concluidasZero).toBe(1)
    expect(p.concluidasCasa).toBe(1)
    expect(p.xpTotal).toBe(35)
    expect(p.percentualZero).toBe(50)
    expect(p.certificadoZero).toBe(false)

    const completo = calcularProgressoAcademia(
      [
        { modo: 'zero', aulaSlug: 'a', status: 'concluida', xp: 10 },
        { modo: 'zero', aulaSlug: 'b', status: 'concluida', xp: 10 },
      ],
      2,
      9,
    )
    expect(completo.percentualZero).toBe(100)
    expect(completo.certificadoZero).toBe(true)
  })
})
