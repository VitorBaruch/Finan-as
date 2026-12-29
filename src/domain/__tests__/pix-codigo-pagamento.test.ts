import { describe, expect, it } from 'vitest'
import { crc16Pix, extrairPixDeTexto, interpretarPix, mascararChavePix } from '../pix'
import {
  extrairCodigoPagamentoDeTexto,
  identidadeCodigoPagamento,
  interpretarCodigoPagamento,
  observacaoCodigoPagamento,
} from '../codigoPagamento'

// Monta um Pix copia e cola sintético (chave fictícia), com CRC calculado
// pela mesma regra do BR Code — nenhum Pix real de ninguém no teste.
function tlv(id: string, valor: string): string {
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`
}

function montarPix(opcoes: {
  chave?: string
  valor?: string
  nome?: string
  txid?: string
  descricao?: string
} = {}): string {
  const conta = tlv('00', 'br.gov.bcb.pix') + tlv('01', opcoes.chave ?? 'familia@exemplo.com.br') +
    (opcoes.descricao ? tlv('02', opcoes.descricao) : '')
  const semCrc =
    tlv('00', '01') +
    tlv('26', conta) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (opcoes.valor ? tlv('54', opcoes.valor) : '') +
    tlv('58', 'BR') +
    tlv('59', opcoes.nome ?? 'MARIA EXEMPLO') +
    tlv('60', 'SAO PAULO') +
    tlv('62', tlv('05', opcoes.txid ?? '***')) +
    '6304'
  return semCrc + crc16Pix(semCrc)
}

describe('interpretarPix', () => {
  it('lê valor, recebedor, chave e txid de um Pix válido', () => {
    const pix = interpretarPix(montarPix({ valor: '123.45', txid: 'abc123' }))
    expect(pix.valido).toBe(true)
    expect(pix.valor).toBe(123.45)
    expect(pix.nomeRecebedor).toBe('MARIA EXEMPLO')
    expect(pix.chave).toBe('familia@exemplo.com.br')
    expect(pix.txid).toBe('abc123')
    expect(pix.dinamico).toBe(false)
  })

  it('Pix sem valor: válido, valor null para a pessoa informar', () => {
    const pix = interpretarPix(montarPix())
    expect(pix.valido).toBe(true)
    expect(pix.valor).toBeNull()
    expect(pix.txid).toBeNull() // "***" não identifica
  })

  it('CRC trocado invalida e não entrega valor', () => {
    const codigo = montarPix({ valor: '10.00' })
    const adulterado = codigo.slice(0, -1) + (codigo.endsWith('0') ? '1' : '0')
    const pix = interpretarPix(adulterado)
    expect(pix.valido).toBe(false)
    expect(pix.valor).toBeNull()
  })

  it('cobrança dinâmica (URL) é marcada e não inventa valor', () => {
    const pix = interpretarPix(montarPix({ chave: 'https://psp.exemplo.com.br/qr/xyz' }))
    expect(pix.valido).toBe(true)
    expect(pix.dinamico).toBe(true)
    expect(pix.valor).toBeNull()
  })

  it('texto que não é Pix é recusado com explicação', () => {
    expect(interpretarPix('23793381286000782713695000063305999990000012345').valido).toBe(false)
    expect(interpretarPix('').valido).toBe(false)
  })
})

describe('extrair de texto compartilhado', () => {
  it('acha o Pix no meio da mensagem', () => {
    const codigo = montarPix({ valor: '50.00' })
    const texto = `Oi! Segue o Pix da mensalidade: ${codigo} obrigada`
    expect(extrairPixDeTexto(texto)).toBe(codigo)
    const achado = extrairCodigoPagamentoDeTexto(texto)
    expect(achado?.tipo).toBe('pix')
  })

  it('número qualquer não vira boleto', () => {
    expect(extrairCodigoPagamentoDeTexto('meu telefone é 11987654321 e o pedido 123456')).toBeNull()
  })
})

describe('interpretarCodigoPagamento', () => {
  it('distingue Pix de boleto pelo formato', () => {
    expect(interpretarCodigoPagamento(montarPix()).tipo).toBe('pix')
    expect(interpretarCodigoPagamento('12345').tipo).toBe('boleto')
    expect(interpretarCodigoPagamento('oi tudo bem').tipo).toBe('desconhecido')
  })

  it('identidade e observação não guardam o Pix inteiro', () => {
    const codigo = interpretarCodigoPagamento(montarPix({ valor: '9.90', txid: 'tx1' }))
    expect(identidadeCodigoPagamento(codigo)).toBe('pix-txid:tx1')
    const obs = observacaoCodigoPagamento(codigo)
    expect(obs).toContain('tx1')
    expect(obs).not.toContain('000201')
    expect(obs).not.toContain('familia@exemplo.com.br')
  })
})

describe('mascararChavePix', () => {
  it('mascara e-mail e telefone/CPF', () => {
    expect(mascararChavePix('familia@exemplo.com.br')).toBe('fa•••@exemplo.com.br')
    expect(mascararChavePix('11987654321')).toBe('•••4321')
    expect(mascararChavePix(null)).toBeNull()
  })
})
