import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Categoria, TipoCategoria } from '../domain/types'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'

const vazio: Omit<Categoria, 'id'> = { nome: '', tipo: 'despesa', grupo: '', cor: '#2a78d6', ordem: 0, financeira: false }

export default function PlanoDeContas() {
  const categorias = useLiveQuery(() => db.categorias.orderBy('ordem').toArray(), [])
  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const grupos = useLiveQuery(async () => {
    const cats = categorias ?? []
    const porGrupo = new Map<string, Categoria[]>()
    for (const c of cats) {
      const lista = porGrupo.get(c.grupo) ?? []
      lista.push(c)
      porGrupo.set(c.grupo, lista)
    }
    return [...porGrupo.entries()]
  }, [categorias])

  async function salvar() {
    setErro(null)
    if (!form.nome.trim()) return setErro('Informe um nome para a categoria.')
    if (!form.grupo.trim()) return setErro('Informe o grupo (centro de custo).')

    if (editandoId != null) {
      await db.categorias.update(editandoId, form)
      setEditandoId(null)
    } else {
      await db.categorias.add(form)
    }
    setForm(vazio)
  }

  function editar(cat: Categoria) {
    setErro(null)
    setEditandoId(cat.id!)
    setForm({
      nome: cat.nome,
      tipo: cat.tipo,
      grupo: cat.grupo,
      cor: cat.cor,
      ordem: cat.ordem,
      financeira: cat.financeira ?? false,
      essencial: cat.essencial ?? false,
    })
  }

  async function excluir(id: number) {
    const emUso = await db.lancamentos.where('categoriaId').equals(id).count()
    if (emUso > 0) {
      alert('Esta categoria tem lançamentos vinculados e não pode ser excluída. Você pode editá-la.')
      return
    }
    await db.categorias.delete(id)
  }

  return (
    <div>
      <PageHeader
        title="Categorias (plano de contas)"
        subtitle="Como o gasto se classifica — a estrutura de categorias da família, como o plano de contas de uma empresa. Onde o dinheiro está é em Contas."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {(grupos ?? []).map(([grupo, cats]) => (
            <Card key={grupo}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">{grupo}</h3>
                <span className="text-xs text-ink-muted">
                  {cats[0].tipo === 'receita' ? 'Receita' : 'Despesa'}
                </span>
              </div>
              <ul className="divide-y divide-hairline">
                {cats.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.cor }} />
                      <span className="text-sm text-ink">{c.nome}</span>
                      {c.financeira && (
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                          Financeira
                        </span>
                      )}
                      {c.essencial && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                          Essencial
                        </span>
                      )}
                    </div>
                    <div className="flex gap-3">
                      <button onClick={() => editar(c)} className="text-xs font-medium text-accent hover:underline">
                        Editar
                      </button>
                      <button
                        onClick={() => excluir(c.id!)}
                        className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline"
                      >
                        Excluir
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          {(grupos ?? []).length === 0 && <p className="text-sm text-ink-secondary">Nenhuma categoria cadastrada.</p>}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar categoria' : 'Nova categoria'}
          </h3>
          <div className="space-y-3">
            <div>
              <Label>Nome</Label>
              <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex: Farmácia" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoCategoria })}>
                <option value="receita">Receita</option>
                <option value="despesa">Despesa</option>
              </Select>
            </div>
            <div>
              <Label>Grupo (centro de custo)</Label>
              <Input
                value={form.grupo}
                onChange={(e) => setForm({ ...form, grupo: e.target.value })}
                placeholder="Ex: Despesas Fixas"
                list="grupos-existentes"
              />
              <datalist id="grupos-existentes">
                {[...new Set((categorias ?? []).map((c) => c.grupo))].map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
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
            {form.tipo === 'despesa' && (
              <>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.financeira ?? false}
                    onChange={(e) => setForm({ ...form, financeira: e.target.checked })}
                  />
                  Despesa financeira (juros, cartão, empréstimos)
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.essencial ?? false}
                    onChange={(e) => setForm({ ...form, essencial: e.target.checked })}
                  />
                  Despesa fixa essencial (moradia, alimentação básica, saúde)
                </label>
                <p className="text-xs text-ink-muted">Usada no Planejador de Dívidas pra calcular a margem de segurança.</p>
              </>
            )}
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
