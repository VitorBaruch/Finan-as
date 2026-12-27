import { calcularProtecaoPorNecessidades } from './casalProsperar'
import { diasEntre } from './format'
import type { ProtecaoAvancado } from './avancadoEstado'

/**
 * Proteção e sucessão: inventário de seguros, beneficiários, bens e
 * documentos (onde está, sem senha) + lacunas. A conta do capital que
 * falta reaproveita o método das necessidades do Casal que prospera.
 *
 * Sucessão é ESTIMATIVA com premissas editáveis: o ITCMD varia por
 * estado (alíquota única ou progressiva; a reforma tributária tornou a
 * progressividade obrigatória e o teto constitucional é 8%). Nada aqui
 * substitui orientação jurídica/contábil no estado do bem/herdeiros.
 *
 * Premissas novas são campos OPCIONAIS (extensão local): estado antigo
 * continua válido e a normalização da seção preserva as chaves extras.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number | undefined) =>
  Math.max(0, Number.isFinite(v) ? (v as number) : 0)

/** Teto constitucional do ITCMD (Resolução do Senado): 8%. */
export const TETO_ITCMD_PCT = 8
/** Premissa inicial editável (ex.: SP cobra 4% hoje) — não é tabela oficial. */
export const ALIQUOTA_ITCMD_PADRAO_PCT = 4

export type ProtecaoAvancadoEstendido = ProtecaoAvancado & {
  /** Alíquota efetiva estimada do ITCMD, % (editável; teto de 8%). */
  aliquotaItcmdPct?: number
  /** Base do ITCMD informada (0/ausente = bens + recursos − dívidas). */
  baseItcmdManual?: number
  /** Custos de inventário (cartório, advogado, taxas), % da base. */
  custosInventarioPct?: number
  /** Custos de inventário fixos adicionais, R$. */
  custosInventarioFixo?: number
  /** Necessidade mensal se a renda principal faltar por invalidez. */
  necessidadeInvalidezMensal?: number
  /** Benefício mensal já existente na invalidez (INSS, pensão…). */
  beneficioInvalidezMensal?: number
  /** Anos de necessidade na invalidez (padrão: anos de dependência). */
  anosInvalidez?: number
  /** Custos únicos de adaptação/tratamento na invalidez. */
  custosAdaptacaoInvalidez?: number
  /** Desconto real (% a.a.) do capital necessário; padrão 0 (sem desconto). */
  taxaDescontoRealAnualPct?: number
}

export interface ResumoProtecao {
  capitalVidaTotal: number
  capitalInvalidezTotal: number
  premioMensalTotal: number
  totalBens: number
  /** Capital de vida que falta além do que já existe (estimativa). */
  gapVida: number
  capitalNecessario: number
  /** Capital de invalidez que falta além do cadastrado (estimativa). */
  gapInvalidez: number
  capitalNecessarioInvalidez: number
  /** Sucessão estimada sobre os bens inventariados. */
  sucessao: {
    baseItcmd: number
    aliquotaItcmdPct: number
    aliquotaLimitadaAoTeto: boolean
    itcmdEstimado: number
    custosInventario: number
    totalCustosSucessao: number
    /** Bens + recursos − dívidas − ITCMD − custos de inventário. */
    liquidoEstimadoParaFamilia: number
  }
  lacunas: string[]
  segurosVencendo: { nome: string; dias: number }[]
  premissas: string[]
}

export function resumirProtecao(
  p: ProtecaoAvancadoEstendido,
  hojeISO: string,
): ResumoProtecao {
  const vida = p.seguros.filter((s) => s.tipo === 'vida')
  const invalidez = p.seguros.filter((s) => s.tipo === 'invalidez')
  const capitalVidaTotal = vida.reduce((s, x) => s + naoNeg(x.capital), 0)
  const capitalInvalidezTotal = invalidez.reduce(
    (s, x) => s + naoNeg(x.capital),
    0,
  )
  const totalBens = p.bens.reduce((s, x) => s + naoNeg(x.valor), 0)

  const necessidadeInvalidezMensal =
    p.necessidadeInvalidezMensal != null && p.necessidadeInvalidezMensal > 0
      ? naoNeg(p.necessidadeInvalidezMensal)
      : naoNeg(p.necessidadeMensalFamilia)
  const necessidade = calcularProtecaoPorNecessidades([
    {
      nome: 'Família',
      necessidadeAnualDaFamilia: naoNeg(p.necessidadeMensalFamilia) * 12,
      rendaAnualDeQuemFica: naoNeg(p.rendaQuemFicaMensal) * 12,
      anosDeDependencia: naoNeg(p.anosDependencia),
      dividasAQuitar: naoNeg(p.dividasAQuitar),
      custosFinaisEObjetivos: naoNeg(p.custosFinais),
      recursosDisponiveis: naoNeg(p.recursosDisponiveis),
      coberturaVidaAtual: capitalVidaTotal,
      taxaDescontoRealPercentualAnual: naoNeg(p.taxaDescontoRealAnualPct),
      invalidez: {
        necessidadeAnual: necessidadeInvalidezMensal * 12,
        beneficioAnualAtual: naoNeg(p.beneficioInvalidezMensal) * 12,
        anos:
          p.anosInvalidez != null && p.anosInvalidez > 0
            ? naoNeg(p.anosInvalidez)
            : naoNeg(p.anosDependencia),
        custosAdaptacaoUnicos: naoNeg(p.custosAdaptacaoInvalidez),
      },
    },
  ]).pessoas[0]
  const capitalNecessarioInvalidez =
    necessidade.invalidez?.capitalGapInvalidez ?? 0
  const gapInvalidez = Math.max(
    0,
    capitalNecessarioInvalidez - capitalInvalidezTotal,
  )

  // --- Sucessão: ITCMD + custos de inventário (estimativa) ---
  const aliquotaInformada =
    p.aliquotaItcmdPct != null ? naoNeg(p.aliquotaItcmdPct) : ALIQUOTA_ITCMD_PADRAO_PCT
  const aliquotaItcmdPct = Math.min(TETO_ITCMD_PCT, aliquotaInformada)
  const baseItcmd =
    p.baseItcmdManual != null && p.baseItcmdManual > 0
      ? naoNeg(p.baseItcmdManual)
      : Math.max(
          0,
          totalBens + naoNeg(p.recursosDisponiveis) - naoNeg(p.dividasAQuitar),
        )
  const itcmdEstimado = (baseItcmd * aliquotaItcmdPct) / 100
  const custosInventario =
    (baseItcmd * naoNeg(p.custosInventarioPct)) / 100 +
    naoNeg(p.custosInventarioFixo)
  const liquidoParaFamilia =
    totalBens +
    naoNeg(p.recursosDisponiveis) -
    naoNeg(p.dividasAQuitar) -
    itcmdEstimado -
    custosInventario

  const lacunas: string[] = []
  if (p.necessidadeMensalFamilia > 0 && necessidade.gapVida > 0) {
    lacunas.push(
      `Faltam cerca de ${necessidade.gapVida.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de cobertura de vida para a necessidade informada.`,
    )
  }
  if (necessidadeInvalidezMensal > 0 && gapInvalidez > 0) {
    lacunas.push(
      `Faltam cerca de ${dinheiro(gapInvalidez).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de cobertura de invalidez para a necessidade informada (capital necessário de ${dinheiro(capitalNecessarioInvalidez).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).`,
    )
  }
  if (vida.length === 0) lacunas.push('Nenhum seguro de vida cadastrado.')
  if (invalidez.length === 0) lacunas.push('Nenhuma cobertura de invalidez cadastrada.')
  for (const s of p.seguros) {
    if (!s.beneficiario.trim()) {
      lacunas.push(
        `Seguro ${s.tipo} (${s.seguradora || 'sem seguradora'}) sem beneficiário anotado.`,
      )
    }
  }
  for (const b of p.bens) {
    if (!b.ondeEsta.trim())
      lacunas.push(`Bem "${b.nome}" sem anotação de onde está o documento.`)
    if (!b.beneficiario.trim())
      lacunas.push(`Bem "${b.nome}" sem beneficiário/destino anotado.`)
  }
  for (const d of p.documentos) {
    if (!d.ondeEsta.trim()) lacunas.push(`Documento "${d.nome}" sem onde está.`)
    if (!d.quemSabe.trim())
      lacunas.push(`Documento "${d.nome}": ninguém anotado como quem sabe onde está.`)
  }
  if (p.documentos.length === 0) {
    lacunas.push(
      'Nenhum documento mapeado (certidões, escritura, apólices, testamento…).',
    )
  }

  const segurosVencendo = p.seguros
    .filter((s) => s.vencimento)
    .map((s) => ({
      nome: `${s.tipo} · ${s.seguradora || 'seguradora não anotada'}`,
      dias: diasEntre(hojeISO, s.vencimento),
    }))
    .filter((s) => s.dias <= 60)
    .sort((a, b) => a.dias - b.dias)

  return {
    capitalVidaTotal: dinheiro(capitalVidaTotal),
    capitalInvalidezTotal: dinheiro(capitalInvalidezTotal),
    premioMensalTotal: dinheiro(
      p.seguros.reduce((s, x) => s + naoNeg(x.premioMensal), 0),
    ),
    totalBens: dinheiro(totalBens),
    gapVida: necessidade.gapVida,
    capitalNecessario: necessidade.capitalNecessarioLiquido,
    gapInvalidez: dinheiro(gapInvalidez),
    capitalNecessarioInvalidez: dinheiro(capitalNecessarioInvalidez),
    sucessao: {
      baseItcmd: dinheiro(baseItcmd),
      aliquotaItcmdPct,
      aliquotaLimitadaAoTeto: aliquotaInformada > TETO_ITCMD_PCT,
      itcmdEstimado: dinheiro(itcmdEstimado),
      custosInventario: dinheiro(custosInventario),
      totalCustosSucessao: dinheiro(itcmdEstimado + custosInventario),
      liquidoEstimadoParaFamilia: dinheiro(liquidoParaFamilia),
    },
    lacunas,
    segurosVencendo,
    premissas: [
      `ITCMD estimado com alíquota efetiva de ${aliquotaItcmdPct}% sobre a base (bens + recursos − dívidas, salvo base informada). A alíquota real varia por estado, pode ser progressiva (a reforma tornou a progressividade obrigatória) e o teto constitucional é ${TETO_ITCMD_PCT}%${aliquotaInformada > TETO_ITCMD_PCT ? ' — a informada foi limitada ao teto' : ''}. Confira a tabela do estado e faixas de isenção.`,
      naoNeg(p.custosInventarioPct) > 0 || naoNeg(p.custosInventarioFixo) > 0
        ? `Custos de inventário estimados em ${naoNeg(p.custosInventarioPct)}% da base${naoNeg(p.custosInventarioFixo) > 0 ? ` + ${dinheiro(naoNeg(p.custosInventarioFixo))} fixos` : ''} (cartório/advogado/taxas — premissa editável).`
        : 'Custos de inventário zerados nas premissas: cartório, advogado e taxas costumam consumir uma fatia relevante — informe um % estimado.',
      'Seguro de vida, em regra, não entra no inventário nem paga ITCMD; previdência e contas conjuntas têm tratamento próprio por estado — não presumidos aqui.',
      naoNeg(p.taxaDescontoRealAnualPct) > 0
        ? `Capital necessário descontado a ${naoNeg(p.taxaDescontoRealAnualPct)}% real ao ano.`
        : 'Capital necessário sem desconto do tempo (soma simples dos anos de necessidade) — premissa conservadora, editável.',
    ],
  }
}
