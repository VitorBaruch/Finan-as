import type { Table } from 'dexie'
import { db } from '../db/db'
import { supabase } from './supabaseClient'
import { ORDEM_TABELAS, TABELA_LOCAL, paraLocal, paraRemoto, type TabelaNuvem } from './mapping'
import { ehErroColisao, novoIdSeguro, processarIsolado } from './remap'

/**
 * Sincronização Dexie <-> Supabase. Estratégia completa em docs/sincronizacao.md.
 * Resumo: o Dexie continua sendo a fonte que as telas leem (app funciona
 * offline/sem login). Ao logar, baixamos tudo da nuvem e mesclamos
 * (nuvem vence em id igual; linhas só locais sobem). Depois disso, hooks do
 * Dexie enfileiram cada criar/editar/excluir para upsert/delete na nuvem.
 *
 * Resiliência: a PK remota é só `id` (global). Linha local cujo id já é de
 * outro usuário (seed com id baixo) faz o upsert bater no RLS. Nesse caso
 * reatribuímos um id novo alto à linha local (atualizando quem referencia),
 * e tentamos de novo. Erro de uma tabela/linha não bloqueia as demais, e o
 * status final reflete o resultado: sucesso posterior limpa o erro.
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
/** Tarefas enfileiradas ainda não concluídas. */
let pendentes = 0
/** Falhas por chave (`tabela:id`); sucesso da mesma chave limpa a falha. */
const falhas = new Map<string, string>()

function tabelaLocal(tabela: TabelaNuvem): Table<Record<string, unknown>, number> {
  return (db as unknown as Record<string, Table<Record<string, unknown>, number>>)[TABELA_LOCAL[tabela]]
}

/** Recalcula o estado a partir das falhas e da fila — nunca fica vermelho para sempre. */
function atualizarEstado() {
  if (!usuarioAtual) return
  if (pendentes > 0) {
    definirEstado('sincronizando')
  } else if (falhas.size > 0) {
    definirEstado('erro', [...falhas.values()][0])
  } else {
    definirEstado('sincronizado')
  }
}

function enfileirar(tarefa: () => Promise<void>, chave: string) {
  pendentes += 1
  atualizarEstado()
  fila = fila.then(async () => {
    try {
      await tarefa()
      falhas.delete(chave)
    } catch (e) {
      falhas.set(chave, e instanceof Error ? e.message : String(e))
    } finally {
      pendentes -= 1
      atualizarEstado()
    }
  })
}

/** Quem referencia o id de cada tabela (para remap/merge sem quebrar FKs locais). */
const REFERENCIAS: Partial<Record<TabelaNuvem, { tabela: TabelaNuvem; campo: string; array?: boolean }[]>> = {
  categorias: [
    { tabela: 'recorrentes', campo: 'categoriaId' },
    { tabela: 'lancamentos', campo: 'categoriaId' },
    { tabela: 'orcamentos', campo: 'categoriaId' },
    { tabela: 'regras_categorizacao', campo: 'categoriaId' },
    { tabela: 'contas', campo: 'categoriasPermitidasIds', array: true },
  ],
  contas: [
    { tabela: 'recorrentes', campo: 'contaId' },
    { tabela: 'lancamentos', campo: 'contaId' },
    { tabela: 'lancamentos', campo: 'contaDestinoId' },
    { tabela: 'metas', campo: 'contaId' },
  ],
  recorrentes: [{ tabela: 'lancamentos', campo: 'recorrenteId' }],
}

/**
 * Troca `antigo` por `novo` em todas as linhas locais que referenciam a
 * tabela. Retorna as linhas alteradas (para reenviar à nuvem se preciso).
 * Não dispara hooks: quem chama decide o reenvio.
 */
async function atualizarReferencias(
  tabela: TabelaNuvem,
  antigo: number,
  novo: number,
): Promise<{ tabela: TabelaNuvem; id: number }[]> {
  const afetadas: { tabela: TabelaNuvem; id: number }[] = []
  for (const ref of REFERENCIAS[tabela] ?? []) {
    const local = tabelaLocal(ref.tabela)
    const linhas = await local.toArray()
    const alteradas: Record<string, unknown>[] = []
    for (const linha of linhas) {
      const valor = linha[ref.campo]
      if (ref.array) {
        if (Array.isArray(valor) && valor.map(Number).includes(antigo)) {
          alteradas.push({ ...linha, [ref.campo]: valor.map((v) => (Number(v) === antigo ? novo : v)) })
        }
      } else if (valor != null && Number(valor) === antigo) {
        alteradas.push({ ...linha, [ref.campo]: novo })
      }
    }
    if (alteradas.length > 0) {
      aplicandoRemoto = true
      try {
        await local.bulkPut(alteradas)
      } finally {
        aplicandoRemoto = false
      }
      for (const linha of alteradas) afetadas.push({ tabela: ref.tabela, id: Number(linha.id) })
    }
  }
  return afetadas
}

/**
 * Reatribui um id novo alto/único à linha local (colisão com id de outro
 * dono no banco), atualiza referências e devolve o novo id. As linhas que
 * referenciavam são reenfileiradas para subir com a FK nova.
 */
async function remapLinha(tabela: TabelaNuvem, idAntigo: number): Promise<number> {
  const local = tabelaLocal(tabela)
  const linha = await local.get(idAntigo)
  if (!linha) return idAntigo
  const ids = (await local.toArray()).map((l) => Number(l.id))
  const novo = novoIdSeguro(ids)
  aplicandoRemoto = true
  try {
    await local.delete(idAntigo)
    await local.put({ ...linha, id: novo })
  } finally {
    aplicandoRemoto = false
  }
  const afetadas = await atualizarReferencias(tabela, idAntigo, novo)
  for (const afetada of afetadas) {
    enfileirar(() => enviarLinha(afetada.tabela, afetada.id), `${afetada.tabela}:${afetada.id}`)
  }
  return novo
}

async function enviarLinha(tabela: TabelaNuvem, id: number) {
  if (!supabase || !usuarioAtual) return
  let idAtual = id
  // Até 5 tentativas: cada colisão de id gera um remap e tenta de novo.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const linha = await tabelaLocal(tabela).get(idAtual)
    if (!linha) return // foi excluída antes de enviar; o delete enfileirado cuida
    const { error } = await supabase.from(tabela).upsert(paraRemoto(tabela, linha, usuarioAtual), { onConflict: 'id' })
    if (!error) return
    if (!ehErroColisao(error)) throw new Error(`${tabela}: ${error.message}`)
    idAtual = await remapLinha(tabela, idAtual)
  }
  throw new Error(`${tabela}: id local colidiu repetidamente com linhas de outro usuário`)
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
        if (idNum != null) enfileirar(() => enviarLinha(tabela, idNum), `${tabela}:${idNum}`)
      }
    })
    local.hook('updating', function (_mods, primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => enfileirar(() => enviarLinha(tabela, id), `${tabela}:${id}`)
    })
    local.hook('deleting', function (primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => enfileirar(() => excluirLinha(tabela, id), `${tabela}:excluir:${id}`)
    })
  }
}

const normalizar = (v: unknown) => String(v ?? '').trim().toLowerCase()

/**
 * Seed local (categorias/contas/regras criadas num navegador novo) que já
 * existe na nuvem com outro id: aponta as referências locais para a linha
 * da nuvem e apaga a cópia local, em vez de subir duplicado ou colidir.
 * Retorna os ids locais restantes que ainda precisam subir.
 */
async function fundirSeed(
  tabela: TabelaNuvem,
  soLocais: Record<string, unknown>[],
  remotas: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  if (remotas.length === 0 || soLocais.length === 0) return soLocais
  const chaveRemota = (r: Record<string, unknown>) =>
    tabela === 'regras_categorizacao'
      ? `${normalizar(r.palavra_chave)}|${Number(r.categoria_id)}`
      : `${normalizar(r.nome)}|${normalizar(r.tipo)}`
  const chaveLocal = (l: Record<string, unknown>) =>
    tabela === 'regras_categorizacao'
      ? `${normalizar(l.palavraChave)}|${Number(l.categoriaId)}`
      : `${normalizar(l.nome)}|${normalizar(l.tipo)}`
  const porChave = new Map(remotas.map((r) => [chaveRemota(r), Number(r.id)]))
  const restantes: Record<string, unknown>[] = []
  for (const linha of soLocais) {
    const idRemoto = porChave.get(chaveLocal(linha))
    if (idRemoto == null) {
      restantes.push(linha)
      continue
    }
    const idLocal = Number(linha.id)
    await atualizarReferencias(tabela, idLocal, idRemoto)
    aplicandoRemoto = true
    try {
      await tabelaLocal(tabela).delete(idLocal)
    } finally {
      aplicandoRemoto = false
    }
  }
  return restantes
}

/**
 * Baixa os dados do usuário e mescla com o local:
 * - linha que existe nos dois (mesmo id): a da nuvem vence;
 * - linha só na nuvem: entra no Dexie;
 * - linha só local: sobe para a nuvem (seed de categorias/contas/regras
 *   que já existe na nuvem é fundido, não duplicado; colisão de id com
 *   outro dono gera remap automático no envio).
 * Erro numa tabela não bloqueia as demais. Retorna quantas linhas vieram
 * da nuvem; o estado final reflete falhas restantes, se houver.
 */
export async function sincronizarInicial(userId: string): Promise<number> {
  if (!supabase) return 0
  instalarHooks()
  usuarioAtual = userId
  falhas.clear()
  definirEstado('sincronizando')
  let baixadas = 0

  const { falhas: falhasTabelas } = await processarIsolado(ORDEM_TABELAS, async (tabela) => {
    const { data, error } = await supabase!.from(tabela).select('*').eq('user_id', userId)
    if (error) throw new Error(`${tabela}: ${error.message}`)
    const remotas = (data ?? []) as Record<string, unknown>[]
    baixadas += remotas.length
    const idsRemotos = new Set(remotas.map((r) => Number(r.id)))
    const locais = await tabelaLocal(tabela).toArray()
    let soLocais = locais.filter((l) => !idsRemotos.has(Number(l.id)))

    aplicandoRemoto = true
    try {
      if (remotas.length > 0) {
        await tabelaLocal(tabela).bulkPut(remotas.map((r) => paraLocal(tabela, r)))
      }
    } finally {
      aplicandoRemoto = false
    }

    if (tabela === 'categorias' || tabela === 'contas' || tabela === 'regras_categorizacao') {
      soLocais = await fundirSeed(tabela, soLocais, remotas)
    }
    for (const linha of soLocais) {
      const id = Number(linha.id)
      enfileirar(() => enviarLinha(tabela, id), `${tabela}:${id}`)
    }
  })
  for (const falha of falhasTabelas) falhas.set(`tabela:${falha.item}`, falha.erro)

  // Espera a fila drenar, incluindo reenvios enfileirados por remaps.
  while (pendentes > 0) await fila
  atualizarEstado()
  return baixadas
}

/** Para de sincronizar (logout). Os dados locais permanecem no aparelho. */
export function pararSync() {
  usuarioAtual = null
  falhas.clear()
  definirEstado('local')
}

export function syncAtivo(): boolean {
  return usuarioAtual != null
}
