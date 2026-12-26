import type { TabelaNuvem } from './mapping'

/**
 * "Começar do zero" — marca de limpeza da conta (2026-12-26).
 *
 * Problema que isto resolve: apagar os dados financeiros só no servidor
 * não basta, porque o Dexie no aparelho guarda as linhas antigas e o
 * sync inicial as reenvia como "só locais" (ressuscitam). A marca é uma
 * linha em `conta_limpezas` (user_id do dono dos dados + limpeza_em).
 * No login/sync, se a marca do servidor for mais nova que a última
 * limpeza aplicada neste aparelho, o cliente apaga localmente os dados
 * financeiros antigos ANTES de mesclar/subir qualquer coisa, e guarda a
 * marca aplicada no localStorage (por dono). Linha criada depois da
 * marca não é apagada: quem já está no servidor volta no download logo
 * em seguida; quem foi criada neste aparelho com esta versão do app tem
 * `criadoEmLocal` (carimbo do hook de criação em sync.ts) maior que a
 * marca e é preservada para subir normalmente.
 *
 * REGRA DO VITOR (explícita, 2026-12-26): começar do zero NUNCA apaga
 * regras de categorização nem a estrutura que facilita a vida —
 * categorias, contas, regras e ajustes ficam. Estrutura só sai
 * manualmente, uma a uma, pelo usuário. Por isso o escopo é uma lista
 * fechada só de dados financeiros (TABELAS_LIMPEZA) e existe teste
 * garantindo que categorias/contas/regras/ajustes sobrevivem.
 */

/** Escopo fechado da limpeza: só dados financeiros. Nada de estrutura. */
export const TABELAS_LIMPEZA = [
  'lancamentos',
  'recorrentes',
  'orcamentos',
  'metas',
  'itens_patrimoniais',
] as const satisfies readonly TabelaNuvem[]

export type TabelaLimpeza = (typeof TABELAS_LIMPEZA)[number]

/**
 * Estrutura que a limpeza nunca toca (regra do Vitor): só sai
 * manualmente, uma a uma. Lista para teste e para o texto da tela.
 */
export const TABELAS_PRESERVADAS_NA_LIMPEZA = [
  'categorias',
  'contas',
  'regras_categorizacao',
  'ajustes_trabalho',
] as const satisfies readonly TabelaNuvem[]

/** Ordem de exclusão no servidor respeitando FKs (lançamentos primeiro). */
export const ORDEM_EXCLUSAO_SERVIDOR: TabelaLimpeza[] = [
  'lancamentos',
  'orcamentos',
  'metas',
  'itens_patrimoniais',
  'recorrentes',
]

const PREFIXO_CHAVE = 'financas-familia:limpeza-aplicada:'

export function chaveLimpezaAplicada(dono: string): string {
  return `${PREFIXO_CHAVE}${dono}`
}

function tempo(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : null
}

/** Aplica se há marca no servidor mais nova que a já aplicada aqui. */
export function deveAplicarLimpeza(
  marcaServidor: string | null | undefined,
  aplicadaLocal: string | null | undefined,
): boolean {
  const marca = tempo(marcaServidor)
  if (marca == null) return false
  const aplicada = tempo(aplicadaLocal)
  return aplicada == null || marca > aplicada
}

/**
 * Linha local sobrevive à limpeza se foi criada depois da marca
 * (carimbo `criadoEmLocal` desta versão do app). Linha antiga, sem
 * carimbo, é dado de antes da marca: sai.
 */
export function linhaSobreviveALimpeza(
  linha: Record<string, unknown>,
  marcaServidor: string,
): boolean {
  const criada = tempo(typeof linha.criadoEmLocal === 'string' ? linha.criadoEmLocal : null)
  const marca = tempo(marcaServidor)
  return criada != null && marca != null && criada > marca
}

export interface TabelaLocalLimpeza {
  toArray(): Promise<Record<string, unknown>[]>
  bulkDelete(ids: number[]): Promise<unknown>
}

/**
 * Apaga localmente só as tabelas do escopo fechado, preservando linhas
 * criadas depois da marca. Tabelas fora do escopo (categorias, contas,
 * regras_categorizacao, ajustes_trabalho etc.) nem são lidas — mesmo
 * que venham no mapa, sobrevivem intactas.
 * Retorna quantas linhas saíram por tabela.
 */
export async function aplicarLimpezaLocal(
  tabelas: Partial<Record<TabelaNuvem, TabelaLocalLimpeza>>,
  marcaServidor: string,
): Promise<Partial<Record<TabelaLimpeza, number>>> {
  const removidas: Partial<Record<TabelaLimpeza, number>> = {}
  for (const tabela of TABELAS_LIMPEZA) {
    const local = tabelas[tabela]
    if (!local) continue
    const linhas = await local.toArray()
    const ids = linhas
      .filter((linha) => !linhaSobreviveALimpeza(linha, marcaServidor))
      .map((linha) => Number(linha.id))
      .filter((id) => Number.isFinite(id))
    if (ids.length > 0) await local.bulkDelete(ids)
    removidas[tabela] = ids.length
  }
  return removidas
}

export function lerLimpezaAplicada(dono: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(chaveLimpezaAplicada(dono)) : null
  } catch {
    return null
  }
}

export function gravarLimpezaAplicada(dono: string, marcaServidor: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(chaveLimpezaAplicada(dono), marcaServidor)
    }
  } catch {
    // Sem localStorage (modo privado etc.): a próxima abertura reaplica a
    // limpeza sobre dados já limpos — inofensivo, só não preserva o
    // atalho. Linhas pós-marca no servidor voltam no download.
  }
}
