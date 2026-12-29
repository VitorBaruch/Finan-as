import type { Categoria, ContaFinanceira, Lancamento } from './types'
import { extrairCnpj, normalizarEstabelecimento, similaridadeDescricao } from './categorizacao'
import { descricaoNucleo, normalizarNome } from './revisaoDados'
import { arredondarCentavos } from './dinheiro'
import { adicionarDias, diasEntre, hojeISO } from './format'
import { moedaDaConta } from './moeda'

/**
 * Assinaturas e cobranças esquecidas — detecção pura, sem cadastro manual.
 *
 * Lê os lançamentos que já existem (Pluggy, notificação, manual) e agrupa
 * despesas realizadas pelo estabelecimento normalizado (CNPJ quando a
 * descrição traz um válido) + conta/cartão. Nada aqui cancela, apaga ou
 * inventa: uso, posse do bem e link de cancelamento são perguntas/checklist
 * honestos para a pessoa, nunca inferência.
 *
 * Valores monetários principais saem em CENTAVOS inteiros
 * (`custoMensalCentavos`/`custoAnualCentavos`); os campos em reais são só
 * conveniência de exibição derivada deles.
 */

export type TipoCobrancaRecorrente =
  | 'assinatura'
  | 'academia'
  | 'seguro'
  | 'tag_pedagio'
  | 'clube_app_servico'
  | 'recorrencia_comum'

export type CadenciaCobranca = 'semanal' | 'quinzenal' | 'mensal' | 'anual' | 'irregular'

export type DecisaoAssinatura = 'continuar' | 'revisar' | 'cancelar'

export type TipoSinalAssinatura =
  | 'aumento'
  | 'queda'
  | 'retorno_apos_dormencia'
  | 'sem_cobranca_recente'
  | 'duplicidade_parecida'
  | 'trial_virou_cobranca'
  | 'trial_pode_virar_cobranca'
  | 'renovacao_anual_proxima'
  | 'cobranca_apos_cancelamento'
  | 'cancelamento_aguardando_verificacao'

export interface SinalAssinatura {
  tipo: TipoSinalAssinatura
  severidade: 'info' | 'atencao' | 'alta'
  /** Texto pronto, em português simples, sem afirmar o que não se sabe. */
  descricao: string
  /** Centavos envolvidos no sinal, quando faz sentido (ex.: valor do aumento). */
  valorCentavos?: number
  percentual?: number
  /** Outra cobrança envolvida (duplicidade), pela chave dela. */
  outraChave?: string
  outraDescricao?: string
  dataISO?: string
}

export interface DecisaoRegistrada {
  decisao: DecisaoAssinatura
  /** Data (yyyy-MM-dd) em que a pessoa decidiu; sem ela não dá para afirmar cobrança pós-cancelamento. */
  em?: string
}

export interface CancelamentoMarcado {
  /** Chave da cobrança (ver `chaveCobranca`) ou trecho da descrição. */
  chave?: string
  descricao?: string
  em: string
}

export interface OcorrenciaCobranca {
  lancamentoId?: number
  data: string
  valorCentavos: number
  descricao: string
}

export interface AssinaturaDetectada {
  /** Identidade estável: `contaId|cnpj:...` ou `contaId|nome normalizado`. */
  chave: string
  /** Nome como apareceu na cobrança mais recente (para a pessoa reconhecer). */
  nome: string
  estabelecimentoNormalizado: string
  cnpj: string | null
  tipo: TipoCobrancaRecorrente
  cadencia: CadenciaCobranca
  confianca: 'alta' | 'media' | 'baixa'
  contaId: number
  contaNome?: string
  categoriaId?: number
  categoriaNome?: string
  ocorrencias: OcorrenciaCobranca[]
  quantidadeCobrancas: number
  primeiraCobrancaISO: string
  ultimaCobrancaISO: string
  ultimoValorCentavos: number
  /** Mediana das cobranças (centavos) — base honesta para "valor típico". */
  valorTipicoCentavos: number
  totalJaCobradoCentavos: number
  custoMensalCentavos: number
  custoAnualCentavos: number
  /** Conveniência em reais, derivada dos centavos. */
  custoMensal: number
  custoAnual: number
  /** Data em que a próxima cobrança era esperada a partir da última (pode estar no passado). */
  esperadaEmISO: string | null
  /** Próxima data provável rolada para hoje/futuro; null quando não há cadência confiável. */
  proximaCobrancaProvavelISO: string | null
  /** Há lançamento previsto futuro casando com esta cobrança. */
  proximaPrevistaLancamentoId?: number
  /** Cobrou dentro da janela esperada da cadência (não prova que continua ativa). */
  ativaProvavel: boolean
  sinais: SinalAssinatura[]
  decisao: DecisaoRegistrada | null
  /** Nunca 'cancelar': cancelar é decisão da pessoa. Sem sinal relevante, 'continuar'. */
  decisaoSugerida: 'continuar' | 'revisar'
  perguntas: string[]
  checklistCancelamento: ChecklistCancelamento
}

export interface ChecklistCancelamento {
  /** Sempre null: nenhum link é inventado sem confirmação oficial. */
  linkOficial: null
  observacao: string
  passos: string[]
}

export interface OpcoesDeteccaoAssinaturas {
  hoje?: string
  contas?: ContaFinanceira[]
  categorias?: Categoria[]
  /** Decisões já tomadas, por chave da cobrança. */
  decisoes?: Record<string, DecisaoAssinatura | DecisaoRegistrada> | Map<string, DecisaoAssinatura | DecisaoRegistrada>
  /** Cancelamentos marcados fora das tags (ex.: preferência sincronizada). */
  cancelamentos?: CancelamentoMarcado[]
  /** Padrão false: a tela da pessoa dona vê as próprias cobranças privadas. Widgets/MCP devem filtrar antes. */
  excluirPrivados?: boolean
  /** Janela de histórico em dias para trás a partir de hoje. Padrão: sem corte. */
  janelaDias?: number
}

/* ------------------------------------------------------------------ */
/* Utilidades de dinheiro/data compartilhadas pelas frentes 1–2        */
/* ------------------------------------------------------------------ */

/** Reais (float do lançamento) → centavos inteiros, sem resíduo binário. */
export function centavosDe(valorReais: number): number {
  if (!Number.isFinite(valorReais)) return 0
  return Math.round(arredondarCentavos(valorReais) * 100)
}

export function reaisDe(centavos: number): number {
  return arredondarCentavos(centavos / 100)
}

/** Soma meses a uma data ISO preservando o dia (31/01 + 1 mês = 28/02). */
export function somarMesesData(dataISO: string, meses: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  const alvo = new Date(ano, mes - 1 + meses, 1)
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
  const d = Math.min(dia, ultimoDia)
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function mediana(numeros: number[]): number {
  if (numeros.length === 0) return 0
  const ordenados = [...numeros].sort((a, b) => a - b)
  const meio = Math.floor(ordenados.length / 2)
  return ordenados.length % 2 === 1
    ? ordenados[meio]
    : Math.round((ordenados[meio - 1] + ordenados[meio]) / 2)
}

/* ------------------------------------------------------------------ */
/* Classificação pelo nome/categoria                                   */
/* ------------------------------------------------------------------ */

const TERMOS: Record<Exclude<TipoCobrancaRecorrente, 'recorrencia_comum'>, string[]> = {
  academia: [
    'academia', 'smart fit', 'smartfit', 'bluefit', 'bodytech', 'gympass', 'wellhub',
    'crossfit', 'totalpass', 'selfit', 'pratique fitness', 'bio ritmo', 'cia athletica',
    'just fit', 'panobianco', 'gavioes academia', 'ultra academia',
  ],
  seguro: [
    'seguro', 'seguradora', 'porto seguro', 'sulamerica', 'sul america', 'bradesco seguros',
    'itau seguros', 'mapfre', 'tokio marine', 'allianz', 'zurich', 'liberty seguros',
    'azul seguros', 'youse', 'pier seguros', 'justos seguro', 'protecao veicular',
    'assistencia veicular', 'plano de saude', 'unimed', 'amil', 'hapvida', 'notredame',
    'odonto', 'plano odontologico', 'previdencia',
  ],
  tag_pedagio: [
    'sem parar', 'conectcar', 'veloe', 'tag pedagio', 'pedagio', 'move mais', 'movemais',
    'taggy', 'greenpass', 'autopass', 'estacionamento mensal', 'mensalidade estacionamento',
  ],
  assinatura: [
    'assinatura', 'netflix', 'spotify', 'globoplay', 'disney', 'hbo', 'max streaming',
    'prime video', 'amazon prime', 'youtube premium', 'youtube music', 'deezer', 'tidal',
    'apple tv', 'paramount', 'star plus', 'star+', 'crunchyroll', 'audible', 'kindle unlimited',
    'leitura assinatura', 'streaming', 'playplus', 'directv go', 'claro tv', 'sky assinatura',
  ],
  clube_app_servico: [
    'clube', 'app ', 'aplicativo', 'software', 'saas', 'icloud', 'google one', 'google storage',
    'microsoft 365', 'office 365', 'adobe', 'canva', 'notion', 'dropbox', 'antivirus',
    'norton', 'mcafee', 'kaspersky', 'duolingo', 'game pass', 'xbox', 'playstation', 'psn',
    'nintendo', 'steam assinatura', 'ea play', 'ubisoft', 'internet fibra', 'fibra optica',
    'plano celular', 'plano movel', 'telefone movel', 'banda larga', 'armazenamento nuvem',
    'chatgpt', 'openai', 'claude ai', 'gemini advanced', 'curso online assinatura',
  ],
}

function contemTermo(textoBruto: string, termos: string[]): boolean {
  const textoNormalizado = textoBruto.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
  const comEspacos = ` ${textoNormalizado} `
  return termos.some((t) => {
    const termo = normalizarNome(t)
    return termo.includes(' ') ? textoNormalizado.includes(termo) : comEspacos.includes(` ${termo} `) || textoNormalizado.startsWith(`${termo} `)
  })
}

/**
 * Tipo provável da cobrança pelo nome (e categoria, quando houver).
 * Ordem importa: academia/seguro/tag são mais específicos que "assinatura".
 */
export function classificarCobranca(descricao: string, categoriaNome?: string): TipoCobrancaRecorrente {
  const texto = normalizarNome(`${descricao} ${categoriaNome ?? ''}`)
  if (contemTermo(texto, TERMOS.academia)) return 'academia'
  if (contemTermo(texto, TERMOS.tag_pedagio)) return 'tag_pedagio'
  if (contemTermo(texto, TERMOS.seguro)) return 'seguro'
  if (contemTermo(texto, TERMOS.assinatura)) return 'assinatura'
  if (contemTermo(texto, TERMOS.clube_app_servico)) return 'clube_app_servico'
  // Categoria chamada "Assinaturas" também é evidência, mesmo sem marca conhecida.
  if (categoriaNome && /assinatura|streaming/.test(normalizarNome(categoriaNome))) return 'assinatura'
  return 'recorrencia_comum'
}

const TERMOS_UTILIDADE = [
  'conta de luz', 'conta de agua', 'conta de gas', 'energia eletrica', 'enel', 'cemig',
  'copel', 'cpfl', 'equatorial', 'neoenergia', 'sabesp', 'sanepar', 'cedae', 'corsan',
  'comgas', 'condominio', 'aluguel', 'iptu', 'ipva', 'internet', 'telefone', 'celular',
  'claro', 'vivo', 'tim', 'oi fibra', 'algar',
]

/** Conta de utilidade/moradia: valor varia mês a mês sem deixar de ser esperada. */
export function ehContaUtilidade(descricao: string): boolean {
  return contemTermo(normalizarNome(descricao), TERMOS_UTILIDADE)
}

const ROTULO_TIPO: Record<TipoCobrancaRecorrente, string> = {
  assinatura: 'Assinatura',
  academia: 'Academia',
  seguro: 'Seguro/plano',
  tag_pedagio: 'Tag/pedágio',
  clube_app_servico: 'Clube/app/serviço',
  recorrencia_comum: 'Cobrança recorrente',
}

export function rotuloTipoCobranca(tipo: TipoCobrancaRecorrente): string {
  return ROTULO_TIPO[tipo]
}

/* ------------------------------------------------------------------ */
/* Chave e decisões via tags (sincronizável sem migração)              */
/* ------------------------------------------------------------------ */

/** Remove sufixo de parcela/trial do nome para agrupar a mesma cobrança. */
function limparDescricaoAgrupamento(descricao: string): string {
  return descricao
    .replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, ' ')
    .replace(/\bparcela\s*\d+\s*(de|\/)\s*\d+\b/gi, ' ')
    .replace(/\b(trial|teste gratis|teste gratuito|periodo gratuito|free trial)\b/gi, ' ')
}

export function chaveCobranca(l: Pick<Lancamento, 'descricao' | 'contaId'>): string {
  const cnpj = extrairCnpj(l.descricao)
  if (cnpj) return `${l.contaId}|cnpj:${cnpj}`
  const nome = normalizarEstabelecimento(limparDescricaoAgrupamento(l.descricao)) || descricaoNucleo(l.descricao)
  return `${l.contaId}|${nome}`
}

/**
 * Decisão gravada em tag sincronizável do lançamento:
 * `assinatura-continuar`, `assinatura-revisar`, `assinatura-cancelar`
 * e opcionalmente `assinatura-decisao-em:2026-12-01`.
 */
export function decisaoDeTags(tags: string[] | undefined): DecisaoRegistrada | null {
  const lista = (tags ?? []).map((t) => t.trim().toLowerCase().replace(/^#/, ''))
  const em = lista.find((t) => t.startsWith('assinatura-decisao-em:'))?.slice('assinatura-decisao-em:'.length)
  for (const decisao of ['cancelar', 'revisar', 'continuar'] as DecisaoAssinatura[]) {
    if (lista.includes(`assinatura-${decisao}`)) {
      return { decisao, em: em && /^\d{4}-\d{2}-\d{2}$/.test(em) ? em : undefined }
    }
  }
  if (lista.some((t) => ['assinatura-cancelada', 'cancelado', 'cancelamento'].includes(t))) {
    return { decisao: 'cancelar', em: em && /^\d{4}-\d{2}-\d{2}$/.test(em) ? em : undefined }
  }
  return null
}

export function tagsParaDecisao(decisao: DecisaoAssinatura, em?: string): string[] {
  const tags = [`assinatura-${decisao}`]
  if (em && /^\d{4}-\d{2}-\d{2}$/.test(em)) tags.push(`assinatura-decisao-em:${em}`)
  return tags
}

/* ------------------------------------------------------------------ */
/* Checklist e perguntas honestas                                      */
/* ------------------------------------------------------------------ */

export function checklistCancelamento(nome: string, tipo: TipoCobrancaRecorrente): ChecklistCancelamento {
  const passos = [
    `Abra o app ou site oficial de "${nome}" pelo canal que você já usa (não por link de e-mail ou mensagem).`,
    'Procure por Assinatura, Plano, Pagamentos ou Cancelar e conclua o cancelamento até a tela de confirmação.',
    'Guarde print ou protocolo da confirmação, com a data.',
    'Marque aqui como "cancelar" com a data, para o app conferir se cobra de novo.',
    'Na próxima fatura/extrato, confira se a cobrança parou; se cobrar depois do cancelamento, conteste com o protocolo.',
  ]
  if (tipo === 'academia') passos.splice(1, 0, 'Confira se há fidelidade/multa ou aviso prévio no contrato da academia antes de cancelar.')
  if (tipo === 'seguro') passos.splice(1, 0, 'Confira a vigência e se cancelar deixa algum bem ou pessoa sem cobertura.')
  if (tipo === 'tag_pedagio') passos.splice(1, 0, 'Confira se há saldo, tag ativa em outro veículo ou pedágio pendente antes de encerrar.')
  return {
    linkOficial: null,
    observacao: 'Sem link confirmado no app: nenhum endereço de cancelamento é inventado aqui.',
    passos,
  }
}

export function perguntasDeUso(nome: string, tipo: TipoCobrancaRecorrente): string[] {
  const base = [`Você ou alguém da casa ainda usa "${nome}"?`]
  switch (tipo) {
    case 'academia':
      return [...base, 'Você foi à academia no último mês?', 'Existe plano mais barato ou pausa possível?']
    case 'seguro':
      return [...base, 'Você ainda tem o bem ou a necessidade que esse seguro/plano cobre?', 'A cobertura continua fazendo sentido pelo valor?']
    case 'tag_pedagio':
      return [...base, 'Você ainda tem o veículo/tag ligado a essa cobrança?', 'Você usa pedágio/estacionamento com frequência?']
    case 'assinatura':
      return [...base, 'Se cancelasse hoje, alguém sentiria falta neste mês?', 'Há outro serviço parecido já pago?']
    case 'clube_app_servico':
      return [...base, 'Você abriu esse app/serviço no último mês?', 'A versão gratuita ou um plano menor resolveria?']
    default:
      return [...base, 'Essa cobrança continua necessária todo mês?']
  }
}

/* ------------------------------------------------------------------ */
/* Detecção                                                            */
/* ------------------------------------------------------------------ */

function ehParcelada(l: Lancamento): boolean {
  if (l.numeroParcela != null) return true
  return /\(\s*\d+\s*\/\s*\d+\s*\)|\bparcela\s*\d+\s*(de|\/)\s*\d+\b/i.test(l.descricao)
}

function ehNaoAssinatura(l: Lancamento): boolean {
  const texto = normalizarNome(l.descricao)
  return (
    ehParcelada(l) ||
    /pagamento (de |da )?fatura|^fatura\b|fatura (do |da )?(cartao|paga)|estorno|reembolso|devolucao/.test(texto)
  )
}

function ehTrial(l: Lancamento): boolean {
  const texto = normalizarNome(`${l.descricao} ${l.observacao ?? ''}`)
  return /\btrial\b|teste gratis|teste gratuito|periodo gratuito|free trial|primeiro mes gratis/.test(texto)
}

function mencionaAnual(l: Lancamento): boolean {
  const texto = normalizarNome(`${l.descricao} ${l.observacao ?? ''}`)
  return /\banual\b|renovacao|12 meses|plano anual/.test(texto)
}

interface GrupoBruto {
  chave: string
  lancamentos: Lancamento[] // realizados, ordenados por data
  previstos: Lancamento[]
}

function cadenciaDosIntervalos(intervalos: number[], mencaoAnual: boolean): CadenciaCobranca {
  if (intervalos.length === 0) return mencaoAnual ? 'anual' : 'irregular'
  const med = mediana(intervalos)
  if (med >= 5 && med <= 9) return 'semanal'
  if (med >= 11 && med <= 19) return 'quinzenal'
  if (med >= 20 && med <= 45) return 'mensal'
  if (med >= 300 && med <= 440) return 'anual'
  return 'irregular'
}

function avancarCadencia(dataISO: string, cadencia: CadenciaCobranca): string | null {
  switch (cadencia) {
    case 'semanal': return adicionarDias(dataISO, 7)
    case 'quinzenal': return adicionarDias(dataISO, 14)
    case 'mensal': return somarMesesData(dataISO, 1)
    case 'anual': return somarMesesData(dataISO, 12)
    default: return null
  }
}

function diasDaCadencia(cadencia: CadenciaCobranca): number {
  return { semanal: 7, quinzenal: 14, mensal: 30, anual: 365, irregular: 30 }[cadencia]
}

function custoPorCadencia(ultimoCentavos: number, cadencia: CadenciaCobranca): { mensal: number; anual: number } {
  switch (cadencia) {
    case 'anual':
      return { mensal: Math.round(ultimoCentavos / 12), anual: ultimoCentavos }
    case 'semanal':
      return { mensal: Math.round((ultimoCentavos * 52) / 12), anual: ultimoCentavos * 52 }
    case 'quinzenal':
      return { mensal: Math.round((ultimoCentavos * 26) / 12), anual: ultimoCentavos * 26 }
    case 'mensal':
    case 'irregular':
      return { mensal: ultimoCentavos, anual: ultimoCentavos * 12 }
  }
}

function normalizarDecisoes(
  decisoes: OpcoesDeteccaoAssinaturas['decisoes'],
): Map<string, DecisaoRegistrada> {
  const mapa = new Map<string, DecisaoRegistrada>()
  if (!decisoes) return mapa
  const entradas = decisoes instanceof Map ? [...decisoes.entries()] : Object.entries(decisoes)
  for (const [chave, valor] of entradas) {
    mapa.set(chave, typeof valor === 'string' ? { decisao: valor } : valor)
  }
  return mapa
}

/**
 * Detecta cobranças recorrentes sem cadastro manual.
 *
 * Critérios (conservadores, para não chamar compra repetida de assinatura):
 * - 2+ cobranças realizadas com cadência reconhecível (semanal/quinzenal/
 *   mensal/anual); recorrência comum ainda exige valores parecidos;
 * - ou 1 cobrança com tipo conhecido (academia/seguro/tag/assinatura/app)
 *   e menção a trial/anual — confiança baixa, sinal explícito;
 * - parceladas e pagamento de fatura ficam fora (são outra frente).
 * Contas em moeda estrangeira (quando `contas` é informado) ficam fora da
 * soma em reais, como nos relatórios existentes.
 */
export function detectarAssinaturas(
  lancamentos: Lancamento[],
  opcoes: OpcoesDeteccaoAssinaturas = {},
): AssinaturaDetectada[] {
  const hoje = opcoes.hoje ?? hojeISO()
  const contaPorId = new Map((opcoes.contas ?? []).map((c) => [c.id, c]))
  const categoriaPorId = new Map((opcoes.categorias ?? []).map((c) => [c.id, c]))
  const decisoes = normalizarDecisoes(opcoes.decisoes)
  const limiteJanela = opcoes.janelaDias ? adicionarDias(hoje, -opcoes.janelaDias) : null

  const grupos = new Map<string, GrupoBruto>()
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || ehNaoAssinatura(l)) continue
    if (opcoes.excluirPrivados && l.privadoDe) continue
    const conta = contaPorId.get(l.contaId)
    if (conta && moedaDaConta(conta) !== 'BRL') continue
    if (l.status === 'realizado') {
      if (l.data > hoje) continue
      if (limiteJanela && l.data < limiteJanela) continue
      if (!(l.valor > 0) && !ehTrial(l)) continue
    } else if (l.data < hoje) {
      continue // previsto vencido não prova cobrança futura
    }
    const chave = chaveCobranca(l)
    const grupo = grupos.get(chave) ?? { chave, lancamentos: [], previstos: [] }
    if (l.status === 'realizado') grupo.lancamentos.push(l)
    else grupo.previstos.push(l)
    grupos.set(chave, grupo)
  }

  const detectadas: AssinaturaDetectada[] = []

  for (const grupo of grupos.values()) {
    const realizados = [...grupo.lancamentos].sort((a, b) => a.data.localeCompare(b.data))
    if (realizados.length === 0) continue
    const ultimo = realizados[realizados.length - 1]
    const categoriaNome = ultimo.categoriaId != null ? categoriaPorId.get(ultimo.categoriaId)?.nome : undefined
    const tipo = classificarCobranca(ultimo.descricao, categoriaNome)

    // Cobranças no mesmo mês somam (tag/pedágio pode cobrar várias vezes).
    const porMes = new Map<string, number>()
    for (const l of realizados) {
      const mes = l.data.slice(0, 7)
      porMes.set(mes, (porMes.get(mes) ?? 0) + centavosDe(l.valor))
    }
    const mesesOrdenados = [...porMes.keys()].sort()
    const valoresMensais = mesesOrdenados.map((m) => porMes.get(m)!)

    const intervalos: number[] = []
    for (let i = 1; i < realizados.length; i++) {
      const dias = diasEntre(realizados[i - 1].data, realizados[i].data)
      if (dias > 0) intervalos.push(dias)
    }
    const mencaoAnual = realizados.some(mencionaAnual)
    let cadencia = cadenciaDosIntervalos(intervalos, mencaoAnual)
    // Várias cobranças dentro dos meses, mês após mês: cadência mensal de fato.
    if (cadencia === 'irregular' && mesesOrdenados.length >= 3) {
      const gapsMeses = mesesOrdenados.slice(1).map((m, i) => {
        const [a1, m1] = mesesOrdenados[i].split('-').map(Number)
        const [a2, m2] = m.split('-').map(Number)
        return (a2 - a1) * 12 + (m2 - m1)
      })
      if (gapsMeses.every((g) => g >= 1 && g <= 2)) cadencia = 'mensal'
    }

    if (
      (cadencia === 'quinzenal' || cadencia === 'semanal') &&
      tipo === 'tag_pedagio' &&
      mesesOrdenados.length >= 2 &&
      realizados.length > mesesOrdenados.length
    ) {
      cadencia = 'mensal'
    }

    const valores = realizados.map((l) => centavosDe(l.valor)).filter((v) => v > 0)
    const tipico = mediana(valores)
    const ultimoValor = centavosDe(ultimo.valor)
    const ultimoMesTotal = valoresMensais[valoresMensais.length - 1] ?? ultimoValor
    const baseCusto = cadencia === 'mensal' && tipo === 'tag_pedagio' && realizados.length > mesesOrdenados.length
      ? ultimoMesTotal
      : ultimoValor

    const temTrial = realizados.some(ehTrial)
    const unicaConhecida = realizados.length === 1 && tipo !== 'recorrencia_comum' && (temTrial || mencaoAnual)
    if (realizados.length < 2 && !unicaConhecida) continue
    if (cadencia === 'irregular' && !unicaConhecida) continue
    if (tipo === 'recorrencia_comum') {
      // Compra repetida na mesma loja não é recorrência: exige cadência
      // mensal/anual e valores parecidos entre si.
      if (cadencia !== 'mensal' && cadencia !== 'anual') continue
      if (realizados.length < 3) continue
      const max = Math.max(...valores)
      const min = Math.min(...valores)
      if (!ehContaUtilidade(ultimo.descricao) && (tipico <= 0 || max / Math.max(min, 1) > 1.35)) continue
    }

    const sinais: SinalAssinatura[] = []

    // Aumento/queda: última cobrança contra a mediana das anteriores.
    if (valores.length >= 2) {
      const anteriores = valores.slice(0, -1)
      const base = mediana(anteriores)
      if (base > 0 && ultimoValor !== base) {
        const diferenca = ultimoValor - base
        const percentual = Math.round((diferenca / base) * 100)
        if (diferenca >= 100 && percentual >= 5) {
          sinais.push({
            tipo: 'aumento', severidade: percentual >= 20 ? 'alta' : 'atencao',
            descricao: `Subiu ${percentual}%: de ${reaisDe(base).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} para ${reaisDe(ultimoValor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`,
            valorCentavos: diferenca, percentual, dataISO: ultimo.data,
          })
        } else if (diferenca <= -100 && percentual <= -5) {
          sinais.push({
            tipo: 'queda', severidade: 'info',
            descricao: `Caiu ${Math.abs(percentual)}% na última cobrança.`,
            valorCentavos: diferenca, percentual, dataISO: ultimo.data,
          })
        }
      }
    }

    // Dormência e retorno: buraco de 2+ cadências entre cobranças.
    const diasCadencia = diasDaCadencia(cadencia)
    for (let i = 1; i < realizados.length; i++) {
      const gap = diasEntre(realizados[i - 1].data, realizados[i].data)
      if (gap >= diasCadencia * 2 + 10 && cadencia !== 'anual') {
        sinais.push({
          tipo: 'retorno_apos_dormencia', severidade: 'atencao',
          descricao: `Ficou ${gap} dias sem cobrar e voltou em ${realizados[i].data}. Você reativou ou voltou sozinha?`,
          dataISO: realizados[i].data,
        })
        break
      }
    }

    // Trial virando cobrança / trial ainda sem cobrança cheia.
    const indiceTrial = realizados.findIndex((l) => ehTrial(l) || centavosDe(l.valor) <= 100)
    if (indiceTrial >= 0 && indiceTrial < realizados.length - 1) {
      const depois = realizados.slice(indiceTrial + 1).find((l) => centavosDe(l.valor) > 100)
      if (depois) {
        sinais.push({
          tipo: 'trial_virou_cobranca', severidade: 'alta',
          descricao: `Começou como teste/grátis ou valor simbólico e virou cobrança de ${reaisDe(centavosDe(depois.valor)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em ${depois.data}.`,
          valorCentavos: centavosDe(depois.valor), dataISO: depois.data,
        })
      }
    } else if (temTrial && realizados.length === 1) {
      sinais.push({
        tipo: 'trial_pode_virar_cobranca', severidade: 'atencao',
        descricao: 'Parece período de teste: pode virar cobrança cheia se não cancelar antes do fim do teste.',
        dataISO: ultimo.data,
      })
    }

    // Próxima provável e silêncio recente.
    const esperadaEm = avancarCadencia(ultimo.data, cadencia)
    let proxima: string | null = null
    const previstoFuturo = [...grupo.previstos].sort((a, b) => a.data.localeCompare(b.data))[0]
    if (previstoFuturo) {
      proxima = previstoFuturo.data
    } else if (esperadaEm) {
      proxima = esperadaEm
      let protecao = 0
      while (proxima < hoje && protecao < 60) {
        const seguinte = avancarCadencia(proxima, cadencia)
        if (!seguinte) break
        proxima = seguinte
        protecao++
      }
    }
    const diasDesdeUltima = diasEntre(ultimo.data, hoje)
    const ativaProvavel = diasDesdeUltima <= diasCadencia * 1.6 + 7 || Boolean(previstoFuturo)
    if (!ativaProvavel && cadencia !== 'irregular') {
      sinais.push({
        tipo: 'sem_cobranca_recente', severidade: 'info',
        descricao: `Sem cobrança há ${diasDesdeUltima} dias (esperada por volta de ${esperadaEm ?? '—'}). Pode ter sido cancelada, pausada ou só atrasado — o app não sabe.`,
        dataISO: ultimo.data,
      })
    }

    // Renovação anual próxima.
    if (cadencia === 'anual' && proxima) {
      const faltam = diasEntre(hoje, proxima)
      if (faltam >= 0 && faltam <= 45) {
        sinais.push({
          tipo: 'renovacao_anual_proxima', severidade: 'atencao',
          descricao: `Renovação anual provável em ${proxima} (${faltam} dia(s)), por volta de ${reaisDe(ultimoValor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`,
          valorCentavos: ultimoValor, dataISO: proxima,
        })
      }
    }

    // Decisão: parâmetro vence; senão, tags dos lançamentos do grupo.
    let decisao: DecisaoRegistrada | null = decisoes.get(grupo.chave) ?? null
    if (!decisao) {
      for (const l of [...realizados].reverse()) {
        decisao = decisaoDeTags(l.tags)
        if (decisao) {
          // Tag sem data num lançamento: a data dele é o marco mais honesto.
          if (!decisao.em && decisao.decisao === 'cancelar') decisao = { ...decisao, em: l.data }
          break
        }
      }
    }
    // Cancelamentos marcados por parâmetro (chave ou trecho de descrição).
    if (!decisao || decisao.decisao !== 'cancelar') {
      const marcado = (opcoes.cancelamentos ?? []).find(
        (c) =>
          c.chave === grupo.chave ||
          (c.descricao && normalizarNome(ultimo.descricao).includes(normalizarNome(c.descricao))),
      )
      if (marcado) decisao = { decisao: 'cancelar', em: marcado.em }
    }

    if (decisao?.decisao === 'cancelar') {
      const apos = decisao.em
        ? realizados.filter((l) => l.data > decisao!.em!)
        : []
      if (apos.length > 0) {
        sinais.push({
          tipo: 'cobranca_apos_cancelamento', severidade: 'alta',
          descricao: `Cobrou ${apos.length} vez(es) depois do cancelamento marcado em ${decisao.em} — última em ${apos[apos.length - 1].data}. Guarde o protocolo e conteste se não reativou.`,
          valorCentavos: apos.reduce((s, l) => s + centavosDe(l.valor), 0),
          dataISO: apos[apos.length - 1].data,
        })
      } else {
        sinais.push({
          tipo: 'cancelamento_aguardando_verificacao', severidade: 'info',
          descricao: decisao.em
            ? `Cancelamento marcado em ${decisao.em}; ainda falta confirmar na próxima fatura/extrato que parou de cobrar.`
            : 'Cancelamento marcado sem data; confira na próxima fatura/extrato se parou de cobrar.',
          dataISO: decisao.em,
        })
      }
    }

    const { mensal, anual } = custoPorCadencia(baseCusto, cadencia)
    const confianca: AssinaturaDetectada['confianca'] =
      realizados.length >= 3 && cadencia !== 'irregular'
        ? 'alta'
        : realizados.length >= 2
          ? 'media'
          : 'baixa'

    detectadas.push({
      chave: grupo.chave,
      nome: ultimo.descricao.trim(),
      estabelecimentoNormalizado: normalizarEstabelecimento(limparDescricaoAgrupamento(ultimo.descricao)),
      cnpj: extrairCnpj(ultimo.descricao),
      tipo,
      cadencia,
      confianca,
      contaId: ultimo.contaId,
      contaNome: contaPorId.get(ultimo.contaId)?.nome,
      categoriaId: ultimo.categoriaId,
      categoriaNome,
      ocorrencias: realizados.map((l) => ({
        lancamentoId: l.id, data: l.data, valorCentavos: centavosDe(l.valor), descricao: l.descricao,
      })),
      quantidadeCobrancas: realizados.length,
      primeiraCobrancaISO: realizados[0].data,
      ultimaCobrancaISO: ultimo.data,
      ultimoValorCentavos: ultimoValor,
      valorTipicoCentavos: tipico,
      totalJaCobradoCentavos: valores.reduce((s, v) => s + v, 0),
      custoMensalCentavos: mensal,
      custoAnualCentavos: anual,
      custoMensal: reaisDe(mensal),
      custoAnual: reaisDe(anual),
      esperadaEmISO: esperadaEm,
      proximaCobrancaProvavelISO: proxima,
      proximaPrevistaLancamentoId: previstoFuturo?.id,
      ativaProvavel,
      sinais,
      decisao,
      decisaoSugerida: sinais.some((s) => s.severidade !== 'info') ? 'revisar' : 'continuar',
      perguntas: perguntasDeUso(ultimo.descricao.trim(), tipo),
      checklistCancelamento: checklistCancelamento(ultimo.descricao.trim(), tipo),
    })
  }

  // Duplicidade parecida entre grupos diferentes (outra conta ou nome quase igual).
  for (let i = 0; i < detectadas.length; i++) {
    for (let j = i + 1; j < detectadas.length; j++) {
      const a = detectadas[i]
      const b = detectadas[j]
      const mesmoNome = a.estabelecimentoNormalizado !== '' && a.estabelecimentoNormalizado === b.estabelecimentoNormalizado
      const parecido = mesmoNome || similaridadeDescricao(a.nome, b.nome) >= 0.6
      if (!parecido) continue
      const razao = Math.max(a.custoMensalCentavos, b.custoMensalCentavos) /
        Math.max(Math.min(a.custoMensalCentavos, b.custoMensalCentavos), 1)
      if (razao > 1.6) continue
      const sobrepoe = a.primeiraCobrancaISO <= b.ultimaCobrancaISO && b.primeiraCobrancaISO <= a.ultimaCobrancaISO
      if (!sobrepoe || (!a.ativaProvavel && !b.ativaProvavel)) continue
      const menor = Math.min(a.custoMensalCentavos, b.custoMensalCentavos)
      a.sinais.push({
        tipo: 'duplicidade_parecida', severidade: 'alta',
        descricao: `Parece duplicada com "${b.nome}"${b.contaNome ? ` (${b.contaNome})` : ''}: nomes e valores parecidos cobrando no mesmo período.`,
        valorCentavos: menor, outraChave: b.chave, outraDescricao: b.nome,
      })
      b.sinais.push({
        tipo: 'duplicidade_parecida', severidade: 'alta',
        descricao: `Parece duplicada com "${a.nome}"${a.contaNome ? ` (${a.contaNome})` : ''}: nomes e valores parecidos cobrando no mesmo período.`,
        valorCentavos: menor, outraChave: a.chave, outraDescricao: a.nome,
      })
      a.decisaoSugerida = 'revisar'
      b.decisaoSugerida = 'revisar'
    }
  }

  return detectadas.sort(
    (a, b) =>
      Number(b.ativaProvavel) - Number(a.ativaProvavel) ||
      b.custoMensalCentavos - a.custoMensalCentavos ||
      a.nome.localeCompare(b.nome, 'pt-BR'),
  )
}

export interface ResumoAssinaturas {
  quantidade: number
  ativasProvaveis: number
  totalMensalCentavos: number
  totalAnualCentavos: number
  porTipo: { tipo: TipoCobrancaRecorrente; quantidade: number; mensalCentavos: number; anualCentavos: number }[]
  comSinais: number
  /** Soma (sem repetir chave) do custo mensal das marcadas revisar/cancelar: teto potencial, não promessa. */
  potencialRevisaoMensalCentavos: number
  potencialRevisaoAnualCentavos: number
  proximaCobranca: { chave: string; nome: string; dataISO: string; valorCentavos: number } | null
}

export function resumirAssinaturas(assinaturas: AssinaturaDetectada[]): ResumoAssinaturas {
  const ativas = assinaturas.filter((a) => a.ativaProvavel)
  const porTipoMap = new Map<TipoCobrancaRecorrente, ResumoAssinaturas['porTipo'][number]>()
  for (const a of ativas) {
    const linha = porTipoMap.get(a.tipo) ?? { tipo: a.tipo, quantidade: 0, mensalCentavos: 0, anualCentavos: 0 }
    linha.quantidade++
    linha.mensalCentavos += a.custoMensalCentavos
    linha.anualCentavos += a.custoAnualCentavos
    porTipoMap.set(a.tipo, linha)
  }
  const vistas = new Set<string>()
  let potencialMensal = 0
  let potencialAnual = 0
  for (const a of assinaturas) {
    if (vistas.has(a.chave)) continue
    vistas.add(a.chave)
    if (a.decisao?.decisao === 'revisar' || a.decisao?.decisao === 'cancelar') {
      potencialMensal += a.custoMensalCentavos
      potencialAnual += a.custoAnualCentavos
    }
  }
  const proximas = ativas
    .filter((a) => a.proximaCobrancaProvavelISO)
    .sort((a, b) => a.proximaCobrancaProvavelISO!.localeCompare(b.proximaCobrancaProvavelISO!))
  return {
    quantidade: assinaturas.length,
    ativasProvaveis: ativas.length,
    totalMensalCentavos: ativas.reduce((s, a) => s + a.custoMensalCentavos, 0),
    totalAnualCentavos: ativas.reduce((s, a) => s + a.custoAnualCentavos, 0),
    porTipo: [...porTipoMap.values()].sort((a, b) => b.mensalCentavos - a.mensalCentavos),
    comSinais: assinaturas.filter((a) => a.sinais.some((s) => s.severidade !== 'info')).length,
    potencialRevisaoMensalCentavos: potencialMensal,
    potencialRevisaoAnualCentavos: potencialAnual,
    proximaCobranca: proximas[0]
      ? {
          chave: proximas[0].chave, nome: proximas[0].nome,
          dataISO: proximas[0].proximaCobrancaProvavelISO!,
          valorCentavos: proximas[0].ultimoValorCentavos,
        }
      : null,
  }
}
