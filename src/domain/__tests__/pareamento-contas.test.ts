import { describe, expect, it } from 'vitest'
import {
  TAG_PAREAMENTO_CONTAS,
  aprenderCaminhosPareamento,
  confirmarPareamento,
  desfazerPareamento,
  desfazerPareamentoPorTags,
  detectarPareamentosContas,
  efeitoPareamentoNoSaldo,
  ehMovimentoInternoOuEntrePessoas,
  ehPareamentoContasConfirmado,
  entraEmReceitaDespesaOuAcerto,
  filtrarParesVisiveisPara,
  infoPareamento,
  lancamentosParaReceitaDespesaEAcerto,
  parVisivelPara,
  paresConfirmadosDasTags,
  selecionarParesNaoConflitantes,
  tagCaminhoPareamento,
  totaisReceitaDespesaSemPareamento,
} from '../pareamentoContas'
import { repassesEntreTitulares, tagsClassificacaoEntrePessoas } from '../revisaoDados'
import { calcularDRE, saldoConta } from '../reports'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

const conta = (p: Partial<ContaFinanceira>): ContaFinanceira => ({
  id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 1000, cor: '#000', titular: 'Vitor Baruch', ...p,
})
const contas: ContaFinanceira[] = [
  conta({ id: 1, nome: 'Nubank Vitor' }),
  conta({ id: 2, nome: 'Inter Vitor' }),
  conta({ id: 3, nome: 'Conta da casa', titular: 'Casal', saldoInicial: 500 }),
  conta({ id: 4, nome: 'Nubank Nicole', titular: 'Nicole', saldoInicial: 800 }),
  conta({ id: 5, nome: 'Reserva privada', tipo: 'poupanca', privadoDe: 'login-vitor' }),
  conta({ id: 6, nome: 'Conta dólar', moeda: 'USD' }),
]
const lanc = (p: Partial<Lancamento>): Lancamento => ({
  id: 1, data: '2026-12-10', descricao: 'Transferência enviada pelo Pix|Vitor Baruch dos Santos',
  valor: 500, tipo: 'despesa', contaId: 1, status: 'realizado', categoriaId: 91, ...p,
})
const saidaPixProprio = (p: Partial<Lancamento> = {}): Lancamento => lanc(p)
const entradaPixProprio = (p: Partial<Lancamento> = {}): Lancamento =>
  lanc({
    id: 2, tipo: 'receita', contaId: 2, categoriaId: 90,
    descricao: 'Transferência recebida pelo Pix|Vitor Baruch dos Santos', ...p,
  })
const titulares = ['Vitor Baruch', 'Nicole']

describe('pareamento entre contas próprias — detecção', () => {
  it('par certo de Pix próprio: confiança alta, motivos explicáveis e seleção sem conflito', () => {
    const r = detectarPareamentosContas([saidaPixProprio(), entradaPixProprio()], contas, { titulares })
    expect(r.candidatos).toHaveLength(1)
    const par = r.candidatos[0]
    expect(par).toMatchObject({
      id: '1-2', valor: 500, valorCentavos: 50000, diferencaDias: 0,
      nivelConfianca: 'alta', ambiguo: false, contemPrivado: false,
      contraparteSaida: 'Vitor Baruch dos Santos',
      contraparteEntrada: 'Vitor Baruch dos Santos',
    })
    expect(par.confianca).toBeGreaterThanOrEqual(90)
    expect(par.confianca).toBeLessThan(100)
    const codigos = par.motivos.map((m) => m.codigo)
    expect(codigos).toContain('valor-e-contas')
    expect(codigos).toContain('contraparte-saída')
    expect(codigos).toContain('contraparte-entrada')
    expect(codigos).toContain('mesmo-titular')
    expect(codigos).toContain('auto-pix')
    expect(par.motivos.every((m) => m.texto.length > 10)).toBe(true)
    expect(r.selecionados.map((c) => c.id)).toEqual(['1-2'])
    expect(r.ambiguos).toHaveLength(0)
  })

  it('mesmo valor de/para terceiros não vira pareamento', () => {
    const terceiros = [
      lanc({ id: 1, descricao: 'Transferência enviada pelo Pix|Maria Silva' }),
      lanc({
        id: 2, tipo: 'receita', contaId: 2, categoriaId: 90,
        descricao: 'Transferência recebida pelo Pix|Joao Souza',
      }),
    ]
    expect(detectarPareamentosContas(terceiros, contas, { titulares }).candidatos).toHaveLength(0)

    // Um lado de terceiro e o outro genérico também não basta.
    const umTerceiro = [
      terceiros[0],
      lanc({ id: 2, tipo: 'receita', contaId: 2, categoriaId: 90, descricao: 'Transferência recebida' }),
    ]
    expect(detectarPareamentosContas(umTerceiro, contas, { titulares }).candidatos).toHaveLength(0)
  })

  it('ambiguidade: duas entradas plausíveis disputam a saída e nada é selecionado', () => {
    const r = detectarPareamentosContas(
      [
        saidaPixProprio({ valor: 300 }),
        entradaPixProprio({ id: 2, valor: 300 }),
        entradaPixProprio({ id: 3, valor: 300, contaId: 3 }),
      ],
      contas,
      { titulares },
    )
    expect(r.candidatos).toHaveLength(2)
    expect(r.candidatos.every((c) => c.ambiguo)).toBe(true)
    expect(r.ambiguos).toHaveLength(2)
    expect(r.selecionados).toHaveLength(0)
    expect(selecionarParesNaoConflitantes(r.candidatos)).toHaveLength(0)
    expect(r.candidatos[0].candidatosConcorrentes).toContain(r.candidatos[1].id)
  })

  it('vencedor claro sobre concorrente fraco é selecionado; o fraco fica marcado ambíguo', () => {
    const r = detectarPareamentosContas(
      [
        saidaPixProprio(),
        entradaPixProprio({ id: 2 }),
        lanc({ id: 3, tipo: 'receita', contaId: 3, categoriaId: 90, descricao: 'Transferência recebida' }),
      ],
      contas,
      { titulares },
    )
    expect(r.candidatos).toHaveLength(2)
    expect(r.selecionados.map((c) => c.id)).toEqual(['1-2'])
    expect(r.candidatos.find((c) => c.id === '1-3')?.ambiguo).toBe(true)
  })

  it('dois pares independentes são selecionados sem reusar lançamento', () => {
    const r = detectarPareamentosContas(
      [
        saidaPixProprio({ id: 1, valor: 500 }),
        entradaPixProprio({ id: 2, valor: 500 }),
        saidaPixProprio({ id: 3, valor: 250, data: '2026-12-11' }),
        entradaPixProprio({ id: 4, valor: 250, data: '2026-12-11' }),
      ],
      contas,
      { titulares },
    )
    expect(r.selecionados.map((c) => c.id).sort()).toEqual(['1-2', '3-4'])
    const usados = r.selecionados.flatMap((c) => [c.saida.id, c.entrada.id])
    expect(new Set(usados).size).toBe(usados.length)
  })

  it('janela temporal configurável, entrada antes por postagem e data inválida', () => {
    const quatroDias = [saidaPixProprio(), entradaPixProprio({ data: '2026-12-14' })]
    expect(detectarPareamentosContas(quatroDias, contas, { titulares }).candidatos).toHaveLength(0)
    const janelaMaior = detectarPareamentosContas(quatroDias, contas, {
      titulares, janelaDiasDepois: 5,
    })
    expect(janelaMaior.candidatos[0]?.diferencaDias).toBe(4)

    const umDiaAntes = [saidaPixProprio(), entradaPixProprio({ data: '2026-12-09' })]
    expect(detectarPareamentosContas(umDiaAntes, contas, { titulares }).candidatos[0]?.diferencaDias).toBe(-1)
    const doisDiasAntes = [saidaPixProprio(), entradaPixProprio({ data: '2026-12-08' })]
    expect(detectarPareamentosContas(doisDiasAntes, contas, { titulares }).candidatos).toHaveLength(0)
    expect(
      detectarPareamentosContas(doisDiasAntes, contas, { titulares, janelaDias: 2 }).candidatos,
    ).toHaveLength(1)

    const dataInvalida = [saidaPixProprio(), entradaPixProprio({ data: '2026-02-30' })]
    expect(
      detectarPareamentosContas(dataInvalida, contas, { titulares, janelaDias: 400 }).candidatos,
    ).toHaveLength(0)
  })

  it('centavos exatos: 100,10 casa com 100,1; 100,11 e fração de centavo não', () => {
    const iguais = [saidaPixProprio({ valor: 100.1 }), entradaPixProprio({ valor: 100.10 })]
    expect(detectarPareamentosContas(iguais, contas, { titulares }).candidatos[0]?.valorCentavos).toBe(10010)

    const umCentavo = [saidaPixProprio({ valor: 100.1 }), entradaPixProprio({ valor: 100.11 })]
    expect(detectarPareamentosContas(umCentavo, contas, { titulares }).candidatos).toHaveLength(0)

    const fracao = [saidaPixProprio({ valor: 100.105 }), entradaPixProprio({ valor: 100.105 })]
    expect(detectarPareamentosContas(fracao, contas, { titulares }).candidatos).toHaveLength(0)
  })

  it('mesma conta, moeda diferente, previsto e já classificado ficam fora', () => {
    const mesmaConta = [saidaPixProprio(), entradaPixProprio({ contaId: 1 })]
    expect(detectarPareamentosContas(mesmaConta, contas, { titulares }).candidatos).toHaveLength(0)

    const moedaDiferente = [saidaPixProprio(), entradaPixProprio({ contaId: 6 })]
    expect(detectarPareamentosContas(moedaDiferente, contas, { titulares }).candidatos).toHaveLength(0)

    const previstos = [
      saidaPixProprio({ status: 'previsto' }),
      entradaPixProprio({ status: 'previsto' }),
    ]
    expect(detectarPareamentosContas(previstos, contas, { titulares }).candidatos).toHaveLength(0)
    expect(
      detectarPareamentosContas(previstos, contas, { titulares, incluirPrevistos: true }).candidatos,
    ).toHaveLength(1)
    const misturado = [saidaPixProprio(), entradaPixProprio({ status: 'previsto' })]
    expect(
      detectarPareamentosContas(misturado, contas, { titulares, incluirPrevistos: true }).candidatos,
    ).toHaveLength(0)

    const acerto = saidaPixProprio()
    acerto.tags = tagsClassificacaoEntrePessoas(acerto, 'acerto', 'Nicole')
    expect(
      detectarPareamentosContas([acerto, entradaPixProprio()], contas, { titulares }).candidatos,
    ).toHaveLength(0)
  })

  it('conta privada é marcada para a UI filtrar por usuário', () => {
    const r = detectarPareamentosContas(
      [saidaPixProprio({ contaId: 5 }), entradaPixProprio()],
      contas,
      { titulares },
    )
    const par = r.candidatos[0]
    expect(par).toMatchObject({ contemPrivado: true, contemContaPrivada: true, privadoDe: ['login-vitor'] })
    expect(parVisivelPara(par, 'login-vitor')).toBe(true)
    expect(parVisivelPara(par, 'login-nicole')).toBe(false)
    expect(parVisivelPara(par, null)).toBe(false)
    expect(filtrarParesVisiveisPara(r.candidatos, 'login-nicole')).toHaveLength(0)
    expect(filtrarParesVisiveisPara(r.candidatos, 'login-vitor')).toHaveLength(1)
  })
})

describe('pareamento entre contas próprias — aprendizado de caminho', () => {
  const parGenerico = (saidaId: number, entradaId: number, data = '2026-12-10'): Lancamento[] => [
    lanc({ id: saidaId, contaId: 3, valor: 200, data, descricao: 'Transferência enviada' }),
    lanc({
      id: entradaId, contaId: 1, tipo: 'receita', categoriaId: 90, valor: 200, data,
      descricao: 'Transferência recebida',
    }),
  ]

  it('caminho aprendido por parâmetro sobe a confiança e habilita a seleção', () => {
    const semAprendizado = detectarPareamentosContas(parGenerico(1, 2), contas, { titulares })
    expect(semAprendizado.candidatos[0]?.confianca).toBe(65)
    expect(semAprendizado.selecionados).toHaveLength(0)

    const comAprendizado = detectarPareamentosContas(parGenerico(1, 2), contas, {
      titulares,
      caminhosAprendidos: [{ contaOrigemId: 3, contaDestinoId: 1, confirmacoes: 3 }],
    })
    const par = comAprendizado.candidatos[0]
    expect(par).toMatchObject({ caminhoAprendido: true, confirmacoesCaminho: 3 })
    expect(par.motivos.map((m) => m.codigo)).toContain('caminho-aprendido')
    expect(comAprendizado.selecionados.map((c) => c.id)).toEqual(['1-2'])
  })

  it('aprendizado mora nas tags: conta uma vez por par, não dobra com parâmetro e some ao desfazer', () => {
    const [saidaAntiga, entradaAntiga] = parGenerico(10, 11, '2026-11-10')
    const confirmacao = confirmarPareamento({ saida: saidaAntiga, entrada: entradaAntiga })
    expect(confirmacao.ok).toBe(true)
    if (!confirmacao.ok) return
    const confirmados = confirmacao.lancamentosAlterados
    expect(confirmados[0].tags).toContain(tagCaminhoPareamento(3, 1))
    expect(aprenderCaminhosPareamento(confirmados)).toEqual([
      { contaOrigemId: 3, contaDestinoId: 1, confirmacoes: 1, parIds: ['10-11'] },
    ])

    // Novo par genérico no mesmo caminho aprende das tags presentes na lista.
    const lista = [...confirmados, ...parGenerico(20, 21)]
    const r = detectarPareamentosContas(lista, contas, {
      titulares,
      // Passar também por parâmetro não pode contar o mesmo aprendizado 2x.
      caminhosAprendidos: aprenderCaminhosPareamento(confirmados),
    })
    expect(r.candidatos).toHaveLength(1)
    expect(r.candidatos[0]).toMatchObject({ id: '20-21', confirmacoesCaminho: 1 })

    const desfazer = desfazerPareamento(confirmacao)
    expect(desfazer.ok).toBe(true)
    const semTags = desfazer.alteracoes.map((a) => a.depois)
    expect(aprenderCaminhosPareamento(semTags)).toEqual([])
  })
})

describe('pareamento entre contas próprias — confirmação e desfazer', () => {
  it('modo tags preserva originais, sai de receita/despesa/acerto e não muda saldo', () => {
    // Vitor → Nicole: sem pareamento, o Pix contaria como repasse do acerto.
    const saida = lanc({
      id: 1, contaId: 1, valor: 400,
      descricao: 'Transferência enviada pelo Pix|Nicole',
      tags: ['mercado'],
    })
    const entrada = lanc({
      id: 2, contaId: 4, tipo: 'receita', categoriaId: 90, valor: 400,
      descricao: 'Transferência recebida pelo Pix|Vitor Baruch',
    })
    const outras = [
      lanc({ id: 3, contaId: 1, valor: 100, descricao: 'Mercado', categoriaId: 91 }),
      lanc({ id: 4, contaId: 1, tipo: 'receita', valor: 1000, descricao: 'Salário', categoriaId: 90 }),
    ]
    const antes = [saida, entrada, ...outras]
    expect(repassesEntreTitulares(antes, titulares, '2026-12').some((r) => r.liquidoContribuido !== 0)).toBe(true)

    const confirmacao = confirmarPareamento({ saida, entrada })
    expect(confirmacao.ok).toBe(true)
    if (!confirmacao.ok) return
    expect(confirmacao).toMatchObject({
      modo: 'tags', parId: '1-2', excluirIds: [], lancamentoTransferencia: null,
      requerAplicacaoAtomica: false,
    })
    // Originais intactos: a confirmação é um plano, não grava nada.
    expect(saida.tags).toEqual(['mercado'])
    expect(entrada.tags).toBeUndefined()

    const depois = [...confirmacao.lancamentosAlterados, ...outras]
    expect(confirmacao.lancamentosAlterados[0].tags).toContain('mercado')
    expect(confirmacao.lancamentosAlterados[0].tags).toContain(TAG_PAREAMENTO_CONTAS)
    expect(confirmacao.lancamentosAlterados.every(ehPareamentoContasConfirmado)).toBe(true)
    expect(confirmacao.lancamentosAlterados.every((l) => !entraEmReceitaDespesaOuAcerto(l))).toBe(true)
    expect(confirmacao.lancamentosAlterados.every(ehMovimentoInternoOuEntrePessoas)).toBe(true)
    expect(infoPareamento(confirmacao.lancamentosAlterados[0])).toMatchObject({
      parId: '1-2', papel: 'saida', contaOrigemId: 1, contaDestinoId: 4, contraparteId: 2,
    })
    expect(paresConfirmadosDasTags(depois)[0]).toMatchObject({ parId: '1-2', completo: true })

    // Fora das somas e do acerto (via filtro do módulo), saldo idêntico.
    expect(totaisReceitaDespesaSemPareamento(depois, { mes: '2026-12' })).toEqual({
      receitas: 1000, despesas: 100, resultado: 900, excluidosPareamento: 2,
    })
    const paraAcerto = lancamentosParaReceitaDespesaEAcerto(depois)
    expect(repassesEntreTitulares(paraAcerto, titulares, '2026-12').every((r) => r.liquidoContribuido === 0)).toBe(true)
    for (const c of contas) {
      expect(saldoConta(c, depois)).toBe(saldoConta(c, antes))
    }
    expect(efeitoPareamentoNoSaldo({ saida, entrada })).toMatchObject({
      efeitoOrigemCentavos: -40000, efeitoDestinoCentavos: 40000, efeitoTotalCentavos: 0,
    })
    // Já confirmado não é detectado de novo; confirmar de novo é idempotente.
    expect(detectarPareamentosContas(depois, contas, { titulares }).candidatos).toHaveLength(0)
    const deNovo = confirmarPareamento({
      saida: confirmacao.lancamentosAlterados[0],
      entrada: confirmacao.lancamentosAlterados[1],
    })
    expect(deNovo.ok && deNovo.jaEstavaConfirmado).toBe(true)
  })

  it('modo transferência substitui os dois originais sem duplicar saldo e fora do DRE', () => {
    const saida = saidaPixProprio({ tags: ['reserva'] })
    const entrada = entradaPixProprio()
    const outras = [
      lanc({ id: 3, contaId: 1, valor: 100, descricao: 'Mercado' }),
      lanc({ id: 4, contaId: 2, tipo: 'receita', valor: 1000, descricao: 'Salário', categoriaId: 90 }),
    ]
    const antes = [saida, entrada, ...outras]
    const confirmacao = confirmarPareamento(
      { saida, entrada, contaOrigem: contas[0], contaDestino: contas[1] },
      { modo: 'transferencia' },
    )
    expect(confirmacao.ok).toBe(true)
    if (!confirmacao.ok) return
    expect(confirmacao).toMatchObject({
      modo: 'transferencia', excluirIds: [1, 2], requerAplicacaoAtomica: true,
    })
    const transferencia = confirmacao.lancamentoTransferencia!
    expect(transferencia).toMatchObject({
      tipo: 'transferencia', contaId: 1, contaDestinoId: 2, valor: 500, status: 'realizado',
    })
    expect(transferencia.categoriaId).toBeUndefined()
    expect(transferencia.tags).toContain('reserva')
    expect(transferencia.observacao).toContain('Transferência enviada pelo Pix')
    expect(ehPareamentoContasConfirmado(transferencia)).toBe(true)

    const depois = [...outras, { ...transferencia, id: 99 }]
    for (const c of contas) {
      expect(saldoConta(c, depois)).toBe(saldoConta(c, antes))
    }
    const categorias: Categoria[] = [
      { id: 90, nome: 'Outras Receitas', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 1 },
      { id: 91, nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 2 },
    ]
    const dre = calcularDRE(depois, categorias, '2026-12')
    expect(dre.totalReceitas).toBe(1000)
    expect(dre.totalDespesas).toBe(100)

    // Desfazer com o id gravado restaura os originais e exclui a transferência.
    const desfazer = desfazerPareamento(confirmacao, { transferenciaAplicadaId: 99 })
    expect(desfazer).toMatchObject({ ok: true, completo: true, excluirIds: [99] })
    expect(desfazer.restaurar).toEqual([saida, entrada])
    // Sem saber o id, o plano avisa que está incompleto (não duplica saldo).
    const semId = desfazerPareamento(confirmacao)
    expect(semId).toMatchObject({ ok: true, completo: false, excluirIds: [] })
    // Só pelas tags não dá para reconstruir os originais: recusa explicando.
    const porTags = desfazerPareamentoPorTags(depois, '1-2')
    expect(porTags.ok).toBe(false)
    expect(porTags.motivo).toContain('snapshots')
  })

  it('desfazer no modo tags remove só as tags do pareamento e preserva edições posteriores', () => {
    const saida = saidaPixProprio({ tags: ['reserva'] })
    const entrada = entradaPixProprio()
    const confirmacao = confirmarPareamento({ saida, entrada })
    expect(confirmacao.ok).toBe(true)
    if (!confirmacao.ok) return
    const atuais = confirmacao.lancamentosAlterados.map((l) => ({
      ...l,
      tags: [...(l.tags ?? []), 'editado-depois'],
    }))
    const desfazer = desfazerPareamento(confirmacao, { lancamentosAtuais: atuais })
    expect(desfazer).toMatchObject({ ok: true, completo: true, excluirIds: [], restaurar: [] })
    expect(desfazer.alteracoes[0].depois.tags).toEqual(['reserva', 'editado-depois'])
    expect(desfazer.alteracoes[1].depois.tags).toEqual(['editado-depois'])
    expect(desfazer.alteracoes.every((a) => !ehPareamentoContasConfirmado(a.depois))).toBe(true)

    const porTags = desfazerPareamentoPorTags(confirmacao.lancamentosAlterados, '1-2')
    expect(porTags).toMatchObject({ ok: true, completo: true })
    expect(porTags.alteracoes[0].depois.tags).toEqual(['reserva'])
  })

  it('confirmação inválida não devolve alteração nem exclusão', () => {
    const valoresDiferentes = confirmarPareamento({
      saida: saidaPixProprio({ valor: 500 }),
      entrada: entradaPixProprio({ valor: 499.99 }),
    })
    expect(valoresDiferentes).toMatchObject({
      ok: false, alteracoes: [], excluirIds: [], lancamentoTransferencia: null,
    })

    const acerto = saidaPixProprio()
    acerto.tags = tagsClassificacaoEntrePessoas(acerto, 'acerto', 'Nicole')
    const comAcerto = confirmarPareamento({ saida: acerto, entrada: entradaPixProprio() })
    expect(comAcerto.ok).toBe(false)
    if (!comAcerto.ok) expect(comAcerto.motivo).toContain('acerto')

    const mesmaConta = confirmarPareamento({
      saida: saidaPixProprio(),
      entrada: entradaPixProprio({ contaId: 1 }),
    })
    expect(mesmaConta.ok).toBe(false)

    const moedaDiferente = confirmarPareamento(
      { saida: saidaPixProprio(), entrada: entradaPixProprio({ contaId: 6 }) },
      { contas },
    )
    expect(moedaDiferente.ok).toBe(false)
    if (!moedaDiferente.ok) expect(moedaDiferente.motivo).toContain('moeda')
  })
})
