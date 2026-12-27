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
 */

const cent = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100)
const reais = (c: number) => c / 100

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
  porObjetivo: FatiaAlocacao[]
  porTipo: FatiaAlocacao[]
  porInstituicao: FatiaAlocacao[]
  /** Maior fatia numa instituição só (concentração). */
  maiorConcentracaoPct: number
  vencimentosProximos: VencimentoProximo[]
  semObjetivo: number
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
  investimentos: InvestimentoAvancado[],
  hojeISO: string,
  diasJanelaVencimento = 180,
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

  return {
    quantidade: investimentos.length,
    totalAplicado: reais(aplicadoCent),
    totalAtual: reais(atualCent),
    ganho: reais(atualCent - aplicadoCent),
    rentabilidadeSimplesPct:
      aplicadoCent > 0
        ? Math.round(((atualCent - aplicadoCent) / aplicadoCent) * 1000) / 10
        : null,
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
  }
}
