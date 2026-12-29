import {
  normalizarTexto,
  parseDataBR,
  parseValorBR,
} from './importacao'
import type { Categoria, ContaFinanceira, TipoConta } from './types'

/**
 * Importar de outro app de finanças (Mobills, Organizze) ou de planilha
 * própria (CSV/XLSX), com mapeamento de contas/categorias/cartões,
 * duplicados sinalizados e prévia antes de gravar. Nada entra sem a
 * pessoa confirmar na tela (components/ImportacaoApps.tsx).
 *
 * Os formatos de exportação mudam com o tempo, então a leitura é por
 * apelidos de cabeçalho (Data/Descrição/Valor/Tipo/Conta/Cartão/
 * Categoria/Situação…), não por posição fixa. O que não der para ler
 * vira linha ignorada COM motivo, nunca some em silêncio.
 */

export type OrigemImportacaoApp = 'mobills' | 'organizze' | 'planilha'

export interface LinhaImportacaoApp {
  /** Índice estável na prévia. */
  chave: number
  data: string // yyyy-MM-dd
  descricao: string
  /** Com sinal: negativo = despesa, positivo = receita. Transferência: positivo. */
  valor: number
  tipo: 'receita' | 'despesa' | 'transferencia'
  status: 'realizado' | 'previsto'
  /** Nome da conta como veio no arquivo ('' = não veio). */
  contaNome: string
  /** Nome do cartão como veio (quando a linha é de cartão). */
  cartaoNome: string
  /** Nome da categoria como veio ('' = não veio). */
  categoriaNome: string
  /** Conta de destino, só em transferência quando o arquivo traz. */
  contaDestinoNome: string
  observacao: string
  tags: string[]
}

export interface LinhaIgnoradaImportacao {
  linha: number // 1-based, como na planilha
  motivo: string
  conteudo: string
}

export interface ArquivoAppAnalisado {
  origem: OrigemImportacaoApp
  rotuloOrigem: string
  linhas: LinhaImportacaoApp[]
  ignoradas: LinhaIgnoradaImportacao[]
  cabecalho: string[]
}

const APELIDOS: Record<string, string[]> = {
  data: ['data', 'date', 'data lancamento', 'data do lancamento', 'vencimento', 'data vencimento', 'data de vencimento'],
  descricao: ['descricao', 'description', 'title', 'historico', 'lancamento', 'nome', 'estabelecimento'],
  valor: ['valor', 'amount', 'valor (r$)', 'valor r$', 'montante', 'preco'],
  tipo: ['tipo', 'tipo de transacao', 'tipo transacao', 'natureza', 'movimento'],
  conta: ['conta', 'account', 'conta bancaria', 'banco', 'origem'],
  cartao: ['cartao', 'cartao de credito', 'card'],
  categoria: ['categoria', 'category'],
  subcategoria: ['subcategoria', 'subcategory'],
  situacao: ['situacao', 'status', 'pago', 'efetivado', 'conciliado'],
  destino: ['conta destino', 'destino', 'conta de destino', 'para'],
  observacao: ['observacao', 'observacoes', 'nota', 'notas', 'memo', 'detalhes'],
  tags: ['tags', 'tag', 'etiquetas', 'marcadores'],
}

function acharColuna(cabecalhoNorm: string[], campo: string): number {
  const apelidos = APELIDOS[campo]
  for (const apelido of apelidos) {
    const idx = cabecalhoNorm.indexOf(apelido)
    if (idx >= 0) return idx
  }
  return -1
}

export interface ColunasApp {
  linhaCabecalho: number
  data: number
  descricao: number
  valor: number
  tipo: number
  conta: number
  cartao: number
  categoria: number
  subcategoria: number
  situacao: number
  destino: number
  observacao: number
  tags: number
}

/** Acha o cabeçalho de app/planilha (precisa de data+valor e conta, cartão, categoria ou tipo). */
export function detectarColunasApp(linhas: string[][]): ColunasApp | null {
  for (let i = 0; i < Math.min(linhas.length, 12); i++) {
    const cabecalhoNorm = linhas[i].map((c) => normalizarTexto(c ?? ''))
    const colunas: ColunasApp = {
      linhaCabecalho: i,
      data: acharColuna(cabecalhoNorm, 'data'),
      descricao: acharColuna(cabecalhoNorm, 'descricao'),
      valor: acharColuna(cabecalhoNorm, 'valor'),
      tipo: acharColuna(cabecalhoNorm, 'tipo'),
      conta: acharColuna(cabecalhoNorm, 'conta'),
      cartao: acharColuna(cabecalhoNorm, 'cartao'),
      categoria: acharColuna(cabecalhoNorm, 'categoria'),
      subcategoria: acharColuna(cabecalhoNorm, 'subcategoria'),
      situacao: acharColuna(cabecalhoNorm, 'situacao'),
      destino: acharColuna(cabecalhoNorm, 'destino'),
      observacao: acharColuna(cabecalhoNorm, 'observacao'),
      tags: acharColuna(cabecalhoNorm, 'tags'),
    }
    const temContexto =
      colunas.conta >= 0 || colunas.cartao >= 0 || colunas.categoria >= 0 || colunas.tipo >= 0
    if (colunas.data >= 0 && colunas.valor >= 0 && colunas.descricao >= 0 && temContexto) {
      return colunas
    }
  }
  return null
}

/** Mobills/Organizze pelo nome do arquivo ou por colunas típicas; senão planilha. */
export function detectarOrigemApp(nomeArquivo: string, cabecalho: string[]): OrigemImportacaoApp {
  const nome = normalizarTexto(nomeArquivo)
  if (nome.includes('mobills')) return 'mobills'
  if (nome.includes('organizze')) return 'organizze'
  const cab = cabecalho.map((c) => normalizarTexto(c))
  // Organizze exporta "Situação" (Pago/Pendente); Mobills, "Tipo" com conta+categoria.
  if (cab.includes('situacao')) return 'organizze'
  if (cab.includes('tipo') && cab.includes('conta') && cab.includes('categoria')) return 'mobills'
  return 'planilha'
}

function tipoDaLinha(
  textoTipo: string,
  valor: number,
  temCartao: boolean,
): LinhaImportacaoApp['tipo'] {
  const tipo = normalizarTexto(textoTipo)
  if (/transfer/.test(tipo)) return 'transferencia'
  if (/receita|entrada|credito/.test(tipo)) return 'receita'
  if (/despesa|saida|debito|gasto/.test(tipo)) return 'despesa'
  // Sem coluna Tipo: compra no cartão é despesa mesmo com valor
  // positivo (Organizze); senão o sinal manda.
  if (temCartao) return 'despesa'
  return valor < 0 ? 'despesa' : 'receita'
}

function statusDaLinha(textoSituacao: string, data: string, hoje: string): 'realizado' | 'previsto' {
  const situacao = normalizarTexto(textoSituacao)
  if (/pendente|a pagar|a receber|agendad|previst|nao pago|em aberto/.test(situacao)) return 'previsto'
  if (/pago|recebido|efetivad|realizad|conciliad|sim/.test(situacao)) return 'realizado'
  // Sem situação: data futura ainda não aconteceu.
  return data > hoje ? 'previsto' : 'realizado'
}

function celula(linha: string[], coluna: number): string {
  return coluna >= 0 ? (linha[coluna] ?? '').replace(/\s+/g, ' ').trim() : ''
}

/**
 * Converte a matriz (CSV já dividido ou XLSX já lido) em linhas de
 * prévia. Devolve null quando não parece arquivo de app/planilha —
 * aí quem chama segue o fluxo de extrato de banco.
 */
export function analisarLinhasApp(
  matriz: string[][],
  nomeArquivo: string,
  hoje: string,
): ArquivoAppAnalisado | null {
  const colunas = detectarColunasApp(matriz)
  if (!colunas) return null
  const cabecalho = matriz[colunas.linhaCabecalho] ?? []
  const origem = detectarOrigemApp(nomeArquivo, cabecalho)

  const linhas: LinhaImportacaoApp[] = []
  const ignoradas: LinhaIgnoradaImportacao[] = []

  for (let i = colunas.linhaCabecalho + 1; i < matriz.length; i++) {
    const bruta = matriz[i]
    if (!bruta || bruta.every((c) => !String(c ?? '').trim())) continue
    const conteudo = bruta.filter(Boolean).join(' · ').slice(0, 120)
    const data = parseDataBR(celula(bruta, colunas.data))
    if (!data) {
      ignoradas.push({ linha: i + 1, motivo: 'data não reconhecida', conteudo })
      continue
    }
    const valorBruto = parseValorBR(celula(bruta, colunas.valor))
    if (valorBruto === null || valorBruto === 0) {
      ignoradas.push({ linha: i + 1, motivo: 'valor não reconhecido ou zerado', conteudo })
      continue
    }
    const tipo = tipoDaLinha(celula(bruta, colunas.tipo), valorBruto, !!celula(bruta, colunas.cartao))
    const valor =
      tipo === 'despesa' ? -Math.abs(valorBruto) : Math.abs(valorBruto)
    const categoria = celula(bruta, colunas.categoria)
    const subcategoria = celula(bruta, colunas.subcategoria)
    linhas.push({
      chave: linhas.length,
      data,
      descricao: celula(bruta, colunas.descricao) || categoria || 'Sem descrição',
      valor,
      tipo,
      status: statusDaLinha(celula(bruta, colunas.situacao), data, hoje),
      contaNome: celula(bruta, colunas.conta),
      cartaoNome: celula(bruta, colunas.cartao),
      categoriaNome: subcategoria && categoria && subcategoria !== categoria
        ? `${categoria} · ${subcategoria}`
        : categoria || subcategoria,
      contaDestinoNome: tipo === 'transferencia' ? celula(bruta, colunas.destino) : '',
      observacao: celula(bruta, colunas.observacao),
      tags: celula(bruta, colunas.tags)
        .split(/[,;#]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8),
    })
  }

  return {
    origem,
    rotuloOrigem:
      origem === 'mobills' ? 'Mobills' : origem === 'organizze' ? 'Organizze' : 'planilha',
    linhas,
    ignoradas,
    cabecalho,
  }
}

/** Nomes distintos de conta/cartão do arquivo, com quantas linhas cada um tem. */
export function nomesDeContaDoArquivo(
  linhas: LinhaImportacaoApp[],
): { nome: string; ehCartao: boolean; quantidade: number }[] {
  const mapa = new Map<string, { nome: string; ehCartao: boolean; quantidade: number }>()
  for (const linha of linhas) {
    const nome = linha.cartaoNome || linha.contaNome
    if (!nome) continue
    const chave = normalizarTexto(nome)
    const atual = mapa.get(chave)
    if (atual) atual.quantidade++
    else mapa.set(chave, { nome, ehCartao: !!linha.cartaoNome, quantidade: 1 })
    if (linha.tipo === 'transferencia' && linha.contaDestinoNome) {
      const chaveDestino = normalizarTexto(linha.contaDestinoNome)
      if (!mapa.has(chaveDestino)) {
        mapa.set(chaveDestino, { nome: linha.contaDestinoNome, ehCartao: false, quantidade: 0 })
      }
    }
  }
  return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade)
}

/** Categorias distintas do arquivo, com o tipo predominante das linhas. */
export function nomesDeCategoriaDoArquivo(
  linhas: LinhaImportacaoApp[],
): { nome: string; tipo: 'receita' | 'despesa'; quantidade: number }[] {
  const mapa = new Map<string, { nome: string; receitas: number; despesas: number }>()
  for (const linha of linhas) {
    if (!linha.categoriaNome || linha.tipo === 'transferencia') continue
    const chave = normalizarTexto(linha.categoriaNome)
    const atual = mapa.get(chave) ?? { nome: linha.categoriaNome, receitas: 0, despesas: 0 }
    if (linha.tipo === 'receita') atual.receitas++
    else atual.despesas++
    mapa.set(chave, atual)
  }
  return [...mapa.values()]
    .map((c) => ({
      nome: c.nome,
      tipo: c.receitas > c.despesas ? ('receita' as const) : ('despesa' as const),
      quantidade: c.receitas + c.despesas,
    }))
    .sort((a, b) => b.quantidade - a.quantidade)
}

/**
 * Sugere a conta cadastrada para um nome do arquivo: nome igual
 * (sem acento/caixa) ou um contendo o outro. Cartão do arquivo só
 * sugere conta do tipo cartão; conta comum não sugere cartão.
 */
export function sugerirContaParaNome(
  nome: string,
  ehCartao: boolean,
  contas: ContaFinanceira[],
): number | null {
  const alvo = normalizarTexto(nome)
  if (!alvo) return null
  const candidatas = contas.filter(
    (c) => c.id != null && !c.arquivada && (ehCartao ? c.tipo === 'cartao' : c.tipo !== 'cartao'),
  )
  const exata = candidatas.find((c) => normalizarTexto(c.nome) === alvo)
  if (exata) return exata.id!
  const contida = candidatas.filter((c) => {
    const nomeConta = normalizarTexto(c.nome)
    return nomeConta.length >= 3 && (alvo.includes(nomeConta) || nomeConta.includes(alvo))
  })
  return contida.length === 1 ? contida[0].id! : null
}

/** Sugere a categoria cadastrada (mesmo tipo) para um nome do arquivo. */
export function sugerirCategoriaParaNome(
  nome: string,
  tipo: 'receita' | 'despesa',
  categorias: Categoria[],
): number | null {
  const alvo = normalizarTexto(nome)
  if (!alvo) return null
  const candidatas = categorias.filter((c) => c.id != null && c.tipo === tipo)
  // "Alimentação · Mercado" pode casar com "Mercado" ou "Alimentação".
  const partes = alvo.split('·').map((p) => p.trim()).filter(Boolean)
  for (const parte of [alvo, ...partes.reverse()]) {
    const exata = candidatas.find((c) => normalizarTexto(c.nome) === parte)
    if (exata) return exata.id!
  }
  const contida = candidatas.filter((c) => {
    const nomeCategoria = normalizarTexto(c.nome)
    return nomeCategoria.length >= 3 && (alvo.includes(nomeCategoria) || nomeCategoria.includes(alvo))
  })
  return contida.length === 1 ? contida[0].id! : null
}

/** Tipo provável de uma conta nova criada a partir do nome do arquivo. */
export function tipoContaProvavel(nome: string, ehCartao: boolean): TipoConta {
  if (ehCartao) return 'cartao'
  const texto = normalizarTexto(nome)
  if (/cartao|credito|visa|master|elo|amex/.test(texto)) return 'cartao'
  if (/poupanca|reserva|cofrinho/.test(texto)) return 'poupanca'
  if (/carteira|dinheiro|especie/.test(texto)) return 'carteira'
  if (/invest|tesouro|cdb|fundo/.test(texto)) return 'investimento'
  return 'corrente'
}

/** Impressão digital da linha para duplicado dentro do próprio arquivo. */
export function impressaoDigitalLinha(linha: LinhaImportacaoApp): string {
  return [
    linha.data,
    normalizarTexto(linha.descricao),
    linha.valor.toFixed(2),
    normalizarTexto(linha.cartaoNome || linha.contaNome),
  ].join('|')
}
