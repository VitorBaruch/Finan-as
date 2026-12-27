import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { RegraCategorizacao } from '../domain/types'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'
import FilaCategorizacao from '../components/FilaCategorizacao'

const vazio: Omit<RegraCategorizacao, 'id'> = { palavraChave: '', categoriaId: 0, ativa: true }

export default function Regras() {
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])

  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  function nomeCategoria(id: number) {
    return categorias?.find((c) => c.id === id)?.nome ?? '—'
  }

  async function salvar() {
    setErro(null)
    if (!form.palavraChave.trim()) return setErro('Informe a palavra-chave a procurar na descrição.')
    if (!form.categoriaId) return setErro('Selecione a categoria.')

    const payload: Omit<RegraCategorizacao, 'id'> = { ...form, palavraChave: form.palavraChave.trim() }
    if (editandoId != null) {
      await db.regrasCategorizacao.update(editandoId, payload)
      setEditandoId(null)
    } else {
      await db.regrasCategorizacao.add(payload)
    }
    setForm(vazio)
  }

  function editar(r: RegraCategorizacao) {
    setErro(null)
    setEditandoId(r.id!)
    setForm({ palavraChave: r.palavraChave, categoriaId: r.categoriaId, ativa: r.ativa })
  }

  async function excluir(id: number) {
    await db.regrasCategorizacao.delete(id)
  }

  async function alternarAtiva(r: RegraCategorizacao) {
    await db.regrasCategorizacao.update(r.id!, { ativa: !r.ativa } as Partial<RegraCategorizacao>)
  }

  return (
    <div>
      <PageHeader
        title="Regras de Categorização"
        subtitle='Compra que entra do banco ou do extrato é categorizada sozinha: pela sua regra, pela memória da loja (mesmo nome ou mesmo CNPJ que você já classificou) e pelo nome conhecido (supermercado, posto, farmácia). Corrigiu uma vez, eu aprendo a regra para as próximas.'
      />
      <div className="mb-6">
        <FilaCategorizacao />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {(regras ?? []).length === 0 ? (
            <Card>
              <p className="text-sm text-ink-secondary">Nenhuma regra cadastrada ainda.</p>
            </Card>
          ) : (
            <Card className="overflow-hidden p-0">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2">Palavra-chave</th>
                    <th className="px-4 py-2">Categoria</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {(regras ?? []).map((r) => (
                    <tr key={r.id} className={clsx(!r.ativa && 'opacity-50')}>
                      <td className="px-4 py-2 font-medium text-ink">"{r.palavraChave}"</td>
                      <td className="px-4 py-2 text-ink-secondary">{nomeCategoria(r.categoriaId)}</td>
                      <td className="px-4 py-2">
                        <button
                          onClick={() => alternarAtiva(r)}
                          className={clsx(
                            'rounded-full px-2 py-0.5 text-xs font-medium',
                            r.ativa
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-surface-2 text-ink-secondary',
                          )}
                        >
                          {r.ativa ? 'Ativa' : 'Pausada'}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        <button onClick={() => editar(r)} className="mr-3 text-xs font-medium text-accent hover:underline">
                          Editar
                        </button>
                        <button
                          onClick={() => excluir(r.id!)}
                          className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">{editandoId != null ? 'Editar regra' : 'Nova regra'}</h3>
          <div className="space-y-3">
            <div>
              <Label>Palavra-chave</Label>
              <Input
                value={form.palavraChave}
                onChange={(e) => setForm({ ...form, palavraChave: e.target.value })}
                placeholder="Ex: uber, ifood, farmacia"
              />
              <p className="mt-1 text-xs text-ink-muted">Não faz diferença maiúscula/minúscula.</p>
            </div>
            <div>
              <Label>Categoria</Label>
              <Select value={form.categoriaId || ''} onChange={(e) => setForm({ ...form, categoriaId: Number(e.target.value) })}>
                <option value="">Selecione</option>
                {(categorias ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.tipo === 'receita' ? 'Receita' : 'Despesa'} · {c.grupo} · {c.nome}
                  </option>
                ))}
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
