import type {
  Categoria,
  ContaFinanceira,
  Cotacao,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
} from './types'
import { competenciaFatura, faturaAtual, faturasDoCartao, fechamentoPadrao, vencimentoFatura } from './cartao'
import { arredondarCentavos } from './dinheiro'
import { chaveMes, diasEntre, formatBRL, formatMesAno, hojeISO } from './format'
import { apenasContasBRL, converterParaBRL, moedaDaConta } from './moeda'
import { ehMovimentoEntrePessoas, saldosComPessoas } from './revisaoDados'

/**
 * Planejador de Dívidas — domínio puro (sem tela, sem banco).
 *
 * Junta tudo que a pessoa deve (passivos do patrimônio, fatura de cartão,
 * compra parcelada, conta vencida e dívida cadastrada à mão), estima quanto
 * sobra por mês sem comprometer o essencial e simula a quitação em três
 * ordens de prioridade:
 * - avalanche: maior taxa de juros primeiro (economiza mais);
 * - bola_de_neve: menor saldo primeiro (quita algo logo, ganha tração);
 * - vencida_primeiro: maior atraso primeiro (sai do nome sujo antes).
 *
 * Regras que valem pra tela inteira:
 * - Essencial não depende só da marcação manual: se nenhuma categoria estiver
 *   marcada, moradia/contas/alimentação/saúde/transporte/educação são
 *   sugeridas pelo nome e a estimativa usa o gasto real delas. Sem isso, quem
 *   nunca marcou nada via "essenciais = R$ 0" e uma margem falsa.
 * - Renda e essenciais são médias dos últimos 3 meses fechados dividindo só
 *   pelos meses que têm movimento (como o fôlego) — mês vazio não dilui.
 * - Só conta em BRL entra nas médias (apenasContasBRL); cartão/parcelada/
 *   vencida em moeda estrangeira são convertidos pela cotação, como antes.
 * - A simulação paga primeiro a parcela mínima de cada dívida ativa e só
 *   depois joga o resto em cascata na ordem da estratégia. Mês 1 do plano é
 *   o mês seguinte ao da referência.
 */

function finito(valor: number | undefined | null): number {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0
}

export type EstrategiaQuitacao = 'avalanche' | 'bola_de_neve' | 'vencida_primeiro'

export type OrigemDivida = 'cartao' | 'parcelada' | 'emprestimo' | 'vencida' | 'manual'

export interface DividaEntrada {
  /** Chave estável entre inventário, estado do plano e resultado: "item-N", "conta-N", "parcelada-N", "vencida-N" ou "manual-{id}". */
  chave: string
  nome: string
  saldoDevedor: number
  taxaJurosMensal: number // % ao mês
  valorOriginal?: number
  origem: OrigemDivida
  /** Parcela mínima mensal conhecida (parcelada/manual). Sem ela, a dívida só recebe o resto em cascata. */
  parcelaMensal?: number
  vencimento?: string // ISO yyyy-MM-dd
  diasAtraso: number // 0 = em dia
}

/** Dívida que a pessoa cadastra à mão no plano (não existe em conta/patrimônio). Id local, ex. crypto.randomUUID(). */
export interface DividaManual {
  id: string
  nome: string
  saldoDevedor: number
  taxaJurosMensal: number // % ao mês
  parcelaMensal?: number
  vencimento?: string // ISO yyyy-MM-dd
  valorOriginal?: number
}

export interface PagamentoPlano {
  chave: string
  mes: string // yyyy-MM, competência em que o pagamento foi feito
  valor: number
  data: string // ISO yyyy-MM-dd
}

/** Tudo que a tela persiste do plano (a infra guarda isso como um registro só). */
export interface EstadoPlanoDividas {
  dividasManuais: DividaManual[]
  /** Reserva de sobrevivência mensal que a pessoa quer preservar antes de atacar dívida. */
  reservaMensal: number
  estrategia: EstrategiaQuitacao
  aporteExtraMensal: number
  aporteUnico: number
  aporteUnicoMes: number // 1 = próximo mês
  /** Chaves de dívidas fora do plano (ex.: financiamento da casa que ela não quer acelerar). */
  excluidas: string[]
  /** Taxa mensal (% a.m.) informada à mão por chave — cartão nasce com 0 e a pessoa corrige aqui. */
  taxasOverride: Record<string, number>
  /** Ids de categorias sugeridas como essenciais que a pessoa dispensou (não sugerir de novo). */
  essenciaisDispensadas: number[]
  pagamentos: PagamentoPlano[]
  atualizadoEm?: string // ISO datetime
}

/** Clone antes de editar: é um objeto compartilhado, não um rascunho. */
export const ESTADO_PLANO_PADRAO: EstadoPlanoDividas = {
  dividasManuais: [],
  reservaMensal: 0,
  estrategia: 'avalanche',
  aporteExtraMensal: 0,
  aporteUnico: 0,
  aporteUnicoMes: 1,
  excluidas: [],
  taxasOverride: {},
  essenciaisDispensadas: [],
  pagamentos: [],
}

/**
 * Aplica o estado sobre o inventário: tira as excluídas e troca a taxa pelas
 * informadas à mão. É o que a tela passa pra simulação/comparação.
 */
export function aplicarEstadoPlano(dividas: DividaEntrada[], estado: EstadoPlanoDividas): DividaEntrada[] {
  const excluidas = new Set(estado.excluidas)
  return dividas
    .filter((d) => !excluidas.has(d.chave))
    .map((d) => {
      const taxa = estado.taxasOverride[d.chave]
      return taxa == null ? d : { ...d, taxaJurosMensal: Math.max(0, finito(taxa)) }
    })
}

// ---------------------------------------------------------------------------
// Essenciais: sugestão pelo nome + estimativa pelo gasto real
// ---------------------------------------------------------------------------

export interface SugestaoEssencial {
  categoria: Categoria
  motivo: string
  gastoMedioMensal: number
}

export interface EstimativaEssenciais {
  valorMensal: number
  fonte: 'marcadas' | 'estimativa' | 'sem-dados'
  categoriasConsideradas: number
  mesesMedia: number
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** Casa se algum pedaço do nome/grupo (separado por espaço, barra, parêntese) começa com a palavra. */
function casaPalavra(textoNormalizado: string, palavras: string[]): boolean {
  const pedacos = textoNormalizado.split(/[^a-z0-9]+/).filter(Boolean)
  return pedacos.some((pedaco) => palavras.some((palavra) => pedaco.startsWith(palavra)))
}

const GRUPOS_ESSENCIAIS: { palavras: string[]; motivo: string }[] = [
  {
    palavras: ['moradia', 'aluguel', 'condominio'],
    motivo: 'Moradia é o gasto que mantém a casa de pé — sem pagar, não tem onde morar.',
  },
  {
    palavras: ['contas', 'agua', 'luz', 'energia', 'internet', 'telefone', 'telefon', 'celular'],
    motivo: 'Conta da casa: água, luz, internet e telefone não dá pra simplesmente cortar.',
  },
  {
    palavras: ['alimentacao', 'mercado', 'supermercado'],
    motivo: 'Comida do mês é essencial — entra no custo de vida antes de qualquer dívida.',
  },
  {
    palavras: ['saude', 'plano', 'farmacia', 'remedio', 'medicamento'],
    motivo: 'Saúde e remédio não esperam a dívida acabar.',
  },
  {
    palavras: ['transporte', 'combustivel', 'onibus', 'passagem'],
    motivo: 'Transporte pra trabalhar e viver o dia a dia é custo fixo da casa.',
  },
  {
    palavras: ['educacao', 'faculdade', 'escola', 'escolar', 'curso', 'universidade'],
    motivo: 'Estudo em andamento é compromisso mensal, igual a uma conta fixa.',
  },
]

/** Nunca essencial: dívida em si (é o que o plano quita) e gasto que dá pra pausar. */
const PALAVRAS_NUNCA_ESSENCIAL = [
  'fatura',
  'emprestimo',
  'financiamento',
  'cartao',
  'juros',
  'divida',
  'lazer',
  'vestuario',
  'assinatura',
  'entretenimento',
  'diversao',
]

/** Chaves yyyy-MM dos últimos 3 meses fechados (sem o mês corrente), em ordem cronológica. */
function ultimos3MesesFechados(referencia: Date): string[] {
  const meses: string[] = []
  for (let i = 3; i >= 1; i--) {
    meses.push(chaveMes(hojeISO(new Date(referencia.getFullYear(), referencia.getMonth() - i, 1))))
  }
  return meses
}

interface MediaJanela {
  meses: string[]
  /** Meses da janela com alguma despesa realizada — o divisor das médias de gasto (como no fôlego). */
  mesesComDespesa: number
  /** Meses da janela com alguma receita realizada — o divisor da renda média. */
  mesesComReceita: number
  realizados: Lancamento[]
}

function janela3Meses(lancamentos: Lancamento[], referencia: Date): MediaJanela {
  const meses = ultimos3MesesFechados(referencia)
  const realizados = lancamentos.filter((l) => l.status === 'realizado' && meses.includes(chaveMes(l.data)))
  return {
    meses,
    mesesComDespesa: new Set(realizados.filter((l) => l.tipo === 'despesa').map((l) => chaveMes(l.data))).size,
    mesesComReceita: new Set(realizados.filter((l) => l.tipo === 'receita').map((l) => chaveMes(l.data))).size,
    realizados,
  }
}

function gastoMedioCategoria(janela: MediaJanela, categoriaId: number | undefined): number {
  if (categoriaId == null || janela.mesesComDespesa === 0) return 0
  const total = janela.realizados
    .filter((l) => l.tipo === 'despesa' && l.categoriaId === categoriaId)
    .reduce((a, l) => a + l.valor, 0)
  return arredondarCentavos(total / janela.mesesComDespesa)
}

/**
 * Categorias de despesa ainda NÃO marcadas como essenciais cujo nome/grupo é
 * gasto de sobrevivência (moradia, contas, alimentação, saúde, transporte,
 * educação). Financeira (fatura/empréstimo) e lazer/vestuário/assinaturas
 * nunca entram. O gasto médio é o realizado dos últimos 3 meses fechados,
 * dividido pelos meses com movimento — somando as sugestões, dá o custo
 * essencial mensal estimado.
 */
export function sugerirEssenciais(
  categorias: Categoria[],
  lancamentos: Lancamento[],
  referencia = new Date(),
): SugestaoEssencial[] {
  const janela = janela3Meses(lancamentos, referencia)
  const sugestoes: SugestaoEssencial[] = []

  for (const categoria of categorias) {
    if (categoria.tipo !== 'despesa' || categoria.essencial || categoria.financeira) continue
    const texto = normalizar(`${categoria.nome} ${categoria.grupo}`)
    if (casaPalavra(texto, PALAVRAS_NUNCA_ESSENCIAL)) continue
    const grupo = GRUPOS_ESSENCIAIS.find((g) => casaPalavra(texto, g.palavras))
    if (!grupo) continue
    sugestoes.push({
      categoria,
      motivo: grupo.motivo,
      gastoMedioMensal: gastoMedioCategoria(janela, categoria.id),
    })
  }

  return sugestoes.sort(
    (a, b) => b.gastoMedioMensal - a.gastoMedioMensal || a.categoria.ordem - b.categoria.ordem,
  )
}

/**
 * Quanto a casa gasta por mês com o essencial. Se há categoria marcada, usa
 * as marcadas; se ninguém marcou nada, estima pelas sugeridas pelo nome (é o
 * caso de quem usa o plano de contas padrão sem mexer); sem gasto realizado
 * na janela, devolve sem-dados com 0 em vez de inventar número. Só BRL.
 */
export function estimarEssenciais(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  referencia = new Date(),
): EstimativaEssenciais {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const janela = janela3Meses(lancamentosBRL, referencia)

  const marcadas = categorias.filter((c) => c.tipo === 'despesa' && c.essencial)
  if (marcadas.length > 0) {
    return {
      valorMensal: arredondarCentavos(
        marcadas.reduce((a, c) => a + gastoMedioCategoria(janela, c.id), 0),
      ),
      fonte: 'marcadas',
      categoriasConsideradas: marcadas.length,
      mesesMedia: janela.mesesComDespesa,
    }
  }

  const sugeridas = sugerirEssenciais(categorias, lancamentosBRL, referencia)
  if (sugeridas.length === 0 || janela.mesesComDespesa === 0) {
    return { valorMensal: 0, fonte: 'sem-dados', categoriasConsideradas: sugeridas.length, mesesMedia: 0 }
  }

  return {
    valorMensal: arredondarCentavos(sugeridas.reduce((a, s) => a + s.gastoMedioMensal, 0)),
    fonte: 'estimativa',
    categoriasConsideradas: sugeridas.length,
    mesesMedia: janela.mesesComDespesa,
  }
}

// ---------------------------------------------------------------------------
// Margem de segurança
// ---------------------------------------------------------------------------

export interface MargemSeguranca {
  rendaLiquidaMedia: number
  despesasEssenciais: number
  fonteEssenciais: EstimativaEssenciais['fonte']
  reservaSobrevivencia: number
  valorMaximoSeguro: number
  /** Meses da janela que tinham receita e entraram na média da renda. */
  mesesRenda: number
}

/**
 * Quanto dá pra usar por mês pra acelerar dívidas sem comprometer o básico:
 * renda média dos últimos 3 meses fechados (dividindo só pelos meses com
 * receita — mês vazio não dilui), menos o essencial (marcado ou estimado) e
 * menos a reserva que a pessoa definiu. Nunca negativo: sem margem, o plano
 * avisa em vez de sugerir um pagamento que sufoca o mês. Só BRL.
 */
export function calcularMargemSeguranca(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[],
  reservaSobrevivencia: number,
  referencia = new Date(),
): MargemSeguranca {
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const janela = janela3Meses(lancamentosBRL, referencia)

  const receitaTotal = janela.realizados.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
  const rendaLiquidaMedia =
    janela.mesesComReceita > 0 ? arredondarCentavos(receitaTotal / janela.mesesComReceita) : 0

  const essenciais = estimarEssenciais(contas, lancamentos, categorias, referencia)
  const reserva = Math.max(0, reservaSobrevivencia)
  const valorMaximoSeguro = arredondarCentavos(
    Math.max(0, rendaLiquidaMedia - essenciais.valorMensal - reserva),
  )

  return {
    rendaLiquidaMedia,
    despesasEssenciais: essenciais.valorMensal,
    fonteEssenciais: essenciais.fonte,
    reservaSobrevivencia: reserva,
    valorMaximoSeguro,
    mesesRenda: janela.mesesComReceita,
  }
}

// ---------------------------------------------------------------------------
// Inventário de dívidas
// ---------------------------------------------------------------------------

function diasAtrasoDe(vencimento: string | undefined, hoje: string): number {
  if (!vencimento || vencimento >= hoje) return 0
  return diasEntre(vencimento, hoje)
}

/** Datas de todas as parcelas de uma compra parcelada, da primeira à última. */
function datasParcelas(rec: LancamentoRecorrente): string[] {
  const total = rec.totalParcelas ?? 0
  const [ano, mes] = rec.dataInicio.split('-').map(Number)
  const datas: string[] = []
  for (let i = 0; i < total; i++) {
    const cursor = new Date(ano, mes - 1 + i, 1)
    const ultimoDia = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
    datas.push(hojeISO(new Date(cursor.getFullYear(), cursor.getMonth(), Math.min(rec.diaDoMes, ultimoDia))))
  }
  return datas
}

/**
 * Junta tudo que a pessoa deve, sem contar a mesma dívida duas vezes:
 * - passivos do Patrimônio (empréstimo/financiamento cadastrado);
 * - cartão com saldo negativo (fatura em aberto, vencimento da fatura atual);
 * - compra parcelada ativa (recorrente com total de parcelas): saldo são as
 *   parcelas restantes — as previstas já lançadas mais as ocorrências futuras
 *   que o gerador ainda não lançou (ele só gera 3 meses pra frente, então
 *   somar só os previstos subestimaria uma parcelada longa);
 * - conta vencida: despesa prevista com data passada, fora de cartão e fora
 *   de recorrência (parcelada atrasada já entrou como parcelada, despesa de
 *   cartão já está na fatura);
 * - dívidas manuais do estado do plano.
 */
export function listarDividas(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  itens: ItemPatrimonial[],
  cotacoes: Cotacao[],
  saldoConta: (conta: ContaFinanceira, lancamentos: Lancamento[]) => number,
  recorrentes: LancamentoRecorrente[] = [],
  manuais: DividaManual[] = [],
  referencia = new Date(),
): DividaEntrada[] {
  const hoje = hojeISO(referencia)
  const contaPorId = new Map(contas.map((c) => [c.id, c]))
  const emBRL = (valor: number, contaId: number | undefined) =>
    arredondarCentavos(converterParaBRL(valor, moedaDaConta(contaPorId.get(contaId ?? -1)), cotacoes))

  const doPatrimonio: DividaEntrada[] = itens
    .filter((i) => i.tipo === 'passivo' && i.valor > 0)
    .map((i) => ({
      chave: `item-${i.id}`,
      nome: i.nome,
      saldoDevedor: arredondarCentavos(i.valor),
      taxaJurosMensal: Math.max(0, finito(i.taxaJurosMensal)),
      valorOriginal: i.valorOriginal,
      origem: 'emprestimo' as const,
      diasAtraso: 0,
    }))

  const dosCartoes: DividaEntrada[] = contas
    .filter((c) => c.tipo === 'cartao' && !c.arquivada)
    .flatMap((c) => {
      const saldo = saldoConta(c, lancamentos)
      if (saldo >= 0) return []
      const diaFechamento = fechamentoPadrao(c)
      const diaVencimento = c.diaVencimentoFatura ?? diaFechamento
      const vencimento =
        faturaAtual(c, faturasDoCartao(c, lancamentos, []), referencia)?.vencimento ??
        vencimentoFatura(competenciaFatura(hoje, diaFechamento), diaVencimento, diaFechamento)
      return [
        {
          chave: `conta-${c.id}`,
          nome: `Fatura em aberto — ${c.nome}`,
          saldoDevedor: emBRL(-saldo, c.id),
          taxaJurosMensal: 0,
          origem: 'cartao' as const,
          vencimento,
          diasAtraso: diasAtrasoDe(vencimento, hoje),
        },
      ]
    })

  const dasParceladas: DividaEntrada[] = recorrentes
    .filter((r) => r.ativo && r.tipo === 'despesa' && (r.totalParcelas ?? 0) > 0)
    .flatMap((r) => {
      const previstas = lancamentos
        .filter((l) => r.id != null && l.recorrenteId === r.id && l.status === 'previsto' && l.tipo === 'despesa')
        .sort((a, b) => a.data.localeCompare(b.data))
      const futuras = datasParcelas(r).filter((data) => data >= hoje)
      const previstasFuturas = previstas.filter((l) => l.data >= hoje).length
      const naoLancadas = Math.max(0, futuras.length - previstasFuturas)

      const saldoDevedor = arredondarCentavos(
        previstas.reduce((a, l) => a + emBRL(l.valor, l.contaId), 0) + naoLancadas * emBRL(r.valor, r.contaId),
      )
      if (saldoDevedor <= 0) return []

      const vencimento = previstas[0]?.data ?? futuras[0]
      return [
        {
          chave: `parcelada-${r.id}`,
          nome: r.descricao,
          saldoDevedor,
          taxaJurosMensal: 0,
          valorOriginal: arredondarCentavos((r.totalParcelas ?? 0) * emBRL(r.valor, r.contaId)),
          origem: 'parcelada' as const,
          parcelaMensal: emBRL(r.valor, r.contaId),
          vencimento,
          diasAtraso: diasAtrasoDe(vencimento, hoje),
        },
      ]
    })

  const idsCartao = new Set(contas.filter((c) => c.tipo === 'cartao').map((c) => c.id))
  const dasVencidas: DividaEntrada[] = lancamentos
    .filter(
      (l) =>
        l.status === 'previsto' &&
        l.tipo === 'despesa' &&
        l.data < hoje &&
        !l.recorrenteId &&
        !ehMovimentoEntrePessoas(l) &&
        !idsCartao.has(l.contaId),
    )
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((l) => ({
      chave: `vencida-${l.id ?? `${l.data}-${normalizar(l.descricao).replace(/[^a-z0-9]+/g, '-')}`}`,
      nome: l.descricao,
      saldoDevedor: emBRL(l.valor, l.contaId),
      taxaJurosMensal: 0,
      origem: 'vencida' as const,
      vencimento: l.data,
      diasAtraso: diasAtrasoDe(l.data, hoje),
    }))

  const dasManuais: DividaEntrada[] = manuais
    .filter((m) => m.saldoDevedor > 0)
    .map((m) => ({
      chave: `manual-${m.id}`,
      nome: m.nome,
      saldoDevedor: arredondarCentavos(m.saldoDevedor),
      taxaJurosMensal: Math.max(0, finito(m.taxaJurosMensal)),
      valorOriginal: m.valorOriginal,
      origem: 'manual' as const,
      parcelaMensal: m.parcelaMensal == null ? undefined : Math.max(0, finito(m.parcelaMensal)),
      vencimento: m.vencimento,
      diasAtraso: diasAtrasoDe(m.vencimento, hoje),
    }))

  // Empréstimo familiar classificado (mãe/Aline emprestam, família devolve):
  // saldo líquido que a família ainda deve para a pessoa. Líquido para não
  // contar duas vezes quando a mesma pessoa também deve para a família.
  const doEmprestimoFamiliar: DividaEntrada[] = saldosComPessoas(lancamentos)
    .filter((s) => s.saldoEmprestimo < 0)
    .map((s) => ({
      chave: `familia-${s.pessoa.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      nome: `Empréstimo familiar — ${s.pessoa}`,
      saldoDevedor: arredondarCentavos(-s.saldoEmprestimo),
      taxaJurosMensal: 0,
      origem: 'emprestimo' as const,
      diasAtraso: 0,
    }))

  return [...doPatrimonio, ...dosCartoes, ...dasParceladas, ...dasVencidas, ...dasManuais, ...doEmprestimoFamiliar].filter(
    (d) => d.saldoDevedor > 0,
  )
}

// ---------------------------------------------------------------------------
// Simulação de quitação
// ---------------------------------------------------------------------------

export interface LinhaPlanoMes {
  mes: number // 1 = próximo mês
  competencia: string // yyyy-MM
  pagamentos: { chave: string; nome: string; valor: number }[]
  totalPago: number
  jurosMes: number
  saldoRestante: number
  /** Soma das parcelas mensais das dívidas já quitadas até este mês — quanto o mês seguinte respira. */
  caixaLiberadoMes: number
  quitadasNesteMes: string[] // chaves
}

export interface ResultadoDivida {
  chave: string
  nome: string
  saldoDevedorInicial: number
  mesQuitacao: number | null // null = não quita dentro do horizonte simulado
  dataQuitacao: string | null // yyyy-MM
  totalJurosPagos: number
  progressoReal: number | null // % já pago do valorOriginal até hoje, fora da simulação
}

export interface ResultadoPlano {
  estrategia: EstrategiaQuitacao
  quitavel: boolean
  mesesAtePlanoZerado: number | null
  dataQuitacao: string | null // yyyy-MM
  totalDividas: number
  totalJurosProjetados: number
  /** Soma das parcelas mensais de todas as dívidas — o fôlego mensal quando o plano zera. */
  caixaLiberadoFinal: number
  dividas: ResultadoDivida[]
  /** Mês a mês, limitado a 120 linhas pra tela não explodir (a simulação vai até 600). */
  plano: LinhaPlanoMes[]
}

export interface OpcoesSimulacao {
  aporteExtraMensal?: number
  aporteUnico?: number
  aporteUnicoMes?: number // 1 = próximo mês
  referencia?: Date
}

const HORIZONTE_MAXIMO_MESES = 600 // 50 anos — teto de segurança pra nunca rodar um loop infinito
const MAX_LINHAS_PLANO = 120
const SALDO_ABSURDO = 1e12 // juros compostos sem pagamento estourariam o número; acima disso, não quita e pronto

/** % já pago de uma dívida na vida real (não simulado) — independe de ela estar incluída no plano ou não. */
export function progressoReal(d: { valorOriginal?: number; saldoDevedor: number }): number | null {
  if (!d.valorOriginal || d.valorOriginal <= 0) return null
  return Math.max(0, Math.min(100, ((d.valorOriginal - d.saldoDevedor) / d.valorOriginal) * 100))
}

function competenciaDoMes(referencia: Date, mes: number): string {
  return chaveMes(hojeISO(new Date(referencia.getFullYear(), referencia.getMonth() + mes, 1)))
}

interface EstadoDivida {
  entrada: DividaEntrada
  saldoAtual: number
  mesQuitacao: number | null
  jurosPagos: number
}

function ordenarPorEstrategia(ativas: EstadoDivida[], estrategia: EstrategiaQuitacao): EstadoDivida[] {
  const taxa = (d: EstadoDivida) => Math.max(0, finito(d.entrada.taxaJurosMensal))
  return [...ativas].sort((a, b) => {
    if (estrategia === 'avalanche') {
      return taxa(b) - taxa(a) || b.entrada.diasAtraso - a.entrada.diasAtraso || b.saldoAtual - a.saldoAtual
    }
    if (estrategia === 'bola_de_neve') {
      return a.saldoAtual - b.saldoAtual || taxa(b) - taxa(a)
    }
    return b.entrada.diasAtraso - a.entrada.diasAtraso || taxa(b) - taxa(a) || b.saldoAtual - a.saldoAtual
  })
}

/**
 * Simula, mês a mês, o pagamento das dívidas com o valor mensal disponível
 * (+ aporte extra mensal; aporte único entra inteiro no mês indicado).
 * Cada mês: juros sobre o saldo, primeiro a parcela mínima de cada dívida
 * ativa (na ordem da estratégia, se o orçamento não cobre todas), depois o
 * restante em cascata na ordem da estratégia. Tudo arredondado a centavos.
 */
export function simularQuitacaoDividas(
  dividas: DividaEntrada[],
  valorMensalDisponivel: number,
  estrategia: EstrategiaQuitacao,
  opcoes: OpcoesSimulacao = {},
): ResultadoPlano {
  const referencia = opcoes.referencia ?? new Date()
  const aporteExtra = Math.max(0, finito(opcoes.aporteExtraMensal))
  const aporteUnico = Math.max(0, finito(opcoes.aporteUnico))
  const aporteUnicoMes = Math.max(1, Math.floor(finito(opcoes.aporteUnicoMes) || 1))
  const orcamentoMensal = Math.max(0, finito(valorMensalDisponivel)) + aporteExtra

  const comSaldo = dividas.filter((d) => finito(d.saldoDevedor) > 0)
  const totalDividas = arredondarCentavos(comSaldo.reduce((a, d) => a + d.saldoDevedor, 0))
  const caixaLiberadoFinal = arredondarCentavos(
    comSaldo.reduce((a, d) => a + Math.max(0, finito(d.parcelaMensal)), 0),
  )

  const estado: EstadoDivida[] = comSaldo.map((d) => ({
    entrada: d,
    saldoAtual: arredondarCentavos(d.saldoDevedor),
    mesQuitacao: null,
    jurosPagos: 0,
  }))
  // Resultado sai na ordem de prioridade inicial da estratégia.
  const ordemResultado = ordenarPorEstrategia(estado, estrategia)

  const montarResultado = (quitavel: boolean, meses: number | null, plano: LinhaPlanoMes[]): ResultadoPlano => ({
    estrategia,
    quitavel,
    mesesAtePlanoZerado: meses,
    dataQuitacao: meses != null && meses > 0 ? competenciaDoMes(referencia, meses) : null,
    totalDividas,
    totalJurosProjetados: arredondarCentavos(estado.reduce((a, d) => a + d.jurosPagos, 0)),
    caixaLiberadoFinal,
    dividas: ordemResultado.map((d) => ({
      chave: d.entrada.chave,
      nome: d.entrada.nome,
      saldoDevedorInicial: arredondarCentavos(d.entrada.saldoDevedor),
      mesQuitacao: d.mesQuitacao,
      dataQuitacao: d.mesQuitacao != null ? competenciaDoMes(referencia, d.mesQuitacao) : null,
      totalJurosPagos: d.jurosPagos,
      progressoReal: progressoReal(d.entrada),
    })),
    plano,
  })

  if (estado.length === 0) return montarResultado(true, 0, [])
  if (orcamentoMensal <= 0 && aporteUnico <= 0) return montarResultado(false, null, [])

  const plano: LinhaPlanoMes[] = []
  let mes = 0
  while (estado.some((d) => d.saldoAtual > 0) && mes < HORIZONTE_MAXIMO_MESES) {
    mes++
    const ativas = estado.filter((d) => d.saldoAtual > 0)

    let jurosMes = 0
    for (const d of ativas) {
      const juros = arredondarCentavos(d.saldoAtual * (Math.max(0, finito(d.entrada.taxaJurosMensal)) / 100))
      d.saldoAtual = arredondarCentavos(d.saldoAtual + juros)
      d.jurosPagos = arredondarCentavos(d.jurosPagos + juros)
      jurosMes = arredondarCentavos(jurosMes + juros)
    }

    let restante = arredondarCentavos(orcamentoMensal + (mes === aporteUnicoMes ? aporteUnico : 0))
    const pagos = new Map<string, number>()
    const pagar = (d: EstadoDivida, teto: number) => {
      if (restante <= 0 || d.saldoAtual <= 0 || teto <= 0) return
      const valor = arredondarCentavos(Math.min(teto, d.saldoAtual, restante))
      if (valor <= 0) return
      d.saldoAtual = arredondarCentavos(d.saldoAtual - valor)
      restante = arredondarCentavos(restante - valor)
      pagos.set(d.entrada.chave, arredondarCentavos((pagos.get(d.entrada.chave) ?? 0) + valor))
      if (d.saldoAtual <= 0 && d.mesQuitacao == null) d.mesQuitacao = mes
    }

    const ordenadas = ordenarPorEstrategia(ativas, estrategia)
    // 1) Parcelas mínimas, pra nenhuma dívida ficar sem o mínimo enquanto outra recebe tudo.
    for (const d of ordenadas) pagar(d, Math.max(0, finito(d.entrada.parcelaMensal)))
    // 2) O que sobrou vai em cascata pra prioritária da estratégia.
    for (const d of ordenadas) pagar(d, Number.POSITIVE_INFINITY)

    const quitadasNesteMes = ativas.filter((d) => d.mesQuitacao === mes).map((d) => d.entrada.chave)
    if (plano.length < MAX_LINHAS_PLANO) {
      plano.push({
        mes,
        competencia: competenciaDoMes(referencia, mes),
        pagamentos: ordenadas
          .filter((d) => (pagos.get(d.entrada.chave) ?? 0) > 0)
          .map((d) => ({ chave: d.entrada.chave, nome: d.entrada.nome, valor: pagos.get(d.entrada.chave)! })),
        totalPago: arredondarCentavos([...pagos.values()].reduce((a, v) => a + v, 0)),
        jurosMes,
        saldoRestante: arredondarCentavos(estado.reduce((a, d) => a + Math.max(0, d.saldoAtual), 0)),
        caixaLiberadoMes: arredondarCentavos(
          estado
            .filter((d) => d.mesQuitacao != null && d.mesQuitacao <= mes)
            .reduce((a, d) => a + Math.max(0, finito(d.entrada.parcelaMensal)), 0),
        ),
        quitadasNesteMes,
      })
    }

    const saldoTotal = estado.reduce((a, d) => a + Math.max(0, d.saldoAtual), 0)
    if (saldoTotal > SALDO_ABSURDO) break
    // Depois das linhas que a tela mostra, se o orçamento mensal não cobre nem
    // os juros e não vem aporte único pela frente, o saldo nunca mais cai.
    if (mes >= MAX_LINHAS_PLANO && mes >= aporteUnicoMes && orcamentoMensal <= jurosMes && saldoTotal > 0) break
  }

  const quitavel = estado.every((d) => d.saldoAtual <= 0)
  return montarResultado(quitavel, quitavel ? mes : null, plano)
}

// ---------------------------------------------------------------------------
// Comparação das três estratégias + veredito
// ---------------------------------------------------------------------------

const NOME_ESTRATEGIA: Record<EstrategiaQuitacao, string> = {
  avalanche: 'avalanche (maior juros primeiro)',
  bola_de_neve: 'bola de neve (menor dívida primeiro)',
  vencida_primeiro: 'vencidas primeiro (maior atraso primeiro)',
}

/**
 * Roda as três estratégias com o mesmo orçamento e recomenda uma: menor
 * juros total, desempate menor prazo. Exceção: havendo dívida vencida há
 * mais de 30 dias, se atacar as vencidas primeiro custa no máximo 10% de
 * juros a mais, ela ganha — sair do atraso vale mais que a economia pequena.
 */
export function compararEstrategias(
  dividas: DividaEntrada[],
  valorMensal: number,
  opcoes: OpcoesSimulacao = {},
): { resultados: ResultadoPlano[]; recomendada: EstrategiaQuitacao; veredito: string } {
  const estrategias: EstrategiaQuitacao[] = ['avalanche', 'bola_de_neve', 'vencida_primeiro']
  const resultados = estrategias.map((e) => simularQuitacaoDividas(dividas, valorMensal, e, opcoes))
  const porEstrategia = new Map(resultados.map((r) => [r.estrategia, r]))

  const comSaldo = dividas.filter((d) => finito(d.saldoDevedor) > 0)
  const orcamento = Math.max(0, finito(valorMensal)) + Math.max(0, finito(opcoes.aporteExtraMensal))
  const temAporte = orcamento > 0 || (opcoes.aporteUnico ?? 0) > 0

  if (comSaldo.length === 0) {
    return {
      resultados,
      recomendada: 'avalanche',
      veredito: 'Você não tem dívidas no plano — nada para quitar por aqui.',
    }
  }
  if (!temAporte) {
    return {
      resultados,
      recomendada: 'avalanche',
      veredito:
        'Sem margem mensal sobrando, o plano não anda: primeiro precisa liberar algum valor por mês para começar a quitar.',
    }
  }

  const quitaveis = resultados.filter((r) => r.quitavel)
  const candidatas = quitaveis.length > 0 ? quitaveis : resultados
  const melhor = [...candidatas].sort(
    (a, b) =>
      a.totalJurosProjetados - b.totalJurosProjetados ||
      (a.mesesAtePlanoZerado ?? Number.POSITIVE_INFINITY) - (b.mesesAtePlanoZerado ?? Number.POSITIVE_INFINITY),
  )[0]

  let recomendada = melhor.estrategia
  const vencida = porEstrategia.get('vencida_primeiro')!
  const temVencidaAntiga = comSaldo.some((d) => d.diasAtraso > 30)
  if (
    temVencidaAntiga &&
    recomendada !== 'vencida_primeiro' &&
    (quitaveis.length === 0 || vencida.quitavel) &&
    vencida.totalJurosProjetados <= melhor.totalJurosProjetados * 1.1
  ) {
    recomendada = 'vencida_primeiro'
  }

  const escolhida = porEstrategia.get(recomendada)!
  if (!escolhida.quitavel) {
    return {
      resultados,
      recomendada,
      veredito: `Com ${formatBRL(orcamento)} por mês o plano não quita as dívidas, porque os juros comem o pagamento — vale renegociar ou aumentar o valor mensal.`,
    }
  }

  const meses = escolhida.mesesAtePlanoZerado ?? 0
  const prazo = `${meses} ${meses === 1 ? 'mês' : 'meses'}`
  const ate = escolhida.dataQuitacao ? ` (até ${formatMesAno(escolhida.dataQuitacao)})` : ''
  const juros = formatBRL(escolhida.totalJurosProjetados)
  const caixa =
    escolhida.caixaLiberadoFinal > 0
      ? ` e liberando ${formatBRL(escolhida.caixaLiberadoFinal)} por mês no fim`
      : ''
  const veredito =
    recomendada === 'vencida_primeiro' && temVencidaAntiga
      ? `Como há dívida vencida há mais de 30 dias, comece pelas vencidas: você quita tudo em ${prazo}${ate}, pagando ${juros} de juros no caminho${caixa}.`
      : `Pela estratégia ${NOME_ESTRATEGIA[recomendada]}, você quita tudo em ${prazo}${ate}, pagando ${juros} de juros no caminho${caixa}.`

  return { resultados, recomendada, veredito }
}

// ---------------------------------------------------------------------------
// Renegociação, alertas e acompanhamento
// ---------------------------------------------------------------------------

export interface ResultadoRenegociacao {
  propostaAVista: number
  economia: number
  /**
   * Proposta à vista dividida em 12, sem juros — referência pra negociar.
   * 12 × este valor pode diferir do total em centavos; a última parcela ajusta.
   */
  parcelado12x: number
  totalParcelado: number
}

/** Conta da proposta de renegociação com desconto alvo sobre o saldo (desconto em %, ex.: 40 = 40%). */
export function renegociacao(divida: DividaEntrada, descontoAlvoPct: number): ResultadoRenegociacao {
  const desconto = Math.min(100, Math.max(0, finito(descontoAlvoPct)))
  const propostaAVista = arredondarCentavos(Math.max(0, finito(divida.saldoDevedor)) * (1 - desconto / 100))
  return {
    propostaAVista,
    economia: arredondarCentavos(Math.max(0, finito(divida.saldoDevedor)) - propostaAVista),
    parcelado12x: arredondarCentavos(propostaAVista / 12),
    totalParcelado: propostaAVista,
  }
}

export interface AlertaDivida {
  chave: string
  nome: string
  nivel: 'atencao' | 'urgente'
  texto: string
}

/** Atraso vira alerta: 1–30 dias atenção, acima de 30 urgente, acima de 90 avisa do nome sujo sem assustar. */
export function alertasDividas(dividas: DividaEntrada[]): AlertaDivida[] {
  return dividas
    .filter((d) => d.diasAtraso > 0)
    .sort((a, b) => b.diasAtraso - a.diasAtraso)
    .map((d) => {
      const dias = `${d.diasAtraso} ${d.diasAtraso === 1 ? 'dia' : 'dias'}`
      if (d.diasAtraso > 90) {
        return {
          chave: d.chave,
          nome: d.nome,
          nivel: 'urgente' as const,
          texto: `${d.nome} está ${dias} atrasada e pode ir para o nome sujo se continuar atrasando; renegociar antes costuma sair mais barato.`,
        }
      }
      if (d.diasAtraso > 30) {
        return {
          chave: d.chave,
          nome: d.nome,
          nivel: 'urgente' as const,
          texto: `${d.nome} está ${dias} atrasada — renegociar logo costuma sair mais barato do que esperar.`,
        }
      }
      return {
        chave: d.chave,
        nome: d.nome,
        nivel: 'atencao' as const,
        texto: `${d.nome} está ${dias} atrasada — pagar ou renegociar agora evita juros e multa.`,
      }
    })
}

/** O que já foi pago dentro do plano na competência atual (yyyy-MM). */
export function acompanhamento(
  estado: EstadoPlanoDividas,
  competenciaAtual: string,
): { pagosEsteMes: PagamentoPlano[]; totalPagoEsteMes: number } {
  const pagosEsteMes = estado.pagamentos.filter((p) => p.mes === competenciaAtual)
  return {
    pagosEsteMes,
    totalPagoEsteMes: arredondarCentavos(pagosEsteMes.reduce((a, p) => a + p.valor, 0)),
  }
}
