import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { LancamentoRecorrente } from '../domain/types'
import { gerarLancamentosPendentes } from '../domain/recorrencia'
import { formatBRL } from '../domain/format'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

const vazio: Omit<LancamentoRecorrente, 'id'> = {
  descricao: '',
  valor: 0,
  tipo: 'despesa',
  categoriaId: 0,
  contaId: 0,
  titular: '',
  diaDoMes: 5,
  dataInicio: hoje(),
  totalParcelas: undefined,
  ativo: true,
}

export default function Recorrencias() {
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])

  const [form, setForm] = useState(vazio)
  const [ehParcelado, setEhParcelado] = useState(false)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const categoriasDoTipo = (categorias ?? []).filter((c) => c.tipo === form.tipo)

  function nomeCategoria(id: number) {
    return categorias?.find((c) => c.id === id)?.nome ?? '—'
  }
  function nomeConta(id: number) {
    return contas?.find((c) => c.id === id)?.nome ?? '—'
  }

  async function salvar() {
    setErro(null)
    if (!form.descricao.trim()) return setErro('Informe uma descrição.')
    if (!Number.isFinite(form.valor) || form.valor <= 0) return setErro('O valor deve ser maior que zero.')
    if (!form.categoriaId) return setErro('Selecione uma categoria.')
    if (!form.contaId) return setErro('Selecione uma conta.')
    if (!Number.isInteger(form.diaDoMes) || form.diaDoMes < 1 || form.diaDoMes > 31) return setErro('Dia do mês deve ser entre 1 e 31.')
    if (ehParcelado && (!form.totalParcelas || form.totalParcelas < 2)) {
      return setErro('Informe o número de parcelas (2 ou mais).')
    }

    const payload: Omit<LancamentoRecorrente, 'id'> = {
      ...form,
      titular: form.titular?.trim() || undefined,
      totalParcelas: ehParcelado ? form.totalParcelas : undefined,
    }

    if (editandoId != null) {
      await db.recorrentes.update(editandoId, payload)
      setEditandoId(null)
    } else {
      await db.recorrentes.add(payload)
    }
    await gerarLancamentosPendentes()
    setForm(vazio)
    setEhParcelado(false)
  }

  function editar(r: LancamentoRecorrente) {
    setErro(null)
    setEditandoId(r.id!)
    setEhParcelado(!!r.totalParcelas)
    setForm({
      descricao: r.descricao,
      valor: r.valor,
      tipo: r.tipo,
      categoriaId: r.categoriaId,
      contaId: r.contaId,
      titular: r.titular ?? '',
      diaDoMes: r.diaDoMes,
      dataInicio: r.dataInicio,
      totalParcelas: r.totalParcelas,
      ativo: r.ativo,
    })
  }

  async function alternarAtivo(r: LancamentoRecorrente) {
    await db.recorrentes.update(r.id!, { ativo: !r.ativo } as Partial<LancamentoRecorrente>)
  }

  async function excluir(id: number) {
    await db.recorrentes.delete(id)
  }

  const contasProntas = (contas ?? []).length > 0

  return (
    <div>
      <PageHeader
        title="Recorrências"
        subtitle="Assinaturas fixas e compras parceladas — os lançamentos dos próximos meses são gerados automaticamente, como previsto."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {(recorrentes ?? []).length === 0 ? (
            <Card>
              <p className="text-sm text-ink-secondary">Nenhuma recorrência cadastrada ainda.</p>
            </Card>
          ) : (
            (recorrentes ?? []).map((r) => (
              <Card key={r.id} className={clsx(!r.ativo && 'opacity-60')}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {r.descricao}
                      {r.totalParcelas && (
                        <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                          {r.totalParcelas}x
                        </span>
                      )}
                      {!r.ativo && (
                        <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                          Pausada
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {nomeCategoria(r.categoriaId)} · {nomeConta(r.contaId)} · todo dia {r.diaDoMes}
                    </p>
                  </div>
                  <span
                    className={clsx(
                      'text-sm font-semibold tabular-nums',
                      r.tipo === 'receita' ? 'text-[#0ca30c]' : 'text-[#d03b3b]',
                    )}
                  >
                    {formatBRL(r.valor)}
                  </span>
                </div>
                <div className="mt-3 flex gap-3 text-xs">
                  <button onClick={() => editar(r)} className="font-medium text-accent hover:underline">
                    Editar
                  </button>
                  <button onClick={() => alternarAtivo(r)} className="font-medium text-ink-secondary hover:underline">
                    {r.ativo ? 'Pausar' : 'Reativar'}
                  </button>
                  <button
                    onClick={() => excluir(r.id!)}
                    className="font-medium text-ink-muted hover:text-red-600 hover:underline"
                  >
                    Excluir
                  </button>
                </div>
              </Card>
            ))
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar recorrência' : 'Nova recorrência'}
          </h3>

          {!contasProntas ? (
            <p className="text-sm text-ink-secondary">Cadastre uma conta em "Contas" antes.</p>
          ) : (
            <div className="space-y-3">
              <div>
                <Label>Tipo</Label>
                <Select
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as 'receita' | 'despesa', categoriaId: 0 })}
                >
                  <option value="despesa">Despesa</option>
                  <option value="receita">Receita</option>
                </Select>
              </div>
              <div>
                <Label>Descrição</Label>
                <Input
                  value={form.descricao}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  placeholder="Ex: Netflix, Financiamento do celular"
                />
              </div>
              <div>
                <Label>Valor da parcela</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.valor || ''}
                  onChange={(e) => setForm({ ...form, valor: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Categoria</Label>
                <Select value={form.categoriaId || ''} onChange={(e) => setForm({ ...form, categoriaId: Number(e.target.value) })}>
                  <option value="">Selecione</option>
                  {categoriasDoTipo.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.grupo} · {c.nome}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Conta</Label>
                <Select value={form.contaId || ''} onChange={(e) => setForm({ ...form, contaId: Number(e.target.value) })}>
                  <option value="">Selecione</option>
                  {(contas ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Dia do mês</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={form.diaDoMes}
                    onChange={(e) => setForm({ ...form, diaDoMes: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>A partir de</Label>
                  <Input
                    type="date"
                    value={form.dataInicio}
                    onChange={(e) => setForm({ ...form, dataInicio: e.target.value })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={ehParcelado} onChange={(e) => setEhParcelado(e.target.checked)} />
                É uma compra parcelada (número fixo de vezes)
              </label>
              {ehParcelado && (
                <div>
                  <Label>Número de parcelas</Label>
                  <Input
                    type="number"
                    min={2}
                    value={form.totalParcelas ?? ''}
                    onChange={(e) => setForm({ ...form, totalParcelas: Number(e.target.value) })}
                  />
                </div>
              )}
              {!ehParcelado && <p className="text-xs text-ink-muted">Sem número de parcelas = assinatura indefinida, todo mês.</p>}

              <div>
                <Label>Titular (opcional)</Label>
                <Input
                  value={form.titular}
                  onChange={(e) => setForm({ ...form, titular: e.target.value })}
                  placeholder="Casal"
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
                      setEhParcelado(false)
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
