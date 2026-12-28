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
  coalescerOperacao,
  novaOperacaoOutbox,
  processarOutbox,
  type LojaOutbox,
  type OperacaoOutboxTipo,
} from './outbox'
import { ehErroDeRede, estaOnline, exigirOnlineParaAcaoSensivel } from './offline'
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
 * offline/sem login). Ao logar, primeiro sobe a outbox durável (edições
 * feitas offline), depois baixamos tudo da nuvem e mesclamos (nuvem vence
 * em id igual sem pendência local; linhas só locais sobem). Hooks do Dexie
 * gravam cada criar/editar/excluir na outbox (tabela syncOutbox), que
 * sobrevive fechar o app e drena com retry/backoff ao reconectar.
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

export type EstadoSync = 'local' | 'sincronizando' | 'sincronizado' | 'erro' | 'offline'

let estado: EstadoSync = 'local'
let ultimoErro: string | null = null
const ouvintes = new Set<() => void>()

export function assinarEstadoSync(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => ouvintes.delete(fn)
}
export interface EstadoSyncCompleto {
  estado: EstadoSync
  ultimoErro: string | null
  /** Alterações locais aguardando subir (outbox durável). */
  pendencias: number
  ultimaAtualizacao: number | null
  online: boolean
}

export function lerEstadoSync(): EstadoSyncCompleto {
  return {
    estado,
    ultimoErro,
    pendencias: pendenciasOutbox,
    ultimaAtualizacao,
    online: estaOnline(),
  }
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

export function lerDonoAtual(): string | null {
  return donoEfetivo()
}

export function lerUsuarioSync(): string | null {
  return usuarioAtual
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
/** Só tenta rede com sessão real online; no acesso offline, só enfileira. */
let syncOnlinePermitido = false
/** Alterações aguardando na outbox durável (contagem para a tela). */
let pendenciasOutbox = 0
/** Processamento da outbox em andamento (serial, sem duplicar envio). */
let drenandoOutbox: Promise<boolean> | null = null
let timerRetry: ReturnType<typeof setTimeout> | null = null
let ouvintesRedeInstalados = false
/** Falhas por tabela no download; sucesso posterior limpa. */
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

/** Recalcula o estado: offline/pendente nunca vira erro vermelho eterno. */
function atualizarEstado() {
  if (!usuarioAtual) return
  if (!estaOnline() || !syncOnlinePermitido) {
    definirEstado('offline')
  } else if (drenandoOutbox || pendenciasOutbox > 0) {
    definirEstado('sincronizando')
  } else if (falhas.size > 0) {
    definirEstado('erro', [...falhas.values()][0])
  } else {
    definirEstado('sincronizado')
  }
}

async function atualizarContagemOutbox(): Promise<number> {
  const dono = donoEfetivo()
  try {
    pendenciasOutbox = dono
      ? await db.syncOutbox.where('donoId').equals(dono).count()
      : await db.syncOutbox.count()
  } catch {
    pendenciasOutbox = 0
  }
  return pendenciasOutbox
}

export async function contarPendenciasOutbox(donoId?: string | null): Promise<number> {
  try {
    return donoId
      ? await db.syncOutbox.where('donoId').equals(donoId).count()
      : await db.syncOutbox.count()
  } catch {
    return 0
  }
}

const lojaOutboxDexie: LojaOutbox = {
  listar: (donoId) => db.syncOutbox.where('donoId').equals(donoId).toArray(),
  remover: async (id) => { await db.syncOutbox.delete(id) },
  atualizar: async (id, mudancas) => { await db.syncOutbox.update(id, mudancas) },
}

/**
 * Grava (ou coalesce) a operação na outbox durável. É o único caminho
 * de escrita local -> nuvem: hooks, linhas só locais do download e
 * reenvios de referência passam por aqui.
 */
async function enfileirarOutbox(
  tabela: TabelaNuvem,
  registroId: number,
  operacao: OperacaoOutboxTipo,
): Promise<void> {
  const dono = donoEfetivo()
  if (!usuarioAtual || !dono) return
  if (!podeEscrever(familiaAtual)) return // 'só vê' não escreve, nem offline
  const nova = novaOperacaoOutbox({
    donoId: dono,
    usuarioId: usuarioAtual,
    tabela,
    registroId,
    operacao,
  })
  await db.transaction('rw', db.syncOutbox, async () => {
    const existente = await db.syncOutbox.where('chave').equals(nova.chave).first()
    if (existente?.id != null) {
      await db.syncOutbox.put({ ...coalescerOperacao(existente, nova), id: existente.id })
    } else {
      await db.syncOutbox.add(nova)
    }
  })
  await atualizarContagemOutbox()
  atualizarEstado()
  agendarDrenagem(0)
}

function agendarDrenagem(atrasoMs: number) {
  if (typeof window === 'undefined') return
  if (timerRetry) clearTimeout(timerRetry)
  timerRetry = setTimeout(() => { void drenarOutbox() }, Math.max(0, atrasoMs))
}

/**
 * Sobe a outbox do dono atual. Retorna true se drenou tudo. Sem rede ou
 * sem sessão real (acesso offline), não tenta: a fila fica gravada.
 */
export async function drenarOutbox(opcoes: { forcar?: boolean } = {}): Promise<boolean> {
  const dono = donoEfetivo()
  if (!supabase || !dono || !usuarioAtual) return false
  if (!syncOnlinePermitido || !estaOnline()) {
    await atualizarContagemOutbox()
    atualizarEstado()
    return pendenciasOutbox === 0
  }
  if (drenandoOutbox) return drenandoOutbox
  drenandoOutbox = (async () => {
    atualizarEstado()
    try {
      const resultado = await processarOutbox(lojaOutboxDexie, dono, async (operacao) => {
        if (operacao.operacao === 'delete') {
          await excluirLinha(operacao.tabela, operacao.registroId)
        } else {
          await enviarLinha(operacao.tabela, operacao.registroId)
        }
      }, { forcar: opcoes.forcar })
      await atualizarContagemOutbox()
      if (resultado.restantes > 0 && resultado.proximaTentativaEm) {
        agendarDrenagem(resultado.proximaTentativaEm - Date.now())
      }
      if (resultado.erro && !ehErroDeRede(new Error(resultado.erro))) {
        falhas.set('outbox', resultado.erro)
      } else {
        falhas.delete('outbox')
      }
      return resultado.restantes === 0
    } finally {
      drenandoOutbox = null
      atualizarEstado()
    }
  })()
  return drenandoOutbox
}

/** Ids com alteração local pendente, por tabela: download não sobrescreve. */
async function pendentesPorTabela(dono: string): Promise<Map<TabelaNuvem, Set<number>>> {
  const mapa = new Map<TabelaNuvem, Set<number>>()
  try {
    for (const op of await db.syncOutbox.where('donoId').equals(dono).toArray()) {
      if (!mapa.has(op.tabela)) mapa.set(op.tabela, new Set())
      mapa.get(op.tabela)!.add(op.registroId)
    }
  } catch { /* sem outbox legível, segue o download normal */ }
  return mapa
}

/** Reconectar/focar/retomar tenta drenar; sair da rede mostra offline. */
function instalarOuvintesRede() {
  if (ouvintesRedeInstalados || typeof window === 'undefined') return
  ouvintesRedeInstalados = true
  window.addEventListener('online', () => {
    atualizarEstado()
    agendarDrenagem(0)
  })
  window.addEventListener('offline', () => atualizarEstado())
  window.addEventListener('focus', () => agendarDrenagem(0))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') agendarDrenagem(0)
  })
}

function chaveUltimaSync(dono: string): string {
  return `financas:ultima-sync:${dono}`
}

function gravarUltimaAtualizacao(dono: string, quando: number) {
  ultimaAtualizacao = quando
  try { localStorage.setItem(chaveUltimaSync(dono), String(quando)) } catch { /* indicador é extra */ }
}

function lerUltimaAtualizacaoGravada(dono: string): number | null {
  try {
    const bruto = Number(localStorage.getItem(chaveUltimaSync(dono)))
    return Number.isFinite(bruto) && bruto > 0 ? bruto : null
  } catch {
    return null
  }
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
  // A operação pendente acompanha o id novo (senão subiria o id velho).
  const dono = donoEfetivo()
  if (dono) {
    try {
      const ops = await db.syncOutbox.where('donoId').equals(dono).toArray()
      for (const op of ops) {
        if (op.tabela === tabela && op.registroId === idAntigo && op.id != null) {
          await db.syncOutbox.delete(op.id)
          await enfileirarOutbox(tabela, novo, op.operacao)
        }
      }
    } catch { /* outbox ilegível: o envio atual continua */ }
  }
  if (opcoes.enfileirarAfetadas !== false) {
    for (const afetada of afetadas) {
      await enfileirarOutbox(afetada.tabela, afetada.id, 'upsert')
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
        if (idNum != null) void enfileirarOutbox(tabela, idNum, 'upsert')
      }
    })
    local.hook('updating', function (_mods, primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => { void enfileirarOutbox(tabela, id, 'upsert') }
    })
    local.hook('deleting', function (primKey) {
      if (aplicandoRemoto || !usuarioAtual) return
      const id = primKey as number
      this.onsuccess = () => { void enfileirarOutbox(tabela, id, 'delete') }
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
  exigirOnlineParaAcaoSensivel('começar do zero')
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
 * Sincronização completa ao entrar/reconectar:
 * 1. sobe a outbox durável (edições/exclusões feitas offline) — se não
 *    drenar, NÃO baixa por cima: a edição local fica intacta e o erro
 *    aparece, com retry agendado;
 * 2. baixa e mescla (nuvem vence em id igual sem pendência local;
 *    linha com pendência nunca é sobrescrita nem apagada pelo download);
 * 3. linha só local sobe pela outbox (seed que já existe na nuvem é
 *    fundido, não duplicado).
 * Convidado que já tinha dados próprios: linha local com id igual ao de
 * uma linha da família, mas conteúdo diferente, ganha id novo e sobe
 * como linha nova. Quem é 'só vê' só baixa e não enfileira escrita.
 * Retorna quantas linhas vieram da nuvem.
 */
export async function sincronizarInicial(userId: string): Promise<number> {
  if (!supabase) return 0
  if (!estaOnline()) throw new Error('Sem internet: usando os dados guardados neste aparelho.')
  instalarHooks()
  instalarOuvintesRede()
  usuarioAtual = userId
  syncOnlinePermitido = false // durante o sync completo, hooks só enfileiram
  falhas.clear()
  definirEstado('sincronizando')
  let familiaConfirmada = true
  try {
    familiaAtual = await buscarMinhaFamilia()
  } catch (e) {
    if (ehErroDeRede(e)) throw e
    familiaAtual = null // servidor sem a família ainda: uso individual
    familiaConfirmada = false
  }
  const dono = donoDosDados(userId, familiaAtual)
  ultimaAtualizacao = lerUltimaAtualizacaoGravada(dono)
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
      await db.cacheNuvem.clear()
      // Pendência do espaço antigo não sobe para o espaço novo.
      if (donoAnterior) await db.syncOutbox.where('donoId').equals(donoAnterior).delete()
    } finally {
      aplicandoRemoto = false
    }
    idsConhecidos.clear()
  }
  // Operação de outro dono (troca de usuário/família) nunca sobe aqui.
  try {
    const outras = (await db.syncOutbox.toArray()).filter((op) => op.donoId !== dono)
    if (outras.length > 0 && donoAnterior !== dono) {
      await db.syncOutbox.bulkDelete(outras.map((op) => op.id!).filter(Boolean))
    }
  } catch { /* segue */ }

  // 1) Outbox primeiro: edição offline sobe antes de qualquer download.
  syncOnlinePermitido = true
  const drenou = await drenarOutbox({ forcar: true })
  if (!drenou) {
    syncOnlinePermitido = true
    atualizarEstado()
    throw new Error(
      falhas.get('outbox') ??
        'Há alterações aguardando para subir; o download espera para não sobrescrever o que você editou offline.',
    )
  }
  syncOnlinePermitido = false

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
    const pendentes = (await pendentesPorTabela(dono)).get(tabela) ?? new Set<number>()

    if (souConvidado && tabela !== 'categorias' && tabela !== 'contas') {
      const remotaPorId = new Map(remotas.map((r) => [Number(r.id), r]))
      for (const local of await tabelaLocal(tabela).toArray()) {
        if (pendentes.has(Number(local.id))) continue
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
      const paraAplicar = remotas.filter((r) => !pendentes.has(Number(r.id)))
      if (paraAplicar.length > 0) {
        await tabelaLocal(tabela).bulkPut(paraAplicar.map((r) => paraLocalComTitularResolvido(tabela, r, dono)))
      }
    } finally {
      aplicandoRemoto = false
    }

    if (tabela === 'categorias' || tabela === 'contas' || tabela === 'regras_categorizacao') {
      soLocais = await fundirSeed(tabela, soLocais, remotas)
    }
    if (podeEscrever(familiaAtual)) {
      for (const linha of soLocais) {
        await enfileirarOutbox(tabela, Number(linha.id), 'upsert')
      }
    }
  })
  for (const falha of falhasTabelas) falhas.set(`tabela:${falha.item}`, falha.erro)

  // Sobe o que era só local (e reenvios de remap), ainda pela outbox.
  syncOnlinePermitido = true
  const drenouFinal = await drenarOutbox({ forcar: true })
  try {
    localStorage.setItem('financas:dono-dos-dados', dono)
  } catch {
    // marcador é proteção extra; sem ele, o sync continua igual
  }
  if (falhasTabelas.length === 0 && drenouFinal) {
    gravarUltimaAtualizacao(dono, Date.now())
  }
  atualizarEstado()
  assinarTempoReal(dono)
  instalarAtualizacaoAutomatica()
  if (falhasTabelas.length > 0) {
    throw new Error(falhasTabelas[0].erro)
  }
  if (!drenouFinal) {
    throw new Error(falhas.get('outbox') ?? 'Há alterações aguardando para subir.')
  }
  return baixadas
}

/**
 * Acesso offline: abre a cópia local já sincronizada, sem rede e sem
 * sessão real. Hooks continuam gravando na outbox (quem pode escrever);
 * nada tenta a rede até o AuthContext retomar a sessão online.
 */
export async function ativarModoOffline(opcoes: {
  usuarioId: string
  donoId: string
  familia: MinhaFamilia | null
  ultimaSincronizacaoEm: number | null
}): Promise<void> {
  instalarHooks()
  instalarOuvintesRede()
  usuarioAtual = opcoes.usuarioId
  familiaAtual = opcoes.familia
  syncOnlinePermitido = false
  ultimaAtualizacao = opcoes.ultimaSincronizacaoEm ?? lerUltimaAtualizacaoGravada(opcoes.donoId)
  if (canalTempoReal && supabase) void supabase.removeChannel(canalTempoReal)
  canalTempoReal = null
  await atualizarContagemOutbox()
  definirEstado('offline')
}

/**
 * Recarrega da nuvem (reserva do tempo real: ao focar e a cada minuto).
 * Antes drena a outbox; com pendência restante, não baixa por cima.
 * Linha que sumiu da nuvem some do aparelho só se já era conhecida e
 * não tem edição local pendente.
 */
export async function atualizarDaNuvem(): Promise<void> {
  const dono = donoEfetivo()
  if (!supabase || !dono || atualizandoDaNuvem || !syncOnlinePermitido || !estaOnline()) return
  if ((await contarPendenciasOutbox(dono)) > 0) {
    const drenou = await drenarOutbox()
    if (!drenou) return
  }
  atualizandoDaNuvem = true
  try {
    await verificarEAplicarLimpeza(dono)
    await verificarEAplicarMigracoesTitular(dono)
    await verificarEAplicarMesclasContas(dono)
    const pendentes = await pendentesPorTabela(dono)
    const { falhas: falhasTabelas } = await processarIsolado(ORDEM_TABELAS, async (tabela) => {
      const remotas = await baixarPaginado<Record<string, unknown>>((de, ate) =>
        supabase!.from(tabela).select('*').eq('user_id', dono).order('id').range(de, ate),
      ).catch((e: Error) => { throw new Error(`${tabela}: ${e.message}`) })
      const idsRemotos = new Set(remotas.map((r) => Number(r.id)))
      const conhecidos = idsConhecidos.get(tabela) ?? new Set<number>()
      const pendentesTabela = pendentes.get(tabela) ?? new Set<number>()
      const sumiram = [...conhecidos].filter((id) => !idsRemotos.has(id) && !pendentesTabela.has(id))
      aplicandoRemoto = true
      try {
        const paraAplicar = remotas.filter((r) => !pendentesTabela.has(Number(r.id)))
        if (paraAplicar.length > 0) {
          await tabelaLocal(tabela).bulkPut(paraAplicar.map((r) => paraLocalComTitularResolvido(tabela, r, dono)))
        }
        if (sumiram.length > 0) await tabelaLocal(tabela).bulkDelete(sumiram)
      } finally {
        aplicandoRemoto = false
      }
      idsConhecidos.set(tabela, idsRemotos)
    })
    for (const falha of falhasTabelas) falhas.set(`tabela:${falha.item}`, falha.erro)
    if (falhasTabelas.length === 0) {
      for (const chave of [...falhas.keys()]) if (chave.startsWith('tabela:')) falhas.delete(chave)
      gravarUltimaAtualizacao(dono, Date.now())
    }
    atualizarEstado()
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
  const dono = donoEfetivo()
  const idEvento = Number(evento.eventType === 'DELETE' ? evento.old?.id : evento.new?.id)
  if (dono && Number.isFinite(idEvento)) {
    const pendentes = (await pendentesPorTabela(dono)).get(tabela)
    if (pendentes?.has(idEvento)) return // edição local pendente vence até subir
  }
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
  if (dono) gravarUltimaAtualizacao(dono, Date.now())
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

/** Para de sincronizar (logout/troca). Quem chama apaga os dados locais. */
export function pararSync() {
  usuarioAtual = null
  familiaAtual = null
  syncOnlinePermitido = false
  ultimaAtualizacao = null
  pendenciasOutbox = 0
  if (timerRetry) clearTimeout(timerRetry)
  timerRetry = null
  idsConhecidos.clear()
  if (supabase && canalTempoReal) void supabase.removeChannel(canalTempoReal)
  canalTempoReal = null
  falhas.clear()
  definirEstado('local')
}

export function syncAtivo(): boolean {
  return usuarioAtual != null
}
