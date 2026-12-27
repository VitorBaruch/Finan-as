import { describe, expect, it } from 'vitest'
import {
  analisarArquivoImportacao,
  avaliarDadosVelhos,
  decodificarArquivoImportacao,
  detectarContaDoArquivo,
  detectarMapeamentoCSV,
  deveMostrarLembreteImportacao,
  extrairMetadadosOFX,
  linhasParaTransacoes,
  parseCSVLinhas,
  parseDataBR,
  parseOFX,
  parseValorBR,
  textoResumoImportacao,
} from '../importacao'
import { sugerirCategoriaComConfianca } from '../categorizacao'
import { encontrarDuplicata } from '../conciliacao'
import type { Categoria, Lancamento } from '../types'

describe('parseValorBR', () => {
  it('lê vírgula decimal, milhar com ponto, R$ e sinal', () => {
    expect(parseValorBR('1.234,56')).toBe(1234.56)
    expect(parseValorBR('-45,90')).toBe(-45.9)
    expect(parseValorBR('R$ 3.500,00')).toBe(3500)
    expect(parseValorBR('1.234')).toBe(1234)
    expect(parseValorBR('+250,00')).toBe(250)
  })

  it('lê ponto decimal do Nubank e milhar americano', () => {
    expect(parseValorBR('-1234.56')).toBe(-1234.56)
    expect(parseValorBR('10.50')).toBe(10.5)
    expect(parseValorBR('1,234.56')).toBe(1234.56)
  })

  it('entende débito/crédito e negativo entre parênteses', () => {
    expect(parseValorBR('150,00 D')).toBe(-150)
    expect(parseValorBR('150,00 C')).toBe(150)
    expect(parseValorBR('(150,00)')).toBe(-150)
    expect(parseValorBR('')).toBeNull()
    expect(parseValorBR('abc')).toBeNull()
  })
})

describe('parseDataBR', () => {
  it('lê os formatos brasileiros e rejeita data impossível', () => {
    expect(parseDataBR('10/12/2026')).toBe('2026-12-10')
    expect(parseDataBR('10/12/26')).toBe('2026-12-10')
    expect(parseDataBR('2026-12-10')).toBe('2026-12-10')
    expect(parseDataBR('10 dez 2026')).toBe('2026-12-10')
    expect(parseDataBR('20261210')).toBe('2026-12-10')
    expect(parseDataBR('31/02/2026')).toBeNull()
    expect(parseDataBR('lixo')).toBeNull()
  })
})

describe('decodificarArquivoImportacao (acentos/encoding)', () => {
  it('arquivo latin1 do banco não quebra os acentos', () => {
    const texto = 'Data;Histórico;Valor\n10/12/2026;Transferência recebida;1.000,00'
    const bytes = new Uint8Array([...texto].map((c) => c.charCodeAt(0) & 0xff))
    expect(decodificarArquivoImportacao(bytes.buffer)).toContain('Transferência recebida')
  })

  it('arquivo UTF-8 continua UTF-8 e perde o BOM', () => {
    const bytes = new TextEncoder().encode('﻿Data;Descrição;Valor')
    expect(decodificarArquivoImportacao(bytes.buffer)).toBe('Data;Descrição;Valor')
  })
})

const OFX_ITAU = `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>341<BRANCHID>1234<ACCTID>56789-0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000[-3:GMT]<TRNAMT>-150.75<FITID>abc123<MEMO>PIX ENVIADO MERCADO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>3500.00<FITID>def456<NAME>SALARIO EMPRESA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261208<TRNAMT>89.90<MEMO>Compra sem sinal</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`

describe('OFX brasileiro (Itaú)', () => {
  it('extrai banco, agência, conta e transações com FITID e sinal pelo tipo', () => {
    const metadados = extrairMetadadosOFX(OFX_ITAU)
    expect(metadados.bancoNome).toBe('Itaú')
    expect(metadados.numeroConta).toBe('56789-0')
    expect(metadados.ehFaturaCartao).toBe(false)
    expect(parseOFX(OFX_ITAU)).toEqual([
      { data: '2026-12-10', descricao: 'PIX ENVIADO MERCADO', valor: -150.75, identificadorExterno: 'abc123' },
      { data: '2026-12-05', descricao: 'SALARIO EMPRESA', valor: 3500, identificadorExterno: 'def456' },
      { data: '2026-12-08', descricao: 'Compra sem sinal', valor: -89.9 },
    ])
  })

  it('fatura OFX: compra positiva vira despesa, pagamento vira receita', () => {
    const fatura = `<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
      <CCACCTFROM><ACCTID>1234</CCACCTFROM><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210<TRNAMT>200.00<MEMO>Mercado</STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261201<TRNAMT>1500.00<MEMO>Pagamento recebido</STMTTRN>
      </BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`
    expect(extrairMetadadosOFX(fatura).ehFaturaCartao).toBe(true)
    expect(parseOFX(fatura).map((t) => t.valor)).toEqual([-200, 1500])
  })
})

describe('CSV brasileiro: detecção automática de formato', () => {
  it('extrato do Nubank (Data,Valor,Identificador,Descrição)', () => {
    const csv = 'Data,Valor,Identificador,Descrição\n10/12/2026,-150.75,uuid-1,Compra no mercado\n05/12/2026,3500.00,uuid-2,Transferência recebida'
    const analise = analisarArquivoImportacao('extrato-nubank.csv', csv)
    expect(analise.formatoDetectado).toBe('extrato do Nubank')
    expect(analise.transacoes).toEqual([
      { data: '2026-12-10', descricao: 'Compra no mercado', valor: -150.75, identificadorExterno: 'uuid-1' },
      { data: '2026-12-05', descricao: 'Transferência recebida', valor: 3500, identificadorExterno: 'uuid-2' },
    ])
  })

  it('fatura do Nubank (date,title,amount): compra positiva vira despesa', () => {
    const csv = 'date,title,amount\n2026-12-10,Mercado Livre,199.90\n2026-12-01,Pagamento recebido,-1500.00'
    const analise = analisarArquivoImportacao('fatura.csv', csv)
    expect(analise.formatoDetectado).toBe('fatura do Nubank')
    expect(analise.metadados.ehFaturaCartao).toBe(true)
    expect(analise.transacoes.map((t) => t.valor)).toEqual([-199.9, 1500])
  })

  it('fatura antiga do Nubank traz a categoria escrita', () => {
    const csv = 'date,category,title,amount\n2026-12-10,supermercado,Mercado,199.90'
    const analise = analisarArquivoImportacao('fatura.csv', csv)
    expect(analise.transacoes[0].categoriaNome).toBe('supermercado')
  })

  it('Bradesco com preâmbulo e débito/crédito separados, ignorando saldo', () => {
    const csv = [
      'Extrato de Conta Corrente',
      'Agência: 1234 Conta: 56789-0',
      'Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)',
      '10/12/2026;PIX ENVIADO;123;;150,75;1.000,00',
      '05/12/2026;SALARIO;456;3.500,00;;1.150,75',
      '05/12/2026;Saldo do dia;;;;1.150,75',
    ].join('\n')
    const analise = analisarArquivoImportacao('extrato-bradesco.csv', csv)
    expect(analise.transacoes).toEqual([
      { data: '2026-12-10', descricao: 'PIX ENVIADO', valor: -150.75 },
      { data: '2026-12-05', descricao: 'SALARIO', valor: 3500 },
    ])
  })

  it('genérico com ponto-e-vírgula, aspas e descrição com separador dentro', () => {
    const csv = 'Data;Descrição;Valor\n10/12/2026;"Mercado; padaria e açougue";-1.234,56'
    const linhas = parseCSVLinhas(csv)
    const detectado = detectarMapeamentoCSV(linhas)
    expect(detectado.confianca).toBe('alta')
    expect(linhasParaTransacoes(linhas, detectado.mapeamento)).toEqual([
      { data: '2026-12-10', descricao: 'Mercado; padaria e açougue', valor: -1234.56 },
    ])
  })

  it('sem cabeçalho reconhecível pede confirmação (confiança baixa)', () => {
    const detectado = detectarMapeamentoCSV(parseCSVLinhas('10/12/2026,Mercado,-10\n11/12/2026,Padaria,-5'))
    expect(detectado.confianca).toBe('baixa')
    expect(detectado.mapeamento).toMatchObject({ colData: 0, colDescricao: 1, colValor: 2 })
  })
})

describe('detectarContaDoArquivo', () => {
  const contas = [
    { id: 1, nome: 'Nubank', tipo: 'corrente' as const, saldoInicial: 0, cor: '#000' },
    { id: 2, nome: 'Cartão Nubank', tipo: 'cartao' as const, saldoInicial: 0, cor: '#000' },
    { id: 3, nome: 'Itaú 56789-0', tipo: 'corrente' as const, saldoInicial: 0, cor: '#000' },
  ]

  it('número da conta no OFX vence', () => {
    const sugestao = detectarContaDoArquivo(
      { nomeArquivo: 'extrato.ofx', metadados: extrairMetadadosOFX(OFX_ITAU) },
      contas,
    )
    expect(sugestao?.contaId).toBe(3)
  })

  it('fatura do Nubank cai no cartão, extrato cai na conta', () => {
    expect(detectarContaDoArquivo({ nomeArquivo: 'fatura-nubank.csv', ehFaturaCartao: true }, contas)?.contaId).toBe(2)
    expect(detectarContaDoArquivo({ nomeArquivo: 'extrato-nubank.csv', ehFaturaCartao: false }, contas)?.contaId).toBe(1)
  })

  it('sem pista nenhuma, não chuta', () => {
    expect(detectarContaDoArquivo({ nomeArquivo: 'arquivo.csv' }, contas)).toBeNull()
  })
})

const CATEGORIAS: Categoria[] = [
  { id: 10, nome: 'Mercado', tipo: 'despesa', grupo: 'Alimentação', cor: '#000', ordem: 1 },
  { id: 20, nome: 'Transporte', tipo: 'despesa', grupo: 'Transporte', cor: '#000', ordem: 2 },
  { id: 30, nome: 'Salário', tipo: 'receita', grupo: 'Receitas', cor: '#000', ordem: 3 },
]

describe('sugerirCategoriaComConfianca', () => {
  it('regra da pessoa é certeza, mesmo sem acento na descrição', () => {
    const sugestao = sugerirCategoriaComConfianca({
      descricao: 'FARMACIA SAO PAULO',
      valor: -80,
      regras: [{ palavraChave: 'farmácia', categoriaId: 10, ativa: true }],
      historico: [],
      categorias: CATEGORIAS,
    })
    expect(sugestao).toMatchObject({ categoriaId: 10, nivel: 'certa', origem: 'regra' })
  })

  it('aprende do histórico: descrição repetida vira certeza', () => {
    const historico = [
      { descricao: 'Posto Ipiranga', categoriaId: 20, tipo: 'despesa' },
      { descricao: 'Posto Ipiranga', categoriaId: 20, tipo: 'despesa' },
      { descricao: 'Mercado Central', categoriaId: 10, tipo: 'despesa' },
    ]
    const sugestao = sugerirCategoriaComConfianca({
      descricao: 'Posto Ipiranga',
      valor: -200,
      regras: [],
      historico,
      categorias: CATEGORIAS,
    })
    // Mesma loja já classificada: memória do estabelecimento, com explicação.
    expect(sugestao).toMatchObject({ categoriaId: 20, nivel: 'certa', origem: 'memoria' })
    expect(sugestao.motivo).toContain('você já classificou "Posto Ipiranga" assim')
  })

  it('histórico dividido ou descrição nova vira dúvida, sem inventar categoria', () => {
    const historico = [
      { descricao: 'Loja Central', categoriaId: 10, tipo: 'despesa' },
      { descricao: 'Loja Central', categoriaId: 20, tipo: 'despesa' },
    ]
    const dividida = sugerirCategoriaComConfianca({
      descricao: 'Loja Central', valor: -50, regras: [], historico, categorias: CATEGORIAS,
    })
    expect(dividida.nivel).toBe('duvida')

    const nova = sugerirCategoriaComConfianca({
      descricao: 'Xyzqw Desconhecido', valor: -50, regras: [], historico, categorias: CATEGORIAS,
    })
    expect(nova).toMatchObject({ categoriaId: null, nivel: 'duvida' })
  })

  it('nunca sugere categoria de receita para despesa', () => {
    const sugestao = sugerirCategoriaComConfianca({
      descricao: 'Empresa Pagadora',
      valor: -100,
      regras: [],
      historico: [{ descricao: 'Empresa Pagadora', categoriaId: 30, tipo: 'receita' }],
      categorias: CATEGORIAS,
    })
    expect(sugestao.categoriaId).toBeNull()
  })
})

describe('encontrarDuplicata (explicada)', () => {
  const realizado = (parcial: Partial<Lancamento>): Lancamento => ({
    id: 1, data: '2026-12-10', descricao: 'Mercado Central', valor: 150.75, tipo: 'despesa',
    categoriaId: 10, contaId: 1, status: 'realizado', ...parcial,
  })

  it('mesmo código do banco é duplicata certa e diz qual lançamento é', () => {
    const achada = encontrarDuplicata(
      { data: '2026-12-10', descricao: 'PIX ENVIADO', valor: -150.75, identificadorExterno: 'abc123' },
      [realizado({ observacao: 'Importado do extrato · código abc123' })],
      new Set(),
    )
    expect(achada?.certeza).toBe('certa')
    expect(achada?.motivo).toContain('Mercado Central')
  })

  it('mesmo dia, valor e descrição parecida é certa; descrição diferente é só provável', () => {
    const certa = encontrarDuplicata(
      { data: '2026-12-10', descricao: 'MERCADO CENTRAL', valor: -150.75 },
      [realizado({})],
      new Set(),
    )
    expect(certa?.certeza).toBe('certa')

    const provavel = encontrarDuplicata(
      { data: '2026-12-10', descricao: 'Farmácia', valor: -150.75 },
      [realizado({})],
      new Set(),
    )
    expect(provavel?.certeza).toBe('provavel')
    expect(provavel?.motivo).toContain('descrição é diferente')
  })

  it('valor igual em outro mês não é duplicata', () => {
    expect(
      encontrarDuplicata({ data: '2026-11-10', descricao: 'Mercado Central', valor: -150.75 }, [realizado({})], new Set()),
    ).toBeNull()
  })
})

describe('dados velhos e lembrete semanal', () => {
  const lancamentos = [
    { data: '2026-12-01', status: 'realizado' },
    { data: '2026-12-20', status: 'previsto' },
  ]

  it('realizado mais recente há mais de 10 dias = dados velhos', () => {
    expect(avaliarDadosVelhos(lancamentos, '2026-12-25')).toEqual({ ultimaData: '2026-12-01', diasParado: 24 })
    expect(avaliarDadosVelhos(lancamentos, '2026-12-10')).toBeNull()
    expect(avaliarDadosVelhos([], '2026-12-25')).toBeNull()
  })

  it('sem lembrete semanal, dispensar esconde até dado mais novo envelhecer', () => {
    const dadosVelhos = { ultimaData: '2026-12-01', diasParado: 24 }
    expect(deveMostrarLembreteImportacao({ dadosVelhos, hoje: '2026-12-25', lembreteSemanal: false })).toBe(true)
    expect(
      deveMostrarLembreteImportacao({
        dadosVelhos, hoje: '2026-12-25', lembreteSemanal: false, ultimaDataDispensada: '2026-12-01',
      }),
    ).toBe(false)
  })

  it('com lembrete semanal, volta depois de 7 dias', () => {
    const dadosVelhos = { ultimaData: '2026-12-01', diasParado: 24 }
    expect(
      deveMostrarLembreteImportacao({
        dadosVelhos, hoje: '2026-12-25', lembreteSemanal: true, adiadoAte: '2027-01-01',
      }),
    ).toBe(false)
    expect(
      deveMostrarLembreteImportacao({
        dadosVelhos, hoje: '2027-01-01', lembreteSemanal: true, adiadoAte: '2027-01-01',
      }),
    ).toBe(true)
  })
})

describe('textoResumoImportacao', () => {
  it('fala simples: entraram, já existiam, precisam de você', () => {
    expect(textoResumoImportacao({ entraram: 12, jaExistiam: 3, precisamVoce: 2 })).toBe(
      'Pronto: entraram 12 lançamentos, 3 já existiam e não foram duplicados, 2 ainda precisam de você.',
    )
    expect(textoResumoImportacao({ entraram: 1, jaExistiam: 0, precisamVoce: 0 })).toBe('Pronto: entrou 1 lançamento.')
  })
})
