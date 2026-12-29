import {
  extrairCodigoPagamentoDeTexto,
  type CodigoPagamento,
} from './codigoPagamento'

/**
 * O que chegou pelo "Compartilhar" de outro app (Android/PWA) ou foi
 * colado/escolhido na tela de entrada. Classificação pura para a
 * prévia: nada é gravado sem a pessoa confirmar.
 */

export interface ArquivoCompartilhadoMeta {
  nome: string
  tipoMime: string
  tamanho: number
}

export interface ConteudoCompartilhado {
  titulo: string
  texto: string
  url: string
  arquivos: ArquivoCompartilhadoMeta[]
  /** Quando chegou (ISO). */
  recebidoEm: string
}

export type DestinoCompartilhado =
  | 'codigo-pagamento' // boleto/Pix vira conta a pagar
  | 'importacao' // CSV/XLSX/OFX vai para a prévia de importação
  | 'comprovante' // imagem/PDF vira lançamento com anexo (OCR na imagem)
  | 'texto' // texto/link vira lançamento editável
  | 'vazio'

/** Teto do compartilhamento: comprovante/planilha, não vídeo. */
export const TAMANHO_MAXIMO_COMPARTILHADO = 10 * 1024 * 1024

const EXTENSOES_IMPORTACAO = /\.(csv|xlsx|xls|ofx|qfx|txt)$/i

export function ehArquivoImportacao(arquivo: ArquivoCompartilhadoMeta): boolean {
  return (
    EXTENSOES_IMPORTACAO.test(arquivo.nome) ||
    /csv|spreadsheet|excel|ofx/i.test(arquivo.tipoMime)
  )
}

export function ehComprovante(arquivo: ArquivoCompartilhadoMeta): boolean {
  return arquivo.tipoMime.startsWith('image/') || arquivo.tipoMime === 'application/pdf' ||
    /\.(png|jpe?g|webp|heic|pdf)$/i.test(arquivo.nome)
}

export interface ClassificacaoCompartilhado {
  destino: DestinoCompartilhado
  codigoPagamento: CodigoPagamento | null
  /** Arquivo principal quando o destino é importação/comprovante. */
  arquivo: ArquivoCompartilhadoMeta | null
  /** Problemas para mostrar na prévia (arquivo grande demais etc.). */
  avisos: string[]
}

export function classificarCompartilhado(
  conteudo: ConteudoCompartilhado,
): ClassificacaoCompartilhado {
  const avisos: string[] = []
  const arquivosValidos = conteudo.arquivos.filter((a) => {
    if (a.tamanho > TAMANHO_MAXIMO_COMPARTILHADO) {
      avisos.push(`"${a.nome}" passa de 10 MB e ficou de fora.`)
      return false
    }
    return true
  })
  if (arquivosValidos.length < conteudo.arquivos.length && arquivosValidos.length === 0 && !conteudo.texto && !conteudo.url) {
    return { destino: 'vazio', codigoPagamento: null, arquivo: null, avisos }
  }

  const textoCompleto = [conteudo.titulo, conteudo.texto, conteudo.url].filter(Boolean).join('\n')
  const codigoPagamento = textoCompleto ? extrairCodigoPagamentoDeTexto(textoCompleto) : null

  const arquivoImportacao = arquivosValidos.find(ehArquivoImportacao) ?? null
  if (arquivoImportacao) {
    return { destino: 'importacao', codigoPagamento, arquivo: arquivoImportacao, avisos }
  }
  const comprovante = arquivosValidos.find(ehComprovante) ?? null
  if (comprovante) {
    return { destino: 'comprovante', codigoPagamento, arquivo: comprovante, avisos }
  }
  if (arquivosValidos.length > 0) {
    avisos.push(
      `Não sei ler "${arquivosValidos[0].nome}" (${arquivosValidos[0].tipoMime || 'tipo desconhecido'}). Compartilhe texto, imagem, PDF, CSV ou planilha.`,
    )
    return { destino: 'vazio', codigoPagamento, arquivo: null, avisos }
  }
  if (codigoPagamento) {
    return { destino: 'codigo-pagamento', codigoPagamento, arquivo: null, avisos }
  }
  if (textoCompleto.trim()) {
    return { destino: 'texto', codigoPagamento: null, arquivo: null, avisos }
  }
  return { destino: 'vazio', codigoPagamento: null, arquivo: null, avisos }
}

/** Normaliza o que veio da ponte nativa/PWA sem confiar no formato. */
export function normalizarConteudoCompartilhado(bruto: unknown): ConteudoCompartilhado | null {
  if (!bruto || typeof bruto !== 'object') return null
  const item = bruto as Record<string, unknown>
  const texto = (valor: unknown, limite: number) =>
    typeof valor === 'string' ? valor.slice(0, limite) : ''
  const arquivosBrutos = Array.isArray(item.arquivos) ? item.arquivos : []
  const arquivos: ArquivoCompartilhadoMeta[] = []
  for (const arquivoBruto of arquivosBrutos.slice(0, 5)) {
    if (!arquivoBruto || typeof arquivoBruto !== 'object') continue
    const a = arquivoBruto as Record<string, unknown>
    const nome = texto(a.nome, 200) || 'arquivo-compartilhado'
    arquivos.push({
      nome,
      tipoMime: texto(a.tipoMime, 100),
      tamanho: Number.isFinite(Number(a.tamanho)) ? Number(a.tamanho) : 0,
    })
  }
  const conteudo: ConteudoCompartilhado = {
    titulo: texto(item.titulo, 300),
    texto: texto(item.texto, 20000),
    url: texto(item.url, 2000),
    arquivos,
    recebidoEm: texto(item.recebidoEm, 40) || new Date().toISOString(),
  }
  if (!conteudo.titulo && !conteudo.texto && !conteudo.url && conteudo.arquivos.length === 0) {
    return null
  }
  return conteudo
}
