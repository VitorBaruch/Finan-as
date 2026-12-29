import { describe, expect, it } from 'vitest'
import {
  centavosDe, checklistCancelamento, classificarCobranca, decisaoDeTags,
  detectarAssinaturas, perguntasDeUso, resumirAssinaturas, tagsParaDecisao,
} from '../assinaturas'
import type { ContaFinanceira, Lancamento } from '../types'

let seq = 0
const lanc = (parcial: Partial<Lancamento>): Lancamento => ({
  id: ++seq, data: '2026-12-10', descricao: 'Netflix', valor: 39.9,
  tipo: 'despesa', categoriaId: 1, contaId: 9, status: 'realizado', ...parcial,
})
const meses = (descricao: string, valor: number, datas: string[], extra: Partial<Lancamento> = {}) =>
  datas.map((data) => lanc({ descricao, valor, data, ...extra }))

const HOJE = '2026-12-29'
const contas: ContaFinanceira[] = [
  { id: 9, nome: 'Cartão Nubank', tipo: 'cartao', saldoInicial: 0, cor: '#000', diaFechamentoFatura: 20, diaVencimentoFatura: 5 },
  { id: 2, nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#111' },
]

describe('classificarCobranca', () => {
  it('separa assinatura, academia, seguro, tag/pedágio, clube/app e comum', () => {
    expect(classificarCobranca('NETFLIX.COM')).toBe('assinatura')
    expect(classificarCobranca('Smart Fit Academia')).toBe('academia')
    expect(classificarCobranca('Porto Seguro Auto')).toBe('seguro')
    expect(classificarCobranca('Sem Parar Pedágio')).toBe('tag_pedagio')
    expect(classificarCobranca('Google One armazenamento')).toBe('clube_app_servico')
    expect(classificarCobranca('Aluguel apartamento')).toBe('recorrencia_comum')
    expect(classificarCobranca('Serviço Xyz', 'Assinaturas')).toBe('assinatura')
  })
})

describe('detectarAssinaturas', () => {
  it('detecta mensal sem cadastro, com última/próxima e custo em centavos', () => {
    const [a] = detectarAssinaturas(
      meses('Netflix', 39.9, ['2026-10-10', '2026-11-10', '2026-12-10']),
      { hoje: HOJE, contas },
    )
    expect(a.tipo).toBe('assinatura')
    expect(a.cadencia).toBe('mensal')
    expect(a.confianca).toBe('alta')
    expect(a.ultimaCobrancaISO).toBe('2026-12-10')
    expect(a.proximaCobrancaProvavelISO).toBe('2027-01-10')
    expect(a.custoMensalCentavos).toBe(3990)
    expect(a.custoAnualCentavos).toBe(3990 * 12)
    expect(a.custoMensal).toBe(39.9)
    expect(a.ativaProvavel).toBe(true)
    expect(a.contaNome).toBe('Cartão Nubank')
  })

  it('anual: custo mensal é o anual/12 e sinaliza renovação próxima', () => {
    const [a] = detectarAssinaturas(
      meses('Microsoft 365 anual', 359.88, ['2025-01-15', '2026-01-15']),
      { hoje: '2026-12-29', contas },
    )
    expect(a.cadencia).toBe('anual')
    expect(a.custoAnualCentavos).toBe(35988)
    expect(a.custoMensalCentavos).toBe(2999)
    expect(a.proximaCobrancaProvavelISO).toBe('2027-01-15')
    expect(a.sinais.some((s) => s.tipo === 'renovacao_anual_proxima')).toBe(true)
  })

  it('aumento com percentual e diferença em centavos', () => {
    const [a] = detectarAssinaturas(
      [
        ...meses('Spotify', 21.9, ['2026-10-05', '2026-11-05']),
        lanc({ descricao: 'Spotify', valor: 27.9, data: '2026-12-05' }),
      ],
      { hoje: HOJE, contas },
    )
    const sinal = a.sinais.find((s) => s.tipo === 'aumento')
    expect(sinal?.valorCentavos).toBe(600)
    expect(sinal?.percentual).toBe(27)
    expect(a.decisaoSugerida).toBe('revisar')
  })

  it('dormência com retorno e silêncio recente sem afirmar cancelamento', () => {
    const [retorno] = detectarAssinaturas(
      meses('Academia Smart Fit', 99.9, ['2026-06-10', '2026-07-10', '2026-11-10', '2026-12-10']),
      { hoje: HOJE, contas },
    )
    expect(retorno.tipo).toBe('academia')
    expect(retorno.sinais.some((s) => s.tipo === 'retorno_apos_dormencia')).toBe(true)

    const [silencio] = detectarAssinaturas(
      meses('Deezer', 19.9, ['2026-08-10', '2026-09-10', '2026-10-10']),
      { hoje: HOJE, contas },
    )
    expect(silencio.ativaProvavel).toBe(false)
    expect(silencio.sinais.some((s) => s.tipo === 'sem_cobranca_recente')).toBe(true)
    expect(silencio.esperadaEmISO).toBe('2026-11-10')
    expect(silencio.proximaCobrancaProvavelISO).toBe('2027-01-10')
  })

  it('duplicidade parecida em contas diferentes sinaliza as duas', () => {
    const lista = detectarAssinaturas(
      [
        ...meses('Netflix', 39.9, ['2026-11-10', '2026-12-10'], { contaId: 9 }),
        ...meses('Netflix.com', 39.9, ['2026-11-12', '2026-12-12'], { contaId: 2 }),
      ],
      { hoje: HOJE, contas },
    )
    expect(lista).toHaveLength(2)
    for (const a of lista) {
      expect(a.sinais.some((s) => s.tipo === 'duplicidade_parecida')).toBe(true)
    }
  })

  it('trial virando cobrança e trial único conhecido', () => {
    const [a] = detectarAssinaturas(
      [
        lanc({ descricao: 'Duolingo trial', valor: 0, data: '2026-11-01' }),
        lanc({ descricao: 'Duolingo', valor: 29.9, data: '2026-12-01' }),
        lanc({ descricao: 'Duolingo', valor: 29.9, data: '2026-12-29' }),
      ],
      { hoje: HOJE, contas },
    )
    expect(a.sinais.some((s) => s.tipo === 'trial_virou_cobranca')).toBe(true)

    const [unico] = detectarAssinaturas(
      [lanc({ descricao: 'Canva trial gratuito', valor: 0, data: '2026-12-20' })],
      { hoje: HOJE, contas },
    )
    expect(unico.confianca).toBe('baixa')
    expect(unico.sinais.some((s) => s.tipo === 'trial_pode_virar_cobranca')).toBe(true)
  })

  it('cobrança após cancelamento marcado por parâmetro e por tags', () => {
    const dados = meses('Globoplay', 24.9, ['2026-10-08', '2026-11-08', '2026-12-08'])
    const [semChave] = detectarAssinaturas(dados, { hoje: HOJE, contas })
    const [a] = detectarAssinaturas(dados, {
      hoje: HOJE, contas,
      decisoes: { [semChave.chave]: { decisao: 'cancelar', em: '2026-11-20' } },
    })
    expect(a.decisao?.decisao).toBe('cancelar')
    expect(a.sinais.some((s) => s.tipo === 'cobranca_apos_cancelamento')).toBe(true)

    const comTag = meses('Globoplay', 24.9, ['2026-10-08', '2026-11-08', '2026-12-08'])
    comTag[1] = { ...comTag[1], tags: tagsParaDecisao('cancelar', '2026-11-08') }
    const [b] = detectarAssinaturas(comTag, { hoje: HOJE, contas })
    expect(b.sinais.some((s) => s.tipo === 'cobranca_apos_cancelamento')).toBe(true)

    const [aguardando] = detectarAssinaturas(dados, {
      hoje: HOJE, contas,
      cancelamentos: [{ descricao: 'Globoplay', em: '2026-12-20' }],
    })
    expect(aguardando.sinais.some((s) => s.tipo === 'cancelamento_aguardando_verificacao')).toBe(true)
    expect(aguardando.sinais.some((s) => s.tipo === 'cobranca_apos_cancelamento')).toBe(false)
  })

  it('decisões continuar/revisar vêm por parâmetro; sugestão nunca é cancelar', () => {
    const dados = meses('Netflix', 39.9, ['2026-11-10', '2026-12-10'])
    const [base] = detectarAssinaturas(dados, { hoje: HOJE, contas })
    const [a] = detectarAssinaturas(dados, {
      hoje: HOJE, contas, decisoes: { [base.chave]: 'continuar' },
    })
    expect(a.decisao?.decisao).toBe('continuar')
    expect(a.decisaoSugerida).toBe('continuar')
    expect(decisaoDeTags(['#assinatura-revisar', 'assinatura-decisao-em:2026-12-01']))
      .toEqual({ decisao: 'revisar', em: '2026-12-01' })
  })

  it('não chama parcelada, fatura nem compra repetida irregular de assinatura', () => {
    const lista = detectarAssinaturas(
      [
        ...meses('Geladeira (1/10)', 300, ['2026-11-10', '2026-12-10']),
        lanc({ descricao: 'TV', valor: 200, data: '2026-12-10', numeroParcela: 3 }),
        ...meses('Pagamento fatura cartão', 1500, ['2026-11-05', '2026-12-05']),
        ...meses('Fatura do Cartão família', 3291, ['2026-11-05', '2026-12-05']),
        ...meses('Fatura Cartão mercado', 842, ['2026-11-28', '2026-12-28']),
        lanc({ descricao: 'Mercado Livre', valor: 80, data: '2026-12-01' }),
        lanc({ descricao: 'Mercado Livre', valor: 240, data: '2026-12-20' }),
        lanc({ descricao: 'Padaria', valor: 25, data: '2026-12-22' }),
      ],
      { hoje: HOJE, contas },
    )
    expect(lista).toEqual([])
  })

  it('recorrência comum exige 3+ valores parecidos (aluguel entra, mercado não)', () => {
    const lista = detectarAssinaturas(
      [
        ...meses('Aluguel apartamento', 1200, ['2026-10-05', '2026-11-05', '2026-12-05'], { contaId: 2 }),
        ...meses('Supermercado Xyz', 400, ['2026-10-06', '2026-11-06'], { contaId: 2 }),
        lanc({ descricao: 'Supermercado Xyz', valor: 900, data: '2026-12-06', contaId: 2 }),
      ],
      { hoje: HOJE, contas },
    )
    expect(lista).toHaveLength(1)
    expect(lista[0].tipo).toBe('recorrencia_comum')
    expect(lista[0].custoMensalCentavos).toBe(120000)
  })

  it('tag/pedágio com várias cobranças no mês soma o mês', () => {
    const lista = detectarAssinaturas(
      [
        lanc({ descricao: 'Sem Parar', valor: 30, data: '2026-11-03', contaId: 2 }),
        lanc({ descricao: 'Sem Parar', valor: 45.5, data: '2026-11-20', contaId: 2 }),
        lanc({ descricao: 'Sem Parar', valor: 32, data: '2026-12-04', contaId: 2 }),
        lanc({ descricao: 'Sem Parar', valor: 50, data: '2026-12-21', contaId: 2 }),
      ],
      { hoje: HOJE, contas },
    )
    expect(lista[0].tipo).toBe('tag_pedagio')
    expect(lista[0].cadencia).toBe('mensal')
    expect(lista[0].custoMensalCentavos).toBe(8200)
  })

  it('previsto futuro vira próxima cobrança conhecida', () => {
    const [a] = detectarAssinaturas(
      [
        ...meses('Netflix', 39.9, ['2026-11-10', '2026-12-10']),
        lanc({ descricao: 'Netflix', valor: 39.9, data: '2027-01-10', status: 'previsto' }),
      ],
      { hoje: HOJE, contas },
    )
    expect(a.proximaCobrancaProvavelISO).toBe('2027-01-10')
    expect(a.proximaPrevistaLancamentoId).toBeDefined()
  })

  it('excluirPrivados e moeda estrangeira ficam fora quando pedido', () => {
    const dados = [
      ...meses('Netflix', 39.9, ['2026-11-10', '2026-12-10'], { privadoDe: 'u1' }),
      ...meses('Spotify', 10, ['2026-11-10', '2026-12-10'], { contaId: 7 }),
    ]
    const contasComDolar: ContaFinanceira[] = [
      ...contas,
      { id: 7, nome: 'Conta USD', tipo: 'corrente', saldoInicial: 0, cor: '#222', moeda: 'USD' },
    ]
    expect(detectarAssinaturas(dados, { hoje: HOJE, contas: contasComDolar })).toHaveLength(1)
    expect(detectarAssinaturas(dados, { hoje: HOJE, contas: contasComDolar, excluirPrivados: true })).toHaveLength(0)
  })
})

describe('checklist e perguntas honestas', () => {
  it('checklist não inventa link e pergunta uso/bem por tipo', () => {
    const checklist = checklistCancelamento('Porto Seguro', 'seguro')
    expect(checklist.linkOficial).toBeNull()
    expect(checklist.passos.join(' ')).toMatch(/protocolo/)
    expect(checklist.passos.join(' ')).toMatch(/cobertura/)
    expect(perguntasDeUso('Porto Seguro', 'seguro').join(' ')).toMatch(/ainda tem o bem/)
    expect(perguntasDeUso('Smart Fit', 'academia').join(' ')).toMatch(/foi à academia/)
    expect(perguntasDeUso('Sem Parar', 'tag_pedagio').join(' ')).toMatch(/veículo/)
  })
})

describe('resumirAssinaturas e centavos', () => {
  it('soma só ativas, por tipo, sem repetir potencial de revisão', () => {
    const dados = [
      ...meses('Netflix', 40, ['2026-11-10', '2026-12-10']),
      ...meses('Smart Fit Academia', 100, ['2026-11-10', '2026-12-10'], { contaId: 2 }),
      ...meses('Deezer', 20, ['2026-08-10', '2026-09-10', '2026-10-10']),
    ]
    const lista = detectarAssinaturas(dados, { hoje: HOJE, contas })
    const netflix = lista.find((a) => a.nome === 'Netflix')!
    const comDecisao = detectarAssinaturas(dados, {
      hoje: HOJE, contas, decisoes: { [netflix.chave]: 'revisar' },
    })
    const resumo = resumirAssinaturas(comDecisao)
    expect(resumo.ativasProvaveis).toBe(2)
    expect(resumo.totalMensalCentavos).toBe(14000)
    expect(resumo.totalAnualCentavos).toBe(14000 * 12)
    expect(resumo.potencialRevisaoMensalCentavos).toBe(4000)
    expect(resumo.proximaCobranca?.dataISO).toBe('2027-01-10')
    expect(centavosDe(0.1 + 0.2)).toBe(30)
    expect(centavosDe(Number.NaN)).toBe(0)
  })
})
