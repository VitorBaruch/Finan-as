import type {
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
  TitularCadastro,
} from './types'
import { TITULAR_CASAL } from './reports'

/**
 * Titulares editáveis (2026-12-26).
 *
 * Antes, titular era só um texto livre digitado em conta/lançamento/
 * recorrente: não havia onde renomear ou excluir alguém, e um nome
 * digitado errado ("Vitor" em vez de "Vitor Baruch") virava uma pessoa
 * a mais no acerto do casal para sempre.
 *
 * Agora existe um cadastro de titulares (tabela `titulares`, sincroniza
 * na nuvem; sem login fica no aparelho) e toda renomeação/exclusão
 * migra os dados que usam o nome antigo:
 * - renomear: contas, lançamentos, recorrentes e divisão personalizada
 *   passam a usar o nome novo;
 * - excluir: a pessoa escolhe o destino — mover para outro titular ou
 *   deixar sem titular (sem titular conta como "Casal", o titular
 *   especial da divisão). Lançamento NUNCA é apagado junto.
 * "Casal" é especial: não é uma pessoa, é o gasto compartilhado. Não
 * pode ser cadastrado, renomeado nem excluído.
 *
 * Anti-ressurreição: cada renomeação/exclusão grava uma migração
 * (de -> para) em `titular_migracoes` no servidor. O sync aplica as
 * migrações nas linhas locais antes de mesclar/subir, então um aparelho
 * com o nome antigo no Dexie não reenvia o nome errado para a nuvem.
 * Ver src/cloud/titulares.ts e docs/titulares.md.
 */

export { TITULAR_CASAL }

/** Nome limpo: espaços das pontas fora, espaços internos colapsados. */
export function normalizarNomeTitular(nome: string | null | undefined): string {
  return String(nome ?? '').trim().replace(/\s+/g, ' ')
}

/** Chave de comparação: sem caixa e sem acento ("Vítor" == "vitor"). */
export function chaveTitular(nome: string | null | undefined): string {
  return normalizarNomeTitular(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** "Casal" (em qualquer caixa/acento) é o titular especial da divisão. */
export function ehTitularCasal(nome: string | null | undefined): boolean {
  return chaveTitular(nome) === chaveTitular(TITULAR_CASAL)
}

export interface TitularListado {
  /** Nome como aparece na tela (grafia do cadastro, se houver). */
  nome: string
  /** Linha do cadastro, quando existe (nome só em uso não tem). */
  cadastroId?: number
  principal: boolean
  /** Quantas contas/lançamentos/recorrentes usam o nome hoje. */
  contas: number
  lancamentos: number
  recorrentes: number
  /** true quando o nome só aparece nos dados, sem cadastro ainda. */
  soEmUso: boolean
}

/**
 * Lista para a tela de titulares: união do cadastro com os nomes em uso
 * (contas, lançamentos, recorrentes e divisão personalizada), sem o
 * "Casal" especial. Nome em uso com grafia diferente do cadastro
 * (caixa/acento) conta para o cadastrado.
 */
export function listarTitulares(
  cadastrados: TitularCadastro[],
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  recorrentes: LancamentoRecorrente[],
): TitularListado[] {
  const porChave = new Map<string, TitularListado>()
  const garantir = (nomeBruto: string | null | undefined): TitularListado | null => {
    const nome = normalizarNomeTitular(nomeBruto)
    if (!nome || ehTitularCasal(nome)) return null
    const chave = chaveTitular(nome)
    let item = porChave.get(chave)
    if (!item) {
      item = { nome, principal: false, contas: 0, lancamentos: 0, recorrentes: 0, soEmUso: true }
      porChave.set(chave, item)
    }
    return item
  }

  for (const cadastro of cadastrados) {
    const item = garantir(cadastro.nome)
    if (!item) continue
    item.nome = normalizarNomeTitular(cadastro.nome)
    item.cadastroId = cadastro.id
    item.principal = !!cadastro.principal
    item.soEmUso = false
  }
  for (const conta of contas) {
    const item = garantir(conta.titular)
    if (item) item.contas += 1
  }
  for (const lancamento of lancamentos) {
    const item = garantir(lancamento.titular)
    if (item) item.lancamentos += 1
    for (const parte of lancamento.divisaoPersonalizada ?? []) {
      const itemParte = garantir(parte.titular)
      if (itemParte) itemParte.lancamentos += 1
    }
  }
  for (const recorrente of recorrentes) {
    const item = garantir(recorrente.titular)
    if (item) item.recorrentes += 1
  }

  return [...porChave.values()].sort((a, b) => {
    if (a.principal !== b.principal) return a.principal ? -1 : 1
    return a.nome.localeCompare(b.nome, 'pt-BR')
  })
}

/** Titular principal configurado (padrão do banco conectado), se houver. */
export function titularPrincipal(cadastrados: TitularCadastro[]): string | null {
  const principal = cadastrados.find((t) => t.principal && normalizarNomeTitular(t.nome))
  return principal ? normalizarNomeTitular(principal.nome) : null
}

/**
 * Valida um nome novo de titular. Retorna a mensagem de erro ou null.
 * `ignorarNome` é o nome atual ao renomear (pode manter a própria grafia).
 */
export function validarNomeTitular(
  nomeBruto: string,
  existentes: string[],
  ignorarNome?: string,
): string | null {
  const nome = normalizarNomeTitular(nomeBruto)
  if (!nome) return 'Escreva o nome do titular.'
  if (nome.length > 200) return 'Nome muito longo (máximo de 200 caracteres).'
  if (ehTitularCasal(nome)) {
    return '"Casal" é o titular especial do gasto compartilhado — não é uma pessoa e não entra no cadastro.'
  }
  const chave = chaveTitular(nome)
  const duplicado = existentes.some(
    (existente) =>
      chaveTitular(existente) === chave && chaveTitular(existente) !== chaveTitular(ignorarNome),
  )
  if (duplicado) return `Já existe um titular chamado "${nome}".`
  return null
}

/** Uma migração de nome: quem era `de` passa a ser `para` (null = sem titular). */
export interface MigracaoTitular {
  de: string
  para: string | null
}

/**
 * Resolve um nome pela cadeia de migrações ("Vitor" -> "Vitor Baruch",
 * depois "Vitor Baruch" -> "Vitor B." resolve direto para o fim).
 * Comparação por chave (caixa/acento). Ciclo não trava: para no último
 * nome antes de repetir.
 */
export function resolverNomeTitular(
  nome: string | null | undefined,
  migracoes: MigracaoTitular[],
): string | null {
  const limpo = normalizarNomeTitular(nome)
  if (!limpo) return null
  if (ehTitularCasal(limpo)) return TITULAR_CASAL
  const porChave = new Map(migracoes.map((m) => [chaveTitular(m.de), m.para]))
  let atual: string | null = limpo
  const visitados = new Set<string>()
  while (atual) {
    const chave = chaveTitular(atual)
    if (visitados.has(chave) || !porChave.has(chave)) break
    visitados.add(chave)
    const proximo = porChave.get(chave) ?? null
    atual = proximo == null ? null : normalizarNomeTitular(proximo) || null
    if (atual && ehTitularCasal(atual)) return TITULAR_CASAL
  }
  return atual
}

type LinhaComTitular = { titular?: string | null }

/**
 * Aplica migrações numa linha qualquer com campo `titular` (conta,
 * lançamento, recorrente). Retorna a linha nova, ou null se nada muda.
 * Nome que resolve para null vira `undefined` (sem titular = Casal).
 */
export function migrarTitularDaLinha<T extends LinhaComTitular>(
  linha: T,
  migracoes: MigracaoTitular[],
): T | null {
  if (!linha.titular) return null
  const resolvido = resolverNomeTitular(linha.titular, migracoes)
  if (resolvido === normalizarNomeTitular(linha.titular)) return null
  return { ...linha, titular: resolvido ?? undefined }
}

/**
 * Aplica migrações na divisão personalizada de um lançamento: cada
 * parte resolve o nome; parte que vira sem titular cai em "Casal"
 * (divisão precisa de um nome); partes que colidem somam os percentuais
 * para continuar somando 100%. Retorna as partes novas ou null.
 */
export function migrarDivisaoPersonalizada(
  divisao: { titular: string; percentual: number }[] | undefined,
  migracoes: MigracaoTitular[],
): { titular: string; percentual: number }[] | null {
  if (!divisao?.length) return null
  let mudou = false
  const porChave = new Map<string, { titular: string; percentual: number }>()
  for (const parte of divisao) {
    const resolvido = resolverNomeTitular(parte.titular, migracoes) ?? TITULAR_CASAL
    if (resolvido !== normalizarNomeTitular(parte.titular)) mudou = true
    const chave = chaveTitular(resolvido)
    const existente = porChave.get(chave)
    if (existente) {
      existente.percentual += parte.percentual
      mudou = true
    } else {
      porChave.set(chave, { titular: resolvido, percentual: parte.percentual })
    }
  }
  return mudou ? [...porChave.values()] : null
}

/**
 * Migração de uma renomeação/exclusão para aplicar nos dados:
 * renomear "Vitor" para "Vitor Baruch" é { de, para: novo };
 * excluir movendo para outro é { de, para: destino };
 * excluir deixando sem titular é { de, para: null }.
 */
export function migracaoDeTroca(de: string, para: string | null): MigracaoTitular {
  return { de: normalizarNomeTitular(de), para: para == null ? null : normalizarNomeTitular(para) }
}

/** Percentuais da divisão (localStorage) acompanham a troca de nome. */
export function migrarPercentuais(
  percentuais: Record<string, number>,
  migracoes: MigracaoTitular[],
): Record<string, number> {
  const novos: Record<string, number> = {}
  for (const [nome, percentual] of Object.entries(percentuais)) {
    const resolvido = resolverNomeTitular(nome, migracoes)
    if (!resolvido || ehTitularCasal(resolvido)) continue
    novos[resolvido] = percentual
  }
  return novos
}
