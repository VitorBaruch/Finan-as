import { diasEntre } from './format'
import type { ContaFinanceira } from './types'

export interface TransacaoImportada {
  data: string // yyyy-MM-dd
  descricao: string
  valor: number // com sinal: negativo = despesa, positivo = receita
  /** Código único que o banco dá à transação (FITID do OFX, Identificador do Nubank). Ajuda a não duplicar. */
  identificadorExterno?: string
  /** Categoria que veio escrita no arquivo (fatura do Nubank antiga traz), quando houver. */
  categoriaNome?: string
}

export interface MetadadosArquivoImportacao {
  bancoCodigo?: string
  bancoNome?: string
  agencia?: string
  numeroConta?: string
  tipoContaArquivo?: 'corrente' | 'poupanca' | 'cartao'
  ehFaturaCartao: boolean
}

const BANCOS_POR_CODIGO: Record<string, string> = {
  '001': 'Banco do Brasil',
  '033': 'Santander',
  '104': 'Caixa',
  '237': 'Bradesco',
  '260': 'Nubank',
  '336': 'C6 Bank',
  '341': 'Itaú',
  '077': 'Inter',
  '290': 'PagBank',
  '323': 'Mercado Pago',
  '380': 'PicPay',
  '748': 'Sicredi',
  '756': 'Sicoob',
}

/** Palavras que identificam o banco no nome do arquivo ou no nome da conta cadastrada. */
const PALAVRAS_BANCO: { banco: string; palavras: string[] }[] = [
  { banco: 'Nubank', palavras: ['nubank', 'nu pagamentos', 'nupag'] },
  { banco: 'Itaú', palavras: ['itau'] },
  { banco: 'Bradesco', palavras: ['bradesco'] },
  { banco: 'Banco do Brasil', palavras: ['banco do brasil', 'bb '] },
  { banco: 'Santander', palavras: ['santander'] },
  { banco: 'Caixa', palavras: ['caixa economica', 'caixa '] },
  { banco: 'Inter', palavras: ['banco inter', 'inter '] },
  { banco: 'C6 Bank', palavras: ['c6 bank', 'c6bank'] },
  { banco: 'PagBank', palavras: ['pagbank', 'pagseguro'] },
  { banco: 'Mercado Pago', palavras: ['mercado pago'] },
  { banco: 'PicPay', palavras: ['picpay'] },
  { banco: 'Sicredi', palavras: ['sicredi'] },
  { banco: 'Sicoob', palavras: ['sicoob'] },
]

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Lê os bytes do arquivo do banco. Muito extrato brasileiro vem em latin1/windows-1252
 * (Itaú/Bradesco antigos): decodificar como UTF-8 quebraria os acentos ("Transferência" viraria lixo).
 * Se o cabeçalho OFX declara o charset, respeita; senão tenta UTF-8 estrito e cai para windows-1252.
 */
export function decodificarArquivoImportacao(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const inicio = new TextDecoder('windows-1252').decode(bytes.slice(0, 512))
  const charsetDeclarado = inicio.match(/CHARSET:\s*([A-Za-z0-9_-]+)/i)?.[1]?.toLowerCase()
  const encodingDeclarado = inicio.match(/encoding=["']([^"']+)["']/i)?.[1]?.toLowerCase()
  const declarado = charsetDeclarado ?? encodingDeclarado
  if (declarado && /1252|8859|latin/.test(declarado)) {
    return new TextDecoder('windows-1252').decode(bytes).replace(/^﻿/, '')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes).replace(/^﻿/, '')
  }
}

/**
 * Valor em formato brasileiro ou americano: "1.234,56", "1234.56", "-45,90", "R$ 1.234,56",
 * "(150,00)" (negativo entre parênteses), "150,00 D" (débito) / "150,00 C" (crédito).
 */
export function parseValorBR(raw: string): number | null {
  let texto = raw.replace(/[  ]/g, ' ').trim()
  if (!texto) return null

  let sinal = 1
  const marcador = texto.match(/[\s(]([DC])\)?$/i) ?? texto.match(/^([DC])[\s:]/i)
  if (marcador) {
    sinal = marcador[1].toUpperCase() === 'D' ? -1 : 1
    texto = texto.replace(/[\s(][DC]\)?$/i, '').replace(/^[DC][\s:]/i, '')
  }
  texto = texto.replace(/R\$/gi, '').replace(/\s/g, '')
  if (/^\(.*\)$/.test(texto)) {
    sinal = -1
    texto = texto.slice(1, -1)
  }
  if (texto.startsWith('-')) {
    sinal = -1
    texto = texto.slice(1)
  } else if (texto.startsWith('+')) {
    texto = texto.slice(1)
  }
  if (!/^[\d.,]+$/.test(texto)) return null

  const temVirgula = texto.includes(',')
  const temPonto = texto.includes('.')
  let normalizado: string
  if (temVirgula && temPonto) {
    // O último separador é o decimal: 1.234,56 (BR) ou 1,234.56 (US)
    normalizado =
      texto.lastIndexOf(',') > texto.lastIndexOf('.')
        ? texto.replace(/\./g, '').replace(',', '.')
        : texto.replace(/,/g, '')
  } else if (temVirgula) {
    // 1,234,567 = milhar americano; 1234,56 = decimal brasileiro
    normalizado = /^\d{1,3}(,\d{3})+$/.test(texto) ? texto.replace(/,/g, '') : texto.replace(',', '.')
  } else if (temPonto) {
    // 1.234 = milhar brasileiro; 1234.56 = decimal (Nubank usa ponto com 2 casas)
    normalizado = /^\d{1,3}(\.\d{3})+$/.test(texto) ? texto.replace(/\./g, '') : texto
  } else {
    normalizado = texto
  }

  const valor = Number(normalizado)
  return Number.isFinite(valor) ? sinal * valor : null
}

const MESES: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
}

function dataValida(ano: number, mes: number, dia: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null
  const d = new Date(ano, mes - 1, dia)
  if (d.getFullYear() !== ano || d.getMonth() !== mes - 1 || d.getDate() !== dia) return null
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Data nos formatos que os bancos brasileiros exportam: dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd, "10 dez 2026", OFX aaaammdd. */
export function parseDataBR(raw: string): string | null {
  const texto = raw.trim()
  let m = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return dataValida(Number(m[1]), Number(m[2]), Number(m[3]))
  m = texto.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/)
  if (m) return dataValida(Number(m[1]), Number(m[2]), Number(m[3]))
  m = texto.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/)
  if (m) return dataValida(Number(m[3]), Number(m[2]), Number(m[1]))
  m = texto.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})(?!\d)/)
  if (m) return dataValida(2000 + Number(m[3]), Number(m[2]), Number(m[1]))
  m = normalizarTexto(texto).match(/^(\d{1,2})\s+(?:de\s+)?([a-z]{3})[a-z]*\s+(?:de\s+)?(\d{4})/)
  if (m && MESES[m[2]]) return dataValida(Number(m[3]), MESES[m[2]], Number(m[1]))
  m = texto.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return dataValida(Number(m[1]), Number(m[2]), Number(m[3]))
  return null
}

function extrairTagOFX(texto: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}>([^<\r\n]*)`, 'i')
  const m = texto.match(regex)
  return m ? decodificarEntidades(m[1].trim()) : null
}

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

const TIPOS_DEBITO_OFX = new Set(['DEBIT', 'PAYMENT', 'FEE', 'SRVCHG', 'ATM', 'POS', 'CHECK', 'DIRECTDEBIT', 'REPEATPMT'])
const TIPOS_CREDITO_OFX = new Set(['CREDIT', 'DEP', 'DIRECTDEP', 'INT', 'DIV'])

/** Quem é o dono do arquivo OFX: banco, agência, conta e se é fatura de cartão. */
export function extrairMetadadosOFX(texto: string): MetadadosArquivoImportacao {
  const ehFaturaCartao = /<CCACCTFROM>|<CREDITCARDMSGSRSV1>/i.test(texto)
  const bancoCodigo = extrairTagOFX(texto, 'BANKID') ?? undefined
  const org = extrairTagOFX(texto, 'ORG') ?? ''
  const bancoPorOrg = PALAVRAS_BANCO.find((b) =>
    b.palavras.some((p) => normalizarTexto(org).includes(p.trim())),
  )?.banco
  const acctType = extrairTagOFX(texto, 'ACCTTYPE')?.toUpperCase()
  return {
    bancoCodigo,
    bancoNome: (bancoCodigo && BANCOS_POR_CODIGO[bancoCodigo.padStart(3, '0')]) || bancoPorOrg,
    agencia: extrairTagOFX(texto, 'BRANCHID') ?? undefined,
    numeroConta: extrairTagOFX(texto, 'ACCTID') ?? undefined,
    tipoContaArquivo: ehFaturaCartao
      ? 'cartao'
      : acctType === 'SAVINGS'
        ? 'poupanca'
        : acctType
          ? 'corrente'
          : undefined,
    ehFaturaCartao,
  }
}

/** OFX é um formato tipo SGML: tags podem não ter fechamento, então extraímos por bloco <STMTTRN>...</STMTTRN>. */
export function parseOFX(texto: string): TransacaoImportada[] {
  const { ehFaturaCartao } = extrairMetadadosOFX(texto)
  const blocos = texto.split(/<STMTTRN>/i).slice(1)
  const transacoes: TransacaoImportada[] = []

  for (const bloco of blocos) {
    const fim = bloco.search(/<\/STMTTRN>/i)
    const conteudo = fim >= 0 ? bloco.slice(0, fim) : bloco

    const dtposted = extrairTagOFX(conteudo, 'DTPOSTED') ?? extrairTagOFX(conteudo, 'DTUSER')
    const trnamt = extrairTagOFX(conteudo, 'TRNAMT')
    const nome = extrairTagOFX(conteudo, 'NAME')
    const memo = extrairTagOFX(conteudo, 'MEMO')
    const descricao =
      nome && memo && !normalizarTexto(memo).includes(normalizarTexto(nome)) && !normalizarTexto(nome).includes(normalizarTexto(memo))
        ? `${nome} — ${memo}`
        : (memo ?? nome ?? 'Sem descrição')

    if (!dtposted || !trnamt) continue
    const data = parseDataBR(dtposted)
    let valor = parseValorBR(trnamt)
    if (!data || valor === null || valor === 0) continue

    // Alguns bancos mandam o valor sem sinal e só o tipo diz se saiu ou entrou
    // (em fatura, compra costuma vir positiva com TRNTYPE DEBIT).
    const tipo = extrairTagOFX(conteudo, 'TRNTYPE')?.toUpperCase() ?? ''
    if (valor > 0 && TIPOS_DEBITO_OFX.has(tipo)) valor = -valor
    else if (valor < 0 && TIPOS_CREDITO_OFX.has(tipo) && ehFaturaCartao) valor = Math.abs(valor)

    const fitid = extrairTagOFX(conteudo, 'FITID')
    transacoes.push({
      data,
      descricao: descricao.replace(/\s+/g, ' ').trim() || 'Sem descrição',
      valor,
      ...(fitid ? { identificadorExterno: fitid } : {}),
    })
  }

  return transacoes
}

function detectarDelimitador(texto: string): string {
  const candidatos = [';', ',', '\t', '|']
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 6)
  let melhor = ','
  let melhorPontos = -1
  for (const delimitador of candidatos) {
    let pontos = 0
    for (const linha of linhas) {
      let dentroAspas = false
      for (const c of linha) {
        if (c === '"') dentroAspas = !dentroAspas
        else if (c === delimitador && !dentroAspas) pontos++
      }
    }
    if (pontos > melhorPontos) {
      melhorPontos = pontos
      melhor = delimitador
    }
  }
  return melhor
}

/** Divide um CSV em linhas de colunas: detecta o separador (; , tab |) e respeita aspas, inclusive quebra de linha dentro delas. */
export function parseCSVLinhas(texto: string): string[][] {
  const delimitador = detectarDelimitador(texto)
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let dentroAspas = false
  const fecharCampo = () => {
    linha.push(campo.trim())
    campo = ''
  }
  const fecharLinha = () => {
    fecharCampo()
    if (linha.some((c) => c.length > 0)) linhas.push(linha)
    linha = []
  }
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (dentroAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"'
          i++
        } else dentroAspas = false
      } else campo += c
      continue
    }
    if (c === '"' && campo.trim() === '') {
      dentroAspas = true
      campo = ''
    } else if (c === delimitador) fecharCampo()
    else if (c === '\n') fecharLinha()
    else if (c !== '\r') campo += c
  }
  if (campo.length > 0 || linha.length > 0) fecharLinha()
  return linhas
}

export interface MapeamentoCSV {
  colData: number
  colDescricao: number
  /** -1 quando o arquivo separa débito e crédito em colunas próprias. */
  colValor: number
  temCabecalho: boolean
  /** Primeira linha de dados (arquivos com preâmbulo antes do cabeçalho, ex.: Bradesco/Itaú). */
  linhaInicial?: number
  colDebito?: number
  colCredito?: number
  colCategoria?: number
  colIdentificador?: number
  /** Fatura de cartão: compra vem positiva e pagamento negativo — inverte para despesa/receita. */
  inverterSinal?: boolean
}

const DESCRICOES_IGNORADAS = /^(saldo (anterior|do dia|final|disponivel|em conta)|total|subtotal)/

export function linhasParaTransacoes(linhas: string[][], mapeamento: MapeamentoCSV): TransacaoImportada[] {
  const inicio = mapeamento.linhaInicial ?? (mapeamento.temCabecalho ? 1 : 0)
  const transacoes: TransacaoImportada[] = []

  for (const linha of linhas.slice(inicio)) {
    const dataRaw = linha[mapeamento.colData]
    const descricao = (linha[mapeamento.colDescricao] ?? '').replace(/\s+/g, ' ').trim()
    if (!dataRaw) continue
    if (DESCRICOES_IGNORADAS.test(normalizarTexto(descricao))) continue

    const data = parseDataBR(dataRaw)
    if (!data) continue

    let valor: number | null
    if (mapeamento.colDebito != null || mapeamento.colCredito != null) {
      const debito = mapeamento.colDebito != null ? parseValorBR(linha[mapeamento.colDebito] ?? '') : null
      const credito = mapeamento.colCredito != null ? parseValorBR(linha[mapeamento.colCredito] ?? '') : null
      valor = credito && credito !== 0 ? Math.abs(credito) : debito && debito !== 0 ? -Math.abs(debito) : null
    } else {
      valor = parseValorBR(linha[mapeamento.colValor] ?? '')
    }
    if (valor === null || valor === 0) continue
    if (mapeamento.inverterSinal) valor = -valor

    const identificador =
      mapeamento.colIdentificador != null ? linha[mapeamento.colIdentificador]?.trim() : undefined
    const categoriaNome =
      mapeamento.colCategoria != null ? linha[mapeamento.colCategoria]?.trim() : undefined
    transacoes.push({
      data,
      descricao: descricao || 'Sem descrição',
      valor,
      ...(identificador ? { identificadorExterno: identificador } : {}),
      ...(categoriaNome ? { categoriaNome } : {}),
    })
  }

  return transacoes
}

export interface MapeamentoDetectado {
  mapeamento: MapeamentoCSV
  confianca: 'alta' | 'baixa'
  /** Nome amigável do formato reconhecido, ex.: "fatura do Nubank". Null quando genérico. */
  formato: string | null
  ehFaturaCartao: boolean
}

const CABECALHOS = {
  data: ['data', 'date', 'data lancamento', 'data do lancamento', 'data transacao', 'data movimento'],
  descricao: ['descricao', 'title', 'historico', 'lancamento', 'estabelecimento', 'detalhe', 'memo', 'nome'],
  valor: ['valor', 'amount', 'valor (r$)', 'valor r$', 'montante'],
  debito: ['debito', 'debito (r$)', 'saida', 'saidas', 'debitos'],
  credito: ['credito', 'credito (r$)', 'entrada', 'entradas', 'creditos'],
  categoria: ['categoria', 'category'],
  identificador: ['identificador', 'id', 'fitid', 'documento', 'docto', 'docto.', 'num documento'],
}

function acharColuna(cabecalho: string[], nomes: string[]): number {
  const normalizado = cabecalho.map((c) => normalizarTexto(c))
  for (const nome of nomes) {
    const idx = normalizado.indexOf(nome)
    if (idx >= 0) return idx
  }
  for (const nome of nomes) {
    const idx = normalizado.findIndex((c) => c.startsWith(nome))
    if (idx >= 0) return idx
  }
  return -1
}

/**
 * Reconhece o formato do CSV pelo cabeçalho (pulando o preâmbulo que Bradesco/Itaú colocam antes)
 * para a importação não pedir mapeamento manual: Nubank conta/fatura, extrato com débito/crédito
 * separados e o genérico data/descrição/valor. Sem cabeçalho reconhecível, chuta pelas células
 * (qual coluna tem data, qual tem valor) e marca confiança baixa para a tela confirmar.
 */
export function detectarMapeamentoCSV(linhas: string[][], nomeArquivo = ''): MapeamentoDetectado {
  const nomeNorm = normalizarTexto(nomeArquivo)
  const nomeDizFatura = /fatura|cartao/.test(nomeNorm)

  for (let i = 0; i < Math.min(linhas.length, 12); i++) {
    const cabecalho = linhas[i]
    const colData = acharColuna(cabecalho, CABECALHOS.data)
    if (colData < 0) continue
    const colDescricao = acharColuna(cabecalho, CABECALHOS.descricao)
    const colValor = acharColuna(cabecalho, CABECALHOS.valor)
    const colDebito = acharColuna(cabecalho, CABECALHOS.debito)
    const colCredito = acharColuna(cabecalho, CABECALHOS.credito)
    if (colDescricao < 0 || (colValor < 0 && colDebito < 0 && colCredito < 0)) continue

    const colCategoria = acharColuna(cabecalho, CABECALHOS.categoria)
    const colIdentificador = acharColuna(cabecalho, CABECALHOS.identificador)
    const cabecalhoNorm = cabecalho.map((c) => normalizarTexto(c))
    const ehNubankFatura = cabecalhoNorm.includes('title') && cabecalhoNorm.includes('amount')
    const ehFaturaCartao = ehNubankFatura || nomeDizFatura
    const usaDebitoCredito = colValor < 0

    return {
      mapeamento: {
        colData,
        colDescricao,
        colValor: usaDebitoCredito ? -1 : colValor,
        temCabecalho: true,
        linhaInicial: i + 1,
        ...(usaDebitoCredito
          ? { colDebito: colDebito >= 0 ? colDebito : undefined, colCredito: colCredito >= 0 ? colCredito : undefined }
          : {}),
        ...(colCategoria >= 0 ? { colCategoria } : {}),
        ...(colIdentificador >= 0 && !usaDebitoCredito ? { colIdentificador } : {}),
        ...(ehFaturaCartao && !usaDebitoCredito ? { inverterSinal: true } : {}),
      },
      confianca: 'alta',
      formato: ehNubankFatura
        ? 'fatura do Nubank'
        : colIdentificador >= 0 && cabecalhoNorm.includes('descricao')
          ? 'extrato do Nubank'
          : usaDebitoCredito
            ? 'extrato com entrada e saída separadas'
            : ehFaturaCartao
              ? 'fatura de cartão'
              : null,
      ehFaturaCartao,
    }
  }

  // Sem cabeçalho: procura nas primeiras linhas qual coluna parece data e qual parece valor.
  const amostra = linhas.slice(0, 8)
  const largura = Math.max(0, ...amostra.map((l) => l.length))
  let colData = -1
  let colValor = -1
  for (let c = 0; c < largura; c++) {
    const celulas = amostra.map((l) => l[c] ?? '').filter(Boolean)
    if (celulas.length === 0) continue
    if (colData < 0 && celulas.every((v) => parseDataBR(v) !== null)) colData = c
    else if (colValor < 0 && celulas.every((v) => parseValorBR(v) !== null)) colValor = c
  }
  const colDescricao = [0, 1, 2, 3].find((c) => c !== colData && c !== colValor) ?? 1
  return {
    mapeamento: {
      colData: colData >= 0 ? colData : 0,
      colDescricao,
      colValor: colValor >= 0 ? colValor : 2,
      temCabecalho: false,
      ...(nomeDizFatura ? { inverterSinal: true } : {}),
    },
    confianca: 'baixa',
    formato: null,
    ehFaturaCartao: nomeDizFatura,
  }
}

export interface ContaSugerida {
  contaId: number
  motivo: string
}

/**
 * Tenta adivinhar de qual conta cadastrada é o arquivo: número da conta no OFX batendo com o nome
 * da conta, banco no nome do arquivo/conta, fatura caindo no cartão. Só sugere quando há um
 * vencedor claro — empate devolve null e a pessoa escolhe.
 */
export function detectarContaDoArquivo(
  arquivo: { nomeArquivo: string; metadados?: MetadadosArquivoImportacao; ehFaturaCartao?: boolean },
  contas: ContaFinanceira[],
): ContaSugerida | null {
  const ativas = contas.filter((c) => c.id != null && !c.arquivada)
  if (ativas.length === 0) return null
  if (ativas.length === 1) return { contaId: ativas[0].id!, motivo: 'é a sua única conta cadastrada' }

  const nomeArquivo = normalizarTexto(arquivo.nomeArquivo)
  const ehFatura = arquivo.ehFaturaCartao ?? arquivo.metadados?.ehFaturaCartao ?? /fatura|cartao/.test(nomeArquivo)
  const numeroArquivo = (arquivo.metadados?.numeroConta ?? '').replace(/\D/g, '')
  const bancoArquivo =
    arquivo.metadados?.bancoNome ??
    PALAVRAS_BANCO.find((b) => b.palavras.some((p) => nomeArquivo.includes(p.trim())))?.banco

  const pontuadas = ativas.map((conta) => {
    const nomeConta = normalizarTexto(conta.nome)
    const digitosConta = conta.nome.replace(/\D/g, '')
    let pontos = 0
    const motivos: string[] = []
    if (numeroArquivo.length >= 4 && digitosConta.length >= 4 && (digitosConta.includes(numeroArquivo.slice(-6)) || numeroArquivo.includes(digitosConta.slice(-6)))) {
      pontos += 100
      motivos.push('o número da conta no arquivo bate com esta conta')
    }
    if (bancoArquivo && PALAVRAS_BANCO.find((b) => b.banco === bancoArquivo)?.palavras.some((p) => nomeConta.includes(p.trim()))) {
      pontos += 50
      motivos.push(`o arquivo é do ${bancoArquivo}`)
    }
    if (ehFatura && conta.tipo === 'cartao') {
      pontos += 35
      motivos.push('o arquivo é uma fatura de cartão')
    }
    if (!ehFatura && arquivo.metadados?.tipoContaArquivo && conta.tipo === arquivo.metadados.tipoContaArquivo) {
      pontos += 15
    }
    if (ehFatura && conta.tipo !== 'cartao') pontos -= 20
    if (!ehFatura && conta.tipo === 'cartao') pontos -= 20
    return { conta, pontos, motivos }
  })

  pontuadas.sort((a, b) => b.pontos - a.pontos)
  const [primeira, segunda] = pontuadas
  if (primeira.pontos < 35) return null
  if (segunda && segunda.pontos === primeira.pontos) return null
  return { contaId: primeira.conta.id!, motivo: primeira.motivos[0] ?? 'combina com o arquivo' }
}

export interface ArquivoAnalisado {
  formato: 'ofx' | 'csv'
  transacoes: TransacaoImportada[]
  metadados: MetadadosArquivoImportacao
  /** Só no CSV: linhas cruas e mapeamento, para a pessoa ajustar as colunas se quiser. */
  linhasCSV?: string[][]
  mapeamento?: MapeamentoCSV
  mapeamentoConfianca?: 'alta' | 'baixa'
  formatoDetectado?: string | null
}

/** Ponto de entrada único: recebe nome + texto já decodificado e devolve as transações prontas para a prévia. */
export function analisarArquivoImportacao(nomeArquivo: string, texto: string): ArquivoAnalisado {
  const ehOFX = /<OFX>|<STMTTRN>|OFXHEADER/i.test(texto.slice(0, 2000)) || /\.(ofx|qfx)$/i.test(nomeArquivo)
  if (ehOFX) {
    return { formato: 'ofx', transacoes: parseOFX(texto), metadados: extrairMetadadosOFX(texto) }
  }
  const linhasCSV = parseCSVLinhas(texto)
  const detectado = detectarMapeamentoCSV(linhasCSV, nomeArquivo)
  return {
    formato: 'csv',
    transacoes: detectado.confianca === 'alta' ? linhasParaTransacoes(linhasCSV, detectado.mapeamento) : [],
    metadados: { ehFaturaCartao: detectado.ehFaturaCartao },
    linhasCSV,
    mapeamento: detectado.mapeamento,
    mapeamentoConfianca: detectado.confianca,
    formatoDetectado: detectado.formato,
  }
}

/** Resumo final em linguagem simples, do jeito que a tela mostra depois de importar. */
export function textoResumoImportacao(resumo: {
  entraram: number
  jaExistiam: number
  precisamVoce: number
  conciliados?: number
}): string {
  const partes: string[] = []
  partes.push(
    resumo.entraram === 1 ? 'entrou 1 lançamento' : `entraram ${resumo.entraram} lançamentos`,
  )
  if (resumo.conciliados) {
    partes.push(
      resumo.conciliados === 1
        ? '1 confirmou uma conta que já estava prevista'
        : `${resumo.conciliados} confirmaram contas que já estavam previstas`,
    )
  }
  if (resumo.jaExistiam > 0) {
    partes.push(
      resumo.jaExistiam === 1
        ? '1 já existia e não foi duplicado'
        : `${resumo.jaExistiam} já existiam e não foram duplicados`,
    )
  }
  if (resumo.precisamVoce > 0) {
    partes.push(
      resumo.precisamVoce === 1 ? '1 ainda precisa de você' : `${resumo.precisamVoce} ainda precisam de você`,
    )
  }
  const texto = partes.join(', ')
  return `Pronto: ${texto}.`
}

export interface DadosVelhos {
  ultimaData: string
  diasParado: number
}

/** Se o lançamento realizado mais recente é de mais de ~10 dias atrás, os dados estão velhos. */
export function avaliarDadosVelhos(
  lancamentos: { data: string; status: string }[],
  hoje: string,
  limiteDias = 10,
): DadosVelhos | null {
  const realizadas = lancamentos.filter((l) => l.status === 'realizado').map((l) => l.data)
  if (realizadas.length === 0) return null
  const ultimaData = realizadas.sort()[realizadas.length - 1]
  const diasParado = diasEntre(ultimaData, hoje)
  return diasParado > limiteDias ? { ultimaData, diasParado } : null
}

/**
 * Regra do card "seus dados param em…": aparece quando os dados estão velhos, some quando a pessoa
 * adia; com o lembrete semanal ligado ele volta depois de 7 dias, sem ele só volta quando houver
 * um lançamento mais novo que o da época em que ela dispensou (e esse também envelhecer).
 */
export function deveMostrarLembreteImportacao(estado: {
  dadosVelhos: DadosVelhos | null
  hoje: string
  lembreteSemanal: boolean
  adiadoAte?: string | null
  ultimaDataDispensada?: string | null
}): boolean {
  if (!estado.dadosVelhos) return false
  if (estado.lembreteSemanal) {
    return !estado.adiadoAte || estado.hoje >= estado.adiadoAte
  }
  return estado.ultimaDataDispensada !== estado.dadosVelhos.ultimaData
}
