import { contaVisivelPara } from './casalFamilia'
import type { ContaFinanceira } from './types'

/**
 * Atalhos de lançamento personalizáveis ("Mercado", "Uber", "Salário"…),
 * criados pela pessoa — diferente dos atalhos automáticos por frequência
 * (domain/sugestaoLancamento.ts), que continuam existindo.
 *
 * Escopo:
 * - 'familia': vale para a casa toda (qualquer titular).
 * - 'pessoa': só aparece para aquele titular.
 *
 * Guardados na preferência pessoal 'atalhos-lancamento-v1'
 * (preferencias_usuario, RLS só do dono — ver cloud/atalhosLancamento.ts):
 * atalho que aponta para conta privada nunca vaza para família,
 * consultor, MCP ou widget. Na tela, atalho de conta privada de outra
 * pessoa também fica escondido (filtro abaixo).
 *
 * Tocar num atalho só PREENCHE a entrada rápida; quem confirma o
 * lançamento é a pessoa, no botão Adicionar.
 */

export type EscopoAtalho = 'familia' | 'pessoa'

export interface AtalhoPersonalizado {
  id: string
  /** Nome curto do botão (ex.: "Mercado"). */
  nome: string
  descricao: string
  /** Valor típico; ausente = a pessoa digita na hora. */
  valor?: number
  tipo: 'despesa' | 'receita'
  contaId: number
  categoriaId: number
  escopo: EscopoAtalho
  /** Titular dono do atalho quando escopo é 'pessoa'. */
  pessoa?: string
  ordem: number
}

export const MAX_ATALHOS = 24

function textoLimpo(valor: unknown, limite: number): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, limite) : ''
}

function numeroPositivo(valor: unknown): number | null {
  const numero = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

/** Normaliza o que veio da preferência (nuvem/aparelho antigo) sem inventar atalho. */
export function normalizarAtalhos(valor: unknown): AtalhoPersonalizado[] {
  const lista = Array.isArray(valor)
    ? valor
    : valor && typeof valor === 'object' && Array.isArray((valor as { atalhos?: unknown }).atalhos)
      ? ((valor as { atalhos: unknown[] }).atalhos)
      : []
  const vistos = new Set<string>()
  const atalhos: AtalhoPersonalizado[] = []
  for (const bruto of lista) {
    if (!bruto || typeof bruto !== 'object') continue
    const item = bruto as Record<string, unknown>
    const id = textoLimpo(item.id, 64)
    const nome = textoLimpo(item.nome, 40)
    const descricao = textoLimpo(item.descricao, 80) || nome
    const contaId = numeroPositivo(item.contaId)
    const categoriaId = numeroPositivo(item.categoriaId)
    if (!id || !nome || !contaId || !categoriaId || vistos.has(id)) continue
    const escopo: EscopoAtalho = item.escopo === 'pessoa' ? 'pessoa' : 'familia'
    const pessoa = textoLimpo(item.pessoa, 60)
    if (escopo === 'pessoa' && !pessoa) continue
    vistos.add(id)
    const valorAtalho = numeroPositivo(item.valor)
    atalhos.push({
      id,
      nome,
      descricao,
      ...(valorAtalho ? { valor: Math.round(valorAtalho * 100) / 100 } : {}),
      tipo: item.tipo === 'receita' ? 'receita' : 'despesa',
      contaId,
      categoriaId,
      escopo,
      ...(escopo === 'pessoa' ? { pessoa } : {}),
      ordem: Number.isFinite(Number(item.ordem)) ? Number(item.ordem) : atalhos.length,
    })
    if (atalhos.length >= MAX_ATALHOS) break
  }
  return atalhos.sort((a, b) => a.ordem - b.ordem)
}

/**
 * Atalhos que podem aparecer para quem está usando agora: escopo família
 * sempre; escopo pessoa só para aquele titular (ou todos, na tela de
 * gerenciar, quando `titularAtual` é null e `gerenciando` é true);
 * conta arquivada/inexistente ou privada de outra pessoa esconde.
 */
export function atalhosVisiveis(
  atalhos: AtalhoPersonalizado[],
  contas: ContaFinanceira[],
  opcoes: { titularAtual?: string | null; usuarioId?: string | null; gerenciando?: boolean } = {},
): AtalhoPersonalizado[] {
  return atalhos.filter((atalho) => {
    const conta = contas.find((c) => c.id === atalho.contaId)
    if (!conta || conta.arquivada) return false
    if (!contaVisivelPara(conta, opcoes.usuarioId ?? null)) return false
    if (atalho.escopo === 'pessoa' && !opcoes.gerenciando) {
      return !!opcoes.titularAtual && atalho.pessoa === opcoes.titularAtual
    }
    return true
  })
}

/** Move um atalho uma posição (para cima/baixo) e renumera a ordem. */
export function moverAtalho(
  atalhos: AtalhoPersonalizado[],
  id: string,
  direcao: -1 | 1,
): AtalhoPersonalizado[] {
  const ordenados = [...atalhos].sort((a, b) => a.ordem - b.ordem)
  const indice = ordenados.findIndex((a) => a.id === id)
  const destino = indice + direcao
  if (indice < 0 || destino < 0 || destino >= ordenados.length) return ordenados
  const [movido] = ordenados.splice(indice, 1)
  ordenados.splice(destino, 0, movido)
  return ordenados.map((a, i) => ({ ...a, ordem: i }))
}

/** Texto que o atalho joga na entrada rápida (descrição + valor, se tiver). */
export function textoDoAtalho(atalho: AtalhoPersonalizado): string {
  if (!atalho.valor) return atalho.descricao
  return `${atalho.descricao} ${atalho.valor.toFixed(2).replace('.', ',')}`
}
