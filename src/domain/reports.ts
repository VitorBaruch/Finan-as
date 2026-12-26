import type {
  Categoria,
  ContaFinanceira,
  Cotacao,
  Lancamento,
  Meta,
  StatusLancamento,
  TitularCadastro,
} from './types'
import { chaveMes } from './format'
import { converterParaBRL, moedaDaConta } from './moeda'

export const TITULAR_CASAL = 'Casal'

/** Titular efetivo de um lançamento: o dele próprio, senão o da conta, senão "Casal". */
export function titularEfetivo(l: Lancamento, contas: ContaFinanceira[]): string {
  if (l.titular) return l.titular
  const conta = contas.find((c) => c.id === l.contaId)
  return conta?.titular || TITULAR_CASAL
}

/**
 * Lista de titulares (pessoas) para filtros e seletores: cadastro +
 * nomes em uso em contas/lançamentos/divisão personalizada. "Casal"
 * fica fora de propósito: é o titular especial do gasto compartilhado,
 * não uma pessoa — incluí-lo quebrava o acerto (virava um terceiro
 * titular) quando algum lançamento trazia o nome explícito.
 */
export function titularesDisponiveis(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  cadastrados: TitularCadastro[] = [],
): string[] {
  const set = new Set<string>()
  const adicionar = (nome: string | undefined) => {
    const limpo = nome?.trim()
    if (limpo && limpo.toLowerCase() !== TITULAR_CASAL.toLowerCase()) set.add(limpo)
  }
  for (const t of cadastrados) adicionar(t.nome)
  for (const c of contas) adicionar(c.titular)
  for (const l of lancamentos) {
    adicionar(l.titular)
    for (const parte of l.divisaoPersonalizada ?? []) adicionar(parte.titular)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** Valor especial de "visão" (ver VisaoContext) que significa "sem filtro, mostra a família toda". */
export const VISAO_CASAL = 'casal'

/** Filtra lançamentos pela visão global (ver VisaoContext): VISAO_CASAL devolve tudo, um nome de titular filtra só o dele. */
export function filtrarPorVisao(lancamentos: Lancamento[], contas: ContaFinanceira[], visao: string): Lancamento[] {
  if (visao === VISAO_CASAL) return lancamentos
  return lancamentos.filter((l) => titularEfetivo(l, contas) === visao)
}

/** Uma conta é restrita quando só aceita despesas de um conjunto específico de categorias (ex: VR). */
export function contaRestrita(conta: ContaFinanceira): boolean {
  return !!conta.categoriasPermitidasIds && conta.categoriasPermitidasIds.length > 0
}

export function categoriaPermitidaNaConta(conta: ContaFinanceira, categoriaId: number | undefined): boolean {
  if (!contaRestrita(conta)) return true
  return categoriaId != null && conta.categoriasPermitidasIds!.includes(categoriaId)
}

/**
 * Saldo total dividido entre dinheiro de uso livre e dinheiro restrito (ex: VR/VA), convertido pra Reais quando
 * a conta é em moeda estrangeira (por isso o resultado pode não bater com a simples soma dos saldos nativos).
 */
export function saldoPorRestricao(contas: ContaFinanceira[], lancamentos: Lancamento[], cotacoes: Cotacao[] = []) {
  let livre = 0
  let restrito = 0
  for (const conta of contas) {
    const saldo = converterParaBRL(saldoConta(conta, lancamentos), moedaDaConta(conta), cotacoes)
    if (contaRestrita(conta)) restrito += saldo
    else livre += saldo
  }
  return { livre, restrito }
}

/** Efeito de um lançamento sobre o saldo de uma conta específica (+/-). */
function efeitoNaConta(l: Lancamento, contaId: number): number {
  if (l.tipo === 'receita' && l.contaId === contaId) return l.valor
  if (l.tipo === 'despesa' && l.contaId === contaId) return -l.valor
  if (l.tipo === 'transferencia') {
    if (l.contaId === contaId) return -l.valor
    if (l.contaDestinoId === contaId) return l.valor
  }
  return 0
}

export function saldoConta(
  conta: ContaFinanceira,
  lancamentos: Lancamento[],
  opts: { ateData?: string; status?: StatusLancamento } = {},
): number {
  const { ateData, status = 'realizado' } = opts
  return lancamentos
    .filter((l) => l.status === status)
    .filter((l) => !ateData || l.data <= ateData)
    .reduce((acc, l) => acc + efeitoNaConta(l, conta.id!), conta.saldoInicial)
}

/** Soma os saldos de todas as contas convertidos pra Reais (contas em moeda estrangeira usam a cotação informada). */
export function saldoTotal(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  opts: { ateData?: string; status?: StatusLancamento } = {},
  cotacoes: Cotacao[] = [],
): number {
  return contas.reduce((acc, c) => acc + converterParaBRL(saldoConta(c, lancamentos, opts), moedaDaConta(c), cotacoes), 0)
}

export interface LinhaDRE {
  categoriaId: number
  nome: string
  cor: string
  total: number
}

export interface GrupoDRE {
  grupo: string
  tipo: 'receita' | 'despesa'
  total: number
  linhas: LinhaDRE[]
}

export interface ResultadoDRE {
  mes: string
  grupos: GrupoDRE[]
  totalReceitas: number
  totalDespesas: number
  resultado: number
}

export function calcularDRE(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
): ResultadoDRE {
  const doMes = lancamentos.filter(
    (l) => l.status === status && chaveMes(l.data) === mesChave && l.tipo !== 'transferencia',
  )

  const gruposMap = new Map<string, GrupoDRE>()

  for (const cat of categorias) {
    const lancamentosDaCategoria = doMes.filter((l) => l.categoriaId === cat.id)
    if (lancamentosDaCategoria.length === 0) continue

    const total = lancamentosDaCategoria.reduce((acc, l) => acc + l.valor, 0)
    const chave = `${cat.tipo}:${cat.grupo}`

    if (!gruposMap.has(chave)) {
      gruposMap.set(chave, { grupo: cat.grupo, tipo: cat.tipo, total: 0, linhas: [] })
    }
    const grupo = gruposMap.get(chave)!
    grupo.total += total
    grupo.linhas.push({ categoriaId: cat.id!, nome: cat.nome, cor: cat.cor, total })
  }

  const grupos = [...gruposMap.values()].sort((a, b) => b.total - a.total)
  const totalReceitas = grupos.filter((g) => g.tipo === 'receita').reduce((a, g) => a + g.total, 0)
  const totalDespesas = grupos.filter((g) => g.tipo === 'despesa').reduce((a, g) => a + g.total, 0)

  return {
    mes: mesChave,
    grupos,
    totalReceitas,
    totalDespesas,
    resultado: totalReceitas - totalDespesas,
  }
}

export interface PontoFluxoCaixa {
  mes: string
  entradas: number
  saidas: number
  resultado: number
  saldoAcumulado: number
}

/** Fluxo de caixa mês a mês, com saldo acumulado a partir do saldo inicial das contas. */
export function calcularFluxoCaixa(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  mesesChaves: string[],
  status: StatusLancamento = 'realizado',
): PontoFluxoCaixa[] {
  const saldoInicialTotal = contas.reduce((a, c) => a + c.saldoInicial, 0)
  let acumulado = saldoInicialTotal
  const pontos: PontoFluxoCaixa[] = []

  for (const mes of mesesChaves) {
    const doMes = lancamentos.filter((l) => l.status === status && chaveMes(l.data) === mes)
    const entradas = doMes.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
    const saidas = doMes.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0)
    const resultado = entradas - saidas
    acumulado += resultado
    pontos.push({ mes, entradas, saidas, resultado, saldoAcumulado: acumulado })
  }

  return pontos
}

/** Gera as últimas N chaves de mês (yyyy-MM) terminando no mês atual, em ordem cronológica. */
export function ultimosMeses(quantidade: number, referencia = new Date()): string[] {
  const meses: string[] = []
  for (let i = quantidade - 1; i >= 0; i--) {
    const d = new Date(referencia.getFullYear(), referencia.getMonth() - i, 1)
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return meses
}

export function gastosPorCategoria(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  mesChave: string,
  status: StatusLancamento = 'realizado',
) {
  const doMes = lancamentos.filter(
    (l) => l.status === status && l.tipo === 'despesa' && chaveMes(l.data) === mesChave,
  )
  const porCategoria = new Map<number, number>()
  for (const l of doMes) {
    if (!l.categoriaId) continue
    porCategoria.set(l.categoriaId, (porCategoria.get(l.categoriaId) ?? 0) + l.valor)
  }
  return [...porCategoria.entries()]
    .map(([categoriaId, total]) => {
      const cat = categorias.find((c) => c.id === categoriaId)
      return { categoriaId, nome: cat?.nome ?? 'Sem categoria', cor: cat?.cor ?? '#94a3b8', total }
    })
    .sort((a, b) => b.total - a.total)
}

export interface ProgressoMeta {
  meta: Meta
  conta?: ContaFinanceira
  guardado: number
  faltam: number
  percentual: number
  mesesRestantes: number
  sugestaoMensal: number
  atrasada: boolean
}

/** Progresso de uma meta de poupança: quanto já foi guardado na conta vinculada e quanto falta por mês. */
export function calcularProgressoMeta(
  meta: Meta,
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
): ProgressoMeta {
  const conta = contas.find((c) => c.id === meta.contaId)
  const guardado = conta ? saldoConta(conta, lancamentos) : 0
  const faltam = Math.max(0, meta.valorAlvo - guardado)
  const percentual = meta.valorAlvo > 0 ? Math.min(100, (guardado / meta.valorAlvo) * 100) : 0

  const hoje = new Date()
  const alvo = new Date(meta.dataAlvo + 'T00:00:00')
  const mesesBrutos = (alvo.getFullYear() - hoje.getFullYear()) * 12 + (alvo.getMonth() - hoje.getMonth())
  const atrasada = mesesBrutos < 0 && faltam > 0
  const mesesRestantes = Math.max(1, mesesBrutos)
  const sugestaoMensal = faltam / mesesRestantes

  return { meta, conta, guardado, faltam, percentual, mesesRestantes, sugestaoMensal, atrasada }
}

export interface AlocacaoMeta {
  meta: Meta
  faltam: number
  alocado: number
}

/**
 * Simula como distribuir um valor disponível no mês entre as metas ativas, em cascata por prioridade:
 * a meta mais prioritária recebe até o que falta pra ela, o resto sobra pra próxima, e assim por diante.
 */
export function simularAlocacaoMensal(
  metas: Meta[],
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  valorDisponivel: number,
): AlocacaoMeta[] {
  const ordenadas = [...metas].sort((a, b) => a.prioridade - b.prioridade)
  let restante = valorDisponivel

  return ordenadas.map((meta) => {
    const progresso = calcularProgressoMeta(meta, contas, lancamentos)
    const alocado = Math.max(0, Math.min(progresso.faltam, restante))
    restante -= alocado
    return { meta, faltam: progresso.faltam, alocado }
  })
}
