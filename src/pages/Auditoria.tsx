import { Fragment, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { AcaoAuditoria, EntidadeAuditoria, RegistroAuditoria } from '../domain/types'
import { formatBRL } from '../domain/format'
import { Card, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

const ROTULO_ENTIDADE: Record<EntidadeAuditoria, string> = {
  lancamento: 'Lançamento',
  conta: 'Conta',
  meta: 'Meta',
  itemPatrimonial: 'Item de patrimônio',
}

const ROTULO_ACAO: Record<AcaoAuditoria, string> = { criar: 'Criou', editar: 'Editou', excluir: 'Excluiu' }

const CAMPOS_POR_ENTIDADE: Record<EntidadeAuditoria, Record<string, string>> = {
  lancamento: {
    descricao: 'Descrição',
    valor: 'Valor',
    data: 'Data',
    tipo: 'Tipo',
    categoriaId: 'Categoria',
    contaId: 'Conta',
    contaDestinoId: 'Conta destino',
    status: 'Status',
    titular: 'Titular',
    observacao: 'Observação',
    numeroParcela: 'Parcela',
  },
  conta: {
    nome: 'Nome',
    tipo: 'Tipo',
    saldoInicial: 'Saldo inicial',
    titular: 'Titular',
    cor: 'Cor',
    arquivada: 'Arquivada',
    classificacaoPatrimonial: 'Prazo',
    diaFechamentoFatura: 'Dia de fechamento',
    diaVencimentoFatura: 'Dia de vencimento',
    moeda: 'Moeda',
  },
  meta: { nome: 'Nome', contaId: 'Conta', valorAlvo: 'Valor alvo', dataAlvo: 'Data alvo', tipo: 'Tipo', prioridade: 'Prioridade' },
  itemPatrimonial: { nome: 'Nome', tipo: 'Tipo', categoria: 'Categoria', classificacao: 'Prazo', valor: 'Valor', observacao: 'Observação' },
}

const CAMPOS_MONETARIOS = new Set(['valor', 'valorAlvo', 'saldoInicial'])
const CAMPOS_IGNORADOS = new Set(['id'])

function corAcao(acao: AcaoAuditoria): string {
  if (acao === 'criar') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
  if (acao === 'excluir') return 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
  return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
}

export default function Auditoria() {
  const registros = useLiveQuery(() => db.auditoria.orderBy('quando').reverse().toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])

  const [filtroEntidade, setFiltroEntidade] = useState<EntidadeAuditoria | ''>('')
  const [filtroAcao, setFiltroAcao] = useState<AcaoAuditoria | ''>('')
  const [abertoId, setAbertoId] = useState<number | null>(null)

  const filtrados = useMemo(() => {
    return (registros ?? [])
      .filter((r) => !filtroEntidade || r.entidade === filtroEntidade)
      .filter((r) => !filtroAcao || r.acao === filtroAcao)
  }, [registros, filtroEntidade, filtroAcao])

  function nomeConta(id: unknown): string {
    return contas?.find((c) => c.id === id)?.nome ?? `#${id}`
  }
  function nomeCategoria(id: unknown): string {
    return categorias?.find((c) => c.id === id)?.nome ?? `#${id}`
  }

  function formatarValorCampo(entidade: EntidadeAuditoria, campo: string, valor: unknown): string {
    if (valor == null || valor === '') return '—'
    if (entidade === 'lancamento' && campo === 'contaId') return nomeConta(valor)
    if (entidade === 'lancamento' && campo === 'contaDestinoId') return nomeConta(valor)
    if (entidade === 'lancamento' && campo === 'categoriaId') return nomeCategoria(valor)
    if (entidade === 'meta' && campo === 'contaId') return nomeConta(valor)
    if (CAMPOS_MONETARIOS.has(campo) && typeof valor === 'number') return formatBRL(valor)
    if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não'
    if (Array.isArray(valor)) return valor.length === 0 ? '—' : valor.join(', ')
    return String(valor)
  }

  function camposParaMostrar(r: RegistroAuditoria): string[] {
    if (r.acao === 'editar') return r.camposAlterados ?? []
    const fonte = r.acao === 'excluir' ? r.valoresAntes : r.valoresDepois
    return Object.keys(fonte ?? {}).filter((c) => !CAMPOS_IGNORADOS.has(c))
  }

  return (
    <div>
      <PageHeader
        title="Trilha de Auditoria"
        subtitle="Histórico de criação, edição e exclusão de lançamentos, contas, metas e itens de patrimônio, gerado automaticamente."
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <Select value={filtroEntidade} onChange={(e) => setFiltroEntidade(e.target.value as EntidadeAuditoria | '')} className="w-52">
          <option value="">Todas as entidades</option>
          {(Object.keys(ROTULO_ENTIDADE) as EntidadeAuditoria[]).map((e) => (
            <option key={e} value={e}>
              {ROTULO_ENTIDADE[e]}
            </option>
          ))}
        </Select>
        <Select value={filtroAcao} onChange={(e) => setFiltroAcao(e.target.value as AcaoAuditoria | '')} className="w-40">
          <option value="">Todas as ações</option>
          {(Object.keys(ROTULO_ACAO) as AcaoAuditoria[]).map((a) => (
            <option key={a} value={a}>
              {ROTULO_ACAO[a]}
            </option>
          ))}
        </Select>
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="px-3 py-2">Quando</th>
              <th className="px-3 py-2">Ação</th>
              <th className="px-3 py-2">Entidade</th>
              <th className="px-3 py-2">Resumo</th>
              <th className="px-3 py-2">Operador</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {filtrados.map((r) => (
              <Fragment key={r.id}>
                <tr className="hover:bg-surface-2">
                  <td className="whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {new Date(r.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  </td>
                  <td className="px-3 py-2">
                    <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', corAcao(r.acao))}>{ROTULO_ACAO[r.acao]}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-secondary">{ROTULO_ENTIDADE[r.entidade]}</td>
                  <td className="px-3 py-2 font-medium text-ink">{r.resumo}</td>
                  <td className="px-3 py-2 text-ink-secondary">{r.operador}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      onClick={() => setAbertoId(abertoId === r.id ? null : r.id!)}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      {abertoId === r.id ? 'Ocultar' : 'Ver detalhes'}
                    </button>
                  </td>
                </tr>
                {abertoId === r.id && (
                  <tr>
                    <td colSpan={6} className="bg-surface-2/60 px-4 py-3">
                      <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                        {camposParaMostrar(r).map((campo) => {
                          const rotulo = CAMPOS_POR_ENTIDADE[r.entidade][campo] ?? campo
                          const antes = r.valoresAntes?.[campo]
                          const depois = r.valoresDepois?.[campo]
                          return (
                            <li key={campo} className="text-xs text-ink-secondary">
                              <span className="font-medium text-ink">{rotulo}:</span>{' '}
                              {r.acao === 'editar' ? (
                                <>
                                  {formatarValorCampo(r.entidade, campo, antes)}
                                  {' → '}
                                  {formatarValorCampo(r.entidade, campo, depois)}
                                </>
                              ) : (
                                formatarValorCampo(r.entidade, campo, r.acao === 'excluir' ? antes : depois)
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {filtrados.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                  Nenhum registro de auditoria ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <p className="mt-3 text-xs text-ink-muted">
        Gerado automaticamente a cada alteração — não existe nenhuma tela ou função no app pra editar ou apagar um
        registro já gravado aqui. O "operador" é só um rótulo livre definido em Configurações, não uma autenticação de
        verdade: como o app roda inteiramente no seu navegador, sem servidor, qualquer pessoa com acesso a este
        computador poderia alterar esse rótulo ou, com conhecimento técnico, inspecionar o banco local diretamente.
      </p>
    </div>
  )
}
