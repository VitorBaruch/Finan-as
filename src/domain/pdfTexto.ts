/**
 * Leitura de texto de PDF no aparelho, sem biblioteca nova e sem enviar o
 * arquivo para servidor nenhum.
 *
 * Cobre o PDF "de verdade" que Serasa/Registrato geram: texto embutido em
 * fluxos (streams), comprimidos com FlateDecode ou não, desenhado com os
 * operadores Tj/TJ/'/" e strings literais ou hexadecimais. Não cobre PDF
 * escaneado (imagem), PDF com senha nem fonte com codificação exótica sem
 * ToUnicode — nesses casos devolve texto vazio/curto e a tela oferece os
 * outros caminhos (foto com OCR, colar o texto ou informar à mão), em vez
 * de fingir que leu.
 *
 * A descompressão usa DecompressionStream do navegador ('deflate' é o
 * formato zlib do FlateDecode). Onde ela não existe, só os fluxos sem
 * compressão são lidos.
 */

const MAX_BYTES_PDF = 15 * 1024 * 1024

function decodificarBytesWinAnsi(bytes: Uint8Array): string {
  // Latin-1 cobre o WinAnsiEncoding dos relatórios brasileiros bem o
  // bastante para o parser (acentos viram ç/ã/é corretos).
  let texto = ''
  for (const byte of bytes) texto += String.fromCharCode(byte)
  return texto
}

function decodificarHexUtf16OuAnsi(hex: string): string {
  const limpo = hex.replace(/\s+/g, '')
  const bytes = new Uint8Array(Math.floor(limpo.length / 2))
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(limpo.slice(i * 2, i * 2 + 2), 16)
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let texto = ''
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      texto += String.fromCharCode((bytes[i] << 8) | bytes[i + 1])
    }
    return texto
  }
  // Sem BOM, mas com cara de UTF-16BE (metade dos bytes zerada).
  if (bytes.length >= 4 && bytes.filter((_, i) => i % 2 === 0).every((b) => b === 0)) {
    let texto = ''
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      texto += String.fromCharCode((bytes[i] << 8) | bytes[i + 1])
    }
    return texto
  }
  return decodificarBytesWinAnsi(bytes)
}

/** Desescapa string literal de PDF: \( \) \\ \n \r \t e octais \ddd. */
export function desescaparStringPdf(bruta: string): string {
  return bruta.replace(/\\(.)|\\([0-7]{1,3})/gs, (_todo, simples: string, octal: string) => {
    if (octal) return String.fromCharCode(parseInt(octal, 8))
    switch (simples) {
      case 'n':
        return '\n'
      case 'r':
        return '\r'
      case 't':
        return '\t'
      case 'b':
        return '\b'
      case 'f':
        return '\f'
      case '\n':
      case '\r':
        return ''
      default:
        return simples
    }
  })
}

/**
 * Extrai o texto de um fluxo de conteúdo PDF já descomprimido (latin-1).
 * Operadores de posicionamento (Td/TD/T*) viram quebra de linha; TJ com
 * deslocamento grande vira espaço. Exportado para teste.
 */
export function extrairTextoDeFluxoPdf(fluxo: string): string {
  const partes: string[] = []
  // Tokens relevantes: string literal, string hex, número, operador.
  const token =
    /\[|\]|\((?:\\.|[^\\()])*\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)|([A-Za-z'"*]{1,3})/g
  let pilha: (string | number)[] = []
  let dentroArray = false
  let arrayAtual: (string | number)[] = []

  const empurrar = (valor: string | number) => {
    if (dentroArray) arrayAtual.push(valor)
    else pilha.push(valor)
  }

  let m: RegExpExecArray | null
  while ((m = token.exec(fluxo)) !== null) {
    const [inteiro, hex, numero, operador] = m
    if (inteiro === '[') {
      dentroArray = true
      arrayAtual = []
      continue
    }
    if (inteiro === ']') {
      dentroArray = false
      pilha.push(arrayAtual as unknown as string)
      continue
    }
    if (inteiro.startsWith('(')) {
      empurrar(desescaparStringPdf(inteiro.slice(1, -1)))
      continue
    }
    if (hex !== undefined) {
      empurrar(decodificarHexUtf16OuAnsi(hex))
      continue
    }
    if (numero !== undefined) {
      empurrar(Number(numero))
      continue
    }
    if (!operador) continue

    switch (operador) {
      case 'Tj':
      case "'":
      case '"': {
        const texto = [...pilha].reverse().find((v) => typeof v === 'string')
        if (typeof texto === 'string') partes.push(texto)
        if (operador !== 'Tj') partes.push('\n')
        break
      }
      case 'TJ': {
        const array = [...pilha].reverse().find((v) => Array.isArray(v)) as
          | (string | number)[]
          | undefined
        if (array) {
          for (const item of array) {
            if (typeof item === 'string') partes.push(item)
            // Deslocamento negativo grande = espaço entre palavras.
            else if (typeof item === 'number' && item < -120) partes.push(' ')
          }
        }
        break
      }
      case 'Td':
      case 'TD':
      case 'T*':
        partes.push('\n')
        break
      default:
        break
    }
    pilha = []
  }
  return partes
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function descomprimirFlate(dados: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null
  for (const formato of ['deflate', 'deflate-raw'] as const) {
    try {
      const fluxo = new Blob([dados as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream(formato))
      const buffer = await new Response(fluxo).arrayBuffer()
      if (buffer.byteLength > 0) return new Uint8Array(buffer)
    } catch {
      // Tenta o próximo formato; PDF inválido cai no retorno null.
    }
  }
  return null
}

export interface ResultadoPdfTexto {
  texto: string
  /** Verdadeiro quando quase nada foi lido (escaneado, senha, fonte exótica). */
  leituraFraca: boolean
  fluxosLidos: number
}

/**
 * Lê o texto de um PDF (Blob/File) inteiramente no aparelho.
 * Lança erro claro para arquivo grande demais ou que não é PDF.
 */
export async function extrairTextoPdf(arquivo: Blob): Promise<ResultadoPdfTexto> {
  if (arquivo.size > MAX_BYTES_PDF) {
    throw new Error('Esse PDF é grande demais para ler aqui (limite de 15 MB). Baixe o relatório de novo no canal oficial ou cole o texto.')
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const cabecalho = decodificarBytesWinAnsi(bytes.slice(0, 8))
  if (!cabecalho.startsWith('%PDF-')) {
    throw new Error('Esse arquivo não parece um PDF. Confira o arquivo baixado no canal oficial.')
  }
  const bruto = decodificarBytesWinAnsi(bytes)
  if (/\/Encrypt\b/.test(bruto.slice(0, 200_000))) {
    return { texto: '', leituraFraca: true, fluxosLidos: 0 }
  }

  const textos: string[] = []
  let fluxosLidos = 0
  const marcador = /stream\r?\n/g
  let m: RegExpExecArray | null
  while ((m = marcador.exec(bruto)) !== null) {
    const inicio = m.index + m[0].length
    const fim = bruto.indexOf('endstream', inicio)
    if (fim < 0) break
    // O dicionário do objeto fica logo antes do stream: é ele que diz se
    // há FlateDecode. Imagem embutida (DCTDecode/JPX) não é texto.
    const dicionario = bruto.slice(Math.max(0, m.index - 600), m.index)
    if (/DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode/.test(dicionario)) continue
    let dados = bytes.slice(inicio, fim)
    // Remove a quebra de linha que antecede endstream.
    while (dados.length && (dados[dados.length - 1] === 0x0a || dados[dados.length - 1] === 0x0d)) {
      dados = dados.slice(0, -1)
    }
    let conteudo: string | null = null
    if (/FlateDecode/.test(dicionario)) {
      const descomprimido = await descomprimirFlate(dados)
      if (descomprimido) conteudo = decodificarBytesWinAnsi(descomprimido)
    } else {
      conteudo = decodificarBytesWinAnsi(dados)
    }
    if (!conteudo || !/\b(Tj|TJ)\b/.test(conteudo)) continue
    const texto = extrairTextoDeFluxoPdf(conteudo)
    if (texto) {
      textos.push(texto)
      fluxosLidos += 1
    }
  }

  const texto = textos.join('\n')
  return { texto, leituraFraca: texto.replace(/\s/g, '').length < 40, fluxosLidos }
}
