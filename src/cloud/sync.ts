import type { Table } from 'dexie'
import { db } from '../db/db'
import { supabase } from './supabaseClient'
import { baixarPaginado } from './paginacao'
import { ORDEM_TABELAS, TABELA_LOCAL, paraLocal, paraRemoto, type TabelaNuvem } from './mapping'
import { ehErroColisao, novoIdSeguro, processarIsolado } from './remap'
import {
  ehErroReferenciaOrfa,
  planejarReparo,
  type AcaoReparo,
  type ContextoReparo,
} from './reparo'
import { CATEGORIAS_PADRAO, REGRAS_PADRAO } from '../db/seed'
import {
  buscarMinhaFamilia,
  deveLimparCopiaLocal,
  donoDosDados,
  linhasDivergem,
  podeEscrever,
  type MinhaFamilia,
} from './familia'
import {
  aplicarMigracoesNasLinhas,
  buscarMigracoesTitular,
  resolverTitularParaSubir,
} from './titulares'
import {
  aplicarMesclasNasLinhas,
  buscarMesclasContas,
  contaFoiMesclada,
  resolverReferenciasConta,
} from './contasMescla'
import {
  aplicarLimpezaLocal,
  deveAplicarLimpeza,
  gravarLimpezaAplicada,
  lerLimpezaAplicada,
  ORDEM_EXCLUSAO_SERVIDOR,
  TABELAS_LIMPEZA,
} from './limpeza'

/**
 * Sincronização Dexie <-> Supabase. Estratégia completa em docs/sincronizacao.md.
 * Resumo: o Dexie continua sendo a fonte que as telas leem (app funciona
 * offline/sem login). Ao logar, baixamos tudo da nuvem e mesclamos
 * (nuvem vence em id igual; linhas só locais sobem). Depois disso, hooks do
 * Dexie enfileiram cada criar/editar/excluir para upsert/delete na nuvem.
 *
 * Família: se o usuário faz parte de uma família, os dados baixados e
 * enviados são os do dono da família (user_id dele), com o acesso do
 * membro conferido pelo RLS ('so_ver' não escreve; nem tentamos enviar).
 * Sem família, é exatamente o comportamento de sempre. A PK remota é
 * (user_id, id) desde 25/12/2026: ids de donos diferentes coexistem.
 * Atualização quase em tempo real: Realtime nas tabelas de ORDEM_TABELAS + recarregar ao
 * focar a aba e a cada minuto (reserva, caso o Realtime caia).
 * Erro de uma tabela/linha não bloqueia as demais, e o status final
 * reflete o resultado: sucesso posterior limpa o erro.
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
/** Família de quem está logado (null = uso individual, como sempre). */
let familiaAtual: MinhaFamilia | null = null
/** Quando os dados da nuvem foram aplicados pela última vez (indicador). */
let ultimaAtualizacao: number | null = null
/** Ids que já vimos na nuvem, por tabela: só esses podem sumir do aparelho
 *  quando somem da nuvem (linha nova local ainda não enviada fica). */
const idsConhecidos = new Map<TabelaNuvem, Set<number>>()
let canalTempoReal: ReturnType<NonNullable<typeof supabase>['channel']> | null = null
let atualizandoDaNuvem = false

/** De quem são os dados sincronizados (dono da família ou o próprio). */
function donoEfetivo(): string | null {
  return usuarioAtual ? donoDosDados(usuarioAtual, familiaAtual) : null
}

export function lerFamiliaAtual(): MinhaFamilia | null {
  return familiaAtual
}

export function lerUltimaAtualizacao(): number | null {
  return ultimaAtualizacao
}

/** Recarrega a família do banco (ex.: dono mudou seu acesso) e avisa a tela. */
export async function atualizarFamiliaAtual(): Promise<MinhaFamilia | null> {
  if (!usuarioAtual) return null
  try {
    familiaAtual = await buscarMinhaFamilia()
  } catch {
    // Mantém o que já sabíamos; o próximo login tenta de novo.
  }
  ouvintes.forEach((fn) => fn())
  return familiaAtual
}
/** Evita que o download da nuvem (escrita no Dexie) dispare upload de volta. */
let aplicandoRemoto = false
let hooksInstalados = false
/** Fila serial: garante ordem (ex.: categoria criada antes do lançamento que a usa). */
let fila: Promise<void> = Promise.resolve()
/** Tarefas enfileiradas ainda não concluídas. */
let pendentes = 0
/** Falhas por chave (`tabela:id`); sucesso da mesma chave limpa a falha. */
const falhas = new Map<string, string>()
/** Ajustes automáticos de referência órfã feitos nesta sessão (registro). */
const ajustesSync: string[] = []

export function lerAjustesSync(): string[] {
  return [...ajustesSync]
}

function registrarAjuste(mensagem: string) {
  ajustesSync.push(mensagem)
  if (ajustesSync.length > 50) ajustesSync.shift()
  console.info('[sync] ajuste automático:', mensagem)
  ouvintes.forEach((fn) => fn())
}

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
async function remapLinha(
  tabela: TabelaNuvem,
  idAntigo: number,
  opcoes: { enfileirarAfetadas?: boolean } = {},
): Promise<number> {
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
  if (opcoes.enfileirarAfetadas !== false) {
    for (const afetada of afetadas) {
      enfileirar(() => enviarLinha(afetada.tabela, afetada.id), `${afetada.tabela}:${afetada.id}`)
    }
  }
  return novo
}

/**
 * Executa o reparo de referências órfãs de uma linha (ver reparo.ts):
 * sobe o alvo antes, religa para equivalente, cria fallback visível,
 * anula opcional ou descarta só a regra órfã. Retorna 'descartada' se a
 * linha local foi removida (nada a subir, sem erro).
 */
async function executarReparo(
  tabela: TabelaNuvem,
  id: number,
  opcoes: { forcar?: boolean; profundidade?: number } = {},
): Promise<'ok' | 'descartada'> {
  const dono = donoEfetivo()
  if (!supabase || !dono) return 'ok'
  const linha = await tabelaLocal(tabela).get(id)
  if (!linha) return 'descartada'
  const ctx: ContextoReparo = {
    locais: {
      categorias: await tabelaLocal('categorias').toArray(),
      contas: await tabelaLocal('contas').toArray(),
      recorrentes: await tabelaLocal('recorrentes').toArray(),
    },
    idsNaNuvem: {
      categorias: idsConhecidos.get('categorias') ?? new Set(),
      contas: idsConhecidos.get('contas') ?? new Set(),
      recorrentes: idsConhecidos.get('recorrentes') ?? new Set(),
    },
    seedRegras: REGRAS_PADRAO,
    seedCategorias: CATEGORIAS_PADRAO,
    forcar: opcoes.forcar,
  }
  const acoes = planejarReparo(tabela, linha, ctx)
  if (acoes.length === 0) return 'ok'

  const aplicarLocal = async (mudancas: Record<string, unknown>) => {
    const atual = await tabelaLocal(tabela).get(id)
    if (!atual) return
    aplicandoRemoto = true
    try {
      await tabelaLocal(tabela).put({ ...atual, ...mudancas })
    } finally {
      aplicandoRemoto = false
    }
  }

  for (const acao of acoes as AcaoReparo[]) {
    if (acao.tipo === 'descartar-linha') {
      aplicandoRemoto = true
      try {
        await tabelaLocal(tabela).delete(id)
      } finally {
        aplicandoRemoto = false
      }
      registrarAjuste(acao.motivo)
      return 'descartada'
    }
    if (acao.tipo === 'subir-alvo') {
      // Já existe na nuvem (outro aparelho)? Não sobrescreve com a cópia local.
      const { data } = await supabase
        .from(acao.alvo)
        .select('id')
        .eq('user_id', dono)
        .eq('id', acao.id)
        .maybeSingle()
      if (data) {
        idsConhecidos.get(acao.alvo)?.add(acao.id)
      } else if ((opcoes.profundidade ?? 0) < 3) {
        await enviarLinha(acao.alvo, acao.id, (opcoes.profundidade ?? 0) + 1)
      }
      continue
    }
    if (acao.tipo === 'religar') {
      await aplicarLocal({ [acao.campo]: acao.para })
      registrarAjuste(acao.motivo)
      continue
    }
    if (acao.tipo === 'anular') {
      await aplicarLocal({ [acao.campo]: undefined })
      registrarAjuste(acao.motivo)
      continue
    }
    if (acao.tipo === 'filtrar-array') {
      await aplicarLocal({ [acao.campo]: acao.manter.length ? acao.manter : undefined })
      registrarAjuste(acao.motivo)
      continue
    }
    // criar-categoria / criar-conta: fallback visível, reaproveitando se já existe.
    const alvo: TabelaNuvem = acao.tipo === 'criar-categoria' ? 'categorias' : 'contas'
    const existentes = await tabelaLocal(alvo).toArray()
    const linhaAtual = await tabelaLocal(tabela).get(id)
    const idRecusado = linhaAtual?.[acao.campo]
    const jaExiste = existentes.find(
      (l) =>
        Number(l.id) !== Number(idRecusado) &&
        String(l.nome ?? '').trim().toLowerCase() === acao.nome.trim().toLowerCase() &&
        (acao.tipo !== 'criar-categoria' || l.tipo === acao.tipoCategoria),
    )
    let idFallback: number
    if (jaExiste) {
      idFallback = Number(jaExiste.id)
    } else {
      idFallback = novoIdSeguro(existentes.map((l) => Number(l.id)))
      const nova: Record<string, unknown> =
        acao.tipo === 'criar-categoria'
          ? {
              id: idFallback,
              nome: acao.nome,
              tipo: acao.tipoCategoria,
              grupo: acao.grupo ?? 'A classificar',
              cor: acao.cor ?? '#94a3b8',
              ordem: acao.ordem ?? 99,
            }
          : { id: idFallback, nome: acao.nome, tipo: 'carteira', saldoInicial: 0, cor: '#94a3b8' }
      aplicandoRemoto = true
      try {
        await tabelaLocal(alvo).put(nova)
      } finally {
        aplicandoRemoto = false
      }
      registrarAjuste(`${acao.motivo}; criado "${acao.nome}" para não perder o lançamento`)
    }
    await enviarLinha(alvo, idFallback, (opcoes.profundidade ?? 0) + 1)
    await aplicarLocal({ [acao.campo]: idFallback })
  }
  return 'ok'
}

async function enviarLinha(tabela: TabelaNuvem, id: number, profundidade = 0) {
  const dono = donoEfetivo()
  if (!supabase || !dono) return
  if (!podeEscrever(familiaAtual)) return // 'só vê': o banco barraria; nem tenta
  let idAtual = id
  let forcarReparo = false
  // Até 5 tentativas: colisão de id gera remap; referência órfã (23503)
  // dispara reparo forçado e retry — nenhum dos dois fica vermelho para sempre.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const reparo = await executarReparo(tabela, idAtual, { forcar: forcarReparo, profundidade })
    if (reparo === 'descartada') return
    const linha = await tabelaLocal(tabela).get(idAtual)
    if (!linha) return // foi excluída antes de enviar; o delete enfileirado cuida
    // Conta mesclada em outra nunca sobe de novo (a duplicada some).
    if (tabela === 'contas' && contaFoiMesclada(idAtual, dono)) return
    // Trava anti-ressurreição de titular: linha local com nome antigo
    // (renomeado/excluído em outro aparelho) sobe já com o nome novo.
    // Idem conta: lançamento apontando para a duplicada sobe para a
    // conta que ficou.
    const linhaParaSubir = resolverReferenciasConta(
      tabela,
      resolverTitularParaSubir(tabela, linha, dono),
      dono,
    )
    const { error } = await supabase
      .from(tabela)
      .upsert(paraRemoto(tabela, linhaParaSubir, dono), { onConflict: 'user_id,id' })
    if (!error) {
      idsConhecidos.get(tabela)?.add(idAtual)
      return
    }
    if (ehErroReferenciaOrfa(error) && !forcarReparo) {
      forcarReparo = true
      continue
    }
    if (!ehErroColisao(error) || familiaAtual) throw new Error(`${tabela}: ${error.message}`)
    idAtual = await remapLinha(tabela, idAtual)
  }
  throw new Error(`${tabela}: id local colidiu repetidamente com linhas de outro usuário`)
}

async function excluirLinha(tabela: TabelaNuvem, id: number) {
  const dono = donoEfetivo()
  if (!supabase || !dono) return
  if (!podeEscrever(familiaAtual)) return
  const { error } = await supabase.from(tabela).delete().eq('id', id).eq('user_id', dono)
  if (error) throw new Error(`${tabela}: ${error.message}`)
  idsConhecidos.get(tabela)?.delete(id)
}

function instalarHooks() {
  if (hooksInstalados) return
  hooksInstalados = true
  for (const tabela of ORDEM_TABELAS) {
    const local = tabelaLocal(tabela)
    local.hook('creating', function (_primKey, obj) {
      // Carimbo de criação local nas tabelas financeiras: é o que permite
      // à limpeza "começar do zero" preservar o que foi criado depois da
      // marca (ver limpeza.ts). Campo só local; o mapping não o envia.
      if (!aplicandoRemoto && (TABELAS_LIMPEZA as readonly string[]).includes(tabela)) {
        const registro = obj as { criadoEmLocal?: string }
        if (!registro.criadoEmLocal) registro.criadoEmLocal = new Date().toISOString()
      }
      if (aplicandoRemoto || !usuarioAtual) return
      // Em família, dois aparelhos podem criar ao mesmo tempo: id alto
      // baseado no relógio evita os dois pegarem o mesmo próximo id e um
      // sobrescrever o outro. Fora de família, nada muda.
      const registro = obj as { id?: number }
      if (familiaAtual && podeEscrever(familiaAtual) && registro.id == null) {
        registro.id = Date.now() * 1000 + Math.floor(Math.random() * 1000)
      }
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
  // Regra só funde se a categoria_id dela é a mesma de uma regra remota —
  // ou seja, categoria que existe para o dono na nuvem. Regra órfã que não
  // funde sobe pelo enviarLinha, que repara a referência antes (reparo.ts);
  // a fusão nunca recria regra apontando para categoria inexistente.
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
 * "Começar do zero": se o servidor tem marca de limpeza mais nova que a
 * já aplicada neste aparelho, apaga localmente os dados financeiros
 * antigos (só TABELAS_LIMPEZA — categorias, contas, regras de
 * categorização e ajustes nunca são tocados) antes de qualquer
 * mescla/upload, para linha antiga só-local não ressuscitar. Anexos de
 * lançamentos apagados saem junto (senão grudariam num lançamento novo
 * que reusasse o id). Sem a tabela no servidor (ambiente antigo), ignora.
 */
async function verificarEAplicarLimpeza(dono: string): Promise<void> {
  if (!supabase) return
  let marca: string | null = null
  try {
    const { data, error } = await supabase
      .from('conta_limpezas')
      .select('limpeza_em')
      .eq('user_id', dono)
      .maybeSingle()
    if (error) return
    marca = (data?.limpeza_em as string | undefined) ?? null
  } catch {
    return
  }
  if (!marca || !deveAplicarLimpeza(marca, lerLimpezaAplicada(dono))) return

  const tabelas = Object.fromEntries(TABELAS_LIMPEZA.map((t) => [t, tabelaLocal(t)]))
  aplicandoRemoto = true
  try {
    const removidas = await aplicarLimpezaLocal(tabelas, marca)
    const idsLancamentosRestantes = new Set(
      (await tabelaLocal('lancamentos').toArray()).map((l) => Number(l.id)),
    )
    const anexosOrfaos = (await db.anexos.toArray())
      .filter((a) => !idsLancamentosRestantes.has(Number(a.lancamentoId)))
      .map((a) => Number(a.id))
      .filter((id) => Number.isFinite(id))
    if (anexosOrfaos.length > 0) await db.anexos.bulkDelete(anexosOrfaos)
    for (const tabela of TABELAS_LIMPEZA) idsConhecidos.delete(tabela)
    const total = Object.values(removidas).reduce((soma, n) => soma + (n ?? 0), 0)
    registrarAjuste(
      `Começar do zero aplicado neste aparelho: ${total} registro(s) financeiro(s) antigo(s) removido(s); categorias, contas e regras de categorização mantidas`,
    )
  } finally {
    aplicandoRemoto = false
  }
  gravarLimpezaAplicada(dono, marca)
}

/**
 * Começar do zero a partir da tela (Configurações): apaga no servidor só
 * os dados financeiros do dono (lançamentos, recorrentes, orçamentos,
 * metas, patrimônio), registra a marca para os outros aparelhos limparem
 * o local ao sincronizar, e limpa este aparelho. Categorias, contas,
 * regras de categorização e ajustes NUNCA são apagados aqui — estrutura
 * só sai manualmente, uma a uma (regra do Vitor).
 */
export async function comecarDoZero(): Promise<void> {
  const dono = donoEfetivo()
  if (!supabase || !dono) throw new Error('Entre na sua conta para começar do zero.')
  if (!podeEscrever(familiaAtual)) {
    throw new Error('Seu acesso à família é só para ver; quem pode lançar é que consegue começar do zero.')
  }
  for (const tabela of ORDEM_EXCLUSAO_SERVIDOR) {
    const { error } = await supabase.from(tabela).delete().eq('user_id', dono)
    if (error) throw new Error(`${tabela}: ${error.message}`)
  }
  const marca = new Date().toISOString()
  const { error: erroMarca } = await supabase
    .from('conta_limpezas')
    .upsert({ user_id: dono, limpeza_em: marca, motivo: 'comecar-do-zero' }, { onConflict: 'user_id' })
  if (erroMarca) throw new Error(`conta_limpezas: ${erroMarca.message}`)
  await verificarEAplicarLimpeza(dono)
  ouvintes.forEach((fn) => fn())
}

/**
 * Titulares renomeados/excluídos (em qualquer aparelho): busca as
 * migrações de nome no servidor e aplica nas linhas locais antes de
 * mesclar/subir, para o nome antigo não ressuscitar pelo Dexie.
 * Sem a tabela no servidor, ignora (buscarMigracoesTitular é tolerante).
 */
async function verificarEAplicarMigracoesTitular(dono: string): Promise<void> {
  const migracoes = await buscarMigracoesTitular(dono)
  if (migracoes.length === 0) return
  aplicandoRemoto = true
  try {
    const resultado = await aplicarMigracoesNasLinhas(
      {
        contas: tabelaLocal('contas'),
        lancamentos: tabelaLocal('lancamentos'),
        recorrentes: tabelaLocal('recorrentes'),
      },
      migracoes,
    )
    const total = resultado.contas + resultado.lancamentos + resultado.recorrentes
    if (total > 0) {
      registrarAjuste(
        `Titular renomeado aplicado neste aparelho: ${total} registro(s) atualizado(s) para o nome novo`,
      )
    }
  } finally {
    aplicandoRemoto = false
  }
}

/**
 * Contas mescladas (em qualquer aparelho): busca as marcas no
 * servidor e aplica localmente antes de mesclar/subir — referências
 * passam para a conta que ficou e a duplicada local some, sem somar
 * saldo de novo (o somado desce da nuvem).
 */
async function verificarEAplicarMesclasContas(dono: string): Promise<void> {
  const mesclas = await buscarMesclasContas(dono)
  if (mesclas.length === 0) return
  aplicandoRemoto = true
  try {
    const resultado = await aplicarMesclasNasLinhas(
      {
        contas: tabelaLocal('contas'),
        lancamentos: tabelaLocal('lancamentos'),
        recorrentes: tabelaLocal('recorrentes'),
        metas: tabelaLocal('metas'),
      },
      mesclas,
    )
    const total = resultado.lancamentos + resultado.recorrentes + resultado.metas
    if (total > 0 || resultado.contaRemovida) {
      registrarAjuste(
        `Conta duplicada mesclada aplicada neste aparelho: ${total} registro(s) movido(s) para a conta que ficou`,
      )
    }
  } finally {
    aplicandoRemoto = false
  }
}

/**
 * Linha baixada da nuvem já com o titular resolvido pela migração
 * (cobre grafia antiga que ainda esteja no servidor).
 */
function paraLocalComTitularResolvido(
  tabela: TabelaNuvem,
  remota: Record<string, unknown>,
  dono: string,
): Record<string, unknown> {
  return resolverReferenciasConta(tabela, resolverTitularParaSubir(tabela, paraLocal(tabela, remota), dono), dono)
}

/**
 * Baixa os dados (seus ou da família) e mescla com o local:
 * - linha que existe nos dois (mesmo id): a da nuvem vence;
 * - linha só na nuvem: entra no Dexie;
 * - linha só local: sobe para a nuvem (seed de categorias/contas/regras
 *   que já existe na nuvem é fundido, não duplicado).
 * Convidado que já tinha dados próprios neste aparelho: linha local com
 * id igual ao de uma linha da família, mas conteúdo diferente, ganha id
 * novo e sobe como linha nova — nada é apagado em silêncio.
 * Quem é 'só vê' só baixa. Erro numa tabela não bloqueia as demais.
 * Retorna quantas linhas vieram da nuvem.
 */
export async function sincronizarInicial(userId: string): Promise<number> {
  if (!supabase) return 0
  instalarHooks()
  usuarioAtual = userId
  falhas.clear()
  definirEstado('sincronizando')
  let familiaConfirmada = true
  try {
    familiaAtual = await buscarMinhaFamilia()
  } catch {
    familiaAtual = null // servidor sem a família ainda: uso individual
    familiaConfirmada = false
  }
  const dono = donoDosDados(userId, familiaAtual)
  // Saiu/foi removido da família (ou trocou de login/família): a cópia
  // local era do espaço de outra pessoa. Sem limpar, ela continuava
  // visível e ainda subia como dado próprio no próximo sync.
  let donoAnterior: string | null = null
  try {
    donoAnterior = localStorage.getItem('financas:dono-dos-dados')
  } catch {
    // sem localStorage, segue o comportamento de sempre
  }
  if (deveLimparCopiaLocal({ donoAnterior, usuarioId: userId, donoNovo: dono, familiaConfirmada })) {
    aplicandoRemoto = true
    try {
      for (const tabela of ORDEM_TABELAS) await tabelaLocal(tabela).clear()
      await db.anexos.clear()
    } finally {
      aplicandoRemoto = false
    }
    idsConhecidos.clear()
  }
  // Marca de limpeza antes de mesclar/subir: dado financeiro antigo
  // só-local não pode ressuscitar depois de um "começar do zero".
  await verificarEAplicarLimpeza(dono)
  await verificarEAplicarMigracoesTitular(dono)
  await verificarEAplicarMesclasContas(dono)
  const souConvidado = dono !== userId
  let baixadas = 0

  const { falhas: falhasTabelas } = await processarIsolado(ORDEM_TABELAS, async (tabela) => {
    const remotas = await baixarPaginado<Record<string, unknown>>((de, ate) =>
      supabase!.from(tabela).select('*').eq('user_id', dono).order('id').range(de, ate),
    ).catch((e: Error) => { throw new Error(`${tabela}: ${e.message}`) })
    baixadas += remotas.length
    const idsRemotos = new Set(remotas.map((r) => Number(r.id)))
    idsConhecidos.set(tabela, new Set(idsRemotos))

    if (souConvidado && tabela !== 'categorias' && tabela !== 'contas') {
      const remotaPorId = new Map(remotas.map((r) => [Number(r.id), r]))
      for (const local of await tabelaLocal(tabela).toArray()) {
        const remota = remotaPorId.get(Number(local.id))
        if (remota && linhasDivergem(paraRemoto(tabela, local, dono), remota)) {
          await remapLinha(tabela, Number(local.id), { enfileirarAfetadas: false })
        }
      }
    }

    const locais = await tabelaLocal(tabela).toArray()
    let soLocais = locais.filter((l) => !idsRemotos.has(Number(l.id)))

    aplicandoRemoto = true
    try {
      if (remotas.length > 0) {
        await tabelaLocal(tabela).bulkPut(remotas.map((r) => paraLocalComTitularResolvido(tabela, r, dono)))
      }
    } finally {
      aplicandoRemoto = false
    }

    if (tabela === 'categorias' || tabela === 'contas' || tabela === 'regras_categorizacao') {
      soLocais = await fundirSeed(tabela, soLocais, remotas)
    }
    if (podeEscrever(familiaAtual)) {
      for (const linha of soLocais) {
        const id = Number(linha.id)
        enfileirar(() => enviarLinha(tabela, id), `${tabela}:${id}`)
      }
    }
  })
  for (const falha of falhasTabelas) falhas.set(`tabela:${falha.item}`, falha.erro)

  // Espera a fila drenar, incluindo reenvios enfileirados por remaps.
  while (pendentes > 0) await fila
  try {
    localStorage.setItem('financas:dono-dos-dados', dono)
  } catch {
    // marcador é proteção extra; sem ele, o sync continua igual
  }
  ultimaAtualizacao = Date.now()
  atualizarEstado()
  assinarTempoReal(dono)
  instalarAtualizacaoAutomatica()
  return baixadas
}

/**
 * Recarrega da nuvem sem subir nada (reserva do tempo real: ao focar a
 * aba e a cada minuto). Linha que sumiu da nuvem some do aparelho só se
 * já era conhecida da nuvem; linha nova local ainda não enviada fica.
 */
export async function atualizarDaNuvem(): Promise<void> {
  const dono = donoEfetivo()
  if (!supabase || !dono || atualizandoDaNuvem || pendentes > 0) return
  atualizandoDaNuvem = true
  try {
    await verificarEAplicarLimpeza(dono)
    await verificarEAplicarMigracoesTitular(dono)
    await verificarEAplicarMesclasContas(dono)
    await processarIsolado(ORDEM_TABELAS, async (tabela) => {
      const remotas = await baixarPaginado<Record<string, unknown>>((de, ate) =>
        supabase!.from(tabela).select('*').eq('user_id', dono).order('id').range(de, ate),
      ).catch((e: Error) => { throw new Error(`${tabela}: ${e.message}`) })
      const idsRemotos = new Set(remotas.map((r) => Number(r.id)))
      const conhecidos = idsConhecidos.get(tabela) ?? new Set<number>()
      const sumiram = [...conhecidos].filter((id) => !idsRemotos.has(id))
      aplicandoRemoto = true
      try {
        if (remotas.length > 0) {
          await tabelaLocal(tabela).bulkPut(remotas.map((r) => paraLocalComTitularResolvido(tabela, r, dono)))
        }
        if (sumiram.length > 0) await tabelaLocal(tabela).bulkDelete(sumiram)
      } finally {
        aplicandoRemoto = false
      }
      idsConhecidos.set(tabela, idsRemotos)
    })
    ultimaAtualizacao = Date.now()
    ouvintes.forEach((fn) => fn())
  } finally {
    atualizandoDaNuvem = false
  }
}

/** Tempo real: outra pessoa lançou, aparece aqui em segundos. */
function assinarTempoReal(dono: string) {
  if (!supabase) return
  if (canalTempoReal) void supabase.removeChannel(canalTempoReal)
  let canal = supabase.channel(`dados-${dono}`)
  for (const tabela of ORDEM_TABELAS) {
    canal = canal.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tabela, filter: `user_id=eq.${dono}` },
      (evento) => {
        void aplicarEventoTempoReal(tabela, evento)
      },
    )
  }
  canalTempoReal = canal.subscribe()
}

async function aplicarEventoTempoReal(
  tabela: TabelaNuvem,
  evento: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> },
) {
  aplicandoRemoto = true
  try {
    if (evento.eventType === 'DELETE') {
      const id = Number(evento.old?.id)
      if (Number.isFinite(id)) {
        await tabelaLocal(tabela).delete(id)
        idsConhecidos.get(tabela)?.delete(id)
      }
    } else if (evento.new && evento.new.id != null) {
      await tabelaLocal(tabela).put(resolverReferenciasConta(tabela, resolverTitularParaSubir(tabela, paraLocal(tabela, evento.new), donoEfetivo() ?? ''), donoEfetivo() ?? ''))
      idsConhecidos.get(tabela)?.add(Number(evento.new.id))
    }
  } finally {
    aplicandoRemoto = false
  }
  ultimaAtualizacao = Date.now()
  ouvintes.forEach((fn) => fn())
}

let atualizacaoAutomaticaInstalada = false
function instalarAtualizacaoAutomatica() {
  if (atualizacaoAutomaticaInstalada || typeof window === 'undefined') return
  atualizacaoAutomaticaInstalada = true
  const aoFocar = () => {
    if (document.visibilityState === 'visible') void atualizarDaNuvem()
  }
  window.addEventListener('focus', aoFocar)
  document.addEventListener('visibilitychange', aoFocar)
  window.setInterval(aoFocar, 60_000)
}

/** Recomeça a sincronização (entrou/saiu da família, acesso mudou). */
export async function reiniciarSync(userId: string): Promise<number> {
  pararSync()
  return sincronizarInicial(userId)
}

/** Para de sincronizar (logout). Os dados locais permanecem no aparelho. */
export function pararSync() {
  usuarioAtual = null
  familiaAtual = null
  ultimaAtualizacao = null
  idsConhecidos.clear()
  if (supabase && canalTempoReal) void supabase.removeChannel(canalTempoReal)
  canalTempoReal = null
  falhas.clear()
  definirEstado('local')
}

export function syncAtivo(): boolean {
  return usuarioAtual != null
}
