import { interpretarBoleto, type BoletoInterpretado } from './boleto'
import { extrairPixDeTexto, interpretarPix, parecePix, type PixInterpretado } from './pix'

/**
 * Um código de pagamento colado/compartilhado/lido pela câmera, seja
 * boleto (linha digitável ou código de barras) ou Pix copia e cola.
 * A tela mostra a prévia e só grava conta a pagar depois da confirmação.
 * Nada aqui paga nem move dinheiro.
 */
export type CodigoPagamento =
  | { tipo: 'boleto'; boleto: BoletoInterpretado; codigo: string }
  | { tipo: 'pix'; pix: PixInterpretado; codigo: string }
  | { tipo: 'desconhecido'; erro: string }

/** Interpreta o que a pessoa colou no campo único "boleto ou Pix". */
export function interpretarCodigoPagamento(entrada: string): CodigoPagamento {
  const texto = entrada.trim()
  if (!texto) return { tipo: 'desconhecido', erro: 'Cole a linha digitável do boleto ou o Pix copia e cola.' }

  if (parecePix(texto)) {
    return { tipo: 'pix', pix: interpretarPix(texto), codigo: texto.replace(/[\r\n\t]+/g, '') }
  }
  const digitos = texto.replace(/[\s.-]/g, '')
  if (/^\d+$/.test(digitos)) {
    return { tipo: 'boleto', boleto: interpretarBoleto(texto), codigo: digitos }
  }
  // Texto maior com um Pix no meio (mensagem compartilhada).
  const pixNoTexto = extrairPixDeTexto(texto)
  if (pixNoTexto) return { tipo: 'pix', pix: interpretarPix(pixNoTexto), codigo: pixNoTexto }

  return {
    tipo: 'desconhecido',
    erro: 'Não reconheci: cole a linha digitável do boleto (só números) ou o Pix copia e cola (começa com 000201).',
  }
}

/**
 * Procura boleto ou Pix dentro de um texto compartilhado qualquer.
 * Boleto: sequência longa de dígitos (com pontos/espaços/hífens) que
 * valida nos dígitos verificadores — número qualquer não passa.
 */
export function extrairCodigoPagamentoDeTexto(texto: string): CodigoPagamento | null {
  const pix = extrairPixDeTexto(texto)
  if (pix) return { tipo: 'pix', pix: interpretarPix(pix), codigo: pix }

  const candidatos = texto.match(/[\d][\d\s.-]{40,}[\d]/g) ?? []
  for (const candidato of candidatos) {
    const digitos = candidato.replace(/[\s.-]/g, '')
    if (![44, 47, 48].includes(digitos.length)) continue
    const boleto = interpretarBoleto(candidato)
    if (boleto.valido) return { tipo: 'boleto', boleto, codigo: digitos }
  }
  return null
}

/**
 * Identidade para não lançar a mesma conta duas vezes: código de barras
 * do boleto ou txid/chave+valor do Pix. Comparada com a observação dos
 * lançamentos previstos já existentes.
 */
export function identidadeCodigoPagamento(codigo: CodigoPagamento): string | null {
  if (codigo.tipo === 'boleto') return codigo.boleto.codigoBarras
  if (codigo.tipo === 'pix') {
    if (codigo.pix.txid) return `pix-txid:${codigo.pix.txid}`
    if (codigo.pix.chave && codigo.pix.valor != null) {
      return `pix:${codigo.pix.chave}|${codigo.pix.valor.toFixed(2)}`
    }
  }
  return null
}

/** Observação gravada no lançamento: identifica sem guardar o Pix inteiro. */
export function observacaoCodigoPagamento(codigo: CodigoPagamento): string {
  if (codigo.tipo === 'boleto') {
    return codigo.boleto.codigoBarras
      ? `Boleto (${codigo.boleto.tipo === 'convenio' ? 'convênio' : 'bancário'}) · código de barras ${codigo.boleto.codigoBarras}`
      : 'Boleto lançado pela linha digitável.'
  }
  if (codigo.tipo === 'pix') {
    const partes = ['Pix a pagar (lançado pelo copia e cola; pagamento feito no banco)']
    if (codigo.pix.nomeRecebedor) partes.push(`recebedor ${codigo.pix.nomeRecebedor}`)
    const identidade = identidadeCodigoPagamento(codigo)
    if (identidade) partes.push(identidade)
    return partes.join(' · ')
  }
  return 'Conta a pagar lançada por código.'
}
