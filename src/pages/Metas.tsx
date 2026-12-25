import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Meta, TipoMeta } from '../domain/types'
import { chaveMes, formatBRL } from '../domain/format'
import { calcularProgressoMeta, simularAlocacaoMensal, ultimosMeses } from '../domain/reports'
import { apenasContasBRL, formatMoeda, moedaDaConta } from '../domain/moeda'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import { CATEGORICAL } from '../domain/palette'
import clsx from 'clsx'

const vazio: Omit<Meta, 'id'> = {
  nome: '',
  contaId: 0,
  valorAlvo: 0,
  dataAlvo: '',
  cor: CATEGORICAL[0],
  tipo: 'objetivo',
  prioridade: 10,
}

export default function Metas() {
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])

  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [valorDisponivel, setValorDisponivel] = useState(0)

  const mediaDespesasMensais = (() => {
    if (!lancamentos || !contas) return 0
    // 3 meses completos anteriores ao atual — ultimosMeses(4) inclui o mês corrente (ainda em andamento) na
    // última posição, e ele puxaria a média pra baixo se contasse (sobretudo no início do mês).
    const meses3Completos = ultimosMeses(4).slice(0, 3)
    const total = apenasContasBRL(contas, lancamentos)
      .filter((l) => l.status === 'realizado' && l.tipo === 'despesa' && meses3Completos.includes(chaveMes(l.data)))
      .reduce((a, l) => a + l.valor, 0)
    return total / 3
  })()

  async function salvar() {
    setErro(null)
    if (!form.nome.trim()) return setErro('Informe um nome para a meta.')
    if (!form.contaId) return setErro('Selecione a conta onde o dinheiro vai ficar guardado.')
    if (!Number.isFinite(form.valorAlvo) || form.valorAlvo <= 0) return setErro('O valor alvo deve ser maior que zero.')
    if (!form.dataAlvo) return setErro('Informe a data alvo.')

    await db.transaction('rw', [db.metas, db.auditoria], async () => {
      if (editandoId != null) {
        await db.metas.update(editandoId, form)
      } else {
        await db.metas.add(form)
      }
    })
    setEditandoId(null)
    setForm(vazio)
  }

  function editar(meta: Meta) {
    setErro(null)
    setEditandoId(meta.id!)
    setForm({
      nome: meta.nome,
      contaId: meta.contaId,
      valorAlvo: meta.valorAlvo,
      dataAlvo: meta.dataAlvo,
      cor: meta.cor,
      tipo: meta.tipo ?? 'objetivo',
      prioridade: meta.prioridade ?? 10,
    })
  }

  async function excluir(id: number) {
    await db.transaction('rw', [db.metas, db.auditoria], () => db.metas.delete(id))
  }

  function sugerirReserva() {
    if (mediaDespesasMensais <= 0) return
    setForm({ ...form, valorAlvo: Number((mediaDespesasMensais * 6).toFixed(2)) })
  }

  const contasProntas = (contas ?? []).length > 0
  const prontoParaCalcular = metas && contas && lancamentos
  const alocacao = prontoParaCalcular && valorDisponivel > 0 ? simularAlocacaoMensal(metas, contas, lancamentos, valorDisponivel) : []

  return (
    <div>
      <PageHeader
        title="Metas"
        subtitle="Reserva de emergência, viagens, grandes compras — como projetos com orçamento e prazo, priorizados."
      />

      {prontoParaCalcular && metas.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Simulador de alocação do mês</h3>
          <p className="mb-3 text-xs text-ink-secondary">
            Quanto vocês podem guardar esse mês? O valor é distribuído pelas metas em ordem de prioridade — a mais
            prioritária recebe primeiro.
          </p>
          <div className="mb-3 flex items-center gap-2">
            <Label>Disponível este mês</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={valorDisponivel || ''}
              onChange={(e) => setValorDisponivel(Number(e.target.value))}
              className="w-40"
            />
          </div>
          {alocacao.length > 0 && (
            <ul className="divide-y divide-hairline text-sm">
              {alocacao.map((a) => (
                <li key={a.meta.id} className="flex items-center justify-between py-1.5">
                  <span className="text-ink">{a.meta.nome}</span>
                  <span className={clsx('tabular-nums font-medium', a.alocado > 0 ? 'text-[#0ca30c]' : 'text-ink-muted')}>
                    {a.alocado > 0 ? formatBRL(a.alocado) : 'Sem sobra pra essa meta'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {!prontoParaCalcular ? null : metas.length === 0 ? (
            <Card>
              <p className="text-sm text-ink-secondary">Nenhuma meta cadastrada ainda.</p>
            </Card>
          ) : (
            [...metas]
              .sort((a, b) => a.prioridade - b.prioridade)
              .map((meta) => {
                const p = calcularProgressoMeta(meta, contas, lancamentos)
                return (
                  <Card key={meta.id}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-ink">
                          {meta.nome}
                          {meta.tipo === 'reserva_emergencia' && (
                            <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                              Reserva de emergência
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {p.conta ? `Guardado em: ${p.conta.nome}` : 'Conta vinculada não encontrada'} · Meta para{' '}
                          {new Date(meta.dataAlvo + 'T00:00:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })} ·
                          Prioridade {meta.prioridade}
                        </p>
                      </div>
                      <div className="flex gap-3 text-xs">
                        <button onClick={() => editar(meta)} className="font-medium text-accent hover:underline">
                          Editar
                        </button>
                        <button
                          onClick={() => excluir(meta.id!)}
                          className="font-medium text-ink-muted hover:text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-semibold tabular-nums text-ink">{formatMoeda(p.guardado, moedaDaConta(p.conta))}</span>
                        <span className="text-ink-muted">de {formatMoeda(meta.valorAlvo, moedaDaConta(p.conta))}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(2, p.percentual)}%`, backgroundColor: meta.cor }}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-secondary">
                      <span>{p.percentual.toFixed(0)}% concluído</span>
                      {p.faltam > 0 ? (
                        <span className={clsx(p.atrasada && 'font-medium text-[#d03b3b]')}>
                          {p.atrasada
                            ? `Faltam ${formatMoeda(p.faltam, moedaDaConta(p.conta))} — prazo já passou`
                            : `Faltam ${formatMoeda(p.faltam, moedaDaConta(p.conta))} · guarde ${formatMoeda(p.sugestaoMensal, moedaDaConta(p.conta))}/mês até o prazo`}
                        </span>
                      ) : (
                        <span className="font-medium text-[#0ca30c]">Meta atingida 🎉</span>
                      )}
                    </div>
                  </Card>
                )
              })
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar meta' : 'Nova meta'}
          </h3>

          {!contasProntas ? (
            <p className="text-sm text-ink-secondary">
              Cadastre antes uma conta em "Contas" (ex: "Poupança — Viagem") para guardar o dinheiro desta meta.
            </p>
          ) : (
            <div className="space-y-3">
              <div>
                <Label>Tipo</Label>
                <Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoMeta })}>
                  <option value="objetivo">Objetivo (viagem, compra, etc.)</option>
                  <option value="reserva_emergencia">Reserva de emergência</option>
                </Select>
              </div>
              <div>
                <Label>Nome</Label>
                <Input
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  placeholder={form.tipo === 'reserva_emergencia' ? 'Ex: Reserva de emergência' : 'Ex: Viagem para a praia'}
                />
              </div>
              <div>
                <Label>Conta onde o dinheiro fica guardado</Label>
                <Select value={form.contaId || ''} onChange={(e) => setForm({ ...form, contaId: Number(e.target.value) })}>
                  <option value="">Selecione</option>
                  {(contas ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
                <p className="mt-1 text-xs text-ink-muted">
                  Transfira dinheiro para essa conta em "Lançamentos" para fazer a meta progredir.
                </p>
              </div>
              <div>
                <Label>Valor alvo</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.valorAlvo || ''}
                  onChange={(e) => setForm({ ...form, valorAlvo: Number(e.target.value) })}
                />
                {form.tipo === 'reserva_emergencia' && mediaDespesasMensais > 0 && (
                  <button onClick={sugerirReserva} className="mt-1 text-xs font-medium text-accent hover:underline">
                    Sugerir 6x a despesa média mensal ({formatBRL(mediaDespesasMensais)}/mês) = {formatBRL(mediaDespesasMensais * 6)}
                  </button>
                )}
              </div>
              <div>
                <Label>Data alvo</Label>
                <Input type="date" value={form.dataAlvo} onChange={(e) => setForm({ ...form, dataAlvo: e.target.value })} />
              </div>
              <div>
                <Label>Prioridade (1 = mais prioritária)</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.prioridade}
                  onChange={(e) => setForm({ ...form, prioridade: Number(e.target.value) })}
                  className="w-24"
                />
              </div>
              <div>
                <Label>Cor</Label>
                <input
                  type="color"
                  value={form.cor}
                  onChange={(e) => setForm({ ...form, cor: e.target.value })}
                  className="h-9 w-16 rounded border border-hairline-strong"
                />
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
    </div>
  )
}
