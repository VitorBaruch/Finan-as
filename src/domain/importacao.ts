export interface TransacaoImportada {
  data: string // yyyy-MM-dd
  descricao: string
  valor: number // com sinal: negativo = despesa, positivo = receita
}

function extrairTagOFX(texto: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}>([^<\r\n]*)`, 'i')
  const m = texto.match(regex)
  return m ? m[1].trim() : null
}

/** OFX é um formato tipo SGML: tags podem não ter fechamento, então extraímos por bloco <STMTTRN>...</STMTTRN>. */
export function parseOFX(texto: string): TransacaoImportada[] {
  const blocos = texto.split(/<STMTTRN>/i).slice(1)
  const transacoes: TransacaoImportada[] = []

  for (const bloco of blocos) {
    const fim = bloco.search(/<\/STMTTRN>/i)
    const conteudo = fim >= 0 ? bloco.slice(0, fim) : bloco

    const dtposted = extrairTagOFX(conteudo, 'DTPOSTED')
    const trnamt = extrairTagOFX(conteudo, 'TRNAMT')
    const descricao = extrairTagOFX(conteudo, 'MEMO') ?? extrairTagOFX(conteudo, 'NAME') ?? 'Sem descrição'

    if (!dtposted || dtposted.length < 8 || !trnamt) continue
    const data = `${dtposted.slice(0, 4)}-${dtposted.slice(4, 6)}-${dtposted.slice(6, 8)}`
    const valor = Number(trnamt.replace(',', '.'))
    if (!Number.isFinite(valor) || valor === 0) continue

    transacoes.push({ data, descricao, valor })
  }

  return transacoes
}

function linhaCSV(linha: string, delimitador: string): string[] {
  const campos: string[] = []
  let atual = ''
  let dentroAspas = false
  for (const c of linha) {
    if (c === '"') {
      dentroAspas = !dentroAspas
      continue
    }
    if (c === delimitador && !dentroAspas) {
      campos.push(atual.trim())
      atual = ''
      continue
    }
    atual += c
  }
  campos.push(atual.trim())
  return campos
}

/** Divide um CSV em linhas de colunas, detectando automaticamente se o separador é vírgula ou ponto-e-vírgula. */
export function parseCSVLinhas(texto: string): string[][] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (linhas.length === 0) return []
  const primeiraLinha = linhas[0]
  const delimitador = (primeiraLinha.match(/;/g)?.length ?? 0) > (primeiraLinha.match(/,/g)?.length ?? 0) ? ';' : ','
  return linhas.map((l) => linhaCSV(l, delimitador))
}

function normalizarData(raw: string): string | null {
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  const br = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
  return null
}

function normalizarValor(raw: string): number | null {
  const limpo = raw.replace(/[R$\s]/g, '')
  const normalizado = /,\d{1,2}$/.test(limpo) ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/,/g, '')
  const valor = Number(normalizado)
  return Number.isFinite(valor) ? valor : null
}

export interface MapeamentoCSV {
  colData: number
  colDescricao: number
  colValor: number
  temCabecalho: boolean
}

export function linhasParaTransacoes(linhas: string[][], mapeamento: MapeamentoCSV): TransacaoImportada[] {
  const dados = mapeamento.temCabecalho ? linhas.slice(1) : linhas
  const transacoes: TransacaoImportada[] = []

  for (const linha of dados) {
    const dataRaw = linha[mapeamento.colData]
    const descricao = linha[mapeamento.colDescricao] ?? ''
    const valorRaw = linha[mapeamento.colValor]
    if (!dataRaw || valorRaw == null) continue

    const data = normalizarData(dataRaw)
    const valor = normalizarValor(valorRaw)
    if (!data || valor === null || valor === 0) continue

    transacoes.push({ data, descricao: descricao || 'Sem descrição', valor })
  }

  return transacoes
}
