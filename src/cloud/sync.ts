import type { Table } from 'dexie'
import { db } from '../db/db'
import { supabase } from './supabaseClient'
import { ORDEM_TABELAS, TABELA_LOCAL, paraLocal, paraRemoto, type TabelaNuvem } from './mapping'

/**
 * Sincronização Dexie <-> Supabase. Estratégia completa em docs/sincronizacao.md.
 * Resumo: o Dexie continua sendo a fonte que as telas leem (app funciona
 * offline/sem login). Ao logar, baixamos tudo da nuvem e mesclamos
 * (nuvem vence em id igual; linhas só locais sobem). Depois disso, hooks do
 * Dexie enfileiram cada criar/editar/excluir para upsert/delete na nuvem.
 */

export type EstadoSync = 'local' | 'sincronizando' | 'sincronizado' | 'erro'

let estado: EstadoSync = 'local'
let ultimoErro: string | null = null
const ouvintes = new Set<() => void>()

export function assinarEstadoSync(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => ouvintes.delete(fn)
}
export function lerEstadoSync(): { estado: EstadoSync; ultimoErro: string | null } {
  return { estado, ultimoErro }
}
function definirEstado(novo: EstadoSync, erro: string | null = null) {
  estado = novo
  ultimoErro = erro
  ouvintes.forEach((fn) => fn())
}

let usuarioAtual: string | null = null
/** Evita que o download da nuvem (escrita no Dexie) dispare upload de volta. */
let aplicandoRemoto = false
let hooksInstalados = false
/** Fila serial: garante ordem (ex.: categoria criada antes do lançamento que a usa). */
let fila: Promise<void> = Promise.resolve()

function tabelaLocal(tabela: TabelaNuvem): Table<Record<string, unknown>, number> {
  return (db as unknown as Record<string, Table<Record<string, unknown>, number>>)[TABELA_LOCAL[tabela]]
}

function enfileirar(tarefa: () => Promise<void>) {
  fila = fila.then(tarefa).catch((e) => {
    definirEstado('erro', e instanceof Error ? e.message : String(e))
  })
}

async function enviarLinha(tabela: TabelaNuvem, id: number) {
  if (!supabase || !usuarioAtual) return
  const linha = await tabelaLocal(tabela).get(id)
  if (!linha) return // foi excluída antes de enviar; o delete enfileirado cuida
  const { error } = await supabase.from(tabela).upsert(paraRemoto(tabela, linha, usuarioAtual), { onConflict: 'id' })
  if (error) throw new Error(`${tabela}: ${error.message}`)
}

async function excluirLinha(tabela: TabelaNuvem, id: number) {
  if (!supabase || !usuarioAtual) return
  const { error } = await supabase.from(tabela).delete().eq('id', id).eq('user_id', usuarioAtual)
  if (error) throw new Error(`${tabela}: ${error.message}`)
}

function instalarHooks() {
  if (hooksInstalados) return
  hooksInstalados = true
  for (const tabela of ORDEM_TABELAS) {
    const local = tabelaLocal(tabela)
    local.hook('creating', function (_primKey, obj) {
      if (aplicandoRemoto || !usuarioAtual) return
      this.onsuccess = (id) => {
        const idNum = typeof id === 'number' ? id : (obj as { id?: number }).id
        if (idNum != null) enfileirar(() => enviarLinha(tabela, idNum))
      }
    })
    local.hook('updating', function (_mods, primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => enfileirar(() => enviarLinha(tabela, id))
    })
    local.hook('deleting', function (primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => enfileirar(() => excluirLinha(tabela, id))
    })
  }
}

/**
 * Baixa os dados do usuário e mescla com o local:
 * - linha que existe nos dois (mesmo id): a da nuvem vence;
 * - linha só na nuvem: entra no Dexie;
 * - linha só local: sobe para a nuvem (exceto quando a nuvem já tem dados e
 *   a linha local é apenas o seed inicial de categorias/contas — nesse caso
 *   ela é descartada para não duplicar o plano de contas).
 * Retorna quantas linhas vieram da nuvem.
 */
export async function sincronizarInicial(userId: string): Promise<number> {
  if (!supabase) return 0
  instalarHooks()
  usuarioAtual = userId
  definirEstado('sincronizando')
  let baixadas = 0
  try {
    for (const tabela of ORDEM_TABELAS) {
      const { data, error } = await supabase.from(tabela).select('*').eq('user_id', userId)
      if (error) throw new Error(`${tabela}: ${error.message}`)
      const remotas = (data ?? []) as Record<string, unknown>[]
      baixadas += remotas.length
      const idsRemotos = new Set(remotas.map((r) => Number(r.id)))
      const locais = await tabelaLocal(tabela).toArray()
      const soLocais = locais.filter((l) => !idsRemotos.has(Number(l.id)))

      aplicandoRemoto = true
      try {
        if (remotas.length > 0) {
          await tabelaLocal(tabela).bulkPut(remotas.map((r) => paraLocal(tabela, r)))
        }
      } finally {
        aplicandoRemoto = false
      }

      // Sobe o que só existe local. Se a nuvem já tinha dados, categorias e
      // contas só-locais são quase sempre o seed de um navegador novo:
      // subir duplicaria o plano de contas, então descartamos essas duas.
      const descartarSeed = remotas.length > 0 && (tabela === 'categorias' || tabela === 'contas')
      if (descartarSeed && soLocais.length > 0) {
        // Só apaga do Dexie se nenhuma outra tabela local referencia — na
        // prática o seed não tem lançamentos; se tiver, mantém e sobe.
        const referenciada = tabela === 'categorias'
          ? (await db.lancamentos.count()) > 0 || (await db.recorrentes.count()) > 0
          : (await db.lancamentos.count()) > 0
        if (!referenciada) {
          aplicandoRemoto = true
          try {
            await tabelaLocal(tabela).bulkDelete(soLocais.map((l) => Number(l.id)))
          } finally {
            aplicandoRemoto = false
          }
          continue
        }
      }
      for (const linha of soLocais) {
        const id = Number(linha.id)
        enfileirar(() => enviarLinha(tabela, id))
      }
    }
    await fila
    if (estado !== 'erro') definirEstado('sincronizado')
    return baixadas
  } catch (e) {
    definirEstado('erro', e instanceof Error ? e.message : String(e))
    throw e
  }
}

/** Para de sincronizar (logout). Os dados locais permanecem no aparelho. */
export function pararSync() {
  usuarioAtual = null
  definirEstado('local')
}

export function syncAtivo(): boolean {
  return usuarioAtual != null
}
