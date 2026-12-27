import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../db/db'
import { linhasExportacaoAvancado } from '../domain/avancadoAlertas'
import {
  normalizarEstadoAvancado,
  type EstadoAvancado,
} from '../domain/avancadoEstado'
import { useAuthNuvem } from './AuthContext'
import { supabase } from './supabaseClient'

/**
 * Persistência da frente "Usuário avançado": um objeto jsonb único.
 *
 * - Modo local (sem login ou sem nuvem): localStorage neste aparelho.
 * - Logado: upsert em `public.avancado_estado` (PK user_id, RLS dono +
 *   família: quem pode ver lê, quem pode lançar escreve — migração
 *   20261227_avancado.sql). O localStorage continua como cache para abrir
 *   rápido e funcionar offline; a nuvem vence quando está mais nova.
 * - Família: se já existe linha de alguém da família visível para você e
 *   você não tem linha própria, edita a da família (o RLS permite a quem
 *   pode lançar), em vez de criar uma segunda verdade.
 */

const CHAVE_CACHE = 'financas-familia:avancado:v1'
const TABELA = 'avancado_estado'

function lerCache(): EstadoAvancado | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const bruto = localStorage.getItem(CHAVE_CACHE)
    return bruto ? normalizarEstadoAvancado(JSON.parse(bruto)) : null
  } catch {
    return null
  }
}

function gravarCache(estado: EstadoAvancado) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CHAVE_CACHE, JSON.stringify(estado))
    }
  } catch {
    // Sem cache (modo privado etc.): a nuvem/local da sessão segue valendo.
  }
}

interface LinhaAvancado {
  user_id: string
  dados: unknown
  atualizado_em: string
}

export interface EstadoAvancadoHook {
  estado: EstadoAvancado
  carregando: boolean
  /** 'nuvem' quando logado e a linha remota foi lida/gravada; senão 'local'. */
  origem: 'local' | 'nuvem'
  salvar: (novo: EstadoAvancado) => void
  atualizar: (fn: (atual: EstadoAvancado) => EstadoAvancado) => void
}

export function useEstadoAvancado(): EstadoAvancadoHook {
  const { usuario } = useAuthNuvem()
  const [estado, setEstado] = useState<EstadoAvancado>(
    () => lerCache() ?? normalizarEstadoAvancado(null),
  )
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null)
  const carregando = Boolean(supabase && usuario && carregadoPara !== usuario.id)
  const [origem, setOrigem] = useState<'local' | 'nuvem'>('local')
  const donoRef = useRef<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const estadoRef = useRef(estado)
  useEffect(() => {
    estadoRef.current = estado
  }, [estado])

  const aplicarRemoto = useCallback((linha: LinhaAvancado) => {
    const remoto = normalizarEstadoAvancado(linha.dados)
    const local = estadoRef.current
    const remotoEm = remoto.atualizadoEm ?? linha.atualizado_em
    // A nuvem vence, exceto se este aparelho tem edição mais nova ainda
    // não subida (ex.: editou offline e reabriu).
    if (!local.atualizadoEm || (remotoEm && remotoEm >= local.atualizadoEm)) {
      donoRef.current = linha.user_id
      setEstado(remoto)
      gravarCache(remoto)
    } else {
      donoRef.current = linha.user_id
    }
    setOrigem('nuvem')
  }, [])

  useEffect(() => {
    if (!supabase || !usuario) return
    let vivo = true
    void supabase
      .from(TABELA)
      .select('user_id, dados, atualizado_em')
      .order('atualizado_em', { ascending: false })
      .limit(10)
      .then(({ data, error }) => {
        if (!vivo) return
        setCarregadoPara(usuario.id)
        if (error || !data || data.length === 0) {
          // Sem linha ainda: a primeira gravação cria a sua.
          donoRef.current = usuario.id
          if (!error) setOrigem('nuvem')
          return
        }
        const linhas = data as LinhaAvancado[]
        const minha = linhas.find((l) => l.user_id === usuario.id)
        aplicarRemoto(minha ?? linhas[0])
      })

    const canal = supabase
      .channel('avancado-estado')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: TABELA },
        (payload) => {
          const linha = payload.new as LinhaAvancado | undefined
          if (!linha?.user_id) return
          // Ignora o eco da própria gravação.
          const remoto = normalizarEstadoAvancado(linha.dados)
          if (remoto.atualizadoEm && remoto.atualizadoEm === estadoRef.current.atualizadoEm) return
          aplicarRemoto(linha)
        },
      )
      .subscribe()

    const cliente = supabase
    return () => {
      vivo = false
      void cliente.removeChannel(canal)
    }
  }, [usuario, aplicarRemoto])

  const salvar = useCallback(
    (novo: EstadoAvancado) => {
      const comCarimbo: EstadoAvancado = {
        ...novo,
        atualizadoEm: new Date().toISOString(),
      }
      estadoRef.current = comCarimbo
      setEstado(comCarimbo)
      gravarCache(comCarimbo)
      if (!supabase || !usuario) return
      const cliente = supabase
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        void cliente
          .from(TABELA)
          .upsert(
            {
              user_id: donoRef.current ?? usuario.id,
              dados: comCarimbo,
              atualizado_em: comCarimbo.atualizadoEm,
            },
            { onConflict: 'user_id' },
          )
          .then(({ error }) => {
            if (!error) setOrigem('nuvem')
          })
      }, 600)
    },
    [usuario],
  )

  const atualizar = useCallback(
    (fn: (atual: EstadoAvancado) => EstadoAvancado) => salvar(fn(estadoRef.current)),
    [salvar],
  )

  return { estado, carregando, origem, salvar, atualizar }
}

/**
 * Exportação completa em uma planilha só: as tabelas do dia a dia (Dexie)
 * + as abas da frente avançada. Complementa `exportarPlanilhaCompleta`
 * (domain/exportarPlanilha), que não conhece o estado avançado.
 */
export async function exportarTudoPlanilha(estado: EstadoAvancado): Promise<void> {
  const XLSX = await import('xlsx')
  const [contas, categorias, lancamentos, metas, itens, orcamentos, recorrentes] =
    await Promise.all([
      db.contas.toArray(),
      db.categorias.toArray(),
      db.lancamentos.toArray(),
      db.metas.toArray(),
      db.itensPatrimoniais.toArray(),
      db.orcamentos.toArray(),
      db.recorrentes.toArray(),
    ])
  const nomeConta = (id?: number) => contas.find((c) => c.id === id)?.nome ?? ''
  const nomeCategoria = (id?: number) => categorias.find((c) => c.id === id)?.nome ?? ''

  const wb = XLSX.utils.book_new()
  const aba = (nome: string, linhas: Record<string, string | number>[]) =>
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ '(sem registros)': '' }]),
      nome.slice(0, 31),
    )

  aba(
    'Lançamentos',
    lancamentos
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data))
      .map((l) => ({
        Data: l.data,
        Descrição: l.descricao,
        Tipo: l.tipo,
        Categoria: nomeCategoria(l.categoriaId),
        Conta: nomeConta(l.contaId),
        Valor: l.tipo === 'despesa' ? -l.valor : l.valor,
        Status: l.status,
      })),
  )
  aba('Contas', contas.map((c) => ({ Nome: c.nome, Tipo: c.tipo, 'Saldo inicial': c.saldoInicial, Titular: c.titular ?? '' })))
  aba('Plano de Contas', categorias.map((c) => ({ Nome: c.nome, Tipo: c.tipo, Grupo: c.grupo })))
  aba('Metas', metas.map((m) => ({ Nome: m.nome, 'Valor alvo': m.valorAlvo, 'Data alvo': m.dataAlvo })))
  aba('Patrimônio', itens.map((i) => ({ Nome: i.nome, Tipo: i.tipo, Categoria: i.categoria, Valor: i.valor })))
  aba('Orçamento', orcamentos.map((o) => ({ Categoria: nomeCategoria(o.categoriaId), 'Limite mensal': o.valorLimite })))
  aba(
    'Recorrências',
    recorrentes.map((r) => ({ Descrição: r.descricao, Tipo: r.tipo, Valor: r.valor, 'Dia do mês': r.diaDoMes, Ativa: r.ativo ? 'Sim' : 'Não' })),
  )
  for (const [nome, linhas] of Object.entries(linhasExportacaoAvancado(estado))) {
    aba(nome, linhas)
  }
  XLSX.writeFile(wb, `financas-familia-tudo-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
