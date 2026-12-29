/**
 * Interpreta Pix copia e cola (BR Code / EMV) colado, compartilhado ou lido
 * pela câmera (QR). Só LÊ o código para virar conta a pagar prevista:
 * o app nunca paga, nunca abre o banco e nunca move dinheiro.
 *
 * Valida a estrutura TLV e o CRC16 (CCITT, polinômio 0x1021, inicial
 * 0xFFFF) antes de confiar em valor/recebedor. Código com CRC errado
 * volta `valido: false` e sem valor, para a pessoa conferir em vez de
 * lançar um número errado — mesmo cuidado do boleto (domain/boleto.ts).
 *
 * Limites honestos:
 * - Pix estático não traz vencimento no código: a tela pede a data.
 * - Pix dinâmico (cobrança) traz uma URL do PSP; NÃO buscamos essa URL
 *   (sem rede, sem pagar): valor/nome podem vir vazios e a pessoa
 *   completa na prévia. O txid, quando vem, ajuda a não duplicar.
 */

export interface PixInterpretado {
  valido: boolean
  /** Chave Pix do recebedor (estático) ou URL da cobrança (dinâmico). */
  chave: string | null
  /** true quando a "chave" é a URL de uma cobrança dinâmica. */
  dinamico: boolean
  nomeRecebedor: string | null
  cidade: string | null
  /** Valor em reais quando o código traz; null = pessoa informa. */
  valor: number | null
  /** Identificador da transação (campo 62/05), quando houver. */
  txid: string | null
  /** Descrição livre do recebedor (campo 26/02), quando houver. */
  descricao: string | null
  erro: string | null
}

function erro(mensagem: string): PixInterpretado {
  return {
    valido: false,
    chave: null,
    dinamico: false,
    nomeRecebedor: null,
    cidade: null,
    valor: null,
    txid: null,
    descricao: null,
    erro: mensagem,
  }
}

/** CRC16-CCITT (0xFFFF) do BR Code, em hexadecimal maiúsculo com 4 dígitos. */
export function crc16Pix(texto: string): string {
  let crc = 0xffff
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

interface CampoTLV {
  id: string
  valor: string
}

/** Lê campos EMV (id 2 dígitos + tamanho 2 dígitos + valor). Null se quebrar. */
function lerTLV(texto: string): CampoTLV[] | null {
  const campos: CampoTLV[] = []
  let i = 0
  while (i < texto.length) {
    if (i + 4 > texto.length) return null
    const id = texto.slice(i, i + 2)
    const tamanhoTexto = texto.slice(i + 2, i + 4)
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(tamanhoTexto)) return null
    const tamanho = Number(tamanhoTexto)
    const valor = texto.slice(i + 4, i + 4 + tamanho)
    if (valor.length !== tamanho) return null
    campos.push({ id, valor })
    i += 4 + tamanho
  }
  return campos
}

function campo(campos: CampoTLV[], id: string): string | null {
  return campos.find((c) => c.id === id)?.valor ?? null
}

/** Parece um Pix copia e cola? (começa com o payload format indicator 000201). */
export function parecePix(texto: string): boolean {
  return texto.trim().startsWith('000201')
}

export function interpretarPix(entrada: string): PixInterpretado {
  // Espaço dentro do nome/cidade faz parte do código e do CRC: só
  // quebras de linha/tabulação de colagem são removidas.
  const codigo = entrada.trim().replace(/[\r\n\t]+/g, '')
  if (!codigo) return erro('Cole o Pix copia e cola.')
  if (!parecePix(codigo)) {
    return erro('Isso não parece um Pix copia e cola (ele começa com 000201). Confira se copiou o código inteiro.')
  }
  // O CRC é o campo 63, sempre no fim: "6304" + 4 hexadecimais.
  const marcadorCrc = codigo.slice(-8, -4)
  if (marcadorCrc !== '6304') {
    return erro('O código Pix está incompleto (falta o trecho final de conferência). Copie de novo, inteiro.')
  }
  const crcInformado = codigo.slice(-4).toUpperCase()
  const crcCalculado = crc16Pix(codigo.slice(0, -4))
  if (crcInformado !== crcCalculado) {
    return erro('A conferência do código Pix não bate — algum caractere foi trocado ou cortado. Copie de novo.')
  }

  const campos = lerTLV(codigo)
  if (!campos) return erro('Não consegui ler a estrutura desse código Pix. Confira se copiou inteiro.')

  // Merchant Account Information (26): GUI br.gov.bcb.pix + chave/URL.
  let chave: string | null = null
  let descricao: string | null = null
  let ehPix = false
  for (const conta of campos.filter((c) => c.id === '26')) {
    const sub = lerTLV(conta.valor)
    if (!sub) continue
    const gui = campo(sub, '00')?.toLowerCase()
    if (gui === 'br.gov.bcb.pix') {
      ehPix = true
      chave = campo(sub, '01')
      descricao = campo(sub, '02')
    }
  }
  if (!ehPix) {
    return erro('Esse código é um QR de pagamento, mas não é Pix (não traz o identificador do Banco Central).')
  }

  const valorTexto = campo(campos, '54')
  let valor: number | null = null
  if (valorTexto) {
    const numero = Number(valorTexto.replace(',', '.'))
    if (Number.isFinite(numero) && numero > 0) valor = Math.round(numero * 100) / 100
  }

  let txid: string | null = null
  const adicional = campo(campos, '62')
  if (adicional) {
    const sub = lerTLV(adicional)
    const bruto = sub ? campo(sub, '05') : null
    // "***" é o txid vazio do Pix estático: não identifica nada.
    if (bruto && bruto !== '***') txid = bruto
  }

  const dinamico = !!chave && /^https?:\/\//i.test(chave)
  return {
    valido: true,
    chave,
    dinamico,
    nomeRecebedor: campo(campos, '59')?.trim() || null,
    cidade: campo(campos, '60')?.trim() || null,
    valor,
    txid,
    descricao: descricao?.trim() || null,
    erro: null,
  }
}

/**
 * Acha um Pix copia e cola dentro de um texto compartilhado (ex.: mensagem
 * do WhatsApp com o código no meio). Devolve só o código, ou null.
 */
export function extrairPixDeTexto(texto: string): string | null {
  const inicio = texto.indexOf('000201')
  if (inicio < 0) return null
  // Cada "6304"+CRC candidato é testado: nome/cidade podem ter espaço,
  // então não dá para fechar o código só pelo conjunto de caracteres.
  for (const match of texto.slice(inicio).matchAll(/6304[0-9A-Fa-f]{4}/g)) {
    const candidato = texto.slice(inicio, inicio + (match.index ?? 0) + 8).trim()
    if (candidato.length >= 40 && interpretarPix(candidato).valido) return candidato
  }
  return null
}

/** Chave Pix mascarada para exibição/observação: reconhece sem expor inteira. */
export function mascararChavePix(chave: string | null): string | null {
  if (!chave) return null
  if (/^https?:\/\//i.test(chave)) return 'cobrança Pix (link do banco do recebedor)'
  if (chave.includes('@')) {
    const [antes, depois] = chave.split('@')
    return `${antes.slice(0, 2)}•••@${depois}`
  }
  const digitos = chave.replace(/\D/g, '')
  if (digitos.length >= 8 && digitos.length === chave.replace(/[\s.()+-]/g, '').length) {
    return `•••${digitos.slice(-4)}`
  }
  if (chave.length > 12) return `${chave.slice(0, 4)}•••${chave.slice(-4)}`
  return chave
}
