import { sugerirCategoriaComConfianca } from './categorizacao'
import { arredondarCentavos } from './dinheiro'
import { interpretarTextoLancamento, type EntradaTexto } from './parseTexto'
import type { Categoria, Lancamento, RegraCategorizacao } from './types'

/**
 * Lançamento falado: "Uber vinte reais", "Supermercado quinze reais",
 * "Escola duzentos reais", "recebi mil e duzentos do freelance".
 * O reconhecimento de voz é do navegador; aqui só entra o texto transcrito.
 *
 * O valor pode vir em número ("Uber 20 reais" — o Chrome costuma transcrever
 * assim) ou por extenso ("vinte e cinco reais e cinquenta centavos").
 * Descrição, tipo e titular reaproveitam o parse de texto; a categoria vem
 * do mesmo motor da categorização automática (regra, memória da loja,
 * dicionário), para "supermercado" cair em Alimentação sem ninguém escolher.
 */

const UNIDADES: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19,
}
const DEZENAS: Record<string, number> = {
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90,
}
const CENTENAS: Record<string, number> = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300,
  trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500,
  quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700,
  setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900,
  novecentas: 900,
}
const ESCALAS: Record<string, number> = { mil: 1_000, milhao: 1_000_000, milhoes: 1_000_000 }

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

function ehPalavraNumero(token: string): boolean {
  return token in UNIDADES || token in DEZENAS || token in CENTENAS || token in ESCALAS
}

/**
 * Valor de uma sequência por extenso já validada como palavras-número
 * ("mil e duzentos e trinta e cinco" = 1235). Devolve null se a sequência
 * não faz sentido como número ("vinte vinte", "mil mil").
 */
export function valorPorExtenso(tokens: string[]): number | null {
  const palavras = tokens.filter((t) => t !== 'e')
  if (palavras.length === 0 || !palavras.every(ehPalavraNumero)) return null
  let total = 0
  let grupo = 0
  let ultimaEscala = Infinity
  let ultimoTipo = 0 // 1 centena, 2 dezena, 3 unidade — dentro do grupo, só desce
  for (const palavra of palavras) {
    if (palavra in ESCALAS) {
      const escala = ESCALAS[palavra]
      if (escala >= ultimaEscala) return null
      total += (grupo === 0 ? 1 : grupo) * escala
      grupo = 0
      ultimaEscala = escala
      ultimoTipo = 0
    } else if (palavra in CENTENAS) {
      if (ultimoTipo >= 1) return null
      grupo += CENTENAS[palavra]
      ultimoTipo = 1
    } else if (palavra in DEZENAS) {
      if (ultimoTipo >= 2) return null
      grupo += DEZENAS[palavra]
      ultimoTipo = 2
    } else {
      if (ultimoTipo >= 3) return null
      // "dez" depois de dezena ("vinte e dez") não é número falado válido.
      if (ultimoTipo === 2 && UNIDADES[palavra] >= 10) return null
      grupo += UNIDADES[palavra]
      ultimoTipo = 3
    }
  }
  return total + grupo
}

export interface ValorFalado {
  valor: number
  /** Texto sem o valor (e sem "reais/centavos"), para virar descrição. */
  resto: string
}

/**
 * Acha o valor falado no texto. Prefere a sequência colada em
 * "reais/centavos" ("loja dois irmãos vinte reais" = 20, não 2); sem isso,
 * a última sequência por extenso ou o número digitado/transcrito.
 */
export function extrairValorFalado(texto: string): ValorFalado | null {
  const original = texto.trim()
  if (!original) return null
  const tokensOriginais = original.split(/\s+/)
  const tokens = tokensOriginais.map((t) => normalizar(t).replace(/[^a-z0-9.,]/g, ''))

  const montar = (valor: number, de: number, ate: number): ValorFalado => ({
    valor: arredondarCentavos(valor),
    resto: [...tokensOriginais.slice(0, de), ...tokensOriginais.slice(ate)]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
  })

  // Sequências por extenso (palavras-número ligadas por "e").
  interface Sequencia { de: number; ate: number; valor: number }
  const sequencias: Sequencia[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (!ehPalavraNumero(tokens[i])) continue
    let fim = i
    while (
      fim + 1 < tokens.length &&
      (ehPalavraNumero(tokens[fim + 1]) || (tokens[fim + 1] === 'e' && ehPalavraNumero(tokens[fim + 2] ?? '')))
    ) {
      fim += tokens[fim + 1] === 'e' ? 2 : 1
    }
    const valor = valorPorExtenso(tokens.slice(i, fim + 1))
    if (valor != null && valor > 0) sequencias.push({ de: i, ate: fim + 1, valor })
    i = fim
  }

  const ehReais = (t: string | undefined) => t === 'reais' || t === 'real'
  const ehCentavos = (t: string | undefined) => t === 'centavos' || t === 'centavo'

  // "cinquenta centavos" sozinho, ou "vinte reais e cinquenta (centavos)".
  for (const seq of sequencias) {
    if (ehCentavos(tokens[seq.ate])) {
      return montar(seq.valor / 100, seq.de, seq.ate + 1)
    }
    if (ehReais(tokens[seq.ate])) {
      let ate = seq.ate + 1
      let valor = seq.valor
      // "...reais e cinquenta centavos" / "...reais e cinquenta"
      const proxima = sequencias.find((s) => s.de === ate + 1 && tokens[ate] === 'e')
      if (proxima && proxima.valor < 100) {
        valor += proxima.valor / 100
        ate = proxima.ate + (ehCentavos(tokens[proxima.ate]) ? 1 : 0)
      }
      return montar(valor, seq.de, ate)
    }
  }

  // Número transcrito em dígitos, com ou sem "reais": "Uber 20 reais", "25,90".
  const matchDigitos = original.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i)
  if (matchDigitos && matchDigitos.index != null) {
    const bruto = matchDigitos[1]
    const valor = bruto.includes(',')
      ? Number(bruto.replace(/\./g, '').replace(',', '.'))
      : /^\d{1,3}(\.\d{3})+$/.test(bruto)
        ? Number(bruto.replace(/\./g, ''))
        : Number(bruto)
    if (Number.isFinite(valor) && valor > 0) {
      let resto = original.slice(0, matchDigitos.index) + ' ' + original.slice(matchDigitos.index + matchDigitos[0].length)
      resto = resto.replace(/\b(reais|real|centavos?)\b/gi, ' ').replace(/\s+/g, ' ').trim()
      return { valor: arredondarCentavos(valor), resto }
    }
  }

  // Sem "reais": última sequência por extenso ("Uber vinte", "escola duzentos").
  const ultima = sequencias[sequencias.length - 1]
  if (ultima) return montar(ultima.valor, ultima.de, ultima.ate)
  return null
}

const VERBOS_ENCHIMENTO = [
  'gastei', 'paguei', 'comprei', 'lancei', 'lancar', 'anota', 'anotar',
  'registra', 'registrar', 'coloca', 'poe', 'foi', 'deu',
]

export interface FalaInterpretada extends EntradaTexto {
  /** Por que a categoria foi sugerida, em linguagem simples. */
  motivoCategoria: string | null
}

/**
 * Interpreta a fala inteira: valor (número ou extenso), descrição limpa,
 * tipo, titular citado e categoria pelo motor de categorização automática.
 */
export function interpretarFalaLancamento(
  texto: string,
  categorias: Categoria[],
  titulares: string[],
  contexto: { regras?: RegraCategorizacao[]; historico?: Lancamento[] } = {},
): FalaInterpretada {
  const falado = extrairValorFalado(texto)
  const base = interpretarTextoLancamento(falado ? falado.resto : texto, categorias, titulares)

  let descricao = base.descricao
  // "gastei no uber" / "paguei a escola": verbo de enchimento e preposição solta saem.
  const palavras = descricao.split(/\s+/)
  while (
    palavras.length > 1 &&
    (VERBOS_ENCHIMENTO.includes(normalizar(palavras[0])) ||
      ['no', 'na', 'em', 'de', 'do', 'da', 'para', 'pra', 'o', 'a'].includes(normalizar(palavras[0])))
  ) {
    palavras.shift()
  }
  descricao = palavras.join(' ')
  if (descricao) descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1)

  const valor = falado?.valor ?? base.valor
  let categoriaSugeridaId = base.categoriaSugeridaId
  let motivoCategoria: string | null = categoriaSugeridaId ? 'pelo que você falou' : null
  if (descricao && valor != null) {
    const sugestao = sugerirCategoriaComConfianca({
      descricao,
      valor: base.tipo === 'despesa' ? -valor : valor,
      regras: contexto.regras ?? [],
      historico: contexto.historico ?? [],
      categorias,
    })
    // O motor (regra/memória/dicionário) vence o sinônimo simples do parse
    // de texto quando tem certeza; sem certeza, mantém o palpite do texto.
    if (sugestao.categoriaId != null && (sugestao.nivel === 'certa' || categoriaSugeridaId == null)) {
      categoriaSugeridaId = sugestao.categoriaId
      motivoCategoria = sugestao.motivo
    }
  }

  return { ...base, valor, descricao, categoriaSugeridaId, motivoCategoria }
}
