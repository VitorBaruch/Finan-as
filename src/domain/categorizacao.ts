import { normalizarTexto } from './importacao'
import type { Categoria, RegraCategorizacao } from './types'

/**
 * Verifica as regras ativas (nesta ordem) e devolve a categoria da primeira cuja palavra-chave
 * aparece na descrição, sem diferenciar maiúsculas nem acentos. Sem match, devolve null (usa o padrão).
 */
export function categorizarPorRegra(descricao: string, regras: RegraCategorizacao[]): number | null {
  const texto = normalizarTexto(descricao)
  const regra = regras.find(
    (r) => r.ativa && r.palavraChave.trim() && texto.includes(normalizarTexto(r.palavraChave)),
  )
  return regra?.categoriaId ?? null
}

const PALAVRAS_IGNORADAS = new Set([
  'para', 'com', 'sem', 'uma', 'umas', 'uns', 'pelo', 'pela', 'pelos', 'pelas', 'esse', 'essa',
  'este', 'esta', 'isso', 'compra', 'pagamento', 'debito', 'credito', 'transferencia',
  'pix', 'enviado', 'enviada', 'recebido', 'recebida', 'cartao', 'fatura', 'banco', 'ltda',
  'eireli', 'conta', 'valor', 'online', 'digital',
])

function tokenizar(descricao: string): string[] {
  return normalizarTexto(descricao)
    .split(/[^a-z0-9]+/)
    .filter((palavra) => palavra.length >= 3 && /[a-z]/.test(palavra) && !PALAVRAS_IGNORADAS.has(palavra))
    .map((palavra) => (palavra.length > 4 && palavra.endsWith('s') ? palavra.slice(0, -1) : palavra))
}

/** Quanto duas descrições se parecem (0 a 1), pelas palavras significativas em comum. */
export function similaridadeDescricao(a: string, b: string): number {
  const tokensA = new Set(tokenizar(a))
  const tokensB = new Set(tokenizar(b))
  if (tokensA.size === 0 || tokensB.size === 0) return 0
  let comuns = 0
  for (const token of tokensA) {
    if (tokensB.has(token)) comuns += 1
    else if ([...tokensB].some((outro) => token.length >= 5 && outro.length >= 5 && (token.includes(outro) || outro.includes(token)))) {
      comuns += 0.5
    }
  }
  return comuns / Math.max(tokensA.size, tokensB.size)
}

/**
 * Quando nenhuma regra de categorização bate, tenta sugerir uma categoria olhando pra lançamentos já
 * categorizados manualmente antes que compartilham uma palavra significativa na descrição (ex: se "Posto
 * Ipiranga" já foi categorizado como Transporte, uma nova transação "Posto Ipiranga Shell" puxa a mesma
 * categoria). É uma heurística por repetição de palavras — não é um modelo de linguagem, não entende
 * significado, só conta coincidências — por isso o app trata isso como "sugestão" e nunca aplica sem mostrar
 * de onde veio, diferente de uma regra explícita que o usuário mesmo cadastrou.
 */
export function sugerirCategoriaPorHistorico(
  descricao: string,
  historico: { descricao: string; categoriaId?: number }[],
): number | null {
  const palavrasNovas = tokenizar(descricao)
  if (palavrasNovas.length === 0) return null

  const votosPorCategoria = new Map<number, number>()
  for (const l of historico) {
    if (!l.categoriaId) continue
    const palavrasAntigas = tokenizar(l.descricao)
    if (palavrasNovas.some((p) => palavrasAntigas.includes(p))) {
      votosPorCategoria.set(l.categoriaId, (votosPorCategoria.get(l.categoriaId) ?? 0) + 1)
    }
  }
  if (votosPorCategoria.size === 0) return null

  return [...votosPorCategoria.entries()].sort((a, b) => b[1] - a[1])[0][0]
}

export type NivelConfiancaCategoria = 'certa' | 'provavel' | 'duvida'

export interface SugestaoCategoria {
  categoriaId: number | null
  /** 0 a 1. 'certa' >= 0,85 (entra no confirmar-tudo), 'provavel' >= 0,55, abaixo disso é dúvida. */
  confianca: number
  nivel: NivelConfiancaCategoria
  origem: 'regra' | 'historico' | 'arquivo' | null
  /** Explicação em linguagem simples, para a tela mostrar de onde veio a sugestão. */
  motivo: string
}

function nivelDe(confianca: number): NivelConfiancaCategoria {
  return confianca >= 0.85 ? 'certa' : confianca >= 0.55 ? 'provavel' : 'duvida'
}

/**
 * Sugestão de categoria com nível de confiança, aprendendo do que já existe:
 * 1) regra que a própria pessoa cadastrou (certeza quase total);
 * 2) categoria escrita no arquivo batendo com uma categoria cadastrada;
 * 3) histórico: descrições iguais/parecidas já categorizadas votam, pesando semelhança e
 *    quantas vezes aquela categoria venceu para descrições assim. Empate ou voto único fraco
 *    vira "dúvida" — a importação só pede atenção nessas.
 * Categoria de tipo trocado (receita para despesa e vice-versa) nunca é sugerida.
 */
export function sugerirCategoriaComConfianca(entrada: {
  descricao: string
  /** Valor com sinal da transação importada; define se procuramos categoria de despesa ou receita. */
  valor?: number
  categoriaNome?: string
  regras: RegraCategorizacao[]
  historico: { descricao: string; categoriaId?: number; tipo?: string }[]
  categorias?: Categoria[]
}): SugestaoCategoria {
  const tipoProcurado = entrada.valor != null ? (entrada.valor < 0 ? 'despesa' : 'receita') : null
  const categoriaCompativel = (categoriaId: number) => {
    if (!tipoProcurado || !entrada.categorias) return true
    const categoria = entrada.categorias.find((c) => c.id === categoriaId)
    return !categoria || categoria.tipo === tipoProcurado
  }

  const texto = normalizarTexto(entrada.descricao)
  const regra = entrada.regras.find(
    (r) =>
      r.ativa &&
      r.palavraChave.trim() &&
      texto.includes(normalizarTexto(r.palavraChave)) &&
      categoriaCompativel(r.categoriaId),
  )
  if (regra) {
    return {
      categoriaId: regra.categoriaId,
      confianca: 0.98,
      nivel: 'certa',
      origem: 'regra',
      motivo: `sua regra "${regra.palavraChave}"`,
    }
  }

  if (entrada.categoriaNome && entrada.categorias) {
    const nomeArquivo = normalizarTexto(entrada.categoriaNome)
    const categoria = entrada.categorias.find((c) => {
      if (c.id == null || !categoriaCompativel(c.id)) return false
      const nomeCategoria = normalizarTexto(c.nome)
      // "supermercado" do arquivo casa com a categoria "Mercado", e vice-versa.
      return (
        nomeCategoria === nomeArquivo ||
        (nomeCategoria.length >= 4 && nomeArquivo.includes(nomeCategoria)) ||
        (nomeArquivo.length >= 4 && nomeCategoria.includes(nomeArquivo))
      )
    })
    if (categoria) {
      return {
        categoriaId: categoria.id!,
        confianca: 0.9,
        nivel: 'certa',
        origem: 'arquivo',
        motivo: `o arquivo já diz "${entrada.categoriaNome}"`,
      }
    }
  }

  const descricaoNorm = texto
  const votos = new Map<number, { pontos: number; iguais: number; exemplos: number }>()
  for (const lancamento of entrada.historico) {
    if (!lancamento.categoriaId || !categoriaCompativel(lancamento.categoriaId)) continue
    if (tipoProcurado && lancamento.tipo && lancamento.tipo !== tipoProcurado) continue
    const igual = normalizarTexto(lancamento.descricao) === descricaoNorm
    const similaridade = igual ? 1 : similaridadeDescricao(entrada.descricao, lancamento.descricao)
    if (similaridade < 0.34) continue
    const atual = votos.get(lancamento.categoriaId) ?? { pontos: 0, iguais: 0, exemplos: 0 }
    atual.pontos += similaridade * similaridade
    atual.exemplos += 1
    if (igual) atual.iguais += 1
    votos.set(lancamento.categoriaId, atual)
  }

  if (votos.size === 0) {
    return { categoriaId: null, confianca: 0, nivel: 'duvida', origem: null, motivo: 'nunca vi uma descrição assim' }
  }

  const ordenados = [...votos.entries()].sort((a, b) => b[1].pontos - a[1].pontos)
  const [melhorId, melhor] = ordenados[0]
  const segundoPontos = ordenados[1]?.[1].pontos ?? 0
  const dominancia = melhor.pontos / (melhor.pontos + segundoPontos)
  // Força da evidência: descrição idêntica repetida é o sinal mais forte; um voto parecido só é palpite.
  const forca = Math.min(1, melhor.pontos / 2)
  let confianca = 0.35 + 0.45 * forca + 0.2 * (dominancia - 0.5) * 2
  if (melhor.iguais >= 2 && dominancia >= 0.8) confianca = Math.max(confianca, 0.95)
  else if (melhor.iguais === 1 && dominancia >= 0.8) confianca = Math.max(confianca, 0.88)
  // Histórico dividido entre categorias é dúvida, por mais forte que seja o voto vencedor.
  if (dominancia < 0.65) confianca = Math.min(confianca, 0.54)
  confianca = Math.max(0, Math.min(0.97, confianca))

  if (confianca < 0.4) {
    return { categoriaId: null, confianca, nivel: 'duvida', origem: null, motivo: 'o histórico não decide' }
  }
  return {
    categoriaId: melhorId,
    confianca,
    nivel: nivelDe(confianca),
    origem: 'historico',
    motivo:
      melhor.iguais > 0
        ? `você já lançou "${entrada.descricao}" ${melhor.iguais === 1 ? 'uma vez' : `${melhor.iguais} vezes`} assim`
        : `parece com ${melhor.exemplos} lançamento(s) seu(s)`,
  }
}
