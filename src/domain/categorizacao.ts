import { normalizarTexto } from './importacao'
import type { Categoria, ContaFinanceira, Lancamento, RegraCategorizacao } from './types'

/**
 * Regras ativas cuja palavra-chave aparece na descrição (sem diferenciar maiúsculas nem acentos),
 * da mais específica para a mais genérica: "posto ipiranga" vence "posto". É isso que permite uma
 * correção pontual virar regra sem apagar a regra genérica que continua valendo para o resto.
 * Empate de tamanho mantém a ordem cadastrada.
 */
export function regrasQueCasam(descricao: string, regras: RegraCategorizacao[]): RegraCategorizacao[] {
  const texto = normalizarTexto(descricao)
  return regras
    .filter((r) => r.ativa && r.palavraChave.trim() && texto.includes(normalizarTexto(r.palavraChave)))
    .sort((a, b) => normalizarTexto(b.palavraChave).length - normalizarTexto(a.palavraChave).length)
}

/**
 * Devolve a categoria da regra ativa mais específica que casa com a descrição.
 * Sem match, devolve null (usa o padrão).
 */
export function categorizarPorRegra(descricao: string, regras: RegraCategorizacao[]): number | null {
  return regrasQueCasam(descricao, regras)[0]?.categoriaId ?? null
}

const PALAVRAS_IGNORADAS = new Set([
  'para', 'com', 'sem', 'uma', 'umas', 'uns', 'pelo', 'pela', 'pelos', 'pelas', 'esse', 'essa',
  'este', 'esta', 'isso', 'compra', 'pagamento', 'debito', 'credito', 'transferencia',
  'pix', 'enviado', 'enviada', 'recebido', 'recebida', 'cartao', 'fatura', 'banco', 'ltda',
  'eireli', 'conta', 'valor', 'online', 'digital', 'boleto', 'ted', 'doc', 'com', 'www',
  'http', 'https',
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
  const regra = regrasQueCasam(entrada.descricao, entrada.regras).find((r) => categoriaCompativel(r.categoriaId))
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

/* ------------------------------------------------------------------ */
/* Aprender na hora, ao corrigir a categoria de um lançamento         */
/* ------------------------------------------------------------------ */

/** Palavras que, sozinhas, são genéricas demais para virar regra com confiança alta. */
const PALAVRAS_GENERICAS = new Set([
  'loja', 'servico', 'produto', 'item', 'outro', 'outra', 'geral', 'mensal', 'avulso', 'compra',
])

/**
 * Palavra-chave que a correção ensina: as duas primeiras palavras significativas da descrição,
 * na ordem em que aparecem ("POSTO IPIRANGA 1234" → "posto ipiranga"; "PIX ENVIADO JOAO SILVA"
 * → "joao silva"). Duas palavras casam com a descrição que o banco repete, sem ser genérico
 * demais ("posto" sozinho pegaria qualquer posto) nem específico demais (a descrição inteira
 * com número/data nunca se repete igual). Descrição sem palavra significativa ("PIX 123")
 * devolve null: não há o que aprender com segurança.
 */
export function extrairPalavraChaveAprendizado(descricao: string): string | null {
  const tokens = [...new Set(tokenizar(descricao))]
  if (tokens.length === 0) return null
  return tokens.slice(0, 2).join(' ')
}

/** Quanto dá para confiar que a palavra-chave aprendida vale para os próximos parecidos. */
function confiancaDaPalavraChave(palavraChave: string): number {
  const tokens = palavraChave.split(' ')
  if (tokens.length >= 2) return 0.95
  if (PALAVRAS_GENERICAS.has(tokens[0])) return 0.65
  return tokens[0].length >= 5 ? 0.88 : 0.8
}

export interface SemelhantePendente {
  lancamentoId: number
  descricao: string
  data: string
  valor: number
  /** Categoria que ele tem hoje (ausente = sem categoria). Guardada para o desfazer. */
  categoriaAnteriorId?: number
  /** Veio de recorrência/parcelamento: aplicar muda só esta ocorrência, não a recorrência. */
  deRecorrencia: boolean
  confianca: number
  nivel: NivelConfiancaCategoria
  motivo: string
}

export interface PlanoAprendizadoCategoria {
  /** Palavra-chave aprendida; null quando a descrição é genérica demais para virar regra. */
  palavraChave: string | null
  confianca: number
  nivel: NivelConfiancaCategoria
  /**
   * O que fazer com a regra: criar uma nova, atualizar uma existente (a que causou o erro ou a
   * de mesma palavra-chave desligada/errada) ou nenhuma (já existia regra certa para isso).
   */
  regraAcao: 'criar' | 'atualizar' | 'nenhuma'
  /** Regra existente envolvida (atualizar/nenhuma), para mostrar e para o desfazer restaurar. */
  regraExistente?: RegraCategorizacao
  /**
   * Semelhantes que ainda não aconteceram e podem receber a categoria nova — SÓ previstos
   * (status 'previsto'), mesmo tipo, descrição igual/parecida ou contendo a palavra-chave,
   * ainda fora da categoria nova. Aplicar exige confirmação da pessoa, mostrando esta lista.
   */
  semelhantesPendentes: SemelhantePendente[]
  /**
   * Quantos semelhantes já realizados existem fora da categoria nova. Eles NUNCA são
   * recategorizados por este fluxo — o número só aparece na tela para deixar isso claro.
   */
  realizadosSemelhantesIgnorados: number
}

type LancamentoMinimo = Pick<
  Lancamento,
  'id' | 'data' | 'descricao' | 'valor' | 'tipo' | 'categoriaId' | 'contaId' | 'status' | 'recorrenteId'
>

/**
 * Monta o plano de aprendizado quando a pessoa corrige a categoria de um lançamento
 * (ex.: um importado/do banco caiu em "Outras Despesas" e ela muda para "Transporte").
 *
 * Segurança, por definição:
 * - a regra aprendida é a palavra-chave específica da descrição; se uma regra genérica
 *   ("posto") apontava para outra categoria, ela continua existindo — a específica vence
 *   por ser mais longa (ver regrasQueCasam). Só atualiza uma regra existente quando ela é
 *   tão específica quanto a aprendida (foi ela que causou o erro) ou tem a mesma palavra-chave.
 * - semelhantes para aplicar em lote são só os PREVISTOS (ainda não realizados). Realizado
 *   antigo nunca entra, nem com confirmação neste fluxo.
 * - semelhante cuja sugestão (sugerirCategoriaComConfianca, já com a regra nova) aponta para
 *   outra categoria — ex.: tem regra própria mais específica — fica de fora, assim como o
 *   que está em conta restrita que não aceita a categoria nova.
 *
 * Devolve null quando não há correção de verdade (mesma categoria, transferência).
 */
export function planejarAprendizadoCategoria(entrada: {
  corrigido: LancamentoMinimo & { categoriaAnteriorId?: number }
  lancamentos: LancamentoMinimo[]
  regras: RegraCategorizacao[]
  categorias?: Categoria[]
  contas?: ContaFinanceira[]
}): PlanoAprendizadoCategoria | null {
  const { corrigido } = entrada
  if (corrigido.tipo === 'transferencia' || corrigido.categoriaId == null) return null
  if (corrigido.categoriaId === corrigido.categoriaAnteriorId) return null
  const categoriaNovaId = corrigido.categoriaId

  const palavraChaveExtraida = extrairPalavraChaveAprendizado(corrigido.descricao)
  const casam = regrasQueCasam(corrigido.descricao, entrada.regras)
  const maisEspecifica = casam[0]

  let palavraChave = palavraChaveExtraida
  let regraAcao: PlanoAprendizadoCategoria['regraAcao'] = palavraChave ? 'criar' : 'nenhuma'
  let regraExistente: RegraCategorizacao | undefined

  const mesmaPalavraChave = palavraChave
    ? entrada.regras.find((r) => normalizarTexto(r.palavraChave) === palavraChave)
    : undefined

  if (mesmaPalavraChave) {
    regraExistente = mesmaPalavraChave
    regraAcao =
      mesmaPalavraChave.ativa && mesmaPalavraChave.categoriaId === categoriaNovaId ? 'nenhuma' : 'atualizar'
  } else if (maisEspecifica && maisEspecifica.categoriaId === categoriaNovaId) {
    // Já sabia: a regra que vale para esta descrição já aponta para a categoria corrigida.
    regraExistente = maisEspecifica
    palavraChave = maisEspecifica.palavraChave
    regraAcao = 'nenhuma'
  } else if (
    maisEspecifica &&
    palavraChave &&
    normalizarTexto(maisEspecifica.palavraChave).length >= palavraChave.length
  ) {
    // A regra que causou o erro é tão específica quanto a que seria aprendida: corrige ela.
    regraExistente = maisEspecifica
    palavraChave = maisEspecifica.palavraChave
    regraAcao = 'atualizar'
  }

  const confianca = palavraChave ? confiancaDaPalavraChave(palavraChave) : 0

  // Regras como ficarão depois de aprender, para avaliar cada semelhante com a mesma
  // sugestão/confiança que a importação usa.
  const regrasDepois: RegraCategorizacao[] =
    regraAcao === 'criar' && palavraChave
      ? [...entrada.regras, { palavraChave, categoriaId: categoriaNovaId, ativa: true }]
      : regraAcao === 'atualizar' && regraExistente
        ? entrada.regras.map((r) =>
            r.id === regraExistente!.id ? { ...r, categoriaId: categoriaNovaId, ativa: true } : r,
          )
        : entrada.regras

  const descricaoCorrigidaNorm = normalizarTexto(corrigido.descricao)
  const contaPorId = new Map((entrada.contas ?? []).map((c) => [c.id, c]))

  function ehSemelhante(l: LancamentoMinimo): boolean {
    if (l.id === corrigido.id || l.tipo !== corrigido.tipo) return false
    if (l.categoriaId === categoriaNovaId) return false
    const descricaoNorm = normalizarTexto(l.descricao)
    return (
      descricaoNorm === descricaoCorrigidaNorm ||
      (palavraChave != null && descricaoNorm.includes(normalizarTexto(palavraChave))) ||
      similaridadeDescricao(l.descricao, corrigido.descricao) >= 0.8
    )
  }

  const semelhantesPendentes: SemelhantePendente[] = []
  let realizadosSemelhantesIgnorados = 0

  for (const l of entrada.lancamentos) {
    if (!ehSemelhante(l)) continue
    if (l.status === 'realizado') {
      realizadosSemelhantesIgnorados += 1
      continue
    }
    if (l.id == null) continue
    // Conta restrita (ex.: VR) que não aceita a categoria nova: não força.
    const conta = contaPorId.get(l.contaId)
    if (
      corrigido.tipo === 'despesa' &&
      conta?.categoriasPermitidasIds?.length &&
      !conta.categoriasPermitidasIds.includes(categoriaNovaId)
    ) {
      continue
    }
    const sugestao = sugerirCategoriaComConfianca({
      descricao: l.descricao,
      valor: l.tipo === 'despesa' ? -l.valor : l.valor,
      regras: regrasDepois,
      // Histórico sem ele mesmo (a categoria velha dele não vota contra), com o corrigido já na nova.
      historico: entrada.lancamentos
        .filter((h) => h.id !== l.id)
        .map((h) => (h.id === corrigido.id ? { ...h, categoriaId: categoriaNovaId } : h)),
      categorias: entrada.categorias,
    })
    // Se mesmo com a regra nova a sugestão aponta para outra categoria (regra própria mais
    // específica dele, por exemplo), não mexe: a confirmação em lote não atropela isso.
    if (sugestao.categoriaId !== categoriaNovaId) continue
    semelhantesPendentes.push({
      lancamentoId: l.id,
      descricao: l.descricao,
      data: l.data,
      valor: l.valor,
      categoriaAnteriorId: l.categoriaId,
      deRecorrencia: l.recorrenteId != null,
      confianca: sugestao.confianca,
      nivel: sugestao.nivel,
      motivo: sugestao.motivo,
    })
  }
  semelhantesPendentes.sort((a, b) => a.data.localeCompare(b.data))

  return {
    palavraChave,
    confianca,
    nivel: nivelDe(confianca),
    regraAcao,
    regraExistente,
    semelhantesPendentes,
    realizadosSemelhantesIgnorados,
  }
}
