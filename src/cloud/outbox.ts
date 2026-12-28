import { ORDEM_TABELAS, type TabelaNuvem } from './mapping'

/**
 * Outbox durável da sincronização (tabela `syncOutbox` do Dexie).
 *
 * Toda criação/edição/exclusão local de tabela sincronizada vira uma
 * operação gravada no aparelho antes de tentar a rede. Fechar o app,
 * ficar sem internet ou o token expirar não perde a alteração: ao
 * reconectar, a fila sobe na ordem das referências (categorias e
 * contas antes dos lançamentos; exclusões na ordem inversa), com
 * retry e backoff. Upsert/delete por (user_id, id) são idempotentes:
 * repetir a mesma operação não duplica nada.
 *
 * Coalescência: editar dez vezes o mesmo lançamento offline é uma
 * operação só (sobe o estado atual da linha). Excluir depois de editar
 * vira exclusão; recriar o mesmo id depois de excluir vira upsert.
 *
 * Conflito: se outro aparelho editou a mesma linha enquanto este
 * estava offline, a edição offline sobe por último ao reconectar e
 * vence (última escrita vence). O download nunca sobrescreve linha
 * com operação pendente neste aparelho.
 */

export type OperacaoOutboxTipo = 'upsert' | 'delete'

export interface OperacaoOutbox {
  id?: number
  /** `${donoId}:${tabela}:${registroId}` — única, é a chave da coalescência. */
  chave: string
  donoId: string
  usuarioId: string
  tabela: TabelaNuvem
  registroId: number
  operacao: OperacaoOutboxTipo
  criadoEm: number
  atualizadoEm: number
  tentativas: number
  proximaTentativaEm: number
  ultimoErro: string | null
}

export function chaveOperacao(donoId: string, tabela: TabelaNuvem, registroId: number): string {
  return `${donoId}:${tabela}:${registroId}`
}

export function novaOperacaoOutbox(opcoes: {
  donoId: string
  usuarioId: string
  tabela: TabelaNuvem
  registroId: number
  operacao: OperacaoOutboxTipo
  agora?: number
}): OperacaoOutbox {
  const agora = opcoes.agora ?? Date.now()
  return {
    chave: chaveOperacao(opcoes.donoId, opcoes.tabela, opcoes.registroId),
    donoId: opcoes.donoId,
    usuarioId: opcoes.usuarioId,
    tabela: opcoes.tabela,
    registroId: opcoes.registroId,
    operacao: opcoes.operacao,
    criadoEm: agora,
    atualizadoEm: agora,
    tentativas: 0,
    proximaTentativaEm: 0,
    ultimoErro: null,
  }
}

/**
 * Junta uma operação nova na que já aguardava para a mesma linha:
 * mantém a posição original na fila (criadoEm/id) e troca só o tipo.
 */
export function coalescerOperacao(
  existente: OperacaoOutbox,
  nova: OperacaoOutbox,
  agora: number = Date.now(),
): OperacaoOutbox {
  return {
    ...existente,
    usuarioId: nova.usuarioId,
    operacao: nova.operacao,
    atualizadoEm: agora,
    // Alteração nova merece tentativa imediata ao reconectar, mesmo se
    // a anterior estava em backoff por erro de rede.
    proximaTentativaEm: 0,
    ultimoErro: null,
  }
}

/**
 * Ordem de subida: upserts na ordem das FKs (ORDEM_TABELAS), depois
 * exclusões na ordem inversa (lançamento sai antes da categoria).
 * Dentro da mesma tabela, ordem de criação (id da fila).
 */
export function ordenarOperacoes(operacoes: OperacaoOutbox[]): OperacaoOutbox[] {
  const indice = (t: TabelaNuvem) => ORDEM_TABELAS.indexOf(t)
  const upserts = operacoes
    .filter((o) => o.operacao === 'upsert')
    .sort((a, b) => indice(a.tabela) - indice(b.tabela) || (a.id ?? 0) - (b.id ?? 0) || a.criadoEm - b.criadoEm)
  const deletes = operacoes
    .filter((o) => o.operacao === 'delete')
    .sort((a, b) => indice(b.tabela) - indice(a.tabela) || (a.id ?? 0) - (b.id ?? 0) || a.criadoEm - b.criadoEm)
  return [...upserts, ...deletes]
}

/** Backoff exponencial com teto: 5s, 15s, 45s, 2min, 5min (máx). */
export function atrasoRetryMs(tentativas: number): number {
  const base = [5_000, 15_000, 45_000, 120_000, 300_000]
  return base[Math.min(Math.max(tentativas - 1, 0), base.length - 1)]
}

export interface LojaOutbox {
  listar(donoId: string): Promise<OperacaoOutbox[]>
  remover(id: number): Promise<void>
  atualizar(id: number, mudancas: Partial<OperacaoOutbox>): Promise<void>
}

export interface ResultadoProcessamentoOutbox {
  enviadas: number
  restantes: number
  /** Quando tentar de novo (backoff), ou null se a fila drenou. */
  proximaTentativaEm: number | null
  erro: string | null
}

/**
 * Drena a fila em ordem. Para na primeira falha (preserva referências
 * e não martela a rede): a operação fica gravada com tentativas+1 e
 * próxima tentativa no futuro. Sucesso remove a operação — repetir o
 * processamento depois de um fechamento no meio é seguro porque o
 * executor é idempotente (upsert/delete por id).
 */
export async function processarOutbox(
  loja: LojaOutbox,
  donoId: string,
  executar: (operacao: OperacaoOutbox) => Promise<void>,
  opcoes: { agora?: number; forcar?: boolean } = {},
): Promise<ResultadoProcessamentoOutbox> {
  const agora = opcoes.agora ?? Date.now()
  const fila = ordenarOperacoes(await loja.listar(donoId))
  let enviadas = 0
  for (const operacao of fila) {
    if (!opcoes.forcar && operacao.proximaTentativaEm > agora) {
      return {
        enviadas,
        restantes: fila.length - enviadas,
        proximaTentativaEm: operacao.proximaTentativaEm,
        erro: operacao.ultimoErro,
      }
    }
    try {
      await executar(operacao)
      if (operacao.id != null) await loja.remover(operacao.id)
      enviadas += 1
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e)
      const tentativas = operacao.tentativas + 1
      const proxima = agora + atrasoRetryMs(tentativas)
      if (operacao.id != null) {
        await loja.atualizar(operacao.id, {
          tentativas,
          proximaTentativaEm: proxima,
          ultimoErro: mensagem,
          atualizadoEm: agora,
        })
      }
      return { enviadas, restantes: fila.length - enviadas, proximaTentativaEm: proxima, erro: mensagem }
    }
  }
  return { enviadas, restantes: 0, proximaTentativaEm: null, erro: null }
}
