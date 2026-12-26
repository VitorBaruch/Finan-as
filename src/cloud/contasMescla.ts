import { db } from '../db/db'
import { supabase } from './supabaseClient'
import { buscarMinhaFamilia, donoDosDados, podeEscrever, type MinhaFamilia } from './familia'

/**
 * Mesclar contas duplicadas (2026-12-26) — ex.: "Nubank" manual e
 * "MeuPluggy (Pluggy)" criada pela conexão são a mesma conta real.
 *
 * Mesclar: lançamentos, recorrentes e metas da conta duplicada passam
 * para a conta que fica, o saldo inicial soma (saldo total não muda),
 * a conexão do Pluggy aponta para a conta que fica e a duplicada some.
 * Nenhum lançamento é apagado.
 *
 * Anti-ressurreição (mesmo desenho de titulares/limpeza): a mescla
 * grava primeiro a marca em `conta_mesclas`; todo aparelho, ao
 * sincronizar, move as referências locais e apaga a duplicada local
 * antes de mesclar/subir, e linha que sobe apontando para a conta
 * mesclada é reescrita para o destino. A conta duplicada em si nunca
 * sobe de novo.
 */

export interface MesclaConta {
  deId: number
  paraId: number
}

const PREFIXO_CHAVE = 'financas-familia:conta-mesclas:'
const mesclasConhecidas = new Map<string, MesclaConta[]>()

function lerGuardadas(dono: string): MesclaConta[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const bruto = JSON.parse(localStorage.getItem(`${PREFIXO_CHAVE}${dono}`) ?? '[]') as MesclaConta[]
    return Array.isArray(bruto)
      ? bruto.filter((m) => m && Number.isFinite(m.deId) && Number.isFinite(m.paraId))
      : []
  } catch {
    return []
  }
}

function guardar(dono: string, mesclas: MesclaConta[]) {
  mesclasConhecidas.set(dono, mesclas)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${PREFIXO_CHAVE}${dono}`, JSON.stringify(mesclas))
    }
  } catch {
    // Memória da sessão + servidor bastam.
  }
}

export function mesclarListasMesclas(atuais: MesclaConta[], novas: MesclaConta[]): MesclaConta[] {
  const porDe = new Map<number, MesclaConta>()
  for (const mescla of [...atuais, ...novas]) {
    if (mescla.deId === mescla.paraId) continue
    porDe.set(mescla.deId, mescla)
  }
  return [...porDe.values()]
}

export function mesclasDoDono(dono: string): MesclaConta[] {
  const conhecidas = mesclasConhecidas.get(dono)
  if (conhecidas) return conhecidas
  const guardadas = lerGuardadas(dono)
  mesclasConhecidas.set(dono, guardadas)
  return guardadas
}

/** Busca as mesclas do dono no servidor; tolerante a tabela ausente/rede. */
export async function buscarMesclasContas(dono: string): Promise<MesclaConta[]> {
  if (!supabase) return mesclasDoDono(dono)
  try {
    const { data, error } = await supabase
      .from('conta_mesclas')
      .select('de_id,para_id')
      .eq('user_id', dono)
    if (error) return mesclasDoDono(dono)
    const doServidor = ((data ?? []) as { de_id: number | string; para_id: number | string }[]).map(
      (linha) => ({ deId: Number(linha.de_id), paraId: Number(linha.para_id) }),
    )
    const mescladas = mesclarListasMesclas(mesclasDoDono(dono), doServidor)
    guardar(dono, mescladas)
    return mescladas
  } catch {
    return mesclasDoDono(dono)
  }
}

/** Resolve o id final de uma conta pela cadeia de mesclas (sem travar em ciclo). */
export function resolverContaMesclada(contaId: number, mesclas: MesclaConta[]): number {
  const porDe = new Map(mesclas.map((m) => [m.deId, m.paraId]))
  let atual = contaId
  const visitados = new Set<number>()
  while (porDe.has(atual) && !visitados.has(atual)) {
    visitados.add(atual)
    atual = porDe.get(atual)!
  }
  return atual
}

/** Esta conta foi mesclada em outra? (não pode subir de novo) */
export function contaFoiMesclada(contaId: number, dono: string): boolean {
  return mesclasDoDono(dono).some((m) => m.deId === contaId)
}

/**
 * Reescreve referências de conta numa linha prestes a subir/descer:
 * lançamento (contaId/contaDestinoId), recorrente e meta (contaId).
 */
export function resolverReferenciasConta(
  tabela: string,
  linha: Record<string, unknown>,
  dono: string,
): Record<string, unknown> {
  if (tabela !== 'lancamentos' && tabela !== 'recorrentes' && tabela !== 'metas') return linha
  const mesclas = mesclasDoDono(dono)
  if (mesclas.length === 0) return linha
  let resultado = linha
  for (const campo of ['contaId', 'contaDestinoId'] as const) {
    const valor = resultado[campo]
    if (valor == null) continue
    const resolvido = resolverContaMesclada(Number(valor), mesclas)
    if (resolvido !== Number(valor)) resultado = { ...resultado, [campo]: resolvido }
  }
  return resultado
}

interface TabelaLocalMescla {
  toArray(): Promise<Record<string, unknown>[]>
  bulkPut(linhas: Record<string, unknown>[]): Promise<unknown>
  delete(id: number): Promise<unknown>
  get(id: number): Promise<Record<string, unknown> | undefined>
  put(linha: Record<string, unknown>): Promise<unknown>
}

export interface TabelasLocaisMescla {
  contas: TabelaLocalMescla
  lancamentos: TabelaLocalMescla
  recorrentes: TabelaLocalMescla
  metas: TabelaLocalMescla
}

export interface ResultadoMesclaLocal {
  lancamentos: number
  recorrentes: number
  metas: number
  contaRemovida: boolean
}

/**
 * Aplica as mesclas nas linhas locais: move referências e apaga a
 * conta duplicada. NÃO soma saldo inicial aqui — quem soma é a
 * operação de mesclar (uma vez, no servidor e no aparelho dela);
 * nos outros aparelhos o saldo somado desce da nuvem, somar de novo
 * duplicaria.
 */
export async function aplicarMesclasNasLinhas(
  tabelas: TabelasLocaisMescla,
  mesclas: MesclaConta[],
): Promise<ResultadoMesclaLocal> {
  const resultado: ResultadoMesclaLocal = {
    lancamentos: 0,
    recorrentes: 0,
    metas: 0,
    contaRemovida: false,
  }
  if (mesclas.length === 0) return resultado

  for (const nome of ['lancamentos', 'recorrentes', 'metas'] as const) {
    const alteradas: Record<string, unknown>[] = []
    for (const linha of await tabelas[nome].toArray()) {
      let atual = linha
      for (const campo of ['contaId', 'contaDestinoId'] as const) {
        const valor = atual[campo]
        if (valor == null) continue
        const resolvido = resolverContaMesclada(Number(valor), mesclas)
        if (resolvido !== Number(valor)) atual = { ...atual, [campo]: resolvido }
      }
      if (atual !== linha) alteradas.push(atual)
    }
    if (alteradas.length > 0) await tabelas[nome].bulkPut(alteradas)
    resultado[nome] = alteradas.length
  }

  for (const mescla of mesclas) {
    const duplicada = await tabelas.contas.get(mescla.deId)
    if (duplicada) {
      await tabelas.contas.delete(mescla.deId)
      resultado.contaRemovida = true
    }
  }
  return resultado
}

// ---------- Operação da tela de Contas ----------

interface ContextoMescla {
  usuarioId: string | null
  dono: string | null
  familia: MinhaFamilia | null
}

async function contextoAtual(): Promise<ContextoMescla> {
  if (!supabase) return { usuarioId: null, dono: null, familia: null }
  const { data } = await supabase.auth.getSession()
  const usuarioId = data.session?.user.id ?? null
  if (!usuarioId) return { usuarioId: null, dono: null, familia: null }
  let familia: MinhaFamilia | null = null
  try {
    familia = await buscarMinhaFamilia()
  } catch {
    familia = null
  }
  return { usuarioId, dono: donoDosDados(usuarioId, familia), familia }
}

/**
 * Mescla a conta `deId` (duplicada, some) na conta `paraId` (fica,
 * com nome/titular dela). Saldo inicial soma; lançamentos,
 * recorrentes e metas movem; conexão do Pluggy passa a apontar para
 * a conta que fica. Nada é apagado além da conta duplicada.
 */
export async function mesclarContas(deId: number, paraId: number): Promise<ResultadoMesclaLocal> {
  if (deId === paraId) throw new Error('Escolha duas contas diferentes para mesclar.')
  const ctx = await contextoAtual()
  if (ctx.usuarioId && !podeEscrever(ctx.familia)) {
    throw new Error('Seu acesso à família é só para ver; quem pode lançar é que mescla contas.')
  }
  const [origem, destino] = await Promise.all([db.contas.get(deId), db.contas.get(paraId)])
  if (!origem || !destino) throw new Error('Conta não encontrada neste aparelho.')
  const mescla: MesclaConta = { deId, paraId }
  const chaveLocal = ctx.dono ?? 'local'

  // 1) Marca no servidor primeiro (anti-ressurreição nos outros aparelhos).
  if (supabase && ctx.dono) {
    const { error } = await supabase.from('conta_mesclas').upsert(
      { user_id: ctx.dono, de_id: deId, para_id: paraId, mesclada_em: new Date().toISOString() },
      { onConflict: 'user_id,de_id' },
    )
    if (error) throw new Error(`Não foi possível registrar a mescla: ${error.message}`)
  }
  guardar(chaveLocal, mesclarListasMesclas(mesclasDoDono(chaveLocal), [mescla]))

  // 2) Saldo inicial soma na conta que fica (uma vez, aqui).
  const saldoSomado = (destino.saldoInicial ?? 0) + (origem.saldoInicial ?? 0)
  await db.contas.update(paraId, { saldoInicial: saldoSomado })

  // 3) Aparelho: move referências e apaga a duplicada. Escritas pelos
  //    hooks sobem já apontando para a conta que fica.
  const resultado = await aplicarMesclasNasLinhas(
    {
      contas: db.contas as unknown as TabelaLocalMescla,
      lancamentos: db.lancamentos as unknown as TabelaLocalMescla,
      recorrentes: db.recorrentes as unknown as TabelaLocalMescla,
      metas: db.metas as unknown as TabelaLocalMescla,
    },
    [mescla],
  )

  // 4) Servidor: o que só existe na nuvem + Pluggy + apagar duplicada.
  if (supabase && ctx.dono) {
    const dono = ctx.dono
    const respostas = await Promise.all([
      supabase.from('lancamentos').update({ conta_id: paraId }).eq('user_id', dono).eq('conta_id', deId),
      supabase
        .from('lancamentos')
        .update({ conta_destino_id: paraId })
        .eq('user_id', dono)
        .eq('conta_destino_id', deId),
      supabase.from('recorrentes').update({ conta_id: paraId }).eq('user_id', dono).eq('conta_id', deId),
      supabase.from('metas').update({ conta_id: paraId }).eq('user_id', dono).eq('conta_id', deId),
      supabase
        .from('banco_contas')
        .update({ conta_local_id: paraId, atualizada_em: new Date().toISOString() })
        .eq('dono_dados_user_id', dono)
        .eq('conta_local_id', deId),
      supabase
        .from('contas')
        .update({ saldo_inicial: saldoSomado })
        .eq('user_id', dono)
        .eq('id', paraId),
    ])
    const comErro = respostas.find((r) => r.error)
    if (comErro?.error) {
      throw new Error(
        `A mescla foi feita neste aparelho, mas o servidor recusou parte dela: ${comErro.error.message}`,
      )
    }
    const { error: erroApagar } = await supabase
      .from('contas')
      .delete()
      .eq('user_id', dono)
      .eq('id', deId)
    if (erroApagar) {
      throw new Error(
        `Os lançamentos já estão na conta que ficou, mas a duplicada não saiu do servidor: ${erroApagar.message}`,
      )
    }
  }

  return resultado
}
