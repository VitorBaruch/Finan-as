import type { Categoria } from './types'
import { arredondarCentavos } from './dinheiro'

/**
 * Interpreta um lançamento digitado em texto livre, tipo "uber 25,90", "+ salário 3.260",
 * "mercado 1.234,56 Nicole". É uma ajuda de preenchimento, não uma verdade: a UI mostra o que
 * foi entendido e a pessoa confirma/ajusta antes de salvar.
 *
 * Regras:
 * - Valor = primeiro número do texto (aceita 1.234,56, 25.90, 25,9 e prefixo R$). Por isso
 *   "99 25,00" entende 99 como valor — quem quer dizer o app 99 escreve "99app 25" ou
 *   "corrida 99 25,00"... na dúvida, o primeiro número manda.
 * - Receita só com sinal + no começo ou palavra de entrada (salário, freelance, recebi, caiu,
 *   entrada, "pix recebido"). "pix" sozinho é despesa — pix pra alguém é o caso comum.
 * - Titular: se um nome da lista aparece no texto, sai da descrição e vira o titular.
 * - Categoria: primeiro casamento direto com o nome de uma categoria do tipo certo; depois
 *   sinônimos simples (uber → Transporte, mercado → Alimentação...). Só sugere categoria que
 *   existe na lista e é do tipo certo — nunca inventa categoria.
 */

export interface EntradaTexto {
  valor: number | null
  descricao: string
  tipo: 'receita' | 'despesa'
  titular: string | null
  categoriaSugeridaId: number | null
}

/** Remove acentos e baixa a caixa, pra comparar "Ônibus" com "onibus". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

const VARIANTES: Record<string, string> = {
  a: 'aáàâãä',
  e: 'eéèêë',
  i: 'iíìîï',
  o: 'oóòôõö',
  u: 'uúùûü',
  c: 'cç',
  n: 'nñ',
}

/** Regex que casa `termo` no texto original ignorando acento/caixa, só como palavra inteira. */
function regexPalavra(termo: string): RegExp {
  const corpo = [...normalizar(termo)]
    .map((ch) => {
      if (VARIANTES[ch]) return `[${VARIANTES[ch]}]`
      if (ch === ' ') return '\\s+'
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  return new RegExp(`(?<![\\p{L}\\p{N}])${corpo}(?![\\p{L}\\p{N}])`, 'iu')
}

function contemPalavra(textoNormalizado: string, termo: string): boolean {
  return regexPalavra(termo).test(textoNormalizado)
}

const PALAVRAS_RECEITA = ['salario', 'freelance', 'recebi', 'caiu', 'entrada', 'pix recebido']

/**
 * Sinônimo no texto → nomes/grupos de categoria aceitos (normalizados, casamento por conter).
 * Só vale pra despesa: "mercado" numa receita não sugere Alimentação.
 */
const SINONIMOS: { termos: string[]; alvos: string[] }[] = [
  { termos: ['uber', '99', 'onibus', 'combustivel'], alvos: ['transporte'] },
  { termos: ['mercado', 'ifood', 'restaurante'], alvos: ['alimentacao'] },
  { termos: ['aluguel'], alvos: ['moradia'] },
  { termos: ['luz', 'agua', 'internet'], alvos: ['contas da casa', 'casa', 'contas', 'moradia'] },
  { termos: ['faculdade'], alvos: ['educacao', 'estudos'] },
]

// Primeiro número: 1.234,56 | 1.234 | 25,90 | 25.90 | 25 — com R$ opcional grudado.
const REGEX_VALOR = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i

function parseNumero(bruto: string): number {
  if (bruto.includes(',')) return Number(bruto.replace(/\./g, '').replace(',', '.'))
  if (/^\d{1,3}(\.\d{3})+$/.test(bruto)) return Number(bruto.replace(/\./g, ''))
  return Number(bruto)
}

export function interpretarTextoLancamento(
  texto: string,
  categorias: Categoria[],
  titulares: string[],
): EntradaTexto {
  const original = texto.trim()
  const normalizado = normalizar(original)

  const tipo: 'receita' | 'despesa' =
    original.startsWith('+') || PALAVRAS_RECEITA.some((p) => contemPalavra(normalizado, p))
      ? 'receita'
      : 'despesa'

  // Valor e sua remoção da descrição.
  let valor: number | null = null
  let resto = original
  const match = original.match(REGEX_VALOR)
  if (match && match.index != null) {
    const numero = parseNumero(match[1])
    valor = Number.isFinite(numero) ? arredondarCentavos(numero) : null
    resto = original.slice(0, match.index) + ' ' + original.slice(match.index + match[0].length)
  }

  // Titular: nome mais longo primeiro ("Maria Clara" antes de "Maria").
  let titular: string | null = null
  const ordenados = [...titulares].filter(Boolean).sort((a, b) => b.length - a.length)
  for (const nome of ordenados) {
    const regex = regexPalavra(nome)
    if (regex.test(resto)) {
      titular = nome
      resto = resto.replace(regex, ' ')
      break
    }
  }

  // Categoria sugerida: nome direto (mais longo primeiro) e depois sinônimos.
  const doTipo = categorias.filter((c) => c.tipo === tipo && c.id != null)
  let categoriaSugeridaId: number | null = null
  const porNome = [...doTipo].sort((a, b) => b.nome.length - a.nome.length)
  for (const categoria of porNome) {
    if (contemPalavra(normalizado, categoria.nome)) {
      categoriaSugeridaId = categoria.id!
      break
    }
  }
  if (categoriaSugeridaId === null && tipo === 'despesa') {
    for (const { termos, alvos } of SINONIMOS) {
      if (!termos.some((t) => contemPalavra(normalizado, t))) continue
      // Alvos em ordem de preferência: "luz" prefere "Contas da Casa" a "Moradia", se as duas existirem.
      let achada: Categoria | undefined
      for (const alvo of alvos) {
        achada = doTipo.find(
          (c) => normalizar(c.nome).includes(alvo) || normalizar(c.grupo ?? '').includes(alvo),
        )
        if (achada) break
      }
      if (achada) {
        categoriaSugeridaId = achada.id!
        break
      }
    }
  }

  // Descrição limpa: sem sinais de +/-, sem pontuação solta nas pontas, espaços colapsados.
  let descricao = resto
    .replace(/\s+/g, ' ')
    .replace(/^[\s+\-–—,.;:]+/, '')
    .replace(/[\s\-–—,.;:]+$/, '')
    .trim()
  if (descricao) descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1)

  return { valor, descricao, tipo, titular, categoriaSugeridaId }
}
