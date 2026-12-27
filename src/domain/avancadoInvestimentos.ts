import { diasEntre } from './format'
import {
  ROTULO_TIPO_INVESTIMENTO,
  type InvestimentoAvancado,
  type TipoInvestimento,
} from './avancadoEstado'

/**
 * Investimentos consolidados (cadastro manual).
 *
 * Limite honesto: a Edge Function `banco-conectado` (Pluggy) hoje só lê
 * contas e transações — não expõe investimentos. Por isso aqui o cadastro
 * é manual, sem credencial nova; se um dia a função expor investimentos,
 * eles entram como itens com a mesma forma.
 *
 * Rentabilidade anualizada (CAGR) usa a data de aplicação de cada item:
 * como o cadastro guarda só o total aplicado (sem aportes parciais), é
 * estimativa — aporte feito depois da data inicial distorce a taxa.
 */

const cent = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100)
const reais = (c: number) => c / 100
const dinheiro = (v: number) => Math.round(v * 100) / 100
const pct2 = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number | undefined) =>
  Math.max(0, Number.isFinite(v) ? (v as number) : 0)

/** Campo opcional por item (extensão local; estado antigo continua válido). */
export interface InvestimentoAvancadoEstendido extends InvestimentoAvancado {
  /** LCI/LCA e afins: sem IR estimado. Ausente = tributável nos tipos de renda fixa. */
  isentoIr?: boolean
  /** Conglomerado financeiro (FGC soma por conglomerado); ausente = instituição. */
  conglomerado?: string
}

export interface PremissasInvestimentos {
  /** Inflação premissa (% a.a.) para o ganho real; ausente = não calcula. */
  inflacaoAnualPct?: number
  /** Limite do FGC por CPF/instituição-conglomerado (premissa editável). */
  limiteFgcPorInstituicao?: number
  /** Estimar IR regressivo de renda fixa (padrão: sim, onde se aplica). */
  estimarIrRendaFixa?: boolean
}

export const LIMITE_FGC_PADRAO = 250_000

/**
 * IR regressivo de renda fixa pelo prazo da aplicação:
 * até 180 dias 22,5%; 181–360: 20%; 361–720: 17,5%; acima de 720: 15%.
 */
export function aliquotaIrRendaFixaPct(diasAplicado: number): number {
  const d = naoNeg(diasAplicado)
  if (d <= 180) return 22.5
  if (d <= 360) return 20
  if (d <= 720) return 17.5
  return 15
}

/** Tipos em que a estimativa de IR regressivo faz sentido sem dado extra. */
const TIPOS_IR_REGRESSIVO: TipoInvestimento[] = ['renda-fixa', 'tesouro']
/** Tipos tipicamente cobertos pelo FGC (CDB, LCI/LCA, poupança…). */
const TIPOS_COBERTOS_FGC: TipoInvestimento[] = ['renda-fixa', 'poupanca']

export interface DetalheInvestimento {
  investimento: InvestimentoAvancadoEstendido
  diasAplicado: number | null
  ganho: number
  rentabilidadeSimplesPct: number | null
  /** Rentabilidade anualizada pela data (CAGR); null sem data/prazo. */
  cagrAnualPct: number | null
  /** Ganho acima da inflação premissa no período; null sem premissa/data. */
  ganhoReal: number | null
  /** Alíquota de IR estimada; null = não estimado (tipo/isento/sem data). */
  aliquotaIrPct: number | null
  irEstimado: number | null
  valorLiquidoEstimado: number
}

export interface AlertaFgc {
  instituicao: string
  /** Só o que é tipicamente coberto pelo FGC, na instituição/conglomerado. */
  valorCoberto: number
  limite: number
  excedente: number
}

export interface FatiaAlocacao {
  rotulo: string
  valorAtual: number
  percentual: number
}

export interface VencimentoProximo {
  investimento: InvestimentoAvancado
  /** Negativo = já venceu. */
  diasParaVencer: number
}

export interface ResumoInvestimentos {
  quantidade: number
  totalAplicado: number
  totalAtual: number
  ganho: number
  /** Rentabilidade simples acumulada (estimativa): ganho ÷ aplicado. */
  rentabilidadeSimplesPct: number | null
  /**
   * CAGR da carteira: total atual ÷ total aplicado no prazo médio
   * ponderado pelo valor aplicado (só itens com data). Estimativa.
   */
  cagrCarteiraAnualPct: number | null
  prazoMedioAnos: number | null
  /** Aplicado corrigido pela inflação premissa (itens com data). */
  aplicadoCorrigidoInflacao: number | null
  ganhoReal: number | null
  rentabilidadeRealPct: number | null
  irEstimadoTotal: number
  totalLiquidoEstimado: number
  detalhes: DetalheInvestimento[]
  alertasFgc: AlertaFgc[]
  limiteFgcPorInstituicao: number
  porObjetivo: FatiaAlocacao[]
  porTipo: FatiaAlocacao[]
  porInstituicao: FatiaAlocacao[]
  /** Maior fatia numa instituição só (concentração). */
  maiorConcentracaoPct: number
  vencimentosProximos: VencimentoProximo[]
  semObjetivo: number
  premissas: string[]
}

function fatias(
  investimentos: InvestimentoAvancado[],
  chave: (i: InvestimentoAvancado) => string,
  totalCent: number,
): FatiaAlocacao[] {
  const mapa = new Map<string, number>()
  for (const i of investimentos) {
    const k = chave(i).trim() || 'Sem nome'
    mapa.set(k, (mapa.get(k) ?? 0) + cent(i.valorAtual))
  }
  return [...mapa.entries()]
    .map(([rotulo, c]) => ({
      rotulo,
      valorAtual: reais(c),
      percentual: totalCent > 0 ? Math.round((c / totalCent) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.valorAtual - a.valorAtual)
}

export function resumirInvestimentos(
  investimentos: InvestimentoAvancadoEstendido[],
  hojeISO: string,
  diasJanelaVencimento = 180,
  premissas: PremissasInvestimentos = {},
): ResumoInvestimentos {
  const aplicadoCent = investimentos.reduce((s, i) => s + cent(i.valorAplicado), 0)
  const atualCent = investimentos.reduce((s, i) => s + cent(i.valorAtual), 0)
  const porInstituicao = fatias(investimentos, (i) => i.instituicao, atualCent)
  const vencimentosProximos = investimentos
    .filter((i) => i.vencimento)
    .map((investimento) => ({
      investimento,
      diasParaVencer: diasEntre(hojeISO, investimento.vencimento),
    }))
    .filter((v) => v.diasParaVencer <= diasJanelaVencimento)
    .sort((a, b) => a.diasParaVencer - b.diasParaVencer)

  const inflacao = premissas.inflacaoAnualPct
  const temInflacao = inflacao != null && Number.isFinite(inflacao)
  const estimarIr = premissas.estimarIrRendaFixa !== false
  const limiteFgc =
    premissas.limiteFgcPorInstituicao != null &&
    premissas.limiteFgcPorInstituicao > 0
      ? premissas.limiteFgcPorInstituicao
      : LIMITE_FGC_PADRAO

  const detalhes: DetalheInvestimento[] = investimentos.map((i) => {
    const aplicado = naoNeg(i.valorAplicado)
    const atual = naoNeg(i.valorAtual)
    const ganho = atual - aplicado
    const dias = i.dataAplicacao ? diasEntre(i.dataAplicacao, hojeISO) : null
    const diasValidos = dias != null && dias > 0 ? dias : null
    const anos = diasValidos != null ? diasValidos / 365 : null
    const cagr =
      anos != null && aplicado > 0 && atual >= 0
        ? (Math.pow(atual / aplicado, 1 / anos) - 1) * 100
        : null
    const ganhoReal =
      temInflacao && anos != null
        ? atual - aplicado * Math.pow(1 + (inflacao as number) / 100, anos)
        : null
    const tributavel =
      estimarIr && !i.isentoIr && TIPOS_IR_REGRESSIVO.includes(i.tipo)
    const aliquotaIrPct =
      tributavel && diasValidos != null
        ? aliquotaIrRendaFixaPct(diasValidos)
        : null
    const irEstimado =
      aliquotaIrPct != null ? (Math.max(0, ganho) * aliquotaIrPct) / 100 : null
    return {
      investimento: i,
      diasAplicado: dias,
      ganho: dinheiro(ganho),
      rentabilidadeSimplesPct:
        aplicado > 0 ? pct2((ganho / aplicado) * 100) : null,
      cagrAnualPct: cagr != null ? pct2(cagr) : null,
      ganhoReal: ganhoReal != null ? dinheiro(ganhoReal) : null,
      aliquotaIrPct,
      irEstimado: irEstimado != null ? dinheiro(irEstimado) : null,
      valorLiquidoEstimado: dinheiro(atual - (irEstimado ?? 0)),
    }
  })

  // Carteira: só itens com data e aplicado entram no CAGR/ganho real.
  const comData = detalhes.filter(
    (d) => d.diasAplicado != null && d.diasAplicado > 0 && naoNeg(d.investimento.valorAplicado) > 0,
  )
  let cagrCarteira: number | null = null
  let prazoMedioAnos: number | null = null
  let aplicadoCorrigido: number | null = null
  let ganhoRealTotal: number | null = null
  let rentReal: number | null = null
  if (comData.length > 0) {
    const aplicadoData = comData.reduce(
      (s, d) => s + naoNeg(d.investimento.valorAplicado),
      0,
    )
    const atualData = comData.reduce(
      (s, d) => s + naoNeg(d.investimento.valorAtual),
      0,
    )
    prazoMedioAnos =
      comData.reduce(
        (s, d) =>
          s +
          (naoNeg(d.investimento.valorAplicado) / aplicadoData) *
            ((d.diasAplicado as number) / 365),
        0,
      ) || null
    if (prazoMedioAnos != null && prazoMedioAnos > 0 && aplicadoData > 0) {
      cagrCarteira = pct2(
        (Math.pow(atualData / aplicadoData, 1 / prazoMedioAnos) - 1) * 100,
      )
      prazoMedioAnos = pct2(prazoMedioAnos)
    }
    if (temInflacao) {
      aplicadoCorrigido = comData.reduce(
        (s, d) =>
          s +
          naoNeg(d.investimento.valorAplicado) *
            Math.pow(
              1 + (inflacao as number) / 100,
              (d.diasAplicado as number) / 365,
            ),
        0,
      )
      ganhoRealTotal = atualData - aplicadoCorrigido
      rentReal =
        aplicadoCorrigido > 0 ? pct2((ganhoRealTotal / aplicadoCorrigido) * 100) : null
      aplicadoCorrigido = dinheiro(aplicadoCorrigido)
      ganhoRealTotal = dinheiro(ganhoRealTotal)
    }
  }

  // FGC: soma o tipicamente coberto por instituição/conglomerado.
  const porConglomerado = new Map<string, { rotulo: string; valor: number }>()
  for (const i of investimentos) {
    if (!TIPOS_COBERTOS_FGC.includes(i.tipo)) continue
    const rotulo = (i.conglomerado?.trim() || i.instituicao.trim() || 'Sem instituição')
    const chave = rotulo.toLocaleLowerCase('pt-BR')
    const atual = porConglomerado.get(chave) ?? { rotulo, valor: 0 }
    atual.valor += naoNeg(i.valorAtual)
    porConglomerado.set(chave, atual)
  }
  const alertasFgc: AlertaFgc[] = [...porConglomerado.values()]
    .filter((g) => g.valor > limiteFgc)
    .map((g) => ({
      instituicao: g.rotulo,
      valorCoberto: dinheiro(g.valor),
      limite: limiteFgc,
      excedente: dinheiro(g.valor - limiteFgc),
    }))
    .sort((a, b) => b.excedente - a.excedente)

  const irEstimadoTotal = detalhes.reduce((s, d) => s + (d.irEstimado ?? 0), 0)

  return {
    quantidade: investimentos.length,
    totalAplicado: reais(aplicadoCent),
    totalAtual: reais(atualCent),
    ganho: reais(atualCent - aplicadoCent),
    rentabilidadeSimplesPct:
      aplicadoCent > 0
        ? Math.round(((atualCent - aplicadoCent) / aplicadoCent) * 1000) / 10
        : null,
    cagrCarteiraAnualPct: cagrCarteira,
    prazoMedioAnos,
    aplicadoCorrigidoInflacao: aplicadoCorrigido,
    ganhoReal: ganhoRealTotal,
    rentabilidadeRealPct: rentReal,
    irEstimadoTotal: dinheiro(irEstimadoTotal),
    totalLiquidoEstimado: dinheiro(reais(atualCent) - irEstimadoTotal),
    detalhes,
    alertasFgc,
    limiteFgcPorInstituicao: limiteFgc,
    porObjetivo: fatias(investimentos, (i) => i.objetivo || 'Sem objetivo', atualCent),
    porTipo: fatias(
      investimentos,
      (i) => ROTULO_TIPO_INVESTIMENTO[i.tipo as TipoInvestimento] ?? i.tipo,
      atualCent,
    ),
    porInstituicao,
    maiorConcentracaoPct: porInstituicao[0]?.percentual ?? 0,
    vencimentosProximos,
    semObjetivo: investimentos.filter((i) => !i.objetivo.trim()).length,
    premissas: [
      'Rentabilidade anualizada (CAGR) pela data de aplicação de cada item; aportes parciais depois da data inicial distorcem a taxa — é estimativa.',
      temInflacao
        ? `Ganho real contra inflação premissa de ${inflacao}% ao ano sobre o valor aplicado de cada item com data.`
        : 'Sem inflação premissa informada, o ganho real não é calculado.',
      estimarIr
        ? 'IR estimado só para renda fixa/Tesouro não isentos, pela tabela regressiva do prazo (22,5% até 180 dias … 15% acima de 720), sobre o ganho. LCI/LCA: marque como isento. Fundo/ações/FII/previdência têm regras próprias e ficam fora.'
        : 'Estimativa de IR desligada nas premissas.',
      `FGC: alerta acima de ${limiteFgc.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por instituição/conglomerado somando renda fixa e poupança (limite por CPF; há também teto global por período). Tesouro, fundos e ações não são cobertos pelo FGC. Instituições do mesmo conglomerado somam — use o mesmo nome/conglomerado para agrupar.`,
    ],
  }
}
