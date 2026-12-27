import { describe, expect, it } from 'vitest'
import {
  diagnosticarCasa,
  compararDiagnosticos,
  gerarAulasCasa,
  montarResumoCasaAcademia,
  ordenarTrilhaCasa,
  simularAulaCasa,
  SUGESTAO_AULA_CASA_CASAL_POR_MOMENTO,
  type EntradaResumoCasa,
} from '../academiaPersonalizada'
import {
  AULAS,
  encontrarAula,
  SLUGS_AULAS_CASAL_ZERO,
  SUGESTAO_AULA_CASAL_POR_MOMENTO,
  TOTAL_AULAS_ZERO,
  TRILHA_ZERO,
} from '../academiaConteudo'
import { calcularProgressoAcademia } from '../academiaProgresso'
import { obterMissaoCfo } from '../academiaMissoes'
import { calcularSelosCfo } from '../academiaSelos'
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

describe('módulo casal no modo zero', () => {
  const modulo = TRILHA_ZERO.find((m) => m.slug === 'casal-e-familia')!

  it('mantém módulo e slugs antigos e adiciona as 11 aulas novas', () => {
    expect(modulo).toBeDefined()
    const slugs = modulo.aulas.map((a) => a.slug)
    expect(slugs).toContain('zero-casal-conversa')
    expect(slugs).toContain('zero-divisao-proporcional')
    expect(SLUGS_AULAS_CASAL_ZERO).toHaveLength(11)
    for (const slug of SLUGS_AULAS_CASAL_ZERO) {
      expect(slugs).toContain(slug)
      expect(encontrarAula(slug)?.slug).toBe(slug)
    }
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('cada aula nova tem quiz com explicação, missão, fontes sem URL e exemplo fictício', () => {
    for (const slug of SLUGS_AULAS_CASAL_ZERO) {
      const aula = encontrarAula(slug)!
      expect(aula.quiz?.length).toBeGreaterThanOrEqual(2)
      for (const q of aula.quiz!) {
        expect(q.opcoes).toHaveLength(3)
        expect(q.explicacao.length).toBeGreaterThan(10)
        expect(q.respostaCorreta).toBeGreaterThanOrEqual(0)
        expect(q.respostaCorreta).toBeLessThan(3)
      }
      expect(aula.missao).toBeTruthy()
      expect(aula.fontes?.length).toBeGreaterThan(0)
      const texto = aula.conteudo.join(' ')
      expect(texto).toContain('Missão prática a dois:')
      expect(texto).toContain('De onde vem isso:')
      expect(texto).not.toMatch(/https?:\/\//)
      expect(aula.exemplo?.startsWith('Exemplo fictício:')).toBe(true)
    }
  })

  it('heurísticas são rotuladas como heurística', () => {
    for (const slug of [
      'casal-dinheiro-livre',
      'casal-reuniao-20-minutos',
      'casal-reserva-da-casa',
      'casal-aposentadoria-a-dois',
      'casal-armadilhas',
    ]) {
      expect(encontrarAula(slug)!.conteudo.join(' ').toLowerCase()).toContain('heurística')
    }
  })

  it('sugestão por momento aponta para slugs existentes nos dois modos', () => {
    const slugsZero = new Set(TRILHA_ZERO.flatMap((m) => m.aulas.map((a) => a.slug)))
    for (const sugestao of Object.values(SUGESTAO_AULA_CASAL_POR_MOMENTO)) {
      expect(slugsZero.has(sugestao.principal)).toBe(true)
      for (const slug of sugestao.tambem) expect(slugsZero.has(slug)).toBe(true)
    }
    const slugsCasa = new Set(gerarAulasCasa(casaVermelha()).map((a) => a.slug))
    for (const sugestao of Object.values(SUGESTAO_AULA_CASA_CASAL_POR_MOMENTO)) {
      expect(slugsCasa.has(sugestao.principal)).toBe(true)
      for (const slug of sugestao.tambem) expect(slugsCasa.has(slug)).toBe(true)
    }
  })

  it('missões do módulo casal existem e não fingem combinado verificado', () => {
    const contexto = {
      contas: [conta, cartao],
      lancamentos: [],
      metas: [],
      orcamentos: [],
      itensPatrimoniais: [],
      simulacoesSalvas: [],
      nivelAtual: null,
    }
    for (const slug of SLUGS_AULAS_CASAL_ZERO) {
      const missao = obterMissaoCfo(slug, contexto)
      expect(missao, slug).not.toBeNull()
      expect(missao!.cta.to.startsWith('/')).toBe(true)
    }
    // Sem dívida/reserva nos dados, essas missões podem estar resolvidas;
    // combinado/reunião nunca são inferidos dos dados.
    expect(obterMissaoCfo('casal-reuniao-20-minutos', contexto)!.resolvida).toBe(false)
    expect(obterMissaoCfo('casal-divida-do-parceiro', contexto)!.resolvida).toBe(true)
  })

  it('selo do casal exige o módulo inteiro, sem quebrar os selos antigos', () => {
    const todos = new Set(modulo.aulas.map((a) => a.slug))
    const selos = calcularSelosCfo(todos)
    expect(selos.find((s) => s.id === 'casal-que-prospera-junto')!.conquistado).toBe(true)
    expect(selos.map((s) => s.id)).toContain('cacador-de-juros')
    const quase = new Set([...todos].slice(1))
    expect(
      calcularSelosCfo(quase).find((s) => s.id === 'casal-que-prospera-junto')!.conquistado,
    ).toBe(false)
  })
})

describe('aulas de casal no modo Sua casa', () => {
  it('gera as 4 aulas novas com missão compartilhada e fontes', () => {
    const aulas = gerarAulasCasa(casaVermelha())
    for (const slug of [
      'casa-casal-proximo-real',
      'casa-casal-reserva-da-casa',
      'casa-casal-rateio',
      'casa-casal-combinado-e-reuniao',
    ]) {
      const aula = aulas.find((a) => a.slug === slug)!
      expect(aula, slug).toBeDefined()
      expect(aula.missao.compartilhada).toBe(true)
      expect(aula.fontes?.length).toBeGreaterThan(0)
      expect(aula.conteudo.join(' ')).not.toMatch(/https?:\/\//)
    }
    // Slugs antigos continuam.
    expect(aulas.map((a) => a.slug)).toContain('casa-casal-divisao')
    expect(new Set(aulas.map((a) => a.slug)).size).toBe(aulas.length)
  })

  it('próximo real usa dívida/fatura reais e aponta o degrau', () => {
    const aula = gerarAulasCasa(casaVermelha()).find((a) => a.slug === 'casa-casal-proximo-real')!
    const texto = aula.conteudo.join(' ')
    expect(texto).toContain('mínimos em dia') // há conta vencida na casa vermelha
    expect(aula.numeros.some((n) => n.valor.includes('1.800'))).toBe(true) // fatura real
  })

  it('rateio proporcional calculado das receitas lançadas dos dois', () => {
    const r = montarResumoCasaAcademia(
      entrada({
        lancamentos: [
          lanc({ data: '2026-12-05', valor: 6000, tipo: 'receita', titular: 'Ana' }),
          lanc({ data: '2026-12-05', valor: 4000, tipo: 'receita', titular: 'Bruno' }),
          lanc({ data: '2026-12-10', valor: 5000, titular: 'Casal' }),
          lanc({ data: '2026-12-11', valor: 300, titular: 'Ana' }),
        ],
      }),
    )
    expect(r.casal?.gastoCompartilhadoMes).toBe(5000)
    expect(r.casal?.rateioProporcional).toEqual([
      { nome: 'Ana', percentual: 60, valor: 3000 },
      { nome: 'Bruno', percentual: 40, valor: 2000 },
    ])
    const aula = gerarAulasCasa(r).find((a) => a.slug === 'casa-casal-rateio')!
    expect(aula.conteudo.join(' ')).toContain('Ana')
    expect(aula.numeros.some((n) => n.rotulo.includes('Ana') && n.valor.includes('3.000'))).toBe(true)
  })

  it('sem duas receitas lançadas, rateio é null e a aula não inventa divisão', () => {
    const r = montarResumoCasaAcademia(
      entrada({
        lancamentos: [
          lanc({ data: '2026-12-05', valor: 6000, tipo: 'receita', titular: 'Ana' }),
          lanc({ data: '2026-12-10', valor: 5000, titular: 'Casal' }),
        ],
      }),
    )
    expect(r.casal?.rateioProporcional).toBeNull()
    const aula = gerarAulasCasa(r).find((a) => a.slug === 'casa-casal-rateio')!
    expect(aula.conteudo.join(' ')).toContain('não inventa renda nem divisão')
  })

  it('reserva da casa deriva alvo do custo mensal do fôlego, sem base não inventa', () => {
    const r = montarResumoCasaAcademia(
      entrada({
        contas: [{ ...conta, saldoInicial: 6000 }],
        lancamentos: [
          lanc({ data: '2026-11-10', valor: 1500, categoriaId: 10 }),
          lanc({ data: '2026-12-05', valor: 4000, tipo: 'receita', categoriaId: 20 }),
        ],
      }),
    )
    expect(r.custoMesFolego).not.toBeNull()
    const aula = gerarAulasCasa(r).find((a) => a.slug === 'casa-casal-reserva-da-casa')!
    expect(aula.numeros.some((n) => n.rotulo === 'Três meses' && n.valor !== 'Sem dado ainda')).toBe(true)

    const semBase = gerarAulasCasa(montarResumoCasaAcademia(entrada())).find(
      (a) => a.slug === 'casa-casal-reserva-da-casa',
    )!
    expect(semBase.numeros.every((n) => n.valor === 'Sem dado ainda')).toBe(true)
    expect(semBase.conteudo.join(' ')).not.toMatch(/R\$\s?\d/)
  })

  it('combinado rotula dinheiro livre como heurística com a renda real', () => {
    const aula = gerarAulasCasa(casaVermelha()).find(
      (a) => a.slug === 'casa-casal-combinado-e-reuniao',
    )!
    const texto = aula.conteudo.join(' ')
    expect(texto.toLowerCase()).toContain('heurística')
    expect(texto).toContain('20 minutos')
  })
})
