import { calcularProtecaoPorNecessidades } from './casalProsperar'
import { diasEntre } from './format'
import type { ProtecaoAvancado } from './avancadoEstado'

/**
 * Proteção e sucessão: inventário de seguros, beneficiários, bens e
 * documentos (onde está, sem senha) + lacunas. A conta do capital que
 * falta reaproveita o método das necessidades do Casal que prospera.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)

export interface ResumoProtecao {
  capitalVidaTotal: number
  capitalInvalidezTotal: number
  premioMensalTotal: number
  totalBens: number
  /** Capital de vida que falta além do que já existe (estimativa). */
  gapVida: number
  capitalNecessario: number
  lacunas: string[]
  segurosVencendo: { nome: string; dias: number }[]
}

export function resumirProtecao(p: ProtecaoAvancado, hojeISO: string): ResumoProtecao {
  const vida = p.seguros.filter((s) => s.tipo === 'vida')
  const invalidez = p.seguros.filter((s) => s.tipo === 'invalidez')
  const capitalVidaTotal = vida.reduce((s, x) => s + naoNeg(x.capital), 0)
  const capitalInvalidezTotal = invalidez.reduce((s, x) => s + naoNeg(x.capital), 0)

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
    },
  ]).pessoas[0]

  const lacunas: string[] = []
  if (p.necessidadeMensalFamilia > 0 && necessidade.gapVida > 0) {
    lacunas.push(
      `Faltam cerca de ${necessidade.gapVida.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de cobertura de vida para a necessidade informada.`,
    )
  }
  if (vida.length === 0) lacunas.push('Nenhum seguro de vida cadastrado.')
  if (invalidez.length === 0) lacunas.push('Nenhuma cobertura de invalidez cadastrada.')
  for (const s of p.seguros) {
    if (!s.beneficiario.trim()) {
      lacunas.push(`Seguro ${s.tipo} (${s.seguradora || 'sem seguradora'}) sem beneficiário anotado.`)
    }
  }
  for (const b of p.bens) {
    if (!b.ondeEsta.trim()) lacunas.push(`Bem "${b.nome}" sem anotação de onde está o documento.`)
    if (!b.beneficiario.trim()) lacunas.push(`Bem "${b.nome}" sem beneficiário/destino anotado.`)
  }
  for (const d of p.documentos) {
    if (!d.ondeEsta.trim()) lacunas.push(`Documento "${d.nome}" sem onde está.`)
    if (!d.quemSabe.trim()) lacunas.push(`Documento "${d.nome}": ninguém anotado como quem sabe onde está.`)
  }
  if (p.documentos.length === 0) {
    lacunas.push('Nenhum documento mapeado (certidões, escritura, apólices, testamento…).')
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
    premioMensalTotal: dinheiro(p.seguros.reduce((s, x) => s + naoNeg(x.premioMensal), 0)),
    totalBens: dinheiro(p.bens.reduce((s, x) => s + naoNeg(x.valor), 0)),
    gapVida: necessidade.gapVida,
    capitalNecessario: necessidade.capitalNecessarioLiquido,
    lacunas,
    segurosVencendo,
  }
}
