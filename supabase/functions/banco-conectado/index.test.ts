import { describe, expect, it, vi } from 'vitest'
import {
  autenticarPluggy,
  buscarConsentimentos,
  buscarEmprestimos,
  buscarFaturas,
  buscarInvestimentos,
  buscarMovimentosInvestimento,
  buscarTodasTransacoes,
  categorizar,
  dataInicialSync,
  ehProvisorioNotificacaoBanco,
  encontrarConciliacao,
  montarPatchConciliacao,
  escolherContaExistente,
  extrairCreditData,
  mascararNumero,
  normalizarConsentimento,
  normalizarEmprestimo,
  normalizarFatura,
  normalizarInvestimento,
  normalizarMovimentoInvestimento,
  normalizarTransacao,
  resolverContaMescladaBanco,
  resolverTitularBanco,
  saldoInicialContaNova,
  somarCampoPluggy,
  tentarOpcional,
  traduzirErroPluggy,
  validarConexao,
  type TransacaoPluggy,
} from './index'

// Fixtures fiéis ao formato documentado da API Pluggy (docs.pluggy.ai,
// guia do Passport): POST /auth -> { apiKey }; GET /v2/transactions ->
// { results, next } com cursor; amount do cartão invertido (compra
// positiva, pagamento negativo) e type DEBIT/CREDIT mandando no sinal.

const ITEM_ID = '11111111-2222-3333-4444-555555555555'
const CONTA_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('validarConexao', () => {
  it('aceita clientId/clientSecret e itemIds um por linha', () => {
    const resultado = validarConexao({
      clientId: ' cliente-123 ',
      clientSecret: ' segredo-de-teste ',
      itemIds: `${ITEM_ID}\n${CONTA_ID}`,
    })
    expect(resultado.clientId).toBe('cliente-123')
    expect(resultado.itemIds).toEqual([ITEM_ID, CONTA_ID])
  })

  it('exige itemId: no acesso pessoal a Pluggy não lista conexões', () => {
    expect(() =>
      validarConexao({ clientId: 'a', clientSecret: 'b', itemIds: '' }),
    ).toThrow(/itemId/)
  })

  it('barra mais de 5 conexões (limite do Passport gratuito)', () => {
    const seis = Array.from({ length: 6 }, (_, i) => `item-${i}-abcdefgh`)
    expect(() => validarConexao({ clientId: 'a', clientSecret: 'b', itemIds: seis })).toThrow(/5/)
  })

  it('limpa colagem suja: rótulo, aspas e caractere invisível', () => {
    const resultado = validarConexao({
      clientId: `Client ID: "${ITEM_ID}"\u200B`,
      clientSecret: ' "segredo-de-teste" ',
      itemIds: [`itemId: ${ITEM_ID}`],
    })
    expect(resultado.clientId).toBe(ITEM_ID)
    expect(resultado.clientSecret).toBe('segredo-de-teste')
    expect(resultado.itemIds).toEqual([ITEM_ID])
  })

  it('barra credencial vazia', () => {
    expect(() => validarConexao({ clientId: '', clientSecret: 'b', itemIds: [ITEM_ID] })).toThrow(
      /Client ID/,
    )
    expect(() => validarConexao({ clientId: 'a', clientSecret: '', itemIds: [ITEM_ID] })).toThrow(
      /Client Secret/,
    )
  })
})

describe('autenticarPluggy', () => {
  it('POST /auth com clientId/clientSecret e devolve a apiKey', async () => {
    const buscar = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.pluggy.ai/auth')
      expect(JSON.parse(String(init?.body))).toEqual({
        clientId: 'id-teste',
        clientSecret: 'segredo-teste',
      })
      return respostaJson({ apiKey: 'chave-de-teste' })
    })
    await expect(autenticarPluggy(buscar, 'id-teste', 'segredo-teste')).resolves.toBe('chave-de-teste')
  })

  it('401 vira erro honesto sem vazar o corpo da Pluggy', async () => {
    const buscar = vi.fn(async () =>
      respostaJson({ codeDescription: 'CLIENT_KEYS_UNAUTHORIZED', message: 'detalhe interno' }, 401),
    )
    await expect(autenticarPluggy(buscar, 'x', 'y')).rejects.toThrow(/recusou o Client ID/)
    await expect(autenticarPluggy(buscar, 'x', 'y')).rejects.not.toThrow(/detalhe interno/)
  })

  it('secret expirado pede gerar outro (vale 180 dias)', () => {
    expect(traduzirErroPluggy(401, 'CLIENT_SECRET_EXPIRED')).toMatch(/180 dias/)
  })
})

describe('buscarTodasTransacoes (paginação por cursor)', () => {
  it('segue o next até null, sem duplicar nem montar cursor', async () => {
    const urls: string[] = []
    const buscar = vi.fn(async (url: string) => {
      urls.push(url)
      if (urls.length === 1) {
        return respostaJson({
          results: [{ id: 'tx-1', date: '2026-12-20T12:00:00.000Z', amount: -10, type: 'DEBIT' }],
          next: `?accountId=${CONTA_ID}&dateFrom=2026-09-27&after=CURSOR_OPACO`,
        })
      }
      return respostaJson({
        results: [{ id: 'tx-2', date: '2026-12-21T12:00:00.000Z', amount: 100, type: 'CREDIT' }],
        next: null,
      })
    })
    const transacoes = await buscarTodasTransacoes(buscar, 'chave', CONTA_ID, '2026-09-27')
    expect(transacoes.map((t) => t.id)).toEqual(['tx-1', 'tx-2'])
    expect(urls[0]).toContain('/v2/transactions?accountId=')
    expect(urls[0]).toContain('dateFrom=2026-09-27')
    expect(urls[1]).toContain('after=CURSOR_OPACO')
  })
})

describe('normalizarTransacao', () => {
  const base: TransacaoPluggy = {
    id: 'tx-1',
    accountId: CONTA_ID,
    date: '2026-12-20T15:00:00.000Z',
    description: 'PIX ENVIADO MERCADO',
    amount: -150.5,
    type: 'DEBIT',
    status: 'POSTED',
    category: 'Groceries',
  }

  it('débito da conta corrente vira despesa com sinal negativo', () => {
    const tx = normalizarTransacao(base)
    expect(tx.tipo).toBe('despesa')
    expect(tx.valor).toBe(-150.5)
    expect(tx.status).toBe('realizado')
    expect(tx.data).toBe('2026-12-20')
  })

  it('compra no cartão (amount positivo, DEBIT) continua despesa', () => {
    const tx = normalizarTransacao({ ...base, amount: 89.9, type: 'DEBIT', status: 'PENDING' })
    expect(tx.tipo).toBe('despesa')
    expect(tx.valor).toBe(-89.9)
    expect(tx.status).toBe('previsto')
  })

  it('pagamento de fatura (amount negativo, CREDIT) vira receita', () => {
    const tx = normalizarTransacao({ ...base, amount: -500, type: 'CREDIT' })
    expect(tx.tipo).toBe('receita')
    expect(tx.valor).toBe(500)
  })

  it('data em UTC vira o dia em São Paulo', () => {
    const tx = normalizarTransacao({ ...base, date: '2026-12-21T02:30:00.000Z' })
    expect(tx.data).toBe('2026-12-20')
  })
})

describe('categorizar pelas regras do usuário', () => {
  const categorias = [
    { id: 1, nome: 'Alimentação', tipo: 'despesa' },
    { id: 2, nome: 'Transporte', tipo: 'despesa' },
    { id: 3, nome: 'Outras Despesas', tipo: 'despesa' },
    { id: 4, nome: 'Salário', tipo: 'receita' },
    { id: 5, nome: 'Outras Receitas', tipo: 'receita' },
  ]
  const regras = [
    { palavra_chave: 'mercado', categoria_id: 1, ativa: true },
    { palavra_chave: 'posto', categoria_id: 2, ativa: true },
    { palavra_chave: 'inativa', categoria_id: 1, ativa: false },
    { palavra_chave: 'salario', categoria_id: 4, ativa: true },
  ]

  it('regra ativa casa sem diferenciar acento/caixa', () => {
    expect(categorizar('PIX MERCADO CENTRAL', 'despesa', regras, categorias)).toBe(1)
    expect(categorizar('Posto Ipiranga', 'despesa', regras, categorias)).toBe(2)
  })

  it('regra de tipo trocado não entra; cai no padrão', () => {
    expect(categorizar('salario adiantado', 'despesa', regras, categorias)).toBe(3)
    expect(categorizar('qualquer coisa', 'receita', regras, categorias)).toBe(5)
  })

  it('regra inativa é ignorada', () => {
    expect(categorizar('inativa loja', 'despesa', regras, categorias)).toBe(3)
  })

  it('regra mais específica vence a genérica, independente da ordem', () => {
    const comEspecifica = [
      { palavra_chave: 'posto', categoria_id: 1, ativa: true },
      { palavra_chave: 'posto ipiranga', categoria_id: 2, ativa: true },
    ]
    expect(categorizar('POSTO IPIRANGA CENTRO', 'despesa', comEspecifica, categorias)).toBe(2)
  })

  it('supermercado pelo nome, sem regra nem histórico', () => {
    expect(categorizar('COMPRA CARTAO SUPERMERCADO XYZ LTDA 123', 'despesa', [], categorias)).toBe(1)
    expect(categorizar('SHIBATA LOJA 3', 'despesa', [], categorias)).toBe(1)
    expect(categorizar('DROGASIL 0456', 'despesa', [], categorias)).toBe(3) // sem categoria de saúde no plano: reserva
    expect(categorizar('MERCADO LIVRE', 'despesa', [], categorias)).toBe(3)
  })

  it('mesmo CNPJ já classificado categoriza igual, mesmo com nome diferente', () => {
    const historico = [{ descricao: 'SUPERMERCADO XYZ 11222333000181', categoria_id: 1, tipo: 'despesa' }]
    expect(categorizar('XYZ ALIMENTOS 11.222.333/0001-81', 'despesa', [], categorias, historico)).toBe(1)
  })

  it('mesma loja com variação de nome usa a memória; reserva antiga não ensina', () => {
    const historico = [{ descricao: 'SUPERMERCADO XYZ', categoria_id: 1, tipo: 'despesa' }]
    expect(categorizar('COMPRA CARTAO XYZ LTDA 777', 'despesa', [], categorias, historico)).toBe(1)
    const soReserva = [{ descricao: 'LOJA XYZ', categoria_id: 3, tipo: 'despesa' }]
    expect(categorizar('LOJA XYZ', 'despesa', [], categorias, soReserva)).toBe(3)
  })

  it('categoria da Pluggy é dica quando nome e memória não resolvem', () => {
    expect(categorizar('XYZ COMERCIO', 'despesa', [], categorias, [], 'Groceries')).toBe(1)
    expect(categorizar('XYZ COMERCIO', 'despesa', [], categorias, [], 'Shopping')).toBe(3)
  })
})

describe('encontrarConciliacao (sem duplicar o que já foi lançado)', () => {
  const tx = normalizarTransacao({
    id: 'tx-9',
    date: '2026-12-20T15:00:00.000Z',
    description: 'BOLETO ALUGUEL',
    amount: -1200,
    type: 'DEBIT',
    status: 'POSTED',
  })
  const lancamentos = [
    { id: 10, data: '2026-12-19', descricao: 'Aluguel', valor: 1200, tipo: 'despesa', conta_id: 7, status: 'previsto' },
    { id: 11, data: '2026-12-20', descricao: 'Aluguel pago', valor: 1200, tipo: 'despesa', conta_id: 7, status: 'realizado' },
    { id: 12, data: '2026-12-20', descricao: 'Outra conta', valor: 1200, tipo: 'despesa', conta_id: 8, status: 'realizado' },
    { id: 13, data: '2026-12-10', descricao: 'Longe demais', valor: 1200, tipo: 'despesa', conta_id: 7, status: 'realizado' },
  ]

  it('mesma conta/valor/data próxima concilia, previsto primeiro', () => {
    expect(encontrarConciliacao(tx, 7, lancamentos, new Set())?.id).toBe(10)
  })

  it('lançamento já usado não concilia de novo (dedup)', () => {
    expect(encontrarConciliacao(tx, 7, lancamentos, new Set([10]))?.id).toBe(11)
    expect(encontrarConciliacao(tx, 7, lancamentos, new Set([10, 11]))).toBeNull()
  })

  it('outra conta ou data longe não concilia', () => {
    expect(encontrarConciliacao(tx, 99, lancamentos, new Set())).toBeNull()
  })
})

describe('coexistência notificação Android + Pluggy (provisório concilia, sem duplicar)', () => {
  const provisorioPix = {
    id: 20,
    data: '2026-12-20',
    descricao: 'JOAO SANTOS',
    valor: 300,
    tipo: 'receita',
    conta_id: 7,
    status: 'realizado',
    tags: ['notificacao-banco', 'provisorio-aguardando-pluggy'],
    observacao: 'Notificação do banco (provisório) · Nubank · notificação abc',
  }
  const txPixRecebido = normalizarTransacao({
    id: 'tx-pix-1',
    date: '2026-12-21T15:00:00.000Z',
    description: 'PIX RECEBIDO DE JOAO SANTOS',
    amount: 300,
    type: 'CREDIT',
    status: 'POSTED',
  })

  it('Pix recebido: provisório concilia por valor/data/contraparte/conta/tipo', () => {
    expect(encontrarConciliacao(txPixRecebido, 7, [provisorioPix], new Set())?.id).toBe(20)
    // Pix enviado de mesmo valor nunca casa com o provisório de receita.
    const txPixEnviado = { ...txPixRecebido, tipo: 'despesa' as const, valor: -300 }
    expect(encontrarConciliacao(txPixEnviado, 7, [provisorioPix], new Set())).toBeNull()
    // Outra pessoa, mesmo valor/conta/data, com concorrente: não funde.
    const outraPessoa = { ...provisorioPix, id: 21, descricao: 'PEDRO LIMA' }
    expect(
      encontrarConciliacao(txPixRecebido, 7, [outraPessoa, { ...outraPessoa, id: 22 }], new Set()),
    ).toBeNull()
  })

  it('provisório vence previsto e manual: saldo/acerto contam uma vez', () => {
    const previsto = {
      id: 23, data: '2026-12-21', descricao: 'JOAO SANTOS', valor: 300,
      tipo: 'receita', conta_id: 7, status: 'previsto', tags: null, observacao: null,
    }
    const manual = { ...previsto, id: 24, status: 'realizado' }
    expect(
      encontrarConciliacao(txPixRecebido, 7, [manual, previsto, provisorioPix], new Set())?.id,
    ).toBe(20)
  })

  it('dois Pix iguais da mesma pessoa casam um a um (jaUsados)', () => {
    const segundo = { ...provisorioPix, id: 25 }
    const usados = new Set<number>()
    const primeiro = encontrarConciliacao(txPixRecebido, 7, [provisorioPix, segundo], usados)
    usados.add(Number(primeiro?.id))
    const outro = encontrarConciliacao(txPixRecebido, 7, [provisorioPix, segundo], usados)
    expect(new Set([primeiro?.id, outro?.id])).toEqual(new Set([20, 25]))
  })

  it('provisório confirmado em outra conta, único e com contraparte, concilia e move', () => {
    const emOutraConta = { ...provisorioPix, conta_id: 8 }
    expect(encontrarConciliacao(txPixRecebido, 7, [emOutraConta], new Set())?.id).toBe(20)
    const patch = montarPatchConciliacao(txPixRecebido, emOutraConta, 7, 'Nubank')
    expect(patch).toMatchObject({ status: 'realizado', conta_id: 7 })
    expect(patch?.tags).toEqual(['notificacao-banco', 'banco-conectado'])
    expect(String(patch?.observacao)).toContain('transação tx-pix-1')
    // Manual de outra conta nunca é sequestrado.
    const manualOutraConta = { ...emOutraConta, tags: null, observacao: null }
    expect(encontrarConciliacao(txPixRecebido, 7, [manualOutraConta], new Set())).toBeNull()
  })

  it('patch do provisório preserva data/valor/categoria e limpa só o estado', () => {
    const patch = montarPatchConciliacao(txPixRecebido, provisorioPix, 7, 'Nubank')
    expect(patch).not.toHaveProperty('data')
    expect(patch).not.toHaveProperty('valor')
    expect(patch).not.toHaveProperty('descricao')
    expect(ehProvisorioNotificacaoBanco(provisorioPix)).toBe(true)
    expect(
      ehProvisorioNotificacaoBanco({ tags: ['notificacao-banco', 'banco-conectado'] }),
    ).toBe(false)
    // Provisório antigo, sem tag, só com observação: também concilia.
    const antigo = { ...provisorioPix, tags: null, observacao: 'Capturado de notificação Nubank' }
    expect(ehProvisorioNotificacaoBanco(antigo)).toBe(true)
    expect(montarPatchConciliacao(txPixRecebido, antigo, 7, 'Nubank')?.tags).toEqual([
      'notificacao-banco',
      'banco-conectado',
    ])
  })

  it('descrição genérica do banco casa com provisório único colado na data', () => {
    const txGenerica = { ...txPixRecebido, descricao: 'PIX RECEBIDO', data: '2026-12-20' }
    expect(encontrarConciliacao(txGenerica, 7, [provisorioPix], new Set())?.id).toBe(20)
    // Longe (3 dias) e sem contraparte: não funde no escuro.
    const txLonge = { ...txGenerica, data: '2026-12-23' }
    expect(encontrarConciliacao(txLonge, 7, [provisorioPix], new Set())).toBeNull()
  })
})

describe('vínculo de conta e saldo inicial', () => {
  const contaBanco = {
    id: CONTA_ID,
    type: 'BANK',
    subtype: 'CHECKING_ACCOUNT',
    name: 'Conta Corrente',
    number: '12345-6',
    balance: 1000,
    currencyCode: 'BRL',
  }

  it('vincula na conta existente com nome da instituição, se for única', () => {
    const contasApp = [
      { id: 1, nome: 'Nubank', tipo: 'corrente' },
      { id: 2, nome: 'Carteira', tipo: 'carteira' },
    ]
    expect(escolherContaExistente('Nubank', contaBanco, contasApp, new Set())).toBe(1)
    expect(escolherContaExistente('Nubank', contaBanco, contasApp, new Set([1]))).toBeNull()
    expect(escolherContaExistente('Itaú', contaBanco, contasApp, new Set())).toBeNull()
  })

  it('duas candidatas = não chuta, cria conta nova', () => {
    const contasApp = [
      { id: 1, nome: 'Nubank Vitor', tipo: 'corrente' },
      { id: 2, nome: 'Nubank Nicole', tipo: 'corrente' },
    ]
    expect(escolherContaExistente('Nubank', contaBanco, contasApp, new Set())).toBeNull()
  })

  it('saldo inicial faz o app bater com o banco (conta e cartão)', () => {
    // Banco: saldo 1000, importou -200 líquidos -> saldo inicial 1200.
    expect(saldoInicialContaNova(contaBanco, -200)).toBe(1200)
    // Cartão: fatura em aberto 500, importou -500 -> saldo inicial 0.
    const cartao = { ...contaBanco, type: 'CREDIT', subtype: 'CREDIT_CARD', balance: 500 }
    expect(saldoInicialContaNova(cartao, -500)).toBe(0)
  })

  it('número mascarado mostra só os últimos 4', () => {
    expect(mascararNumero('12345-6')).toBe('•••• 3456')
    expect(mascararNumero(null)).toBeNull()
  })
})

describe('dataInicialSync', () => {
  it('primeira vez lê 90 dias; depois, sobreposição de 7', () => {
    const hoje = new Date('2026-12-26T15:00:00.000Z')
    expect(dataInicialSync(null, hoje)).toBe('2026-09-27')
    expect(dataInicialSync('2026-12-25T15:00:00.000Z', hoje)).toBe('2026-12-18')
  })
})


describe('titular da conexão e conta mesclada', () => {
  it('nome antigo resolve pela migração; sem nome vale o principal', () => {
    const migracoes = [{ de_nome: 'Vitor', para_nome: 'Vitor Baruch' }]
    expect(resolverTitularBanco('Vitor', migracoes, null, 'reserva')).toBe('Vitor Baruch')
    expect(resolverTitularBanco('', migracoes, 'Vitor Baruch', 'reserva')).toBe('Vitor Baruch')
    expect(resolverTitularBanco(null, [], null, 'reserva')).toBe('reserva')
    // Excluído sem destino cai no principal, não ressuscita.
    expect(
      resolverTitularBanco('Vitor', [{ de_nome: 'Vitor', para_nome: null }], 'Nicole', 'reserva'),
    ).toBe('Nicole')
  })

  it('conta mesclada resolve para a que ficou', () => {
    expect(resolverContaMescladaBanco(29, [{ de_id: 29, para_id: 12 }])).toBe(12)
    expect(resolverContaMescladaBanco(12, [{ de_id: 29, para_id: 12 }])).toBe(12)
  })
})

// ---------------------------------------------------------------------------
// Ampliado (2026-12-27): investimentos, faturas, empréstimos, consentimento.
// Fixtures no formato documentado: GET /v2/investments?itemId=,
// GET /v2/investments/{id}/transactions, GET /bills?accountId=,
// GET /loans?itemId=, GET /consents?itemId=.
// ---------------------------------------------------------------------------

describe('normalizarInvestimento (posição, nunca lançamento)', () => {
  it('fundo: líquido/bruto/lucro/quantidade/preço/impostos/status', () => {
    const inv = normalizarInvestimento({
      id: 'inv-1',
      name: 'Fundo DI',
      type: 'MUTUAL_FUND',
      subtype: 'FIXED_INCOME',
      balance: 1050.25,
      amount: 1080,
      amountProfit: 80,
      quantity: 10.5,
      value: 100,
      taxes: 29.75,
      status: 'ACTIVE',
      currencyCode: 'BRL',
      date: '2026-01-15T03:00:00.000Z',
      dueDate: null,
    })
    expect(inv.saldoLiquido).toBe(1050.25)
    expect(inv.valorBruto).toBe(1080)
    expect(inv.lucro).toBe(80)
    expect(inv.quantidade).toBe(10.5)
    expect(inv.impostos).toBe(29.75)
    expect(inv.tipoPluggy).toBe('MUTUAL_FUND')
    expect(inv.dataContratacao).toBe('2026-01-15')
  })

  it('previdência é SECURITY; tipo desconhecido vira OTHER, sem inventar valor', () => {
    expect(normalizarInvestimento({ id: 'i', type: 'SECURITY' }).tipoPluggy).toBe('SECURITY')
    const outro = normalizarInvestimento({ id: 'i', type: 'CRYPTO_X' })
    expect(outro.tipoPluggy).toBe('OTHER')
    expect(outro.saldoLiquido).toBeNull()
    expect(outro.nome).toBe('Investimento')
  })

  it('movimento normaliza e sem data/id é descartado', () => {
    const mov = normalizarMovimentoInvestimento({
      id: 'mov-1',
      date: '2026-12-01T12:00:00.000Z',
      description: 'Aplicação',
      type: 'BUY',
      amount: 500,
      quantity: 5,
      value: 100,
    })
    expect(mov?.valor).toBe(500)
    expect(mov?.data).toBe('2026-12-01')
    expect(normalizarMovimentoInvestimento({ id: 'x' })).toBeNull()
  })
})

describe('normalizarFatura', () => {
  const hoje = '2026-12-27'

  it('fatura aberta: vencimento/total/mínimo/encargos somados', () => {
    const fatura = normalizarFatura(
      {
        id: 'bill-1',
        dueDate: '2027-01-10T03:00:00.000Z',
        totalAmount: 1234.56,
        minimumPaymentAmount: 185.18,
        financeCharges: [
          { type: 'INTEREST', amount: 10 },
          { type: 'FEE', amount: 5.5 },
        ],
        payments: [],
      },
      CONTA_ID,
      hoje,
    )
    expect(fatura.vencimento).toBe('2027-01-10')
    expect(fatura.total).toBe(1234.56)
    expect(fatura.minimo).toBe(185.18)
    expect(fatura.encargos).toBe(15.5)
    expect(fatura.paga).toBe(false)
    expect(fatura.status).toBe('aberta')
  })

  it('pagamentos cobrindo o total = paga; parcial vencida = vencida', () => {
    const paga = normalizarFatura(
      { id: 'b2', dueDate: '2026-12-10', totalAmount: 500, payments: [{ amount: 500 }] },
      CONTA_ID,
      hoje,
    )
    expect(paga.paga).toBe(true)
    expect(paga.status).toBe('paga')
    const vencida = normalizarFatura(
      { id: 'b3', dueDate: '2026-12-10', totalAmount: 500, payments: [{ amount: 100 }] },
      CONTA_ID,
      hoje,
    )
    expect(vencida.paga).toBe(false)
    expect(vencida.status).toBe('vencida')
    expect(vencida.pagamentos).toBe(100)
  })

  it('sem id da Pluggy, dedup é conta+vencimento', () => {
    const fatura = normalizarFatura({ dueDate: '2027-01-10', totalAmount: 10 }, CONTA_ID, hoje)
    expect(fatura.pluggyId).toBe(`${CONTA_ID}:2027-01-10`)
  })

  it('somarCampoPluggy aceita número, lista e objeto; vazio é null', () => {
    expect(somarCampoPluggy(42)).toBe(42)
    expect(somarCampoPluggy([{ amount: 1.1 }, { amount: 2.2 }])).toBe(3.3)
    expect(somarCampoPluggy({ totalAmount: 7 })).toBe(7)
    expect(somarCampoPluggy([])).toBeNull()
    expect(somarCampoPluggy(undefined)).toBeNull()
  })
})

describe('normalizarEmprestimo e consentimento', () => {
  it('saldo devedor, CET, parcelas restantes derivadas', () => {
    const emp = normalizarEmprestimo({
      id: 'loan-1',
      name: 'Financiamento veículo',
      type: 'LOAN',
      outstandingBalance: 18000,
      contractedAmount: 30000,
      annualCet: 0.21,
      totalInstallments: 36,
      paidInstallments: 12,
      installmentAmount: 950,
      nextDueDate: '2027-01-05',
      status: 'ACTIVE',
    })
    expect(emp.saldoDevedor).toBe(18000)
    expect(emp.cetAnual).toBe(0.21)
    expect(emp.parcelasRestantes).toBe(24)
    expect(emp.proximoVencimento).toBe('2027-01-05')
  })

  it('consentimento autorizado mais recente, dias para expirar', () => {
    const consentimento = normalizarConsentimento(
      [
        { status: 'REVOKED', createdAt: '2025-01-01', expiresAt: '2026-01-01T00:00:00Z' },
        { status: 'AUTHORIZED', createdAt: '2026-12-01', expiresAt: '2027-12-01T00:00:00Z' },
      ],
      new Date('2026-12-27T12:00:00Z'),
    )
    expect(consentimento?.status).toBe('AUTHORIZED')
    expect(consentimento?.diasParaExpirar).toBeGreaterThan(300)
    expect(normalizarConsentimento([])).toBeNull()
  })

  it('creditData: limite/disponível/mínimo/fechamento/vencimento', () => {
    const cd = extrairCreditData({
      id: CONTA_ID,
      type: 'CREDIT',
      creditData: {
        limit: 5000,
        availableCreditLimit: 3200,
        minimumPayment: 270,
        balanceCloseDate: '2026-12-28',
        balanceDueDate: '2027-01-05',
      },
    })
    expect(cd.limiteCredito).toBe(5000)
    expect(cd.limiteDisponivel).toBe(3200)
    expect(cd.pagamentoMinimo).toBe(270)
    expect(cd.fechamentoEm).toBe('2026-12-28')
    expect(cd.vencimentoEm).toBe('2027-01-05')
    expect(extrairCreditData({ id: CONTA_ID, type: 'BANK' }).limiteCredito).toBeNull()
  })
})

describe('endpoints ampliados e falha graciosa', () => {
  it('chama os caminhos certos da Pluggy', async () => {
    const urls: string[] = []
    const buscar = vi.fn(async (url: string) => {
      urls.push(url)
      return respostaJson({ results: [{ id: 'x' }], next: null })
    })
    await buscarInvestimentos(buscar, 'chave', ITEM_ID)
    await buscarMovimentosInvestimento(buscar, 'chave', 'inv-1')
    await buscarFaturas(buscar, 'chave', CONTA_ID)
    await buscarEmprestimos(buscar, 'chave', ITEM_ID)
    await buscarConsentimentos(buscar, 'chave', ITEM_ID)
    expect(urls).toEqual([
      `https://api.pluggy.ai/v2/investments?itemId=${ITEM_ID}`,
      'https://api.pluggy.ai/v2/investments/inv-1/transactions',
      `https://api.pluggy.ai/bills?accountId=${CONTA_ID}`,
      `https://api.pluggy.ai/loans?itemId=${ITEM_ID}`,
      `https://api.pluggy.ai/consents?itemId=${ITEM_ID}`,
    ])
  })

  it('lista paginada por page/totalPages é seguida até o fim', async () => {
    let chamada = 0
    const buscar = vi.fn(async () => {
      chamada++
      return respostaJson(
        chamada === 1
          ? { results: [{ id: 'a' }], page: 1, totalPages: 2 }
          : { results: [{ id: 'b' }], page: 2, totalPages: 2 },
      )
    })
    const itens = await buscarInvestimentos(buscar, 'chave', ITEM_ID)
    expect(itens.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('endpoint opcional recusado vira aviso, nunca exceção (sync segue)', async () => {
    const buscar = vi.fn(async () => respostaJson({ codeDescription: 'FORBIDDEN' }, 403))
    const resultado = await tentarOpcional('Banco empréstimos', () =>
      buscarEmprestimos(buscar, 'chave', ITEM_ID),
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.aviso).toMatch(/empréstimos/)
    const ok = await tentarOpcional('x', async () => 42)
    expect(ok).toEqual({ ok: true, dados: 42 })
  })
})
