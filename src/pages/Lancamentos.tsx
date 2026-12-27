import { Fragment, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLocation, useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import type { Lancamento, StatusLancamento, TipoLancamento } from '../domain/types'
import { categoriaPermitidaNaConta, contaRestrita, filtrarPorVisao, titularesDisponiveis } from '../domain/reports'
import { privadoDeLancamento } from '../domain/casalFamilia'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { formatBRL } from '../domain/format'
import { descricoesRecentes, ultimoLancamentoComDescricao } from '../domain/sugestaoLancamento'
import { planejarAprendizadoCategoria, type PlanoAprendizadoCategoria } from '../domain/categorizacao'
import { formatarTags, parseTags, tagsDisponiveis } from '../domain/tags'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import { AnexoLancamento } from '../components/AnexoLancamento'
import clsx from 'clsx'

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

const vazio: Omit<Lancamento, 'id'> = {
  data: hoje(),
  descricao: '',
  valor: 0,
  tipo: 'despesa',
  categoriaId: undefined,
  contaId: 0,
  contaDestinoId: undefined,
  status: 'realizado',
  titular: '',
}

interface PrefillLancamento {
  tipo: TipoLancamento
  descricao: string
  valor: number
}

/**
 * Aprendizado feito ao corrigir a categoria de um lançamento: a regra já foi salva na hora,
 * os semelhantes previstos só mudam se a pessoa confirmar no aviso, e o desfazer volta tudo
 * (categoria do lançamento, regra e semelhantes aplicados) ao que era antes.
 */
interface AprendizadoCategoria {
  plano: PlanoAprendizadoCategoria
  lancamentoId: number
  descricao: string
  categoriaNovaId: number
  categoriaAnteriorId?: number
  regraCriadaId?: number
  /** Ids dos semelhantes previstos que a pessoa confirmou e foram recategorizados. */
  semelhantesAplicadosIds: number[]
  fase: 'confirmar-semelhantes' | 'concluido' | 'desfeito'
}

export default function Lancamentos() {
  const location = useLocation()
  const navigate = useNavigate()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.orderBy('data').reverse().toArray(), [])
  const anexos = useLiveQuery(() => db.anexos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])

  const { visao } = useVisao()
  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [filtroMes, setFiltroMes] = useState(hoje().slice(0, 7))
  const [filtroTag, setFiltroTag] = useState('')
  const [anexoAbertoId, setAnexoAbertoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tagsTexto, setTagsTexto] = useState('')
  const [divisaoAtiva, setDivisaoAtiva] = useState(false)
  const [linhasDivisao, setLinhasDivisao] = useState<{ titular: string; percentual: number }[]>([
    { titular: '', percentual: 50 },
    { titular: '', percentual: 50 },
  ])
  const [aprendizado, setAprendizado] = useState<AprendizadoCategoria | null>(null)
  const [prefillPendente, setPrefillPendente] = useState<PrefillLancamento | null>(
    (location.state as { prefill?: PrefillLancamento } | null)?.prefill ?? null,
  )
  // Toque para editar vindo de outra tela (ex.: movimento do dia na Hoje):
  // abre o formulário já preenchido com aquele lançamento.
  const [editarIdPendente, setEditarIdPendente] = useState<number | null>(
    (location.state as { editarId?: number } | null)?.editarId ?? null,
  )

  useEffect(() => {
    if (!prefillPendente || !categorias) return
    const categoriaSugerida = categorias.find(
      (c) => c.tipo === prefillPendente.tipo && c.nome.toLowerCase() === prefillPendente.descricao.toLowerCase(),
    )
    setForm({
      ...vazio,
      tipo: prefillPendente.tipo,
      descricao: prefillPendente.descricao,
      valor: prefillPendente.valor,
      categoriaId: categoriaSugerida?.id,
    })
    setPrefillPendente(null)
    navigate(location.pathname, { replace: true })
  }, [prefillPendente, categorias, location.pathname, navigate])

  useEffect(() => {
    if (editarIdPendente == null || !lancamentos) return
    const alvo = lancamentos.find((l) => l.id === editarIdPendente)
    setEditarIdPendente(null)
    navigate(location.pathname, { replace: true })
    if (!alvo) return
    setFiltroMes(alvo.data.slice(0, 7))
    editar(alvo)
    window.scrollTo({ top: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editarIdPendente, lancamentos, location.pathname, navigate])

  // Repetir último: ao digitar uma descrição igual a um lançamento anterior, preenche categoria/conta/valor/titular
  // com o que foi usado da última vez — só quando esses campos ainda estão nos valores padrão (não sobrescreve o
  // que a pessoa já escolheu manualmente).
  const [ultimaSugestaoLancamento, setUltimaSugestaoLancamento] = useState<Partial<Lancamento> | null>(null)
  useEffect(() => {
    if (editandoId != null || !lancamentos || form.tipo === 'transferencia') return
    const match = ultimoLancamentoComDescricao(form.descricao, lancamentos)
    if (!match || match.tipo !== form.tipo) return

    setForm((atual) => ({
      ...atual,
      categoriaId:
        atual.categoriaId === undefined || atual.categoriaId === ultimaSugestaoLancamento?.categoriaId
          ? match.categoriaId
          : atual.categoriaId,
      contaId: atual.contaId === 0 || atual.contaId === ultimaSugestaoLancamento?.contaId ? match.contaId : atual.contaId,
      valor: atual.valor === 0 || atual.valor === ultimaSugestaoLancamento?.valor ? match.valor : atual.valor,
      titular:
        !atual.titular || atual.titular === ultimaSugestaoLancamento?.titular ? (match.titular ?? atual.titular) : atual.titular,
    }))
    setUltimaSugestaoLancamento({ categoriaId: match.categoriaId, contaId: match.contaId, valor: match.valor, titular: match.titular })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.descricao, form.tipo, editandoId, lancamentos])

  const contaSelecionada = (contas ?? []).find((c) => c.id === form.contaId)
  const categoriasDoTipo = (categorias ?? [])
    .filter((c) => c.tipo === form.tipo)
    .filter((c) => form.tipo !== 'despesa' || !contaSelecionada || categoriaPermitidaNaConta(contaSelecionada, c.id))

  const titulares = titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? [])
  const tags = tagsDisponiveis(lancamentos ?? [])

  const listaFiltrada = useMemo(() => {
    return filtrarPorVisao(lancamentos ?? [], contas ?? [], visao)
      .filter((l) => l.data.startsWith(filtroMes))
      .filter((l) => !filtroTag || (l.tags ?? []).includes(filtroTag))
  }, [lancamentos, filtroMes, filtroTag, contas, visao])

  const totalFiltroTag = useMemo(() => {
    if (!filtroTag) return 0
    return listaFiltrada.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0)
  }, [listaFiltrada, filtroTag])

  function nomeConta(id?: number) {
    return contas?.find((c) => c.id === id)?.nome ?? '—'
  }
  function nomeCategoria(id?: number) {
    return categorias?.find((c) => c.id === id)?.nome ?? '—'
  }

  function contagemAnexos(lancamentoId: number) {
    return (anexos ?? []).filter((a) => a.lancamentoId === lancamentoId).length
  }

  async function salvar() {
    setErro(null)

    if (!form.descricao.trim()) return setErro('Informe uma descrição.')
    if (!Number.isFinite(form.valor) || form.valor <= 0) return setErro('O valor deve ser maior que zero.')
    if (!form.data) return setErro('Informe a data.')
    if (!form.contaId) return setErro(form.tipo === 'transferencia' ? 'Selecione a conta de origem.' : 'Selecione a conta.')
    if (form.tipo !== 'transferencia' && !form.categoriaId) return setErro('Selecione uma categoria.')
    if (form.tipo === 'transferencia' && !form.contaDestinoId) return setErro('Selecione a conta de destino.')
    if (form.tipo === 'transferencia' && form.contaDestinoId === form.contaId) {
      return setErro('A conta de destino precisa ser diferente da conta de origem.')
    }
    if (form.tipo === 'despesa' && contaSelecionada && !categoriaPermitidaNaConta(contaSelecionada, form.categoriaId)) {
      return setErro('Essa conta só aceita despesas de categorias específicas. Escolha uma categoria permitida.')
    }

    let divisaoPersonalizada: Lancamento['divisaoPersonalizada']
    if (divisaoAtiva && form.tipo === 'despesa') {
      const linhasValidas = linhasDivisao.filter((l) => l.titular.trim())
      if (linhasValidas.length < 2) return setErro('Informe pelo menos duas pessoas na divisão personalizada.')
      const soma = linhasValidas.reduce((a, l) => a + l.percentual, 0)
      if (Math.round(soma) !== 100) return setErro(`As porcentagens da divisão somam ${soma}%, precisam somar 100%.`)
      divisaoPersonalizada = linhasValidas.map((l) => ({ titular: l.titular.trim(), percentual: l.percentual }))
    }

    const payload: Omit<Lancamento, 'id'> = {
      ...form,
      categoriaId: form.tipo === 'transferencia' ? undefined : form.categoriaId,
      contaDestinoId: form.tipo === 'transferencia' ? form.contaDestinoId : undefined,
      titular: form.titular?.trim() || undefined,
      // Conta privada: o lançamento nasce privado da mesma pessoa,
      // senão a família via o gasto sem ver a conta.
      privadoDe: privadoDeLancamento(contas ?? [], form),
      tags: parseTags(tagsTexto),
      divisaoPersonalizada,
    }

    let aprendizadoNovo: AprendizadoCategoria | null = null
    await db.transaction('rw', [db.lancamentos, db.regrasCategorizacao, db.auditoria], async () => {
      if (editandoId != null) {
        const original = await db.lancamentos.get(editandoId)
        await db.lancamentos.update(editandoId, payload)
        // Corrigiu a categoria (ex.: lançamento do banco/importado caiu na categoria errada):
        // aprende a regra na hora, na mesma transação. Os semelhantes previstos NÃO mudam aqui —
        // só depois da confirmação no aviso; realizado antigo nunca é recategorizado neste fluxo.
        if (
          original &&
          payload.tipo !== 'transferencia' &&
          payload.categoriaId != null &&
          payload.categoriaId !== original.categoriaId
        ) {
          const [regras, todos, contasDb, categoriasDb] = await Promise.all([
            db.regrasCategorizacao.toArray(),
            db.lancamentos.toArray(),
            db.contas.toArray(),
            db.categorias.toArray(),
          ])
          const plano = planejarAprendizadoCategoria({
            corrigido: { ...original, ...payload, id: editandoId, categoriaAnteriorId: original.categoriaId },
            lancamentos: todos,
            regras,
            categorias: categoriasDb,
            contas: contasDb,
          })
          if (plano) {
            let regraCriadaId: number | undefined
            if (plano.regraAcao === 'criar' && plano.palavraChave) {
              regraCriadaId = await db.regrasCategorizacao.add({
                palavraChave: plano.palavraChave,
                categoriaId: payload.categoriaId,
                ativa: true,
              })
            } else if (plano.regraAcao === 'atualizar' && plano.regraExistente?.id != null) {
              await db.regrasCategorizacao.update(plano.regraExistente.id, {
                categoriaId: payload.categoriaId,
                ativa: true,
              })
            }
            aprendizadoNovo = {
              plano,
              lancamentoId: editandoId,
              descricao: payload.descricao,
              categoriaNovaId: payload.categoriaId,
              categoriaAnteriorId: original.categoriaId,
              regraCriadaId,
              semelhantesAplicadosIds: [],
              fase: plano.semelhantesPendentes.length > 0 ? 'confirmar-semelhantes' : 'concluido',
            }
          }
        }
      } else {
        await db.lancamentos.add(payload)
      }
    })
    if (aprendizadoNovo) setAprendizado(aprendizadoNovo)
    setEditandoId(null)
    setForm({ ...vazio, contaId: form.contaId })
    setTagsTexto('')
    setDivisaoAtiva(false)
    setLinhasDivisao([
      { titular: '', percentual: 50 },
      { titular: '', percentual: 50 },
    ])
  }

  function editar(l: Lancamento) {
    setErro(null)
    setEditandoId(l.id!)
    setForm({
      data: l.data,
      descricao: l.descricao,
      valor: l.valor,
      tipo: l.tipo,
      categoriaId: l.categoriaId,
      contaId: l.contaId,
      contaDestinoId: l.contaDestinoId,
      status: l.status,
      titular: l.titular ?? '',
    })
    setTagsTexto(formatarTags(l.tags))
    if (l.divisaoPersonalizada && l.divisaoPersonalizada.length > 0) {
      setDivisaoAtiva(true)
      setLinhasDivisao(l.divisaoPersonalizada.map((d) => ({ ...d })))
    } else {
      setDivisaoAtiva(false)
      setLinhasDivisao([
        { titular: '', percentual: 50 },
        { titular: '', percentual: 50 },
      ])
    }
  }

  async function excluir(id: number) {
    // Cascateia pros anexos: sem isso, o comprovante fica órfão no IndexedDB pra sempre (nunca mais aparece em lugar nenhum, mas nunca é liberado).
    await db.transaction('rw', [db.lancamentos, db.anexos, db.auditoria], async () => {
      await db.lancamentos.delete(id)
      await db.anexos.where('lancamentoId').equals(id).delete()
    })
  }

  function proximaData(dataISO: string): string {
    const [ano, mes, dia] = dataISO.split('-').map(Number)
    const ultimoDiaDoMesAlvo = new Date(ano, mes + 1, 0).getDate()
    const dataAlvo = new Date(ano, mes, Math.min(dia, ultimoDiaDoMesAlvo))
    return `${dataAlvo.getFullYear()}-${String(dataAlvo.getMonth() + 1).padStart(2, '0')}-${String(dataAlvo.getDate()).padStart(2, '0')}`
  }

  async function duplicarParaProximoMes(l: Lancamento) {
    const novaData = proximaData(l.data)
    const { id: _id, recorrenteId: _recorrenteId, numeroParcela: _numeroParcela, ...copia } = l
    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.add({ ...copia, data: novaData, status: 'previsto' }),
    )
    setFiltroMes(novaData.slice(0, 7))
  }

  async function alternarStatus(l: Lancamento) {
    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.update(l.id!, { status: l.status === 'previsto' ? 'realizado' : 'previsto' } as Partial<Lancamento>),
    )
  }

  /** Confirmação da pessoa: recategoriza só os semelhantes que continuam previstos. */
  async function aplicarNosSemelhantes() {
    if (!aprendizado) return
    const aplicadosIds: number[] = []
    await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
      for (const semelhante of aprendizado.plano.semelhantesPendentes) {
        const atual = await db.lancamentos.get(semelhante.lancamentoId)
        // Reconfere na hora de aplicar: se virou realizado (ou já mudou de categoria), não mexe.
        if (!atual || atual.status !== 'previsto' || atual.categoriaId === aprendizado.categoriaNovaId) continue
        await db.lancamentos.update(semelhante.lancamentoId, {
          categoriaId: aprendizado.categoriaNovaId,
        } as Partial<Lancamento>)
        aplicadosIds.push(semelhante.lancamentoId)
      }
    })
    setAprendizado({ ...aprendizado, semelhantesAplicadosIds: aplicadosIds, fase: 'concluido' })
  }

  /** Desfaz o aprendizado inteiro: categoria do lançamento, regra e semelhantes aplicados. */
  async function desfazerAprendizado() {
    if (!aprendizado) return
    await db.transaction('rw', [db.lancamentos, db.regrasCategorizacao, db.auditoria], async () => {
      const atual = await db.lancamentos.get(aprendizado.lancamentoId)
      if (atual && atual.categoriaId === aprendizado.categoriaNovaId) {
        await db.lancamentos.update(aprendizado.lancamentoId, {
          categoriaId: aprendizado.categoriaAnteriorId,
        } as Partial<Lancamento>)
      }
      for (const semelhante of aprendizado.plano.semelhantesPendentes) {
        if (!aprendizado.semelhantesAplicadosIds.includes(semelhante.lancamentoId)) continue
        const lancamento = await db.lancamentos.get(semelhante.lancamentoId)
        if (lancamento && lancamento.categoriaId === aprendizado.categoriaNovaId) {
          await db.lancamentos.update(semelhante.lancamentoId, {
            categoriaId: semelhante.categoriaAnteriorId,
          } as Partial<Lancamento>)
        }
      }
      if (aprendizado.regraCriadaId != null) {
        await db.regrasCategorizacao.delete(aprendizado.regraCriadaId)
      } else if (aprendizado.plano.regraAcao === 'atualizar' && aprendizado.plano.regraExistente?.id != null) {
        await db.regrasCategorizacao.update(aprendizado.plano.regraExistente.id, {
          categoriaId: aprendizado.plano.regraExistente.categoriaId,
          ativa: aprendizado.plano.regraExistente.ativa,
        })
      }
    })
    setAprendizado({ ...aprendizado, fase: 'desfeito' })
  }

  const contasProntas = (contas ?? []).length > 0

  const rotuloConfianca = (nivel: PlanoAprendizadoCategoria['nivel']) =>
    nivel === 'certa' ? 'confiança alta' : nivel === 'provavel' ? 'confiança média' : 'confiança baixa'

  return (
    <div className={aprendizado ? 'pb-72 lg:pb-0' : undefined}>
      <PageHeader title="Lançamentos" subtitle="Receitas, despesas e transferências entre contas." />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Label>Mês</Label>
              <Input type="month" value={filtroMes} onChange={(e) => setFiltroMes(e.target.value)} className="w-40" />
            </div>
            {visao !== VISAO_CASAL && (
              <p className="text-xs text-ink-secondary">
                Mostrando só lançamentos de <strong>{visao}</strong> (mude a visão na barra lateral).
              </p>
            )}
            {tags.length > 0 && (
              <div className="flex items-center gap-2">
                <Label>Tag</Label>
                <Select value={filtroTag} onChange={(e) => setFiltroTag(e.target.value)} className="w-40">
                  <option value="">Todas</option>
                  {tags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {filtroTag && (
              <p className="text-xs text-ink-secondary">
                Total em despesas com <strong>#{filtroTag}</strong>: {formatBRL(totalFiltroTag)}
              </p>
            )}
          </div>

          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-3 py-2">Categoria / Conta</th>
                  <th className="px-3 py-2 text-right">Valor</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {listaFiltrada.map((l) => (
                  <Fragment key={l.id}>
                  <tr className="hover:bg-surface-2">
                    <td className="whitespace-nowrap px-3 py-2 text-ink-secondary">
                      {new Date(l.data + 'T00:00:00').toLocaleDateString('pt-BR')}
                    </td>
                    <td className="px-3 py-2 font-medium text-ink">
                      {l.descricao}
                      {(l.tags ?? []).length > 0 && (
                        <span className="ml-2 inline-flex flex-wrap gap-1">
                          {(l.tags ?? []).map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                            >
                              #{t}
                            </span>
                          ))}
                        </span>
                      )}
                      {l.divisaoPersonalizada && l.divisaoPersonalizada.length > 0 && (
                        <span
                          className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                          title={l.divisaoPersonalizada.map((d) => `${d.titular}: ${d.percentual}%`).join(' · ')}
                        >
                          {l.divisaoPersonalizada.map((d) => `${d.percentual}%`).join('/')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-ink-secondary">
                      {l.tipo === 'transferencia'
                        ? `${nomeConta(l.contaId)} → ${nomeConta(l.contaDestinoId)}`
                        : `${nomeCategoria(l.categoriaId)} · ${nomeConta(l.contaId)}`}
                    </td>
                    <td
                      className={clsx(
                        'whitespace-nowrap px-3 py-2 text-right tabular-nums font-medium',
                        l.tipo === 'receita' && 'text-[#0ca30c]',
                        l.tipo === 'despesa' && 'text-[#d03b3b]',
                        l.tipo === 'transferencia' && 'text-ink-secondary',
                      )}
                    >
                      {l.tipo === 'despesa' ? '-' : l.tipo === 'receita' ? '+' : ''}
                      {formatMoeda(l.valor, moedaDaConta(contas?.find((c) => c.id === l.contaId)))}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        onClick={() => alternarStatus(l)}
                        className={clsx(
                          'rounded-full px-2 py-0.5 text-xs font-medium',
                          l.status === 'realizado'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
                        )}
                      >
                        {l.status === 'realizado' ? 'Realizado' : 'Previsto'}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {l.tipo !== 'transferencia' && (
                        <button
                          onClick={() => duplicarParaProximoMes(l)}
                          className="mr-2 text-xs font-medium text-ink-secondary hover:text-accent hover:underline"
                          title="Repete este lançamento no mês seguinte, como previsto"
                        >
                          Repetir
                        </button>
                      )}
                      <button
                        onClick={() => setAnexoAbertoId(anexoAbertoId === l.id ? null : l.id!)}
                        className={clsx(
                          'mr-2 text-xs font-medium hover:underline',
                          contagemAnexos(l.id!) > 0 ? 'text-accent' : 'text-ink-secondary hover:text-accent',
                        )}
                        title="Anexar comprovante (recibo, nota fiscal, print de PIX)"
                      >
                        Anexo{contagemAnexos(l.id!) > 0 ? ` (${contagemAnexos(l.id!)})` : ''}
                      </button>
                      <button onClick={() => editar(l)} className="mr-2 text-xs font-medium text-accent hover:underline">
                        Editar
                      </button>
                      <button
                        onClick={() => excluir(l.id!)}
                        className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                  {anexoAbertoId === l.id && (
                    <tr>
                      <td colSpan={6} className="p-0">
                        <AnexoLancamento lancamentoId={l.id!} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
                {listaFiltrada.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                      Nenhum lançamento neste mês.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        </div>

        <Card className="h-fit lg:w-56 lg:shrink-0">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar lançamento' : 'Novo lançamento'}
          </h3>

          {!contasProntas ? (
            <p className="text-sm text-ink-secondary">Cadastre uma conta em "Contas" antes de lançar.</p>
          ) : (
            <div className="space-y-3">
              <div>
                <Label>Tipo</Label>
                <Select
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoLancamento, categoriaId: undefined })}
                >
                  <option value="despesa">Despesa</option>
                  <option value="receita">Receita</option>
                  <option value="transferencia">Transferência entre contas</option>
                </Select>
              </div>
              <div>
                <Label>Descrição</Label>
                <Input
                  value={form.descricao}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  placeholder="Ex: Supermercado"
                  list="descricoes-lancamento"
                />
                <datalist id="descricoes-lancamento">
                  {(lancamentos ? descricoesRecentes(lancamentos) : []).map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Data</Label>
                  <Input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
                </div>
                <div>
                  <Label>Valor ({moedaDaConta(contaSelecionada)})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.valor || ''}
                    onChange={(e) => setForm({ ...form, valor: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <Label>{form.tipo === 'transferencia' ? 'Conta de origem' : 'Conta'}</Label>
                <Select
                  value={form.contaId || ''}
                  onChange={(e) => {
                    const novaContaId = Number(e.target.value)
                    const novaConta = (contas ?? []).find((c) => c.id === novaContaId)
                    const categoriaAindaValida =
                      form.tipo !== 'despesa' || !novaConta || categoriaPermitidaNaConta(novaConta, form.categoriaId)
                    setForm({ ...form, contaId: novaContaId, categoriaId: categoriaAindaValida ? form.categoriaId : undefined })
                  }}
                >
                  <option value="">Selecione</option>
                  {(contas ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {contaRestrita(c) ? ' (uso restrito)' : ''}
                    </option>
                  ))}
                </Select>
              </div>

              {form.tipo !== 'transferencia' ? (
                <div>
                  <Label>Categoria</Label>
                  <Select
                    value={form.categoriaId ?? ''}
                    onChange={(e) => setForm({ ...form, categoriaId: Number(e.target.value) })}
                  >
                    <option value="">Selecione</option>
                    {categoriasDoTipo.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.grupo} · {c.nome}
                      </option>
                    ))}
                  </Select>
                  {form.tipo === 'despesa' && contaSelecionada && contaRestrita(contaSelecionada) && (
                    <p className="mt-1 text-xs text-violet-600">
                      Esta conta só aceita despesas nas categorias permitidas.
                    </p>
                  )}
                </div>
              ) : null}

              {form.tipo === 'transferencia' && (
                <div>
                  <Label>Conta de destino</Label>
                  <Select
                    value={form.contaDestinoId ?? ''}
                    onChange={(e) => setForm({ ...form, contaDestinoId: Number(e.target.value) })}
                  >
                    <option value="">Selecione</option>
                    {(contas ?? [])
                      .filter((c) => c.id !== form.contaId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                  </Select>
                  {form.contaDestinoId &&
                    moedaDaConta(contaSelecionada) !== moedaDaConta((contas ?? []).find((c) => c.id === form.contaDestinoId)) && (
                      <p className="mt-1 text-xs text-violet-600">
                        Contas em moedas diferentes: o valor digitado é usado sem conversão nos dois lados (ex:
                        transferir "100" debita 100 {moedaDaConta(contaSelecionada)} e credita 100{' '}
                        {moedaDaConta((contas ?? []).find((c) => c.id === form.contaDestinoId))}).
                      </p>
                    )}
                </div>
              )}

              <div>
                <Label>Titular (opcional)</Label>
                <Input
                  value={form.titular}
                  onChange={(e) => setForm({ ...form, titular: e.target.value })}
                  placeholder={contaSelecionada?.titular || 'Casal'}
                  list="titulares-lancamento"
                />
                <datalist id="titulares-lancamento">
                  {titulares.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div>
                <Label>Tags (opcional)</Label>
                <Input
                  value={tagsTexto}
                  onChange={(e) => setTagsTexto(e.target.value)}
                  placeholder="Ex: #mercado #pet"
                  list="tags-lancamento"
                />
                <datalist id="tags-lancamento">
                  {tags.map((t) => (
                    <option key={t} value={`#${t}`} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-ink-muted">
                  Pra cruzar despesas além da categoria — ex: uma compra de mercado que também tem coisa de pet.
                </p>
              </div>

              {form.tipo === 'despesa' && (
                <div className="border-t border-hairline pt-3">
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={divisaoAtiva} onChange={(e) => setDivisaoAtiva(e.target.checked)} />
                    Dividir esta despesa entre pessoas específicas
                  </label>
                  {divisaoAtiva && (
                    <div className="mt-2 space-y-2 rounded-md border border-hairline p-2">
                      {linhasDivisao.map((linha, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <Input
                            value={linha.titular}
                            onChange={(e) => {
                              const novas = [...linhasDivisao]
                              novas[i] = { ...novas[i], titular: e.target.value }
                              setLinhasDivisao(novas)
                            }}
                            placeholder="Pessoa"
                            list="titulares-lancamento"
                            className="flex-1"
                          />
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={linha.percentual}
                            onChange={(e) => {
                              const novas = [...linhasDivisao]
                              novas[i] = { ...novas[i], percentual: Number(e.target.value) }
                              setLinhasDivisao(novas)
                            }}
                            className="w-16"
                          />
                          <span className="text-xs text-ink-muted">%</span>
                          {linhasDivisao.length > 2 && (
                            <button
                              onClick={() => setLinhasDivisao(linhasDivisao.filter((_, idx) => idx !== i))}
                              className="text-xs text-ink-muted hover:text-red-600"
                              title="Remover"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        onClick={() => setLinhasDivisao([...linhasDivisao, { titular: '', percentual: 0 }])}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        + Adicionar pessoa
                      </button>
                      <p
                        className={clsx(
                          'text-xs',
                          Math.round(linhasDivisao.reduce((a, l) => a + l.percentual, 0)) === 100
                            ? 'text-ink-muted'
                            : 'font-medium text-[#d03b3b]',
                        )}
                      >
                        Soma: {linhasDivisao.reduce((a, l) => a + l.percentual, 0)}% (precisa ser 100%)
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label>Status</Label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StatusLancamento })}>
                  <option value="realizado">Realizado</option>
                  <option value="previsto">Previsto (planejado)</option>
                </Select>
              </div>

              <FormError>{erro}</FormError>

              <div className="flex gap-2 pt-1">
                <Button onClick={salvar}>{editandoId != null ? 'Salvar' : 'Adicionar'}</Button>
                {editandoId != null && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setErro(null)
                      setEditandoId(null)
                      setForm(vazio)
                      setTagsTexto('')
                      setDivisaoAtiva(false)
                      setLinhasDivisao([
                        { titular: '', percentual: 50 },
                        { titular: '', percentual: 50 },
                      ])
                    }}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {aprendizado && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 rounded-3xl border border-hairline bg-surface/95 px-4 py-3 shadow-[0_18px_40px_-12px_rgb(15_23_42/0.35)] backdrop-blur lg:sticky lg:inset-x-auto lg:bottom-4 lg:mt-6"
        >
          <div className="mx-auto max-w-3xl">
            {aprendizado.fase === 'desfeito' ? (
              <p className="text-sm text-ink">
                Desfeito: voltei “{aprendizado.descricao}” para{' '}
                {aprendizado.categoriaAnteriorId != null
                  ? nomeCategoria(aprendizado.categoriaAnteriorId)
                  : 'sem categoria'}
                {aprendizado.regraCriadaId != null && ' e apaguei a regra aprendida'}
                {aprendizado.plano.regraAcao === 'atualizar' && ' e restaurei a regra como era'}
                {aprendizado.semelhantesAplicadosIds.length > 0 &&
                  ` e os ${aprendizado.semelhantesAplicadosIds.length} previsto(s) que tinham mudado`}
                .
              </p>
            ) : (
              <>
                <p className="text-sm text-ink">
                  {aprendizado.plano.palavraChave == null ? (
                    <>
                      Não deu para aprender uma regra de “{aprendizado.descricao}” (descrição genérica
                      demais).
                    </>
                  ) : aprendizado.plano.regraAcao === 'criar' ? (
                    <>
                      Aprendi: “{aprendizado.plano.palavraChave}” →{' '}
                      <strong>{nomeCategoria(aprendizado.categoriaNovaId)}</strong> ·{' '}
                      {rotuloConfianca(aprendizado.plano.nivel)} (você corrigiu na mão). Vale para os
                      próximos lançamentos parecidos.
                    </>
                  ) : aprendizado.plano.regraAcao === 'atualizar' ? (
                    <>
                      Atualizei a regra “{aprendizado.plano.palavraChave}” para{' '}
                      <strong>{nomeCategoria(aprendizado.categoriaNovaId)}</strong> ·{' '}
                      {rotuloConfianca(aprendizado.plano.nivel)} (você corrigiu na mão).
                    </>
                  ) : (
                    <>
                      Você já tinha a regra “{aprendizado.plano.palavraChave}” →{' '}
                      <strong>{nomeCategoria(aprendizado.categoriaNovaId)}</strong> ·{' '}
                      {rotuloConfianca(aprendizado.plano.nivel)}; nada novo para aprender.
                    </>
                  )}
                </p>

                {aprendizado.fase === 'confirmar-semelhantes' && (
                  <>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {aprendizado.plano.semelhantesPendentes.length} lançamento(s) previsto(s)
                      parecido(s) ainda{' '}
                      {aprendizado.plano.semelhantesPendentes.length === 1 ? 'está' : 'estão'} em outra
                      categoria ou sem categoria. Aplicar {nomeCategoria(aprendizado.categoriaNovaId)}{' '}
                      {aprendizado.plano.semelhantesPendentes.length === 1 ? 'nele' : 'neles'} também?
                      {aprendizado.plano.semelhantesPendentes.some((s) => s.deRecorrencia) &&
                        ' Nos de recorrência, muda só esta ocorrência.'}
                    </p>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-semibold text-accent">
                        Ver os {aprendizado.plano.semelhantesPendentes.length} previsto(s)
                      </summary>
                      <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-xs text-ink-secondary">
                        {aprendizado.plano.semelhantesPendentes.map((semelhante) => (
                          <li key={semelhante.lancamentoId}>
                            {new Date(semelhante.data + 'T00:00:00').toLocaleDateString('pt-BR')} ·{' '}
                            {semelhante.descricao} · {formatBRL(semelhante.valor)} ·{' '}
                            {semelhante.categoriaAnteriorId != null
                              ? nomeCategoria(semelhante.categoriaAnteriorId)
                              : 'sem categoria'}{' '}
                            → {nomeCategoria(aprendizado.categoriaNovaId)} ·{' '}
                            {rotuloConfianca(semelhante.nivel)} ({semelhante.motivo})
                            {semelhante.deRecorrencia && ' · só esta ocorrência, a recorrência não muda'}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </>
                )}

                {aprendizado.fase === 'concluido' && aprendizado.semelhantesAplicadosIds.length > 0 && (
                  <p className="mt-1 text-sm text-ink-secondary">
                    Pronto: {aprendizado.semelhantesAplicadosIds.length} previsto(s) atualizado(s) para{' '}
                    {nomeCategoria(aprendizado.categoriaNovaId)}.
                  </p>
                )}

                {aprendizado.plano.realizadosSemelhantesIgnorados > 0 && (
                  <p className="mt-1 text-xs text-ink-muted">
                    {aprendizado.plano.realizadosSemelhantesIgnorados} lançamento(s) já realizado(s)
                    parecido(s) não{' '}
                    {aprendizado.plano.realizadosSemelhantesIgnorados === 1 ? 'foi mexido' : 'foram mexidos'}
                    .
                  </p>
                )}
              </>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {aprendizado.fase === 'confirmar-semelhantes' && (
                <Button className="min-h-11 flex-1 py-3 text-base sm:flex-none sm:text-sm" onClick={aplicarNosSemelhantes}>
                  Aplicar nos {aprendizado.plano.semelhantesPendentes.length} previsto(s)
                </Button>
              )}
              {aprendizado.fase !== 'desfeito' && (
                <Button
                  variant="secondary"
                  className="min-h-11 flex-1 py-3 text-base font-semibold sm:flex-none sm:text-sm"
                  onClick={desfazerAprendizado}
                >
                  Desfazer
                </Button>
              )}
              <Button
                variant="secondary"
                className="min-h-11 flex-1 py-3 text-base sm:flex-none sm:text-sm"
                onClick={() => setAprendizado(null)}
              >
                {aprendizado.fase === 'confirmar-semelhantes'
                  ? aprendizado.plano.regraAcao === 'nenhuma'
                    ? 'Não aplicar'
                    : 'Só a regra'
                  : 'Fechar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
