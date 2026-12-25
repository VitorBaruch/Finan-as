import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { OrcamentoCategoria } from '../domain/types'
import { calcularProgressoOrcamentos } from '../domain/orcamento'
import { formatBRL, formatMesAno } from '../domain/format'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import { STATUS } from '../domain/palette'

const vazio: Omit<OrcamentoCategoria, 'id'> = { categoriaId: 0, valorLimite: 0 }

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

export default function Orcamento() {
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])

  const [mes, setMes] = useState(hoje().slice(0, 7))
  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')
  const categoriasSemOrcamento = categoriasDespesa.filter(
    (c) => !(orcamentos ?? []).some((o) => o.categoriaId === c.id && o.id !== editandoId),
  )

  const progresso =
    orcamentos && categorias && lancamentos ? calcularProgressoOrcamentos(orcamentos, categorias, lancamentos, mes) : []

  async function salvar() {
    setErro(null)
    if (!form.categoriaId) return setErro('Selecione uma categoria.')
    if (!Number.isFinite(form.valorLimite) || form.valorLimite <= 0) return setErro('O limite deve ser maior que zero.')

    if (editandoId != null) {
      await db.orcamentos.update(editandoId, form)
      setEditandoId(null)
    } else {
      await db.orcamentos.add(form)
    }
    setForm(vazio)
  }

  function editar(o: OrcamentoCategoria) {
    setErro(null)
    setEditandoId(o.id!)
    setForm({ categoriaId: o.categoriaId, valorLimite: o.valorLimite })
  }

  async function excluir(id: number) {
    await db.orcamentos.delete(id)
  }

  return (
    <div>
      <PageHeader
        title="Orçamento"
        subtitle="Defina um limite de gastos por categoria e acompanhe em tempo real quanto falta para estourar."
        action={
          <div>
            <Label>Mês</Label>
            <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-40" />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {progresso.length === 0 ? (
            <Card>
              <p className="text-sm text-ink-secondary">Nenhum orçamento cadastrado ainda.</p>
            </Card>
          ) : (
            progresso.map((p) => {
              const cor = p.status === 'estourado' ? STATUS.critical : p.status === 'atencao' ? STATUS.warning : STATUS.good
              return (
                <Card key={p.orcamento.id}>
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-medium text-ink">{p.categoria?.nome ?? 'Categoria removida'}</p>
                      <p className="text-xs text-ink-secondary">{formatMesAno(mes)}</p>
                    </div>
                    <div className="flex gap-3 text-xs">
                      <button onClick={() => editar(p.orcamento)} className="font-medium text-accent hover:underline">
                        Editar
                      </button>
                      <button
                        onClick={() => excluir(p.orcamento.id!)}
                        className="font-medium text-ink-muted hover:text-red-600 hover:underline"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-semibold tabular-nums text-ink">{formatBRL(p.gasto)}</span>
                      <span className="text-ink-muted">de {formatBRL(p.orcamento.valorLimite)}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, p.percentual))}%`, backgroundColor: cor }} />
                    </div>
                  </div>

                  <p className="mt-2 text-xs" style={{ color: cor }}>
                    {p.status === 'estourado'
                      ? `Estourou o orçamento em ${formatBRL(-p.restante)}`
                      : `Faltam ${formatBRL(p.restante)} (${(100 - p.percentual).toFixed(0)}% do limite)`}
                  </p>
                </Card>
              )
            })
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">{editandoId != null ? 'Editar orçamento' : 'Novo orçamento'}</h3>
          <div className="space-y-3">
            <div>
              <Label>Categoria de despesa</Label>
              <Select
                value={form.categoriaId || ''}
                onChange={(e) => setForm({ ...form, categoriaId: Number(e.target.value) })}
              >
                <option value="">Selecione</option>
                {(editandoId != null ? categoriasDespesa : categoriasSemOrcamento).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.grupo} · {c.nome}
                  </option>
                ))}
              </Select>
              {categoriasSemOrcamento.length === 0 && editandoId == null && (
                <p className="mt-1 text-xs text-ink-muted">Todas as categorias de despesa já têm orçamento.</p>
              )}
            </div>
            <div>
              <Label>Limite mensal</Label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={form.valorLimite || ''}
                onChange={(e) => setForm({ ...form, valorLimite: Number(e.target.value) })}
              />
              <p className="mt-1 text-xs text-ink-muted">Vale para todos os meses, até você editar ou remover.</p>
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
        </Card>
      </div>
    </div>
  )
}
