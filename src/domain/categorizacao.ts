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
  const digitosDescricao = descricao.replace(/\D/g, '')
  return regras
    .filter((r) => {
      if (!r.ativa || !r.palavraChave.trim()) return false
      if (texto.includes(normalizarTexto(r.palavraChave))) return true
      // Regra aprendida de um CNPJ guarda só os dígitos; a descrição pode vir
      // formatada ("11.222.333/0001-81") ou corrida ("11222333000181").
      const digitosRegra = r.palavraChave.replace(/\D/g, '')
      return (
        digitosRegra.length === 14 &&
        r.palavraChave.replace(/[\d.\-/ ]/g, '') === '' &&
        digitosDescricao.includes(digitosRegra)
      )
    })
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

/* ------------------------------------------------------------------ */
/* CNPJ e estabelecimento: a identidade da loja na descrição          */
/* ------------------------------------------------------------------ */

function digitoVerificadorCnpj(base: string, pesos: number[]): number {
  const soma = base.split('').reduce((total, digito, i) => total + Number(digito) * pesos[i], 0)
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

export function cnpjValido(digitos: string): boolean {
  if (!/^\d{14}$/.test(digitos) || /^(\d)\1{13}$/.test(digitos)) return false
  const primeiro = digitoVerificadorCnpj(digitos.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const segundo = digitoVerificadorCnpj(digitos.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return primeiro === Number(digitos[12]) && segundo === Number(digitos[13])
}

/**
 * CNPJ que aparece na descrição (formatado ou corrido), só quando os dígitos
 * verificadores conferem — número de cartão, código de barras e telefone
 * não viram "identidade da loja" por acidente. Devolve só os 14 dígitos.
 */
export function extrairCnpj(descricao: string): string | null {
  const candidatos = descricao.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14}/g) ?? []
  for (const candidato of candidatos) {
    const digitos = candidato.replace(/\D/g, '')
    if (cnpjValido(digitos)) return digitos
  }
  return null
}

export function formatarCnpj(digitos: string): string {
  return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
}

const PREFIXOS_BANCO = [
  'compra cartao credito', 'compra cartao debito', 'compra cartao', 'cartao credito',
  'cartao debito', 'compra no credito', 'compra no debito',
  'compra credito', 'compra debito', 'debito automatico', 'pix enviado para', 'pix enviado',
  'pix recebido de', 'pix recebido', 'transferencia enviada para', 'transferencia enviada',
  'transferencia recebida de', 'transferencia recebida', 'pagamento boleto', 'compra',
  'pagamento', 'debito', 'credito', 'pix', 'ted', 'doc', 'pag', 'mp',
]
const TOKENS_SOCIETARIOS = new Set(['ltda', 'eireli', 'epp', 'mei', 'filial', 'matriz', 'loja', 'unidade'])
const UFS = new Set([
  'ac', 'al', 'ap', 'am', 'ba', 'ce', 'df', 'es', 'go', 'ma', 'mt', 'ms', 'mg', 'pa', 'pb',
  'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'sp', 'se', 'to',
])

/**
 * Nome da loja limpo do ruído do banco, para reconhecer a MESMA loja em
 * descrições diferentes: "COMPRA CARTAO SUPERMERCADOS XYZ LTDA 1234 SAO JOSE SP",
 * "XYZ SUPERMERCADO" e "Pix enviado SUPERMERCADO XYZ" precisam conversar.
 * Tira prefixo da operação, CNPJ, números, sufixo societário e UF no fim;
 * singulariza o plural. Não tenta adivinhar cidade (nome de cidade pode ser
 * parte da marca) — a comparação por subconjunto cobre o resto.
 */
export function normalizarEstabelecimento(descricao: string): string {
  let texto = normalizarTexto(descricao)
    .replace(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  for (const prefixo of PREFIXOS_BANCO) {
    if (texto === prefixo) return ''
    if (texto.startsWith(`${prefixo} `)) {
      texto = texto.slice(prefixo.length + 1)
      break
    }
  }
  const tokens = texto
    .split(' ')
    .filter((token) => token && !/^\d+$/.test(token) && !TOKENS_SOCIETARIOS.has(token))
    .map((token) => (token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token))
  while (tokens.length > 1 && UFS.has(tokens[tokens.length - 1])) tokens.pop()
  return tokens.join(' ')
}

/** Palavras de segmento: sozinhas não identificam a loja ("supermercado" é qualquer um). */
const TOKENS_GENERICOS_LOJA = new Set([
  'supermercado', 'hipermercado', 'minimercado', 'mercado', 'atacadao', 'atacadista',
  'posto', 'farmacia', 'drogaria', 'padaria', 'restaurante', 'lanchonete', 'loja',
  'auto', 'center', 'centro', 'comercio', 'distribuidora', 'servico', 'empresa',
])

/**
 * Duas descrições são da mesma loja? Chave igual, ou uma contida na outra
 * com pelo menos uma palavra que identifica a loja (não só o segmento):
 * "xyz" casa com "supermercado xyz"; "supermercado" sozinho NÃO casa com
 * "supermercado xyz" como memória (quem cuida disso é o dicionário).
 */
export function mesmoEstabelecimento(a: string, b: string): boolean {
  const chaveA = normalizarEstabelecimento(a)
  const chaveB = normalizarEstabelecimento(b)
  if (!chaveA || !chaveB) return false
  if (chaveA === chaveB) return true
  const tokensA = new Set(chaveA.split(' '))
  const tokensB = new Set(chaveB.split(' '))
  const [menor, maior] = tokensA.size <= tokensB.size ? [tokensA, tokensB] : [tokensB, tokensA]
  if (![...menor].every((token) => maior.has(token))) return false
  return [...menor].some((token) => token.length >= 3 && !TOKENS_GENERICOS_LOJA.has(token))
}

/* ------------------------------------------------------------------ */
/* Dicionário brasileiro: segmento e rede conhecida pelo nome          */
/* ------------------------------------------------------------------ */

interface EntradaDicionario {
  termos: string[]
  /** Pedaços do nome da categoria da pessoa, em ordem de preferência. */
  categoriaNomes: string[]
  rotulo: string
  confianca: number
  tipo?: 'despesa' | 'receita'
}

const ALIMENTACAO = ['alimentacao', 'mercado', 'supermercado', 'comida']
const TRANSPORTE = ['transporte', 'combustivel', 'veiculo', 'carro']
const SAUDE = ['saude', 'farmacia', 'medico']
const ASSINATURAS = ['assinatura', 'streaming']
const CONTAS = ['contas', 'utilidade', 'moradia']
const EDUCACAO = ['educacao', 'escola', 'faculdade', 'curso']
const LAZER = ['lazer', 'entretenimento', 'viagem']

/**
 * Só nome que não deixa dúvida: palavra de segmento ("supermercado", "posto",
 * "farmácia") e rede conhecida e distintiva. Nome ambíguo ("extra", "dia",
 * "big", "amazon" sozinho) fica de fora de propósito — chutar marca errada
 * é pior que perguntar uma vez e aprender. Termo casa por palavra inteira.
 */
const DICIONARIO_BR: EntradaDicionario[] = [
  // Supermercado: segmento + redes distintivas
  { termos: ['supermercado', 'hipermercado', 'minimercado', 'mercadinho', 'atacadao', 'atacadista'], categoriaNomes: ALIMENTACAO, rotulo: 'parece supermercado pelo nome', confianca: 0.93 },
  { termos: ['carrefour', 'assai', 'pao de acucar', 'zaffari', 'muffato', 'angeloni', 'savegnago', 'covabra', 'prezunic', 'guanabara', 'sams club', 'makro', 'roldao', 'fort atacadista', 'bompreco', 'gbarbosa', 'mix mateus', 'super nosso', 'verdemar', 'st marche', 'hirota', 'shibata', 'nagumo', 'tauste', 'tenda atacado', 'semar supermercado'], categoriaNomes: ALIMENTACAO, rotulo: 'é uma rede de supermercado conhecida', confianca: 0.92 },
  { termos: ['mercado'], categoriaNomes: ALIMENTACAO, rotulo: 'parece mercado pelo nome', confianca: 0.86 },
  { termos: ['padaria', 'panificadora', 'confeitaria'], categoriaNomes: ALIMENTACAO, rotulo: 'parece padaria pelo nome', confianca: 0.9 },
  { termos: ['restaurante', 'lanchonete', 'pizzaria', 'hamburgueria', 'churrascaria', 'marmita', 'ifood', 'rappi'], categoriaNomes: ALIMENTACAO, rotulo: 'parece comida/restaurante pelo nome', confianca: 0.9 },
  // Posto e transporte
  { termos: ['auto posto', 'posto', 'combustivel', 'gasolina', 'etanol', 'diesel'], categoriaNomes: TRANSPORTE, rotulo: 'parece posto de combustível pelo nome', confianca: 0.92 },
  { termos: ['ipiranga', 'shell', 'vibra energia', 'petrobras distribuidora'], categoriaNomes: TRANSPORTE, rotulo: 'é uma rede de posto conhecida', confianca: 0.9 },
  { termos: ['uber', '99app', '99 taxi', '99 pop', 'cabify', 'indriver', 'estacionamento', 'pedagio', 'sem parar', 'conectcar', 'veloe'], categoriaNomes: TRANSPORTE, rotulo: 'parece transporte pelo nome', confianca: 0.9 },
  // Farmácia e saúde
  { termos: ['farmacia', 'drogaria'], categoriaNomes: SAUDE, rotulo: 'parece farmácia pelo nome', confianca: 0.93 },
  { termos: ['drogasil', 'droga raia', 'pague menos', 'ultrafarma', 'panvel', 'nissei', 'farmacia catarinense', 'drogaria sao paulo'], categoriaNomes: SAUDE, rotulo: 'é uma rede de farmácia conhecida', confianca: 0.92 },
  { termos: ['smart fit', 'bluefit', 'gympass', 'wellhub', 'academia'], categoriaNomes: SAUDE, rotulo: 'parece academia pelo nome', confianca: 0.86 },
  // Assinaturas
  { termos: ['netflix', 'spotify', 'globoplay', 'disney plus', 'hbo max', 'amazon prime', 'prime video', 'youtube premium', 'icloud', 'deezer'], categoriaNomes: ASSINATURAS, rotulo: 'é uma assinatura conhecida', confianca: 0.93 },
  // Contas da casa: utilidades distintivas; operadora é palavra comum, confiança menor
  { termos: ['enel', 'cemig', 'copel', 'cpfl', 'equatorial energia', 'neoenergia', 'sabesp', 'sanepar', 'cedae', 'corsan', 'comgas'], categoriaNomes: CONTAS, rotulo: 'é uma conta de luz/água/gás conhecida', confianca: 0.9 },
  { termos: ['claro', 'vivo', 'tim', 'oi fibra', 'algar telecom'], categoriaNomes: CONTAS, rotulo: 'parece operadora de telefone/internet', confianca: 0.8 },
  // Educação e lazer
  { termos: ['escola', 'colegio', 'faculdade', 'universidade', 'udemy', 'alura'], categoriaNomes: EDUCACAO, rotulo: 'parece educação pelo nome', confianca: 0.88 },
  { termos: ['cinemark', 'kinoplex', 'cinema', 'sympla', 'eventim', 'airbnb', 'booking', 'decolar'], categoriaNomes: LAZER, rotulo: 'parece lazer/viagem pelo nome', confianca: 0.88 },
  // Receita
  { termos: ['salario', 'folha de pagamento', 'proventos'], categoriaNomes: ['salario'], rotulo: 'parece salário pela descrição', confianca: 0.9, tipo: 'receita' },
]

/** Descrições em que a palavra de segmento engana: não é mercado de comida. */
const EXCECOES_DICIONARIO = ['mercado livre', 'mercado pago', 'mercado financeiro']

function categoriaPorNomes(
  nomes: string[],
  categorias: Categoria[],
  tipoProcurado: 'despesa' | 'receita' | null,
): Categoria | null {
  for (const nome of nomes) {
    const achada = categorias.find(
      (c) => c.id != null && (!tipoProcurado || c.tipo === tipoProcurado) && normalizarTexto(c.nome).includes(nome),
    )
    if (achada) return achada
  }
  return null
}

/**
 * Palpite pelo nome da loja (segmento/rede), apontando para uma categoria que
 * a pessoa já tem. Sem categoria compatível no plano dela, não inventa uma.
 */
export function sugerirCategoriaPorDicionario(entrada: {
  descricao: string
  valor?: number
  categorias?: Categoria[]
}): { categoriaId: number; confianca: number; rotulo: string; termo: string } | null {
  if (!entrada.categorias?.length) return null
  const tipoProcurado = entrada.valor != null ? (entrada.valor < 0 ? 'despesa' : 'receita') : null
  const chave = ` ${normalizarEstabelecimento(entrada.descricao)} `
  if (chave.trim() === '') return null
  const excecao = EXCECOES_DICIONARIO.some((termo) => chave.includes(` ${termo} `))
  const candidatas = DICIONARIO_BR.flatMap((entradaDic) =>
    entradaDic.termos
      .filter((termo) => chave.includes(` ${termo} `))
      .map((termo) => ({ entradaDic, termo })),
  )
    .filter(({ entradaDic, termo }) => {
      if (entradaDic.tipo && tipoProcurado && entradaDic.tipo !== tipoProcurado) return false
      // "mercado livre/pago" não é supermercado: o segmento "mercado" não vale ali.
      if (excecao && (termo === 'mercado' || termo === 'supermercado')) return false
      return true
    })
    .sort((a, b) => b.termo.length - a.termo.length || b.entradaDic.confianca - a.entradaDic.confianca)
  for (const { entradaDic, termo } of candidatas) {
    const categoria = categoriaPorNomes(entradaDic.categoriaNomes, entrada.categorias, tipoProcurado)
    if (categoria?.id != null) {
      return { categoriaId: categoria.id, confianca: entradaDic.confianca, rotulo: entradaDic.rotulo, termo }
    }
  }
  return null
}

/** Categoria de reserva do automático: não é escolha da pessoa, não ensina nada. */
export function ehCategoriaReserva(nome: string | undefined): boolean {
  if (!nome) return false
  const norm = normalizarTexto(nome)
  return norm === 'outras despesas' || norm === 'outras receitas' || norm === 'a classificar'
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
  origem: 'regra' | 'memoria' | 'dicionario' | 'historico' | 'arquivo' | null
  /** Explicação em linguagem simples, para a tela mostrar de onde veio a sugestão. */
  motivo: string
}

function nivelDe(confianca: number): NivelConfiancaCategoria {
  return confianca >= 0.85 ? 'certa' : confianca >= 0.55 ? 'provavel' : 'duvida'
}

/**
 * Sugestão de categoria com nível de confiança, aprendendo do que já existe:
 * 1) regra que a própria pessoa cadastrou/aprendeu corrigindo (certeza quase total);
 * 2) memória da loja: mesmo CNPJ, ou mesmo estabelecimento normalizado, que a
 *    pessoa já classificou antes — categoriza igual sozinho, explicando de onde veio;
 * 3) categoria escrita no arquivo batendo com uma categoria cadastrada;
 * 4) dicionário brasileiro: segmento ("supermercado", "posto", "farmácia") e
 *    rede conhecida pelo nome, apontando para categoria que a pessoa já tem;
 * 5) histórico: descrições iguais/parecidas já categorizadas votam, pesando semelhança e
 *    quantas vezes aquela categoria venceu para descrições assim. Empate ou voto único fraco
 *    vira "dúvida" — a importação só pede atenção nessas.
 * Lançamento que caiu na categoria de reserva ("Outras Despesas") não vota:
 * foi o automático que não sabia, não a pessoa que escolheu — senão o erro
 * se reforça para sempre. Categoria de tipo trocado nunca é sugerida.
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

  const nomeDaCategoria = (categoriaId: number) =>
    entrada.categorias?.find((c) => c.id === categoriaId)?.nome
  const historicoUtil = entrada.historico.filter(
    (l) =>
      l.categoriaId != null &&
      categoriaCompativel(l.categoriaId) &&
      !ehCategoriaReserva(nomeDaCategoria(l.categoriaId)) &&
      (!tipoProcurado || !l.tipo || l.tipo === tipoProcurado),
  )

  // Memória da loja: mesmo CNPJ é a identidade mais forte; mesmo
  // estabelecimento normalizado vem logo depois. Uma classificação anterior
  // da pessoa já basta para categorizar igual sozinho; se ela classificou a
  // mesma loja de jeitos diferentes, vira dúvida para a fila, sem chutar.
  const cnpjNovo = extrairCnpj(entrada.descricao)
  const memoria = (
    casam: { descricao: string; categoriaId?: number }[],
    confiancaBase: number,
    motivoDe: (exemplo: string, vezes: number) => string,
  ): SugestaoCategoria | null => {
    if (casam.length === 0) return null
    const votos = new Map<number, { vezes: number; exemplo: string }>()
    for (const l of casam) {
      const atual = votos.get(l.categoriaId!) ?? { vezes: 0, exemplo: l.descricao }
      atual.vezes += 1
      votos.set(l.categoriaId!, atual)
    }
    const ordenados = [...votos.entries()].sort((a, b) => b[1].vezes - a[1].vezes)
    const [melhorId, melhor] = ordenados[0]
    const dominancia = melhor.vezes / casam.length
    if (dominancia < 0.65) {
      return {
        categoriaId: melhorId,
        confianca: 0.5,
        nivel: 'duvida',
        origem: 'memoria',
        motivo: `você já classificou "${melhor.exemplo}" de jeitos diferentes — me confirma esta?`,
      }
    }
    const confianca = Math.min(0.97, confiancaBase + (melhor.vezes >= 3 ? 0.02 : 0))
    return {
      categoriaId: melhorId,
      confianca,
      nivel: nivelDe(confianca),
      origem: 'memoria',
      motivo: motivoDe(melhor.exemplo, melhor.vezes),
    }
  }

  if (cnpjNovo) {
    const porCnpj = memoria(
      historicoUtil.filter((l) => extrairCnpj(l.descricao) === cnpjNovo),
      0.96,
      (exemplo, vezes) =>
        `mesmo CNPJ de "${exemplo}", que você já classificou assim${vezes > 1 ? ` ${vezes} vezes` : ''}`,
    )
    if (porCnpj) return porCnpj
  }
  const porLoja = memoria(
    historicoUtil.filter((l) => mesmoEstabelecimento(entrada.descricao, l.descricao)),
    0.94,
    (exemplo, vezes) =>
      `categorizei porque você já classificou "${exemplo}" assim${vezes > 1 ? ` (${vezes} vezes)` : ''}`,
  )
  if (porLoja) return porLoja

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

  const porDicionario = sugerirCategoriaPorDicionario({
    descricao: entrada.descricao,
    valor: entrada.valor,
    categorias: entrada.categorias,
  })
  if (porDicionario && categoriaCompativel(porDicionario.categoriaId)) {
    return {
      categoriaId: porDicionario.categoriaId,
      confianca: porDicionario.confianca,
      nivel: nivelDe(porDicionario.confianca),
      origem: 'dicionario',
      motivo: `${porDicionario.rotulo} ("${porDicionario.termo}") — se não for, corrija que eu aprendo`,
    }
  }

  const descricaoNorm = texto
  const votos = new Map<number, { pontos: number; iguais: number; exemplos: number; exemplo: string }>()
  for (const lancamento of historicoUtil) {
    if (!lancamento.categoriaId) continue
    const igual = normalizarTexto(lancamento.descricao) === descricaoNorm
    const similaridade = igual ? 1 : similaridadeDescricao(entrada.descricao, lancamento.descricao)
    if (similaridade < 0.34) continue
    const atual = votos.get(lancamento.categoriaId) ?? {
      pontos: 0,
      iguais: 0,
      exemplos: 0,
      exemplo: lancamento.descricao,
    }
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
        ? `categorizei porque você já classificou "${melhor.exemplo}" assim${melhor.iguais > 1 ? ` (${melhor.iguais} vezes)` : ''}`
        : `parece com "${melhor.exemplo}", que você já classificou assim`,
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
  // CNPJ na descrição é a identidade exata da loja: a regra guarda os dígitos
  // e casa formatado ou corrido, mesmo se o nome vier diferente do banco.
  const cnpj = extrairCnpj(descricao)
  if (cnpj) return cnpj
  const tokens = [...new Set(normalizarEstabelecimento(descricao).split(' ').filter(Boolean))]
  const significativos = tokens.filter((token) => token.length >= 3 && /[a-z]/.test(token))
  if (significativos.length === 0) {
    const reserva = [...new Set(tokenizar(descricao))]
    return reserva.length === 0 ? null : reserva.slice(0, 2).join(' ')
  }
  return significativos.slice(0, 2).join(' ')
}

/** Quanto dá para confiar que a palavra-chave aprendida vale para os próximos parecidos. */
function confiancaDaPalavraChave(palavraChave: string): number {
  if (/^\d{14}$/.test(palavraChave)) return 0.97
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
    const cnpjCorrigido = extrairCnpj(corrigido.descricao)
    return (
      descricaoNorm === descricaoCorrigidaNorm ||
      (cnpjCorrigido != null && extrairCnpj(l.descricao) === cnpjCorrigido) ||
      mesmoEstabelecimento(l.descricao, corrigido.descricao) ||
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

/* ------------------------------------------------------------------ */
/* Fila "precisam de você": só o que o automático não soube           */
/* ------------------------------------------------------------------ */

export interface GrupoFilaCategorizacao {
  chave: string
  /** Nome da loja como apareceu, para a pessoa reconhecer. */
  exemploDescricao: string
  estabelecimento: string
  cnpj: string | null
  tipo: 'despesa' | 'receita'
  lancamentoIds: number[]
  quantidade: number
  total: number
  ultimaData: string
  sugestao: SugestaoCategoria
}

type LancamentoFila = Pick<
  Lancamento,
  'id' | 'data' | 'descricao' | 'valor' | 'tipo' | 'categoriaId' | 'status' | 'observacao' | 'tags'
>

function veioDoAutomatico(l: LancamentoFila): boolean {
  if (l.tags?.includes('banco-conectado')) return true
  const obs = normalizarTexto(l.observacao ?? '')
  return obs.includes('pluggy') || obs.includes('importado do extrato')
}

/**
 * Agrupa por loja os lançamentos automáticos (banco conectado/importação)
 * que caíram sem categoria ou na categoria de reserva. Uma decisão por loja
 * resolve todas as compras dela e ensina a regra para as próximas — a fila
 * é só do que o app não sabe, nunca do que ele já categorizou sozinho.
 * Lançamento manual em "Outras" não entra: foi escolha da pessoa.
 */
export function montarFilaCategorizacao(entrada: {
  lancamentos: LancamentoFila[]
  categorias: Categoria[]
  regras: RegraCategorizacao[]
  /** Janela em dias para trás a partir do lançamento mais recente. Padrão 180. */
  janelaDias?: number
}): GrupoFilaCategorizacao[] {
  const nomePorId = new Map(entrada.categorias.map((c) => [c.id, c.nome]))
  const candidatos = entrada.lancamentos.filter(
    (l) =>
      l.id != null &&
      (l.tipo === 'despesa' || l.tipo === 'receita') &&
      veioDoAutomatico(l) &&
      (l.categoriaId == null || ehCategoriaReserva(nomePorId.get(l.categoriaId))),
  )
  if (candidatos.length === 0) return []
  const maisRecente = candidatos.reduce((max, l) => (l.data > max ? l.data : max), candidatos[0].data)
  const limite = new Date(`${maisRecente}T12:00:00`)
  limite.setDate(limite.getDate() - (entrada.janelaDias ?? 180))
  const dataLimite = limite.toISOString().slice(0, 10)

  const grupos = new Map<string, GrupoFilaCategorizacao>()
  for (const l of candidatos) {
    if (l.data < dataLimite) continue
    const cnpj = extrairCnpj(l.descricao)
    const estabelecimento = normalizarEstabelecimento(l.descricao)
    const chave = `${l.tipo}:${cnpj ?? estabelecimento ?? normalizarTexto(l.descricao)}`
    const grupo = grupos.get(chave) ?? {
      chave,
      exemploDescricao: l.descricao,
      estabelecimento,
      cnpj,
      tipo: l.tipo as 'despesa' | 'receita',
      lancamentoIds: [],
      quantidade: 0,
      total: 0,
      ultimaData: l.data,
      sugestao: sugerirCategoriaComConfianca({
        descricao: l.descricao,
        valor: l.tipo === 'despesa' ? -l.valor : l.valor,
        regras: entrada.regras,
        historico: entrada.lancamentos,
        categorias: entrada.categorias,
      }),
    }
    grupo.lancamentoIds.push(l.id!)
    grupo.quantidade += 1
    grupo.total = Math.round((grupo.total + l.valor) * 100) / 100
    if (l.data >= grupo.ultimaData) {
      grupo.ultimaData = l.data
      grupo.exemploDescricao = l.descricao
    }
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].sort(
    (a, b) => b.quantidade - a.quantidade || b.ultimaData.localeCompare(a.ultimaData),
  )
}
