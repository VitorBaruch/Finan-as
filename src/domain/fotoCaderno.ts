import { categorizarPorRegra } from './categorizacao'
import { normalizarTexto } from './importacao'
import type { Categoria, RegraCategorizacao } from './types'
import type { RegistroPonto } from './ponto'

/**
 * Foto do caderno/comprovante e do cartão de ponto — parser do texto
 * reconhecido pelo OCR (2026-12-26).
 *
 * Pedido do Vitor: fotografar a anotação ("Pagamento dia 30/12" com a
 * lista Duda R$2.035, Alessandra 100, Água 180, +R$4.200…) e o app
 * deixar tudo pré-preparado para ele aprovar. Nada entra sem aprovar:
 * o parser só monta a prévia editável, com confiança por linha e
 * campo duvidoso destacado. Letra à mão é o caso difícil do OCR —
 * por isso o texto bruto fica visível/editável e dá para reprocessar.
 *
 * Dois modos, detectados pelo conteúdo (a tela deixa trocar):
 * - 'lista': título com data vira vencimento; linha nome+valor vira
 *   conta a pagar prevista; linha com "+" vira receita prevista.
 * - 'ponto': tabela dia/entrada/intervalo/saída do cartão de ponto
 *   vira dias para gravar em Meu trabalho, sem duplicar dia lançado.
 */

export interface LinhaOcr {
  texto: string
  /** Confiança do OCR na linha, 0–100 (null quando o motor não informa). */
  confianca: number | null
}

export type ModoFoto = 'lista' | 'ponto'

export interface ItemFotoLista {
  descricao: string
  valor: number
  tipo: 'despesa' | 'receita'
  /** Vencimento ISO (yyyy-MM-dd). */
  data: string
  categoriaSugeridaId: number | null
  confianca: number | null
  duvidoso: boolean
  motivos: string[]
  linhaOriginal: string
}

export interface ResultadoFotoLista {
  titulo: string | null
  dataVencimento: string
  itens: ItemFotoLista[]
  totalDespesas: number
  totalReceitas: number
  linhasIgnoradas: string[]
}

export interface DiaFotoPonto {
  data: string
  entrada?: string
  saidaAlmoco?: string
  voltaAlmoco?: string
  saida?: string
  confianca: number | null
  duvidoso: boolean
  motivos: string[]
  linhaOriginal: string
}

export interface ResultadoFotoPonto {
  dias: DiaFotoPonto[]
  linhasIgnoradas: string[]
}

/** Confiança abaixo disto = linha duvidosa, destacar para conferir. */
export const CONFIANCA_MINIMA = 70

function iso(ano: number, mes: number, dia: number): string {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

function dataValida(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false
  const d = new Date(ano, mes - 1, dia)
  return d.getFullYear() === ano && d.getMonth() === mes - 1 && d.getDate() === dia
}

/**
 * Data do título ("30/12", "30/12/2026", "dia 30"): ano atual; se já
 * passou há mais de uma semana, assume o ano seguinte (conta a pagar
 * é para frente). Sem data no texto, vence hoje.
 */
export function interpretarDataTitulo(textoBruto: string, hoje: Date): string | null {
  // Confusão comum do OCR: letra O colada em dígito é zero ("3O/12").
  const texto = textoBruto.replace(/(?<=\d)[Oo]|[Oo](?=\d)/g, '0')
  const completo = texto.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (completo) {
    const dia = Number(completo[1])
    const mes = Number(completo[2])
    let ano = Number(completo[3])
    if (ano < 100) ano += 2000
    return dataValida(ano, mes, dia) ? iso(ano, mes, dia) : null
  }
  const diaMes = texto.match(/(\d{1,2})[/.-](\d{1,2})(?!\d)/)
  if (diaMes) {
    const dia = Number(diaMes[1])
    const mes = Number(diaMes[2])
    if (!dataValida(hoje.getFullYear(), mes, dia)) return null
    let ano = hoje.getFullYear()
    const candidata = new Date(ano, mes - 1, dia)
    const seteDiasAtras = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 7)
    if (candidata < seteDiasAtras) ano += 1
    return iso(ano, mes, dia)
  }
  const soDia = texto.match(/\bdia\s+(\d{1,2})\b/i)
  if (soDia) {
    const dia = Number(soDia[1])
    let ano = hoje.getFullYear()
    let mes = hoje.getMonth() + 1
    if (dia < hoje.getDate() - 7) {
      mes += 1
      if (mes > 12) {
        mes = 1
        ano += 1
      }
    }
    return dataValida(ano, mes, dia) ? iso(ano, mes, dia) : null
  }
  return null
}

/**
 * Valor no fim da linha, formato brasileiro: "2.035" é dois mil e
 * trinta e cinco, "2.035,50" idem com centavos, "100" é cem.
 * Corrige confusões comuns do OCR dentro do número (O→0, l/I→1).
 */
export function interpretarValor(texto: string): { valor: number; ambiguo: boolean } | null {
  // Só o trecho final que parece número: corrigir confusão do OCR no
  // texto inteiro comia letra do nome ("Sol 100" viraria 1100).
  // Dentro do trecho: O→0, l/I/|→1 e S→5 ("1.2S0", "18O", "149,9O").
  const trecho = texto.trim().match(/[0-9][0-9OoSs.,lI| ]*$/)
  if (!trecho) return null
  const limpo = trecho[0]
    .replace(/[Oo]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/\s/g, '')
  const match = limpo.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d+\.\d{1,2})$/)
  if (!match) return null
  const bruto = match[1]
  let valor: number
  let ambiguo = false
  if (bruto.includes(',')) {
    valor = Number(bruto.replace(/\./g, '').replace(',', '.'))
  } else if (/^\d{1,3}(\.\d{3})+$/.test(bruto)) {
    valor = Number(bruto.replace(/\./g, ''))
    // "2.035" também poderia ser 2,035 — em lista de contas, milhar.
    ambiguo = true
  } else if (bruto.includes('.')) {
    valor = Number(bruto)
    ambiguo = true
  } else {
    valor = Number(bruto)
  }
  if (!Number.isFinite(valor) || valor <= 0) return null
  return { valor, ambiguo }
}

const PALAVRAS_CATEGORIA: { palavras: string[]; grupos: string[] }[] = [
  { palavras: ['agua', 'luz', 'energia', 'internet', 'telefone', 'celular', 'aluguel', 'condominio', 'gas'], grupos: ['moradia', 'casa', 'contas'] },
  { palavras: ['carro', 'combustivel', 'gasolina', 'onibus', 'uber', 'transporte', 'estacionamento'], grupos: ['transporte'] },
  { palavras: ['mercado', 'feira', 'acougue', 'padaria'], grupos: ['alimentacao', 'mercado'] },
  { palavras: ['faculdade', 'escola', 'curso', 'mensalidade'], grupos: ['educacao', 'estudos'] },
  { palavras: ['farmacia', 'remedio', 'medico', 'saude'], grupos: ['saude'] },
]

function sugerirCategoria(
  descricao: string,
  tipo: 'despesa' | 'receita',
  categorias: Categoria[],
  regras: RegraCategorizacao[],
): number | null {
  const porRegra = categorizarPorRegra(descricao, regras)
  if (porRegra != null) {
    const categoria = categorias.find((c) => c.id === porRegra)
    if (categoria && categoria.tipo === tipo) return porRegra
  }
  const texto = normalizarTexto(descricao)
  for (const { palavras, grupos } of PALAVRAS_CATEGORIA) {
    if (!palavras.some((p) => texto.includes(p))) continue
    const categoria = categorias.find(
      (c) =>
        c.tipo === tipo &&
        grupos.some(
          (g) => normalizarTexto(c.grupo).includes(g) || normalizarTexto(c.nome).includes(g),
        ),
    )
    if (categoria?.id != null) return categoria.id
  }
  const padrao = categorias.find(
    (c) => c.tipo === tipo && /outr/.test(normalizarTexto(c.nome)),
  )
  return padrao?.id ?? categorias.find((c) => c.tipo === tipo)?.id ?? null
}

function limparDescricao(texto: string): string {
  return texto
    .replace(/^[+\-•·*]+\s*/, '')
    .replace(/\bR[S$]$/i, '')
    .replace(/[:\-–—=]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Lista do caderno: título com data + linhas nome/valor.
 * Linha com "+" é receita; sem "+" é conta a pagar (despesa prevista).
 */
export function interpretarFotoLista(
  linhas: LinhaOcr[],
  opcoes: {
    hoje?: Date
    categorias?: Categoria[]
    regras?: RegraCategorizacao[]
  } = {},
): ResultadoFotoLista {
  const hoje = opcoes.hoje ?? new Date()
  const categorias = opcoes.categorias ?? []
  const regras = opcoes.regras ?? []
  let titulo: string | null = null
  let dataVencimento = iso(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate())
  const itens: ItemFotoLista[] = []
  const linhasIgnoradas: string[] = []

  for (const linha of linhas) {
    const texto = linha.texto.trim()
    if (!texto) continue

    // Título: fala de pagamento/vencimento ou só tem data, sem valor de lista.
    const dataTitulo = interpretarDataTitulo(texto, hoje)
    const ehTitulo =
      dataTitulo != null &&
      (/pagamento|vencimento|contas|pagar/i.test(texto) || !interpretarValor(texto.replace(/R[S$](?=\s*[0-9Oo])/gi, '')))
    if (ehTitulo && itens.length === 0) {
      titulo = texto
      dataVencimento = dataTitulo
      continue
    }

    const receita = /^\s*\+/.test(texto) || /\+\s*R[S$]/i.test(texto)
    const semSimbolos = texto.replace(/R[S$](?=\s*[0-9Oo])/gi, ' ').trim()
    const valorInfo = interpretarValor(semSimbolos)
    if (!valorInfo) {
      linhasIgnoradas.push(texto)
      continue
    }
    // Descrição é o que vem antes do valor.
    const posValor = semSimbolos.search(/[0-9][0-9OoSs.,lI| ]*$/)
    let descricao = limparDescricao(posValor > 0 ? semSimbolos.slice(0, posValor) : '')
    if (!descricao) descricao = receita ? 'Receita' : 'Conta a pagar'

    const motivos: string[] = []
    if (linha.confianca != null && linha.confianca < CONFIANCA_MINIMA) {
      motivos.push(`leitura fraca (${Math.round(linha.confianca)}%) — confira nome e valor`)
    }
    if (valorInfo.ambiguo) motivos.push('valor pode ser milhar ou decimal — confira')
    if (descricao === 'Receita' || descricao === 'Conta a pagar') {
      motivos.push('sem nome na linha — complete a descrição')
    }

    itens.push({
      descricao,
      valor: valorInfo.valor,
      tipo: receita ? 'receita' : 'despesa',
      data: dataVencimento,
      categoriaSugeridaId: sugerirCategoria(descricao, receita ? 'receita' : 'despesa', categorias, regras),
      confianca: linha.confianca,
      duvidoso: motivos.length > 0,
      motivos,
      linhaOriginal: texto,
    })
  }

  return {
    titulo,
    dataVencimento,
    itens,
    totalDespesas: itens.filter((i) => i.tipo === 'despesa').reduce((s, i) => s + i.valor, 0),
    totalReceitas: itens.filter((i) => i.tipo === 'receita').reduce((s, i) => s + i.valor, 0),
    linhasIgnoradas,
  }
}

/** Horários da linha: "9:00", "13:17", "7h58", "13h11–14h11". */
export function extrairHorarios(texto: string): string[] {
  const horarios: string[] = []
  // O colado em horário é zero do OCR: "9hOO", "13:1O".
  const regex = /([0-9Oo]{1,2})[:hH]([0-9Oo]{2})/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(texto)) !== null) {
    const hora = Number(match[1].replace(/[Oo]/g, '0'))
    const minuto = Number(match[2].replace(/[Oo]/g, '0'))
    if (hora > 23 || minuto > 59) continue
    horarios.push(`${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`)
  }
  return horarios
}

/**
 * Cartão de ponto: linhas "21 9:00 13:17 14:17 18:00" (dia + entrada,
 * saída almoço, volta, saída). Aceita data completa ou só o dia, com
 * mês/ano de referência (padrão: mês atual; dia maior que hoje há
 * mais de uma semana cai no mês anterior, cartão é do passado).
 */
export function interpretarFotoPonto(
  linhas: LinhaOcr[],
  opcoes: { hoje?: Date; mesReferencia?: string } = {},
): ResultadoFotoPonto {
  const hoje = opcoes.hoje ?? new Date()
  const dias: DiaFotoPonto[] = []
  const linhasIgnoradas: string[] = []

  for (const linha of linhas) {
    const texto = linha.texto.trim()
    if (!texto) continue
    const horarios = extrairHorarios(texto)
    if (horarios.length === 0) {
      linhasIgnoradas.push(texto)
      continue
    }

    // Data: completa, dia/mês ou só o dia no começo da linha.
    // O colado em dígito é zero do OCR ("2l" não; "3O/12" sim).
    let data: string | null = null
    const textoData = texto.replace(/(?<=\d)[Oo]|[Oo](?=\d)/g, '0')
    const dataCompleta = textoData.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/)
    const soDia = textoData.match(/^\s*(?:dia\s+)?(\d{1,2})\b/i)
    if (dataCompleta && Number(dataCompleta[2]) >= 1 && Number(dataCompleta[2]) <= 12) {
      const dia = Number(dataCompleta[1])
      const mes = Number(dataCompleta[2])
      let ano = dataCompleta[3] ? Number(dataCompleta[3]) : hoje.getFullYear()
      if (ano < 100) ano += 2000
      if (dataValida(ano, mes, dia)) data = iso(ano, mes, dia)
    } else if (soDia) {
      const dia = Number(soDia[1])
      let ano = hoje.getFullYear()
      let mes = hoje.getMonth() + 1
      if (opcoes.mesReferencia) {
        ano = Number(opcoes.mesReferencia.slice(0, 4))
        mes = Number(opcoes.mesReferencia.slice(5, 7))
      } else if (dia > hoje.getDate() + 7) {
        mes -= 1
        if (mes < 1) {
          mes = 12
          ano -= 1
        }
      }
      if (dataValida(ano, mes, dia)) data = iso(ano, mes, dia)
    }
    if (!data) {
      linhasIgnoradas.push(texto)
      continue
    }

    const motivos: string[] = []
    if (linha.confianca != null && linha.confianca < CONFIANCA_MINIMA) {
      motivos.push(`leitura fraca (${Math.round(linha.confianca)}%) — confira os horários`)
    }
    if (horarios.length < 4) motivos.push(`só ${horarios.length} horário(s) lido(s) — complete o que faltar`)
    if (horarios.length > 4) motivos.push(`${horarios.length} horários lidos — confira qual é qual`)
    const ordenados = [...horarios].sort()
    if (horarios.join() !== ordenados.join()) motivos.push('horários fora de ordem — confira')

    dias.push({
      data,
      entrada: horarios[0],
      saidaAlmoco: horarios[1],
      voltaAlmoco: horarios[2],
      saida: horarios[3],
      confianca: linha.confianca,
      duvidoso: motivos.length > 0,
      motivos,
      linhaOriginal: texto,
    })
  }

  dias.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
  return { dias, linhasIgnoradas }
}

/** Detecta o modo pelo conteúdo: linha com 3+ horários é cartão de ponto. */
export function detectarModoFoto(linhas: LinhaOcr[]): ModoFoto {
  const linhasPonto = linhas.filter((l) => extrairHorarios(l.texto).length >= 3).length
  return linhasPonto >= 1 ? 'ponto' : 'lista'
}

/** Dia da foto -> registro de Meu trabalho (tipo trabalho). */
export function diaFotoParaRegistro(dia: DiaFotoPonto): RegistroPonto {
  return {
    data: dia.data,
    tipo: 'trabalho',
    entrada: dia.entrada,
    saidaAlmoco: dia.saidaAlmoco,
    voltaAlmoco: dia.voltaAlmoco,
    saida: dia.saida,
    observacao: 'Lançado pela foto do cartão de ponto',
  }
}
