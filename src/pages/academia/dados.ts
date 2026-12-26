import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { formatBRL } from '../../domain/format'
import {
  diagnosticarCasa,
  gerarAulasCasa,
  montarResumoCasaAcademia,
  ordenarTrilhaCasa,
} from '../../domain/academiaPersonalizada'
import { TOTAL_AULAS_ZERO } from '../../domain/academiaConteudo'
import { calcularProgressoAcademia } from '../../domain/academiaProgresso'
import { useAuthNuvem } from '../../cloud/AuthContext'
import {
  carregarDiagnosticoAnterior,
  carregarProgressoAcademia,
  salvarDiagnosticoAcademia,
  salvarProgressoAcademia,
  type RegistroProgressoAcademia,
} from '../../cloud/academia'

export type { RegistroProgressoAcademia }
export type ResumoCasa = ReturnType<typeof montarResumoCasaAcademia>
export type AulaCasa = ReturnType<typeof gerarAulasCasa>[number]
export type DiagnosticoCasa = ReturnType<typeof diagnosticarCasa>
export type DiagnosticoAnterior = Awaited<ReturnType<typeof carregarDiagnosticoAnterior>>

/** XP das telas: missão da casa vale mais porque é ação no dinheiro real. */
export const XP_MISSAO_CASA = 50
export const XP_CONCLUIR_ZERO = 20
export const XP_POR_ACERTO_QUIZ = 10

const CHAVE_DIAGNOSTICO_LOCAL = 'financas-familia:academia-diagnostico-v1'

export function registroConcluido(r: RegistroProgressoAcademia | undefined): boolean {
  return r?.status === 'concluida' || r?.status === 'missao-concluida'
}

const PESO_STATUS: Record<RegistroProgressoAcademia['status'], number> = {
  'em-andamento': 1,
  concluida: 2,
  'missao-concluida': 3,
}

/**
 * Junta registros de fontes diferentes (nuvem, aparelho, Dexie antigo) sem
 * perder conquista: por modo+aula fica o status mais avançado e o maior XP.
 */
export function mesclarRegistros(listas: RegistroProgressoAcademia[][]): RegistroProgressoAcademia[] {
  const mapa = new Map<string, RegistroProgressoAcademia>()
  for (const lista of listas) {
    for (const r of lista) {
      if (!r || !r.aulaSlug || (r.modo !== 'casa' && r.modo !== 'zero')) continue
      const chave = `${r.modo}:${r.aulaSlug}`
      const atual = mapa.get(chave)
      if (!atual) {
        mapa.set(chave, r)
        continue
      }
      const vencedor = PESO_STATUS[r.status] > PESO_STATUS[atual.status] ? r : atual
      mapa.set(chave, {
        ...vencedor,
        xp: Math.max(atual.xp ?? 0, r.xp ?? 0),
        quizPontos: Math.max(atual.quizPontos ?? 0, r.quizPontos ?? 0) || null,
        membroNome: vencedor.membroNome ?? atual.membroNome ?? r.membroNome ?? null,
        concluidaEm: vencedor.concluidaEm ?? atual.concluidaEm ?? r.concluidaEm ?? null,
      })
    }
  }
  return [...mapa.values()]
}

function lerDiagnosticoLocal(): DiagnosticoAnterior {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_DIAGNOSTICO_LOCAL) ?? 'null') as DiagnosticoAnterior
    return bruto && typeof bruto === 'object' && 'faixa' in bruto ? bruto : null
  } catch {
    return null
  }
}

export interface SeloProgresso {
  id: string
  titulo: string
  descricao: string
  conquistado: boolean
}

export interface ProgressoAcademia {
  xpTotal: number
  xpCasa: number
  xpZero: number
  concluidasCasa: number
  concluidasZero: number
  totalCasa: number
  totalZero: number
  percentualCasa: number
  percentualZero: number
  certificadoZero: boolean
  selos: SeloProgresso[]
}

function progressoLocal(registros: RegistroProgressoAcademia[], totalCasa: number): ProgressoAcademia {
  const casa = registros.filter((r) => r.modo === 'casa')
  const zero = registros.filter((r) => r.modo === 'zero')
  const concluidasCasa = casa.filter((r) => registroConcluido(r)).length
  const concluidasZero = zero.filter((r) => registroConcluido(r)).length
  const xpCasa = casa.filter((r) => registroConcluido(r)).reduce((acc, r) => acc + (r.xp ?? 0), 0)
  const xpZero = zero.filter((r) => registroConcluido(r)).reduce((acc, r) => acc + (r.xp ?? 0), 0)
  return {
    xpTotal: xpCasa + xpZero,
    xpCasa,
    xpZero,
    concluidasCasa,
    concluidasZero,
    totalCasa,
    totalZero: TOTAL_AULAS_ZERO,
    percentualCasa: totalCasa > 0 ? Math.round((concluidasCasa / totalCasa) * 100) : 0,
    percentualZero: TOTAL_AULAS_ZERO > 0 ? Math.round((concluidasZero / TOTAL_AULAS_ZERO) * 100) : 0,
    certificadoZero: TOTAL_AULAS_ZERO > 0 && concluidasZero >= TOTAL_AULAS_ZERO,
    selos: [],
  }
}

function numeroDe(bruto: Record<string, unknown>, chaves: string[]): number | null {
  for (const chave of chaves) {
    const v = bruto[chave]
    if (typeof v === 'number' && Number.isFinite(v)) return v
  }
  return null
}

/**
 * Usa o cálculo do domínio (academiaProgresso) quando ele devolve os campos
 * reconhecíveis; senão cai para a conta local equivalente. Assim a tela não
 * quebra se o formato do progresso evoluir.
 */
function interpretarProgresso(
  bruto: unknown,
  registros: RegistroProgressoAcademia[],
  totalCasa: number,
): ProgressoAcademia {
  const local = progressoLocal(registros, totalCasa)
  if (!bruto || typeof bruto !== 'object') return local
  const obj = bruto as Record<string, unknown>
  const selosBrutos = Array.isArray(obj.selos) ? obj.selos : []
  const selos: SeloProgresso[] = selosBrutos
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .filter((s) => typeof s.titulo === 'string')
    .map((s, i) => ({
      id: typeof s.id === 'string' ? s.id : `selo-${i}`,
      titulo: s.titulo as string,
      descricao: typeof s.descricao === 'string' ? s.descricao : '',
      conquistado: s.conquistado === true,
    }))
  return {
    ...local,
    xpTotal: numeroDe(obj, ['xpTotal', 'xp', 'pontosXp', 'pontos']) ?? local.xpTotal,
    xpCasa: numeroDe(obj, ['xpCasa']) ?? local.xpCasa,
    xpZero: numeroDe(obj, ['xpZero']) ?? local.xpZero,
    concluidasCasa: Math.min(
      numeroDe(obj, ['concluidasCasa', 'aulasCasaConcluidas']) ?? local.concluidasCasa,
      totalCasa > 0 ? totalCasa : Number.MAX_SAFE_INTEGER,
    ),
    concluidasZero: Math.min(
      numeroDe(obj, ['concluidasZero', 'aulasZeroConcluidas']) ?? local.concluidasZero,
      TOTAL_AULAS_ZERO > 0 ? TOTAL_AULAS_ZERO : Number.MAX_SAFE_INTEGER,
    ),
    percentualCasa: numeroDe(obj, ['percentualCasa']) ?? local.percentualCasa,
    percentualZero: numeroDe(obj, ['percentualZero']) ?? local.percentualZero,
    certificadoZero: obj.certificadoZero === true || local.certificadoZero,
    selos,
  }
}

/**
 * Dados das telas da Academia: tabelas reais do aparelho (Dexie, sincronizadas
 * quando logado), resumo/diagnóstico/trilha da casa vindos do domínio e
 * progresso da nuvem com queda honesta para o aparelho (localStorage + tabela
 * antiga cfoAulas) quando não há login ou a nuvem falha.
 */
export function useAcademia() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const aulasAntigas = useLiveQuery(() => db.cfoAulas.toArray(), [])
  const progressoLocalDexie = useLiveQuery(() => db.academiaProgresso.toArray(), [])
  const { usuario } = useAuthNuvem()

  const carregandoDados =
    !contas || !categorias || !lancamentos || !orcamentos || !metas || !itensPatrimoniais

  const resumo = useMemo<ResumoCasa | null>(() => {
    if (carregandoDados) return null
    try {
      return montarResumoCasaAcademia({
        contas: contas ?? [],
        lancamentos: lancamentos ?? [],
        categorias: categorias ?? [],
        orcamentos: orcamentos ?? [],
        metas: metas ?? [],
        itensPatrimoniais: itensPatrimoniais ?? [],
      })
    } catch (erro) {
      console.error('Academia: não consegui montar o resumo da casa', erro)
      return null
    }
  }, [carregandoDados, contas, lancamentos, categorias, orcamentos, metas, itensPatrimoniais])

  const diagnostico = useMemo<DiagnosticoCasa | null>(() => {
    if (!resumo) return null
    try {
      return diagnosticarCasa(resumo)
    } catch (erro) {
      console.error('Academia: não consegui diagnosticar a casa', erro)
      return null
    }
  }, [resumo])

  const aulasCasa = useMemo<AulaCasa[]>(() => {
    if (!resumo || !resumo.temDados) return []
    try {
      return ordenarTrilhaCasa(gerarAulasCasa(resumo), resumo)
    } catch (erro) {
      console.error('Academia: não consegui montar a trilha da casa', erro)
      return []
    }
  }, [resumo])

  // Progresso: nuvem (família inteira, por membro) + espelho local no Dexie
  // (academiaProgresso, sem login é onde fica) + histórico antigo (cfoAulas).
  const [registrosNuvem, setRegistrosNuvem] = useState<RegistroProgressoAcademia[]>([])
  const [carregandoProgresso, setCarregandoProgresso] = useState(true)
  const fonteProgresso: 'nuvem' | 'aparelho' = usuario ? 'nuvem' : 'aparelho'
  const usuarioId = usuario?.id ?? null

  useEffect(() => {
    let vivo = true
    setCarregandoProgresso(true)
    carregarProgressoAcademia()
      .then((daNuvem) => {
        if (vivo) setRegistrosNuvem(daNuvem ?? [])
      })
      .catch(() => {
        // sem login ou nuvem fora: segue com o que está no aparelho
        if (vivo) setRegistrosNuvem([])
      })
      .finally(() => {
        if (vivo) setCarregandoProgresso(false)
      })
    return () => {
      vivo = false
    }
  }, [usuarioId])

  const registrosTodos = useMemo<RegistroProgressoAcademia[]>(() => {
    const locais: RegistroProgressoAcademia[] = (progressoLocalDexie ?? []).map((r) => ({
      modo: r.modo,
      aulaSlug: r.aulaSlug,
      status: r.status,
      xp: r.xp,
      quizPontos: r.quizPontos ?? null,
      missaoStatus: r.missaoStatus ?? null,
      membroNome: r.membroNome ?? null,
      concluidaEm: r.concluidaEm ?? null,
    }))
    // Aulas concluídas na Academia antiga (Dexie cfoAulas) contam no modo zero.
    const antigos: RegistroProgressoAcademia[] = (aulasAntigas ?? []).map((a) => ({
      modo: 'zero',
      aulaSlug: a.slug,
      status: 'concluida',
      xp: a.pontosXp ?? XP_CONCLUIR_ZERO,
      quizPontos: a.pontosXp ?? null,
      concluidaEm: a.concluidaEm,
    }))
    // Sem juntar membros diferentes: o progresso do casal precisa de cada um.
    const mapa = new Map<string, RegistroProgressoAcademia>()
    for (const r of [...registrosNuvem, ...locais, ...antigos]) {
      const chave = `${r.modo}:${r.aulaSlug}:${(r.membroNome ?? '').trim().toLowerCase()}`
      const atual = mapa.get(chave)
      if (!atual || PESO_STATUS[r.status] > PESO_STATUS[atual.status] || (r.xp ?? 0) > (atual.xp ?? 0)) {
        mapa.set(chave, atual ? { ...r, xp: Math.max(atual.xp ?? 0, r.xp ?? 0) } : r)
      }
    }
    return [...mapa.values()]
  }, [registrosNuvem, progressoLocalDexie, aulasAntigas])

  // Visão da casa: uma linha por modo+aula (se o parceiro fez a missão
  // compartilhada, a aula conta como feita para a casa).
  const registros = useMemo(() => mesclarRegistros([registrosTodos]), [registrosTodos])

  const porAula = useMemo(() => {
    const mapa = new Map<string, RegistroProgressoAcademia>()
    for (const r of registros) mapa.set(`${r.modo}:${r.aulaSlug}`, r)
    return mapa
  }, [registros])

  const progresso = useMemo<ProgressoAcademia>(() => {
    let bruto: unknown = null
    try {
      // O domínio reconhece 'concluida'; 'missao-concluida' é a mesma
      // conclusão (missão feita) com nome próprio para a tela/consultor.
      const paraDominio = registros.map((r) => ({
        modo: r.modo,
        aulaSlug: r.aulaSlug,
        status: r.status === 'missao-concluida' ? 'concluida' : r.status,
        xp: r.xp,
      }))
      bruto = calcularProgressoAcademia(paraDominio, TOTAL_AULAS_ZERO, aulasCasa.length)
    } catch (erro) {
      console.error('Academia: cálculo de progresso do domínio falhou, usando conta local', erro)
    }
    return interpretarProgresso(bruto, registros, aulasCasa.length)
  }, [registros, aulasCasa.length])

  const salvarRegistro = useCallback(async (registro: RegistroProgressoAcademia) => {
    setRegistrosNuvem((atuais) => {
      const semEla = atuais.filter(
        (r) =>
          !(
            r.modo === registro.modo &&
            r.aulaSlug === registro.aulaSlug &&
            (r.membroNome ?? null) === (registro.membroNome ?? null)
          ),
      )
      return [...semEla, registro]
    })
    // Espelho local (Dexie academiaProgresso): sem login, é a fonte; com
    // login, garante que nada se perde se a nuvem falhar no meio do caminho.
    try {
      await db.transaction('rw', db.academiaProgresso, async () => {
        const existentes = await db.academiaProgresso
          .where('[modo+aulaSlug]')
          .equals([registro.modo, registro.aulaSlug])
          .toArray()
        const linha = { ...registro, atualizadoEm: new Date().toISOString() }
        if (existentes.length > 0) {
          await db.academiaProgresso.update(existentes[0].id!, linha)
          if (existentes.length > 1) {
            await db.academiaProgresso.bulkDelete(existentes.slice(1).map((r) => r.id!))
          }
        } else {
          await db.academiaProgresso.add(linha)
        }
      })
    } catch {
      // aparelho sem IndexedDB disponível: a nuvem (se logado) ainda recebe
    }
    // Espelho na tabela antiga: conclusão do modo zero continua visível para
    // quem já usava a Academia (e para um eventual retorno à tela antiga).
    if (registro.modo === 'zero') {
      try {
        await db.transaction('rw', db.cfoAulas, async () => {
          const existentes = await db.cfoAulas.where('slug').equals(registro.aulaSlug).toArray()
          if (registroConcluido(registro)) {
            if (existentes.length > 0) {
              await db.cfoAulas.update(existentes[0].id!, { pontosXp: registro.xp })
              if (existentes.length > 1) await db.cfoAulas.bulkDelete(existentes.slice(1).map((a) => a.id!))
            } else {
              await db.cfoAulas.add({
                slug: registro.aulaSlug,
                concluidaEm: registro.concluidaEm ?? new Date().toISOString(),
                pontosXp: registro.xp,
              })
            }
          } else if (existentes.length > 0) {
            await db.cfoAulas.bulkDelete(existentes.map((a) => a.id!))
          }
        })
      } catch {
        // espelho é bônus; o registro principal já está salvo
      }
    }
    try {
      await salvarProgressoAcademia(registro)
    } catch {
      // sem login/erro de rede: o espelho local continua valendo
    }
  }, [])

  // Diagnóstico anterior (para comparar) + salvar o de hoje.
  const [diagnosticoAnterior, setDiagnosticoAnterior] = useState<DiagnosticoAnterior>(() => lerDiagnosticoLocal())
  const [diagnosticoSalvoHoje, setDiagnosticoSalvoHoje] = useState(false)

  useEffect(() => {
    let vivo = true
    carregarDiagnosticoAnterior()
      .then((anterior) => {
        if (vivo && anterior) setDiagnosticoAnterior(anterior)
      })
      .catch(() => {
        // fica o diagnóstico guardado no aparelho, se houver
      })
    return () => {
      vivo = false
    }
  }, [usuarioId])

  const salvarDiagnosticoDeHoje = useCallback(async () => {
    if (!diagnostico) return
    const paraSalvar = {
      nota: diagnostico.nota ?? null,
      faixa: diagnostico.faixa,
      motivos: diagnostico.motivos ?? [],
      proximoPasso: diagnostico.proximoPasso,
    }
    try {
      localStorage.setItem(
        CHAVE_DIAGNOSTICO_LOCAL,
        JSON.stringify({ ...paraSalvar, criadoEm: new Date().toISOString() }),
      )
    } catch {
      // sem espaço no aparelho: tenta só a nuvem
    }
    try {
      await salvarDiagnosticoAcademia(paraSalvar)
    } catch {
      // guardado no aparelho; a comparação funciona do mesmo jeito
    }
    setDiagnosticoSalvoHoje(true)
  }, [diagnostico])

  return {
    carregandoDados,
    resumo,
    diagnostico,
    aulasCasa,
    registros,
    registrosTodos,
    porAula,
    progresso,
    fonteProgresso,
    carregandoProgresso,
    salvarRegistro,
    diagnosticoAnterior,
    diagnosticoSalvoHoje,
    salvarDiagnosticoDeHoje,
  }
}

export type AcademiaDados = ReturnType<typeof useAcademia>

// ---------- Formatação defensiva (número, null ou texto do domínio) ----------

export function numeroOuNull(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null
}

export function fmtMoeda(valor: unknown): string {
  const n = numeroOuNull(valor)
  return n == null ? '—' : formatBRL(n)
}

export function fmtDias(valor: unknown): string {
  const n = numeroOuNull(valor)
  return n == null ? '—' : `${Math.round(n)} dia(s)`
}

export function fmtQuantidade(valor: unknown): string {
  if (Array.isArray(valor)) return String(valor.length)
  const n = numeroOuNull(valor)
  return n == null ? '—' : String(Math.round(n))
}

/** Taxa guardada como fração (0,12 = 12%). */
export function fmtPctFracao(valor: unknown): string {
  const n = numeroOuNull(valor)
  if (n == null) return '—'
  const pct = Math.abs(n) <= 1 ? n * 100 : n
  return `${pct.toFixed(0)}%`
}

/** Percentual já em pontos (12 = 12%); aceita fração se vier pequena demais. */
export function fmtPct(valor: unknown): string {
  const n = numeroOuNull(valor)
  if (n == null) return '—'
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

/** Nota do diagnóstico: mostra na escala em que ela vier (0–10 ou 0–100). */
export function fmtNota(valor: unknown): string {
  const n = numeroOuNull(valor)
  if (n == null) return 'sem nota ainda'
  if (n <= 10) return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/10`
  return `${Math.round(n)}/100`
}

/** Valor de destaque de uma aula: texto pronto do domínio ou número cru. */
export function fmtValorAula(valor: unknown): string {
  if (typeof valor === 'string') return valor
  const n = numeroOuNull(valor)
  if (n == null) return '—'
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}
