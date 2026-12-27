import { describe, expect, it } from 'vitest'
import {
  agruparCategoriasSemLimite,
  detectarContasDuplicadas,
  detectarLancamentosProvaveisDuplicados,
  detectarPixEntrePessoas,
  ehMovimentoEntrePessoas,
  pessoaDoPix,
  revisarDados,
  saldosComPessoas,
  sugerirNaturezaPix,
  tagsClassificacaoEntrePessoas,
} from '../revisaoDados'
import { calcularDRE } from '../reports'
import { calcularLivrePorDia } from '../livrePorDia'
import type { Categoria, ContaFinanceira, Lancamento } from '../types'

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  id: 1, data: '2026-12-10', descricao: 'x', valor: 100, tipo: 'despesa',
  contaId: 1, status: 'realizado', ...p,
})
const cat = (p: Partial<Categoria>): Categoria => ({
  id: 1, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#000', ordem: 1, ...p,
})
const conta = (p: Partial<ContaFinanceira>): ContaFinanceira => ({
  id: 1, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#000', ...p,
})

describe('auditoria Gemini 2ª rodada — duplicidades', () => {
  it('Alimentação duplicada agrupa no sem_limite e é detectada', () => {
    const categorias = [cat({ id: 10 }), cat({ id: 31, nome: ' alimentação ' })]
    const lancamentos = [
      lanc({ id: 1, categoriaId: 10, valor: 200.28 }),
      lanc({ id: 2, categoriaId: 31, valor: 153.95 }),
    ]
    const semLimite = agruparCategoriasSemLimite(categorias, [], lancamentos, '2026-12')
    expect(semLimite).toHaveLength(1)
    expect(semLimite[0]).toMatchObject({ categoria: 'Alimentação', duplicada: true, projetado: 354.23 })
    expect(semLimite[0].categoriaIds).toEqual([10, 31])
    expect(revisarDados([], categorias, lancamentos).categoriasDuplicadas).toHaveLength(1)
  })

  it('contas de seed duplicadas (Carteira 1/27, Conta Corrente 2/28) são detectadas; arquivada fora', () => {
    const contas = [
      conta({ id: 1 }), conta({ id: 27 }),
      conta({ id: 2, nome: 'Conta Corrente', tipo: 'corrente' }),
      conta({ id: 28, nome: 'Conta Corrente', tipo: 'corrente' }),
      conta({ id: 29, nome: 'Nubank', tipo: 'corrente' }),
      conta({ id: 30, arquivada: true }),
    ]
    const grupos = detectarContasDuplicadas(contas)
    expect(grupos.map((g) => g.nome).sort()).toEqual(['Carteira', 'Conta Corrente'])
  })

  it('aluguel triplicado vira um grupo provável, sem apagar nada', () => {
    const lancamentos = [
      lanc({ id: 353, data: '2026-12-10', descricao: 'Pix para Alberta Cecília', valor: 600, categoriaId: 5 }),
      lanc({ id: 409, data: '2026-12-26', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 418, data: '2026-12-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
    ]
    const grupos = detectarLancamentosProvaveisDuplicados(lancamentos)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].lancamentos.map((l) => l.id)).toEqual([353, 418, 409])
    expect(grupos[0].temPrevistoERealizado).toBe(true)
  })

  it('recorrência mensal legítima em meses diferentes não é duplicidade', () => {
    const lancamentos = [
      lanc({ id: 1, data: '2026-11-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 2, data: '2026-12-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
    ]
    expect(detectarLancamentosProvaveisDuplicados(lancamentos)).toHaveLength(0)
  })

  it('livre negativo expõe déficit e livre seguro travado em 0', () => {
    const contas = [conta({ id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0 })]
    const lancamentos = [
      lanc({ id: 1, data: '2027-01-08', descricao: 'Salário', valor: 772.52, tipo: 'receita', status: 'previsto' }),
      lanc({ id: 2, data: '2026-12-20', descricao: 'Contas', valor: 2946.43, status: 'previsto' }),
    ]
    const r = calcularLivrePorDia(contas, lancamentos, new Date(2026, 11, 27))
    expect(r.livre).toBe(-2173.91)
    expect(r.livrePorDia).toBeLessThan(0)
    expect(r.livrePorDiaSeguro).toBe(0)
    expect(r.deficitAteReceita).toBe(2173.91)
  })
})

describe('Pix entre pessoas da família', () => {
  const pixNicole = [
    lanc({ id: 1, data: '2026-12-03', descricao: 'Pix recebido de Nicole', valor: 1610, tipo: 'receita', categoriaId: 90 }),
    lanc({ id: 2, data: '2026-12-05', descricao: 'Pix enviado para Nicole', valor: 832, categoriaId: 91 }),
  ]
  const pixMae = [
    lanc({ id: 3, data: '2026-12-02', descricao: 'Pix recebido de Celia Maria Sirino', valor: 510, tipo: 'receita', categoriaId: 90 }),
    lanc({ id: 4, data: '2026-12-20', descricao: 'Pix enviado para Celia Maria Sirino', valor: 250, categoriaId: 91 }),
  ]

  it('detecta vai-e-vem e sugere acerto para titular, empréstimo para fora', () => {
    const achados = detectarPixEntrePessoas([...pixNicole, ...pixMae])
    expect(achados).toHaveLength(2)
    const nicole = achados.find((a) => a.pessoa === 'Nicole')!
    expect(nicole).toMatchObject({ recebido: 1610, enviado: 832, liquido: 778 })
    expect(sugerirNaturezaPix(nicole, ['Vitor Baruch', 'Nicole']).natureza).toBe('acerto')
    const mae = achados.find((a) => a.pessoa.startsWith('Celia'))!
    expect(sugerirNaturezaPix(mae, ['Vitor Baruch', 'Nicole']).natureza).toBe('emprestimo')
    expect(pessoaDoPix('Compra no mercado')).toBeNull()
  })

  it('acerto classificado sai do DRE; empréstimo vira dívida e devolução abate', () => {
    const categorias = [
      cat({ id: 90, nome: 'Outras Receitas', tipo: 'receita' }),
      cat({ id: 91, nome: 'Outras Despesas' }),
    ]
    const classificados = [
      { ...pixNicole[0], tags: tagsClassificacaoEntrePessoas(pixNicole[0], 'acerto', 'Nicole') },
      { ...pixNicole[1], tags: tagsClassificacaoEntrePessoas(pixNicole[1], 'acerto', 'Nicole') },
      { ...pixMae[0], tags: tagsClassificacaoEntrePessoas(pixMae[0], 'emprestimo', 'Celia Maria Sirino') },
      { ...pixMae[1], tags: tagsClassificacaoEntrePessoas(pixMae[1], 'devolucao', 'Celia Maria Sirino') },
    ]
    expect(classificados.every(ehMovimentoEntrePessoas)).toBe(true)
    const dre = calcularDRE(classificados, categorias, '2026-12')
    expect(dre.totalReceitas).toBe(0)
    expect(dre.totalDespesas).toBe(0)

    const saldos = saldosComPessoas(classificados)
    const mae = saldos.find((s) => s.pessoa.startsWith('Celia'))!
    expect(mae.deveParaPessoa).toBe(260)
    expect(mae.saldoEmprestimo).toBe(-260)
    expect(mae.texto).toContain('deve para')
    const nicole = saldos.find((s) => s.pessoa === 'Nicole')!
    expect(nicole).toMatchObject({ acertoRecebido: 1610, acertoEnviado: 832, saldoEmprestimo: 0 })
  })
})

describe('auditoria Gemini 3ª rodada — Pix Nubank e falsos positivos', () => {
  it('parser lê formato pipe sem palavra Pix, capitalização e acento', () => {
    expect(pessoaDoPix('Transferência Recebida|Nicole Alexia Bassi Lucas')).toBe('Nicole Alexia Bassi Lucas')
    expect(pessoaDoPix('Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas')).toBe('Nicole Alexia Bassi Lucas')
    expect(pessoaDoPix('Transferência enviada|Aline Marcela Sirino Rocha Pereira')).toBe('Aline Marcela Sirino Rocha Pereira')
    expect(pessoaDoPix('Transferência Recebida|CELIA MARIA SIRINO')).toBe('Celia Maria Sirino')
    expect(pessoaDoPix('Transferência enviada pelo Pix|Célia Maria Sirino')).toBe('Célia Maria Sirino') // acento preservado; agrupamento normaliza
  })

  it('contraparte jurídica e compra não viram pessoa', () => {
    expect(pessoaDoPix('Transferência enviada pelo Pix|EMPRESA EXEMPLO TECNOLOGIA LTDA')).toBeNull()
    expect(pessoaDoPix('Transferência Recebida|PAGAMENTOS S/A')).toBeNull()
    expect(pessoaDoPix('Compra no débito|NEO BRASIL ALIMENTOS')).toBeNull()
  })

  it('vai-e-vem real do extrato é detectado com somas por pessoa', () => {
    const lancamentos = [
      lanc({ id: 1, tipo: 'receita', valor: 1610, descricao: 'Transferência Recebida|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 2, valor: 832, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 3, tipo: 'receita', valor: 510, descricao: 'Transferência Recebida|CELIA MARIA SIRINO' }),
      lanc({ id: 4, valor: 250, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino' }),
      lanc({ id: 5, tipo: 'receita', valor: 50, descricao: 'Transferência Recebida|Aline Marcela Sirino Rocha Pereira' }),
      lanc({ id: 6, valor: 30, descricao: 'Transferência enviada|Aline Marcela Sirino Rocha Pereira' }),
    ]
    const achados = detectarPixEntrePessoas(lancamentos)
    expect(achados).toHaveLength(3)
    expect(achados.find((a) => a.pessoa.startsWith('Nicole'))).toMatchObject({ recebido: 1610, enviado: 832, liquido: 778 })
    expect(achados.find((a) => a.pessoa.startsWith('Celia'))).toMatchObject({ recebido: 510, enviado: 250 })
    expect(sugerirNaturezaPix(achados[0], ['Vitor Baruch', 'Nicole']).natureza).toBe('acerto')
  })

  it('recorrência em meses diferentes não encadeia duplicidade', () => {
    const fixas = [11, 12].flatMap((mes) => [
      lanc({ id: mes * 10 + 1, data: `2026-${mes}-10`, descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: mes * 10 + 2, data: `2026-${mes}-28`, descricao: 'Carro', valor: 500, categoriaId: 6, recorrenteId: 25, status: 'previsto' }),
    ])
    const futuros = [
      lanc({ id: 410, data: '2027-01-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
      lanc({ id: 411, data: '2027-02-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
      lanc({ id: 412, data: '2027-01-28', descricao: 'Carro', valor: 500, categoriaId: 6, recorrenteId: 25, status: 'previsto' }),
      lanc({ id: 413, data: '2027-02-28', descricao: 'Carro', valor: 500, categoriaId: 6, recorrenteId: 25, status: 'previsto' }),
    ]
    expect(detectarLancamentosProvaveisDuplicados([...fixas, ...futuros])).toHaveLength(0)
  })

  it('prefixo bancário não junta pessoas diferentes; mesmo dia igual continua achando', () => {
    const pessoasDiferentes = [
      lanc({ id: 1, data: '2026-12-11', valor: 100, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino' }),
      lanc({ id: 2, data: '2026-12-11', valor: 100, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 3, data: '2026-12-11', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Aline Marcela Sirino Rocha Pereira' }),
      lanc({ id: 4, data: '2026-12-11', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino' }),
    ]
    expect(detectarLancamentosProvaveisDuplicados(pessoasDiferentes)).toHaveLength(0)

    const mesmoDia = [
      lanc({ id: 358, data: '2026-12-11', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 360, data: '2026-12-11', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
    ]
    const grupos = detectarLancamentosProvaveisDuplicados(mesmoDia)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].lancamentos.map((l) => l.id)).toEqual([358, 360])
  })

  it('compra repetida na mesma loja em semanas diferentes não é duplicidade', () => {
    const compras = [
      lanc({ id: 1, data: '2026-10-07', valor: 120, categoriaId: 10, descricao: "Compra no débito|NEO BRASIL ALIMENTOS" }),
      lanc({ id: 2, data: '2026-10-21', valor: 120, categoriaId: 10, descricao: "Compra no débito|NEO BRASIL ALIMENTOS" }),
      lanc({ id: 3, data: '2026-12-15', valor: 45, categoriaId: 10, descricao: "Compra no débito|MILLONE'S PIZZA" }),
      lanc({ id: 4, data: '2026-12-18', valor: 45, categoriaId: 10, descricao: "Compra no débito|MILLONE'S PIZZA" }),
      lanc({ id: 5, data: '2026-12-02', valor: 200, categoriaId: 7, descricao: 'Compra no débito|REDE SETE ESTRELAS' }),
      lanc({ id: 6, data: '2026-12-05', valor: 200, categoriaId: 7, descricao: 'Compra no débito|REDE SETE ESTRELAS' }),
    ]
    expect(detectarLancamentosProvaveisDuplicados(compras)).toHaveLength(0)
  })

  it('aluguel triplicado de dezembro continua um grupo só, sem meses vizinhos', () => {
    const lancamentos = [
      lanc({ id: 292, data: '2026-11-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 353, data: '2026-12-10', descricao: 'Transferência enviada pelo Pix|Alberta Cecília', valor: 600, categoriaId: 5 }),
      lanc({ id: 409, data: '2026-12-26', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24 }),
      lanc({ id: 418, data: '2026-12-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
      lanc({ id: 410, data: '2027-01-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
      lanc({ id: 411, data: '2027-02-10', descricao: 'Aluguel', valor: 600, categoriaId: 5, recorrenteId: 24, status: 'previsto' }),
    ]
    const grupos = detectarLancamentosProvaveisDuplicados(lancamentos)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].lancamentos.map((l) => l.id)).toEqual([353, 418, 409])
  })

  it('conta principal prefere Nubank em uso à Carteira e à conta de seed', async () => {
    const { escolherContaPrincipal } = await import('../revisaoDados')
    const contas = [
      conta({ id: 1, nome: 'Carteira', tipo: 'carteira' }),
      conta({ id: 2, nome: 'Conta Corrente', tipo: 'corrente' }),
      conta({ id: 12, nome: 'Nubank', tipo: 'corrente', titular: 'Vitor Baruch' }),
    ]
    const uso = Array.from({ length: 20 }, (_, i) => lanc({ id: 100 + i, contaId: 12 }))
    expect(escolherContaPrincipal(contas, uso, 'Vitor Baruch')?.nome).toBe('Nubank')
    expect(escolherContaPrincipal([contas[0]], [])?.nome).toBe('Carteira')
  })
})

describe('auditoria Gemini 4ª rodada', () => {
  it('realizado em dias diferentes não é duplicidade nem encadeia (Millone/OXXO/Pix 01-03/10)', () => {
    const lancamentos = [
      lanc({ id: 1, data: '2026-12-15', valor: 45, categoriaId: 10, descricao: "Compra no débito|MILLONE'S PIZZA" }),
      lanc({ id: 2, data: '2026-12-16', valor: 45, categoriaId: 10, descricao: "Compra no débito|MILLONE'S PIZZA" }),
      lanc({ id: 3, data: '2026-09-30', valor: 30, categoriaId: 10, descricao: 'Compra no débito|OXXO' }),
      lanc({ id: 4, data: '2026-10-01', valor: 30, categoriaId: 10, descricao: 'Compra no débito|OXXO' }),
      lanc({ id: 5, data: '2026-10-01', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 6, data: '2026-10-02', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 7, data: '2026-10-03', valor: 50, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
    ]
    expect(detectarLancamentosProvaveisDuplicados(lancamentos)).toHaveLength(0)
  })

  it('auto-Pix para si mesmo é detectado como transferência provável', async () => {
    const { detectarAutoTransferencias } = await import('../revisaoDados')
    const lancamentos = [
      lanc({ id: 228, data: '2026-10-10', valor: 244.86, categoriaId: 91, titular: 'Vitor Baruch', descricao: 'Transferência enviada pelo Pix|Vitor Baruch dos Santos' }),
      lanc({ id: 304, data: '2026-11-10', valor: 160.45, categoriaId: 91, titular: 'Vitor Baruch', descricao: 'Transferência enviada pelo Pix|Vitor Baruch dos Santos' }),
      lanc({ id: 305, data: '2026-11-11', valor: 50, categoriaId: 91, titular: 'Vitor Baruch', descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
    ]
    const autos = detectarAutoTransferencias(lancamentos, ['Vitor Baruch', 'Nicole'])
    expect(autos.map((a) => a.lancamentoId)).toEqual([228, 304])
  })

  it('repasse entre titulares abate: Nicole mandou 1610, recebeu 832 de volta', async () => {
    const { repassesEntreTitulares, titularDoPix } = await import('../revisaoDados')
    const lancamentos = [
      lanc({ id: 1, data: '2026-12-05', valor: 1610, tipo: 'receita', categoriaId: 91, titular: 'Vitor Baruch', descricao: 'Transferência Recebida|Nicole Alexia Bassi Lucas' }),
      lanc({ id: 2, data: '2026-12-06', valor: 832, categoriaId: 91, titular: 'Vitor Baruch', descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }),
    ]
    expect(titularDoPix(lancamentos[1], ['Vitor Baruch', 'Nicole'])).toBe('Nicole')
    const repasses = repassesEntreTitulares(lancamentos, ['Vitor Baruch', 'Nicole'], '2026-12')
    // Perspectiva simétrica (5ª rodada): os dois lados espelhados, sem
    // Vitor zerado e sem leitura invertida de enviado/recebido.
    expect(repasses.find((r) => r.titular === 'Nicole')).toMatchObject({
      enviadoPeloTitular: 1610, recebidoPeloTitular: 832,
      enviadoParaOTitular: 832, recebidoDoTitular: 1610, liquidoContribuido: 778,
    })
    expect(repasses.find((r) => r.titular === 'Vitor Baruch')).toMatchObject({
      enviadoPeloTitular: 832, recebidoPeloTitular: 1610,
      enviadoParaOTitular: 1610, recebidoDoTitular: 832, liquidoContribuido: -778,
    })
    expect(repasses.reduce((a, r) => a + r.liquidoContribuido, 0)).toBe(0)
  })

  it('transferência com categoria herdada não entra em relatório por categoria', async () => {
    const { gastosPorCategoria } = await import('../reports')
    const { fecharMes } = await import('../fechamento')
    const categorias = [cat({ id: 91, nome: 'Outras Despesas' })]
    const lancamentos = [
      lanc({ id: 228, data: '2026-12-10', valor: 244.86, categoriaId: 91, tipo: 'transferencia', contaDestinoId: 2, descricao: 'Transferência enviada pelo Pix|Vitor Baruch dos Santos' }),
      lanc({ id: 229, data: '2026-12-11', valor: 100, categoriaId: 91, descricao: 'Gasto de verdade' }),
    ]
    expect(gastosPorCategoria(lancamentos, categorias, '2026-12')).toEqual([
      { categoriaId: 91, nome: 'Outras Despesas', cor: '#000', total: 100 },
    ])
    const dre = calcularDRE(lancamentos, categorias, '2026-12')
    expect(dre.totalDespesas).toBe(100)
    expect(fecharMes(lancamentos, categorias, '2026-12').maiorCategoria).toEqual({ nome: 'Outras Despesas', total: 100 })
  })

  it('estorno pareado no mesmo dia é detectado; valores diferentes não', async () => {
    const { detectarEstornosPareados } = await import('../revisaoDados')
    const lancamentos = [
      lanc({ id: 317, data: '2026-11-28', valor: 19.99, tipo: 'receita', categoriaId: 91, descricao: 'Crédito em conta' }),
      lanc({ id: 318, data: '2026-11-28', valor: 19.99, categoriaId: 91, descricao: 'Compra no débito|GOOGLE BRASIL PAGAMENTOS' }),
      lanc({ id: 319, data: '2026-11-28', valor: 25, tipo: 'receita', categoriaId: 91, descricao: 'Crédito em conta' }),
    ]
    const estornos = detectarEstornosPareados(lancamentos)
    expect(estornos).toHaveLength(1)
    expect(estornos[0]).toMatchObject({ creditoId: 317, despesaId: 318, valor: 19.99 })
  })

  it('empréstimo familiar classificado entra em dívidas sem dupla contagem', async () => {
    const { listarDividas } = await import('../planejadorDividas')
    const { saldoConta } = await import('../reports')
    const lancamentos = [
      lanc({ id: 1, data: '2026-12-01', valor: 510, tipo: 'receita', categoriaId: 91, descricao: 'Transferência Recebida|Celia Maria Sirino', tags: ['emprestimo-familiar', 'pessoa:celia-maria-sirino'] }),
      lanc({ id: 2, data: '2026-12-10', valor: 250, categoriaId: 91, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino', tags: ['devolucao-emprestimo', 'pessoa:celia-maria-sirino'] }),
      // devolução prevista vencida não pode virar dívida vencida de novo
      lanc({ id: 3, data: '2026-12-20', valor: 260, categoriaId: 91, status: 'previsto', descricao: 'Devolução Celia', tags: ['devolucao-emprestimo', 'pessoa:celia-maria-sirino'] }),
    ]
    const dividas = listarDividas([conta({ id: 1, tipo: 'corrente' })], lancamentos, [], [], (c, ls) => saldoConta(c, ls), [], [], new Date(2026, 11, 27))
    const familiar = dividas.filter((d) => d.nome.includes('Empréstimo familiar'))
    expect(familiar).toHaveLength(1)
    expect(familiar[0].saldoDevedor).toBe(260)
    expect(dividas.some((d) => d.chave === 'vencida-3')).toBe(false)
  })
})

describe('auditoria Gemini pós-limpeza — ja_marcados e total_achados', () => {
  const classificar = (l: Lancamento, natureza: 'acerto' | 'emprestimo' | 'devolucao', pessoa: string) => ({
    ...l,
    tags: tagsClassificacaoEntrePessoas(l, natureza, pessoa),
  })

  it('acerto, empréstimo e devolução contam como marcados; resolvido não infla achados', () => {
    const lancamentos = [
      // Nicole: acerto, incluindo os dois Pix de R$ 50 no mesmo dia (duplicidade à parte)
      classificar(lanc({ id: 1, data: '2026-12-03', valor: 1610, tipo: 'receita', descricao: 'Transferência Recebida|Nicole Alexia Bassi Lucas' }), 'acerto', 'Nicole Alexia Bassi Lucas'),
      classificar(lanc({ id: 358, data: '2026-12-11', valor: 50, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }), 'acerto', 'Nicole Alexia Bassi Lucas'),
      classificar(lanc({ id: 360, data: '2026-12-11', valor: 50, descricao: 'Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas' }), 'acerto', 'Nicole Alexia Bassi Lucas'),
      // Celia e Aline: empréstimo na entrada, devolução na saída
      classificar(lanc({ id: 3, data: '2026-12-02', valor: 510, tipo: 'receita', descricao: 'Transferência Recebida|Celia Maria Sirino' }), 'emprestimo', 'Celia Maria Sirino'),
      classificar(lanc({ id: 4, data: '2026-12-20', valor: 250, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino' }), 'devolucao', 'Celia Maria Sirino'),
      classificar(lanc({ id: 5, data: '2026-12-02', valor: 50, tipo: 'receita', descricao: 'Transferência Recebida|Aline Marcela Sirino Rocha Pereira' }), 'emprestimo', 'Aline Marcela Sirino Rocha Pereira'),
      classificar(lanc({ id: 6, data: '2026-12-20', valor: 30, descricao: 'Transferência enviada|Aline Marcela Sirino Rocha Pereira' }), 'devolucao', 'Aline Marcela Sirino Rocha Pereira'),
      // Estorno pareado continua pendente real
      lanc({ id: 317, data: '2026-11-28', valor: 19.99, tipo: 'receita', descricao: 'Crédito em conta' }),
      lanc({ id: 318, data: '2026-11-28', valor: 19.99, descricao: 'Compra no débito|GOOGLE BRASIL PAGAMENTOS' }),
    ]
    const revisao = revisarDados([], [], lancamentos, ['Vitor Baruch', 'Nicole'])
    expect(revisao.pixEntrePessoas).toHaveLength(3)
    for (const pix of revisao.pixEntrePessoas) {
      expect(pix.jaMarcados).toBe(pix.lancamentoIds.length)
      expect(pix.pendentes).toBe(0)
      expect(pix.resolvido).toBe(true)
    }
    expect(revisao.pixEntrePessoas.find((p) => p.pessoa.startsWith('Celia'))?.jaMarcados).toBe(2)
    expect(revisao.pixEntrePessoas.find((p) => p.pessoa.startsWith('Aline'))?.jaMarcados).toBe(2)
    // Só duplicidade dos R$ 50 + estorno: as 3 pessoas resolvidas fora da conta
    expect(revisao.lancamentosProvaveisDuplicados).toHaveLength(1)
    expect(revisao.estornosPareados).toHaveLength(1)
    expect(revisao.totalAchados).toBe(2)
  })

  it('classificação parcial continua achado, com pendentes certos', () => {
    const lancamentos = [
      classificar(lanc({ id: 1, valor: 510, tipo: 'receita', descricao: 'Transferência Recebida|Celia Maria Sirino' }), 'emprestimo', 'Celia Maria Sirino'),
      lanc({ id: 2, valor: 250, descricao: 'Transferência enviada pelo Pix|Celia Maria Sirino' }),
    ]
    const revisao = revisarDados([], [], lancamentos)
    expect(revisao.pixEntrePessoas[0]).toMatchObject({ jaMarcados: 1, pendentes: 1, resolvido: false })
    expect(revisao.totalAchados).toBe(1)
  })
})
