/**
 * Modo prestador de serviço (marceneiro, diarista, autônomo).
 *
 * Mesma base do freelance, sem cadastro duplicado: serviço planejado é
 * um Freelance não pago (a receber), serviço feito/pago é o mesmo
 * registro marcado pago. Nada aqui cria lançamento nem segunda receita:
 * o livre por dia já enxerga o freelance a receber uma única vez via
 * useReceitasTrabalho. Esta camada só planeja por cima dos registros.
 */
import { freelanceAReceber, freelanceLiquido, type Freelance } from './ponto'

export type RegimePrestador = 'mei' | 'carne-leao' | 'nenhum'

export interface PerfilPrestador {
  /** Meta líquida do mês em R$. */
  metaMes: number
  regime: RegimePrestador
  /** DAS mensal do MEI (editável; padrão aproximado 2026). */
  dasMensal: number
  /** Alíquota estimada do carnê-leão sobre o recebido (%). */
  aliquotaCarneLeaoPct: number
  /** Serviços por dia que a pessoa consegue fazer. */
  servicosPorDia: number
}

export const PERFIL_PRESTADOR_PADRAO: PerfilPrestador = {
  metaMes: 4000,
  regime: 'mei',
  dasMensal: 86.05,
  aliquotaCarneLeaoPct: 0,
  servicosPorDia: 1,
}

/** Custos extras por freelance que não vivem na tabela (material etc.). */
export interface ExtraServico {
  material: number
  deslocamentoMin: number
}

export const extraVazio = (): ExtraServico => ({ material: 0, deslocamentoMin: 0 })

/** Líquido real do serviço: freelance líquido − material. */
export function servicoLiquido(f: Freelance, extra: ExtraServico = extraVazio()): number {
  return freelanceLiquido(f) - (extra.material || 0)
}

function diasUteisRestantes(hoje: string): number {
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const ultimo = new Date(ano, mes, 0).getDate()
  let uteis = 0
  for (let d = dia; d <= ultimo; d++) {
    const semana = new Date(ano, mes - 1, d).getDay()
    if (semana >= 1 && semana <= 5) uteis++
  }
  return uteis
}

export interface MetaServicos {
  meta: number
  jaLiquidoMes: number
  aReceberMes: number
  faltam: number
  diariaMediaLiquida: number
  servicosNecessarios: number
  servicosPorSemana: number
  diasUteisRestantes: number
  cabeNaAgenda: boolean
  impostoMesEstimado: number
}

/**
 * Meta do mês em serviços: alvo líquido ÷ diária média líquida real
 * (histórico pago; sem histórico usa o mês atual, depois R$ 0 honesto).
 */
export function metaEmServicos(
  freelances: Freelance[],
  extras: Record<number, ExtraServico>,
  perfil: PerfilPrestador,
  competencia: string,
  hoje: string,
): MetaServicos {
  const doMes = freelances.filter((f) => f.data.slice(0, 7) === competencia)
  const extraDe = (f: Freelance) => (f.id != null ? extras[f.id] ?? extraVazio() : extraVazio())
  const jaLiquidoMes = doMes.filter((f) => f.pago).reduce((s, f) => s + servicoLiquido(f, extraDe(f)), 0)
  const aReceberMes = doMes.filter((f) => !f.pago).reduce((s, f) => s + freelanceAReceber(f), 0)
  const historicoPago = freelances.filter((f) => f.pago)
  const base = historicoPago.length ? historicoPago : doMes
  const diariaMediaLiquida = base.length
    ? base.reduce((s, f) => s + servicoLiquido(f, extraDe(f)), 0) / base.length
    : 0
  const impostoMesEstimado =
    perfil.regime === 'mei'
      ? perfil.dasMensal
      : perfil.regime === 'carne-leao'
        ? (jaLiquidoMes + aReceberMes) * (perfil.aliquotaCarneLeaoPct / 100)
        : 0
  const faltam = Math.max(0, perfil.metaMes + impostoMesEstimado - jaLiquidoMes - aReceberMes)
  const servicosNecessarios =
    faltam > 0 && diariaMediaLiquida > 0 ? Math.ceil(faltam / diariaMediaLiquida) : 0
  const uteis = diasUteisRestantes(hoje)
  const semanasRestantes = Math.max(uteis / 5, 0.2)
  return {
    meta: perfil.metaMes,
    jaLiquidoMes,
    aReceberMes,
    faltam,
    diariaMediaLiquida,
    servicosNecessarios,
    servicosPorSemana: servicosNecessarios ? Math.ceil(servicosNecessarios / semanasRestantes) : 0,
    diasUteisRestantes: uteis,
    cabeNaAgenda: servicosNecessarios <= uteis * Math.max(1, perfil.servicosPorDia),
    impostoMesEstimado,
  }
}

export interface PrecoServico {
  preco: number
  custos: number
  imposto: number
  liquido: number
  horasTotais: number
  liquidoPorHora: number
}

/** Preço certo: material + deslocamento + alimentação + imposto, tempo total. */
export function precoCerto(
  entrada: { preco: number; material: number; transporte: number; alimentacao: number; horasServico: number; deslocamentoMin: number },
  perfil: PerfilPrestador,
  servicosNoMes = 20,
): PrecoServico {
  const imposto =
    perfil.regime === 'mei'
      ? perfil.dasMensal / Math.max(1, servicosNoMes)
      : perfil.regime === 'carne-leao'
        ? entrada.preco * (perfil.aliquotaCarneLeaoPct / 100)
        : 0
  const custos = entrada.material + entrada.transporte + entrada.alimentacao
  const liquido = entrada.preco - custos - imposto
  const horasTotais = entrada.horasServico + entrada.deslocamentoMin / 60
  return {
    preco: entrada.preco,
    custos,
    imposto,
    liquido,
    horasTotais,
    liquidoPorHora: horasTotais > 0 ? liquido / horasTotais : 0,
  }
}

/** Compara dois serviços pelo líquido por hora (o que decide de verdade). */
export function compararServicos(a: PrecoServico, b: PrecoServico): 'a' | 'b' | 'empate' {
  if (Math.abs(a.liquidoPorHora - b.liquidoPorHora) < 0.01) return 'empate'
  return a.liquidoPorHora > b.liquidoPorHora ? 'a' : 'b'
}

export interface ClienteResumo {
  cliente: string
  servicos: number
  liquidoTotal: number
  materialTotal: number
  aReceber: number
  atrasados: number
}

export function resumoClientes(
  freelances: Freelance[],
  extras: Record<number, ExtraServico>,
  hoje: string,
): ClienteResumo[] {
  const mapa = new Map<string, ClienteResumo>()
  for (const f of freelances) {
    const nome = f.cliente || 'Cliente'
    const atual = mapa.get(nome) ?? { cliente: nome, servicos: 0, liquidoTotal: 0, materialTotal: 0, aReceber: 0, atrasados: 0 }
    const extra = f.id != null ? extras[f.id] ?? extraVazio() : extraVazio()
    atual.servicos++
    atual.liquidoTotal += servicoLiquido(f, extra)
    atual.materialTotal += extra.material || 0
    atual.aReceber += freelanceAReceber(f)
    if (!f.pago && f.data < hoje) atual.atrasados++
    mapa.set(nome, atual)
  }
  return [...mapa.values()].sort((a, b) => b.liquidoTotal - a.liquidoTotal)
}

export interface MesFraco {
  mediaMensalLiquida: number
  piorMes: number
  melhorMes: number
  mesesComHistorico: number
  reservaSugerida: number
}

/** Mês fraco: média histórica, pior mês e reserva para atravessar. */
export function mesFraco(freelances: Freelance[], extras: Record<number, ExtraServico>): MesFraco {
  const porMes = new Map<string, number>()
  for (const f of freelances.filter((x) => x.pago)) {
    const extra = f.id != null ? extras[f.id] ?? extraVazio() : extraVazio()
    const chave = f.data.slice(0, 7)
    porMes.set(chave, (porMes.get(chave) ?? 0) + servicoLiquido(f, extra))
  }
  const valores = [...porMes.values()]
  if (!valores.length) return { mediaMensalLiquida: 0, piorMes: 0, melhorMes: 0, mesesComHistorico: 0, reservaSugerida: 0 }
  const media = valores.reduce((s, v) => s + v, 0) / valores.length
  const pior = Math.min(...valores)
  return {
    mediaMensalLiquida: media,
    piorMes: pior,
    melhorMes: Math.max(...valores),
    mesesComHistorico: valores.length,
    // Reserva: cobrir a diferença média→pior por 2 meses fracos seguidos.
    reservaSugerida: Math.max(0, (media - pior) * 2),
  }
}

/** Encaixes livres: dias úteis dos próximos N dias sem serviço agendado. */
export function encaixesLivres(freelances: Freelance[], hoje: string, dias = 14): string[] {
  const ocupados = new Set(freelances.map((f) => f.data))
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const livres: string[] = []
  for (let i = 0; i < dias; i++) {
    const data = new Date(ano, mes - 1, dia + i)
    const semana = data.getDay()
    if (semana === 0 || semana === 6) continue
    const iso = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
    if (!ocupados.has(iso)) livres.push(iso)
  }
  return livres
}

/**
 * Recorrência semanal idempotente: gera as próximas datas do cliente
 * que ainda não existem (mesmo cliente+data), sem duplicar.
 */
export function datasRecorrentes(
  freelances: Freelance[],
  cliente: string,
  diaSemana: number,
  hoje: string,
  semanas = 4,
): string[] {
  const existentes = new Set(
    freelances.filter((f) => f.cliente === cliente).map((f) => f.data),
  )
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const datas: string[] = []
  for (let i = 0; i < (semanas + 8) * 7 && datas.length < semanas; i++) {
    const data = new Date(ano, mes - 1, dia + i)
    if (data.getDay() !== diaSemana) continue
    const iso = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
    if (!existentes.has(iso)) datas.push(iso)
  }
  return datas
}

/** Orçamento simples para copiar/compartilhar com o cliente. */
export function textoOrcamento(entrada: {
  cliente: string
  descricao: string
  preco: number
  materialIncluso: boolean
  validadeDias: number
  formaPagamento: string
}): string {
  const valor = entrada.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return [
    `Orçamento para ${entrada.cliente || 'você'}`,
    entrada.descricao,
    `Valor: ${valor}${entrada.materialIncluso ? ' (material incluso)' : ' (material por conta do cliente)'}`,
    `Pagamento: ${entrada.formaPagamento}`,
    `Validade: ${entrada.validadeDias} dias.`,
    'Qualquer dúvida, me chama por aqui.',
  ].join('\n')
}
