import { db } from '../db/db'
import { supabase } from './supabaseClient'
import { buscarMinhaFamilia, donoDosDados, podeEscrever, type MinhaFamilia } from './familia'
import {
  chaveTitular,
  ehTitularCasal,
  migrarDivisaoPersonalizada,
  migrarPercentuais,
  migrarTitularDaLinha,
  migracaoDeTroca,
  normalizarNomeTitular,
  resolverNomeTitular,
  validarNomeTitular,
  type MigracaoTitular,
} from '../domain/titulares'
import type { TitularCadastro } from '../domain/types'

/**
 * Titulares editáveis — lado nuvem/aparelho (desenho em docs/titulares.md).
 *
 * O cadastro em si (`titulares`) sincroniza pelo sync normal
 * (Dexie <-> Supabase, PK (user_id,id), RLS de família). O que mora
 * aqui é a troca de nome sem ressurreição:
 *
 * 1. Renomear/excluir grava PRIMEIRO a migração (de -> para) em
 *    `titular_migracoes` no servidor.
 * 2. Depois migra as linhas locais (contas, lançamentos, recorrentes,
 *    divisão personalizada) — os hooks do Dexie sobem cada linha já
 *    com o nome novo — e atualiza direto no servidor o que não passa
 *    pelo Dexie (banco_conexoes/banco_credenciais do Pluggy) e qualquer
 *    linha que só exista na nuvem.
 * 3. Todo aparelho, ao sincronizar, busca as migrações e aplica nas
 *    linhas locais ANTES de mesclar/subir (sync.ts chama
 *    `aplicarMigracoesTitularLocais`), e `enviarLinha` resolve o nome
 *    pela migração antes do upsert. Nome antigo não volta.
 *
 * Sem login (modo local) tudo funciona só no aparelho, e a migração
 * fica guardada no localStorage para valer também depois do login.
 */

const PREFIXO_CHAVE_MIGRACOES = 'financas-familia:titular-migracoes:'

/** Migrações conhecidas nesta sessão, por dono dos dados. */
const migracoesConhecidas = new Map<string, MigracaoTitular[]>()

function chaveMigracoes(dono: string): string {
  return `${PREFIXO_CHAVE_MIGRACOES}${dono}`
}

function lerMigracoesGuardadas(dono: string): MigracaoTitular[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const bruto = JSON.parse(localStorage.getItem(chaveMigracoes(dono)) ?? '[]') as MigracaoTitular[]
    return Array.isArray(bruto) ? bruto.filter((m) => m && typeof m.de === 'string') : []
  } catch {
    return []
  }
}

function guardarMigracoes(dono: string, migracoes: MigracaoTitular[]) {
  migracoesConhecidas.set(dono, migracoes)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(chaveMigracoes(dono), JSON.stringify(migracoes))
    }
  } catch {
    // Sem localStorage: vale a memória da sessão; o servidor continua
    // sendo a fonte e a próxima sincronização busca de novo.
  }
}

/** Junta migrações novas às conhecidas (a mais nova para o mesmo `de` vence). */
export function mesclarMigracoes(
  atuais: MigracaoTitular[],
  novas: MigracaoTitular[],
): MigracaoTitular[] {
  const porChave = new Map<string, MigracaoTitular>()
  for (const migracao of [...atuais, ...novas]) {
    const de = normalizarNomeTitular(migracao.de)
    if (!de || ehTitularCasal(de)) continue
    porChave.set(chaveTitular(de), {
      de,
      para: migracao.para == null ? null : normalizarNomeTitular(migracao.para) || null,
    })
  }
  return [...porChave.values()]
}

/** Migrações que este aparelho já conhece para o dono (memória + guardadas). */
export function migracoesDoDono(dono: string): MigracaoTitular[] {
  const conhecidas = migracoesConhecidas.get(dono)
  if (conhecidas) return conhecidas
  const guardadas = lerMigracoesGuardadas(dono)
  migracoesConhecidas.set(dono, guardadas)
  return guardadas
}

/**
 * Busca as migrações do dono no servidor e guarda neste aparelho.
 * Sem a tabela no servidor (ambiente antigo) ou sem rede, mantém as
 * conhecidas — nunca quebra o sync por causa disso.
 */
export async function buscarMigracoesTitular(dono: string): Promise<MigracaoTitular[]> {
  if (!supabase) return migracoesDoDono(dono)
  try {
    const { data, error } = await supabase
      .from('titular_migracoes')
      .select('de_nome,para_nome')
      .eq('user_id', dono)
    if (error) return migracoesDoDono(dono)
    const doServidor = ((data ?? []) as { de_nome: string; para_nome: string | null }[]).map(
      (linha) => ({ de: linha.de_nome, para: linha.para_nome }),
    )
    const mescladas = mesclarMigracoes(migracoesDoDono(dono), doServidor)
    guardarMigracoes(dono, mescladas)
    return mescladas
  } catch {
    return migracoesDoDono(dono)
  }
}

/**
 * Resolve o titular de uma linha prestes a subir para a nuvem. É a
 * última trava anti-ressurreição: mesmo que uma linha local antiga
 * escape da aplicação em massa, o nome que vai para o servidor já é o
 * novo. Retorna a linha (possivelmente nova) para o upsert.
 */
export function resolverTitularParaSubir(
  tabela: string,
  linha: Record<string, unknown>,
  dono: string,
): Record<string, unknown> {
  if (tabela !== 'contas' && tabela !== 'lancamentos' && tabela !== 'recorrentes') return linha
  const migracoes = migracoesDoDono(dono)
  if (migracoes.length === 0) return linha
  let resultado: Record<string, unknown> =
    migrarTitularDaLinha(linha as { titular?: string | null }, migracoes) ?? linha
  if (tabela === 'lancamentos') {
    const divisao = migrarDivisaoPersonalizada(
      resultado.divisaoPersonalizada as { titular: string; percentual: number }[] | undefined,
      migracoes,
    )
    if (divisao) resultado = { ...resultado, divisaoPersonalizada: divisao }
  }
  return resultado
}

interface TabelasLocaisTitular {
  contas: { toArray(): Promise<Record<string, unknown>[]>; bulkPut(linhas: Record<string, unknown>[]): Promise<unknown> }
  lancamentos: { toArray(): Promise<Record<string, unknown>[]>; bulkPut(linhas: Record<string, unknown>[]): Promise<unknown> }
  recorrentes: { toArray(): Promise<Record<string, unknown>[]>; bulkPut(linhas: Record<string, unknown>[]): Promise<unknown> }
}

export interface ResultadoMigracaoLocal {
  contas: number
  lancamentos: number
  recorrentes: number
}

/**
 * Aplica as migrações nas linhas locais (contas, lançamentos com
 * divisão personalizada, recorrentes). Quem chama decide se isso
 * dispara upload: no sync é antes da mescla, sem disparar hooks (o
 * servidor já tem o nome novo; a linha só-local sobe já migrada).
 * Na tela de Titulares, as escritas passam pelos hooks e sobem.
 */
export async function aplicarMigracoesNasLinhas(
  tabelas: TabelasLocaisTitular,
  migracoes: MigracaoTitular[],
): Promise<ResultadoMigracaoLocal> {
  const resultado: ResultadoMigracaoLocal = { contas: 0, lancamentos: 0, recorrentes: 0 }
  if (migracoes.length === 0) return resultado

  for (const nome of ['contas', 'recorrentes'] as const) {
    const alteradas: Record<string, unknown>[] = []
    for (const linha of await tabelas[nome].toArray()) {
      const migrada = migrarTitularDaLinha(linha as { titular?: string | null }, migracoes)
      if (migrada) alteradas.push(migrada)
    }
    if (alteradas.length > 0) await tabelas[nome].bulkPut(alteradas)
    resultado[nome] = alteradas.length
  }

  const lancamentosAlterados: Record<string, unknown>[] = []
  for (const linha of await tabelas.lancamentos.toArray()) {
    let atual: Record<string, unknown> | null = migrarTitularDaLinha(
      linha as { titular?: string | null },
      migracoes,
    )
    const base = atual ?? linha
    const divisao = migrarDivisaoPersonalizada(
      base.divisaoPersonalizada as { titular: string; percentual: number }[] | undefined,
      migracoes,
    )
    if (divisao) atual = { ...base, divisaoPersonalizada: divisao }
    if (atual) lancamentosAlterados.push(atual)
  }
  if (lancamentosAlterados.length > 0) await tabelas.lancamentos.bulkPut(lancamentosAlterados)
  resultado.lancamentos = lancamentosAlterados.length
  return resultado
}

/** Percentuais da divisão e visão salva acompanham a troca neste aparelho. */
function migrarPreferenciasLocais(migracoes: MigracaoTitular[]) {
  try {
    if (typeof localStorage === 'undefined') return
    const bruto = localStorage.getItem('divisao-percentuais')
    if (bruto) {
      const percentuais = JSON.parse(bruto) as Record<string, number>
      localStorage.setItem('divisao-percentuais', JSON.stringify(migrarPercentuais(percentuais, migracoes)))
    }
    const visao = localStorage.getItem('financas-familiares:visao')
    if (visao && visao !== 'casal') {
      const resolvida = resolverNomeTitular(visao, migracoes)
      localStorage.setItem('financas-familiares:visao', resolvida ?? 'casal')
    }
  } catch {
    // Preferência local é cosmética; os dados já migraram.
  }
}

// ---------- Operações da tela de Titulares ----------

interface ContextoTitulares {
  /** null = modo local, sem login. */
  usuarioId: string | null
  dono: string | null
  familia: MinhaFamilia | null
}

async function contextoAtual(): Promise<ContextoTitulares> {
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

function exigirEscrita(ctx: ContextoTitulares) {
  if (ctx.usuarioId && !podeEscrever(ctx.familia)) {
    throw new Error('Seu acesso à família é só para ver; quem pode lançar é que edita os titulares.')
  }
}

/** Nomes que já existem (cadastro + uso), para validar duplicidade. */
async function nomesExistentes(): Promise<string[]> {
  const [cadastrados, contas, lancamentos, recorrentes] = await Promise.all([
    db.titulares.toArray(),
    db.contas.toArray(),
    db.lancamentos.toArray(),
    db.recorrentes.toArray(),
  ])
  const nomes = new Set<string>()
  for (const t of cadastrados) nomes.add(t.nome)
  for (const c of contas) if (c.titular) nomes.add(c.titular)
  for (const l of lancamentos) {
    if (l.titular) nomes.add(l.titular)
    for (const parte of l.divisaoPersonalizada ?? []) nomes.add(parte.titular)
  }
  for (const r of recorrentes) if (r.titular) nomes.add(r.titular)
  return [...nomes]
}

/** Cadastra um titular novo (ainda sem dados). Principal se for o primeiro. */
export async function adicionarTitular(nomeBruto: string): Promise<TitularCadastro> {
  const ctx = await contextoAtual()
  exigirEscrita(ctx)
  const nome = normalizarNomeTitular(nomeBruto)
  const erro = validarNomeTitular(nome, await nomesExistentes())
  if (erro) throw new Error(erro)
  const cadastrados = await db.titulares.toArray()
  const novo: TitularCadastro = {
    nome,
    principal: !cadastrados.some((t) => t.principal),
  }
  const id = await db.titulares.add(novo)
  return { ...novo, id: Number(id) }
}

/** Marca quem é o titular principal (padrão do banco conectado). */
export async function marcarTitularPrincipal(nomeBruto: string): Promise<void> {
  const ctx = await contextoAtual()
  exigirEscrita(ctx)
  const nome = normalizarNomeTitular(nomeBruto)
  if (ehTitularCasal(nome)) throw new Error('"Casal" não é uma pessoa e não pode ser o titular principal.')
  let cadastrados = await db.titulares.toArray()
  if (!cadastrados.some((t) => chaveTitular(t.nome) === chaveTitular(nome))) {
    await db.titulares.add({ nome, principal: false })
    cadastrados = await db.titulares.toArray()
  }
  for (const cadastro of cadastrados) {
    const principal = chaveTitular(cadastro.nome) === chaveTitular(nome)
    if (!!cadastro.principal !== principal) {
      await db.titulares.update(cadastro.id!, { principal })
    }
  }
}

/**
 * Núcleo da troca de nome (renomear ou excluir com destino):
 * grava a migração no servidor, migra o aparelho, o cadastro e o que
 * só existe na nuvem (Pluggy e linhas não baixadas). Nunca apaga
 * conta nem lançamento.
 */
async function trocarNomeTitular(
  deBruto: string,
  para: string | null,
): Promise<ResultadoMigracaoLocal> {
  const ctx = await contextoAtual()
  exigirEscrita(ctx)
  const de = normalizarNomeTitular(deBruto)
  if (!de) throw new Error('Titular não encontrado.')
  if (ehTitularCasal(de)) {
    throw new Error('"Casal" é o titular especial do gasto compartilhado — não pode ser renomeado nem excluído.')
  }
  const migracao = migracaoDeTroca(de, para)
  const chaveLocal = ctx.dono ?? 'local'

  // 1) Migração no servidor primeiro: outro aparelho que sincronizar
  //    no meio do caminho já aplica o nome novo antes de subir.
  if (supabase && ctx.dono) {
    const { error } = await supabase.from('titular_migracoes').upsert(
      {
        user_id: ctx.dono,
        de_nome: migracao.de,
        para_nome: migracao.para,
        aplicada_em: new Date().toISOString(),
      },
      { onConflict: 'user_id,de_nome' },
    )
    if (error) throw new Error(`Não foi possível registrar a troca de nome: ${error.message}`)
  }
  guardarMigracoes(chaveLocal, mesclarMigracoes(migracoesDoDono(chaveLocal), [migracao]))
  if (ctx.dono && ctx.dono !== chaveLocal) {
    guardarMigracoes(ctx.dono, mesclarMigracoes(migracoesDoDono(ctx.dono), [migracao]))
  }

  // 2) Aparelho: contas, lançamentos, recorrentes e divisão. As
  //    escritas passam pelos hooks do Dexie e sobem já com o nome novo.
  const resultado = await aplicarMigracoesNasLinhas(
    {
      contas: db.contas as unknown as TabelasLocaisTitular['contas'],
      lancamentos: db.lancamentos as unknown as TabelasLocaisTitular['lancamentos'],
      recorrentes: db.recorrentes as unknown as TabelasLocaisTitular['recorrentes'],
    },
    [migracao],
  )
  migrarPreferenciasLocais([migracao])

  // 3) Cadastro: renomear mantém a linha (e o principal); excluir
  //    remove a linha — se era o principal e há destino, o destino
  //    vira principal; sem destino, o primeiro restante assume.
  const cadastrados = await db.titulares.toArray()
  const doNome = cadastrados.filter((t) => chaveTitular(t.nome) === chaveTitular(de))
  const eraPrincipal = doNome.some((t) => t.principal)
  if (para) {
    const destinoExistente = cadastrados.find(
      (t) => chaveTitular(t.nome) === chaveTitular(para) && chaveTitular(t.nome) !== chaveTitular(de),
    )
    if (destinoExistente) {
      // Fusão em titular que já existe: a linha antiga sai, o destino
      // fica (e herda o principal se a antiga era).
      for (const linha of doNome) await db.titulares.delete(linha.id!)
      if (eraPrincipal && !destinoExistente.principal) {
        await db.titulares.update(destinoExistente.id!, { principal: true })
      }
    } else if (doNome.length > 0) {
      await db.titulares.update(doNome[0].id!, { nome: para })
      for (const extra of doNome.slice(1)) await db.titulares.delete(extra.id!)
    } else {
      await db.titulares.add({ nome: para, principal: eraPrincipal })
    }
  } else {
    for (const linha of doNome) await db.titulares.delete(linha.id!)
    if (eraPrincipal) {
      const restantes = await db.titulares.toArray()
      if (restantes.length > 0 && !restantes.some((t) => t.principal)) {
        await db.titulares.update(restantes[0].id!, { principal: true })
      }
    }
  }

  // 4) Servidor, o que não passa pelo Dexie: conexão do Pluggy e
  //    linhas que só existem na nuvem. Best-effort com erro visível:
  //    a migração gravada já impede o nome antigo de voltar pelo sync.
  if (supabase && ctx.dono) {
    const dono = ctx.dono
    const atualizacoes: PromiseLike<{ error: { message: string } | null }>[] = [
      supabase.from('contas').update({ titular: para }).eq('user_id', dono).eq('titular', de),
      supabase.from('lancamentos').update({ titular: para }).eq('user_id', dono).eq('titular', de),
      supabase.from('recorrentes').update({ titular: para }).eq('user_id', dono).eq('titular', de),
      supabase
        .from('banco_conexoes')
        .update({ titular_nome: para ?? '' })
        .eq('dono_dados_user_id', dono)
        .eq('titular_nome', de),
      supabase
        .from('banco_credenciais')
        .update({ titular_nome: para ?? '' })
        .eq('dono_dados_user_id', dono)
        .eq('titular_nome', de),
    ]
    const respostas = await Promise.all(atualizacoes)
    const comErro = respostas.find((r) => r.error)
    if (comErro?.error) {
      throw new Error(
        `O nome foi trocado neste aparelho, mas o servidor recusou parte da atualização: ${comErro.error.message}`,
      )
    }
  }

  return resultado
}

/** Renomeia um titular migrando contas, lançamentos e recorrentes. */
export async function renomearTitular(
  deBruto: string,
  paraBruto: string,
): Promise<ResultadoMigracaoLocal> {
  const de = normalizarNomeTitular(deBruto)
  const para = normalizarNomeTitular(paraBruto)
  if (chaveTitular(de) === chaveTitular(para)) {
    // Só mudou a grafia (caixa/acento): troca direta, sem migração nova.
    if (de === para) return { contas: 0, lancamentos: 0, recorrentes: 0 }
    return trocarNomeTitular(de, para)
  }
  const erro = validarNomeTitular(para, await nomesExistentes(), de)
  if (erro) throw new Error(erro)
  return trocarNomeTitular(de, para)
}

/**
 * Exclui um titular SEM apagar dado nenhum: os lançamentos/contas/
 * recorrentes dele vão para `destino` (outro titular) ou ficam sem
 * titular (null = conta como Casal na divisão).
 */
export async function excluirTitular(
  nomeBruto: string,
  destinoBruto: string | null,
): Promise<ResultadoMigracaoLocal> {
  const nome = normalizarNomeTitular(nomeBruto)
  const destino = destinoBruto == null ? null : normalizarNomeTitular(destinoBruto)
  if (destino && chaveTitular(destino) === chaveTitular(nome)) {
    throw new Error('Escolha outro titular como destino, ou deixe sem titular.')
  }
  if (destino && ehTitularCasal(destino)) {
    // Destino "Casal" é o mesmo que deixar sem titular.
    return trocarNomeTitular(nome, null)
  }
  return trocarNomeTitular(nome, destino)
}
