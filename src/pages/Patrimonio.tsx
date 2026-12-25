import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { CategoriaItemPatrimonial, ClassificacaoPatrimonial, ItemPatrimonial, TipoItemPatrimonial } from '../domain/types'
import { formatBRL } from '../domain/format'
import { calcularPatrimonio } from '../domain/indicadores'
import { contaTemMoedaEstrangeira } from '../domain/moeda'
import { Button, Card, FormError, Input, Label, PageHeader, Select, StatCard } from '../components/ui'
import clsx from 'clsx'

const CATEGORIAS_ATIVO: { value: CategoriaItemPatrimonial; label: string }[] = [
  { value: 'imovel', label: 'Imóvel' },
  { value: 'veiculo', label: 'Veículo' },
  { value: 'investimento', label: 'Investimento de longo prazo' },
  { value: 'outro', label: 'Outro' },
]

const CATEGORIAS_PASSIVO: { value: CategoriaItemPatrimonial; label: string }[] = [
  { value: 'financiamento', label: 'Financiamento (ex: imóvel)' },
  { value: 'emprestimo', label: 'Empréstimo' },
  { value: 'outro', label: 'Outro' },
]

const vazio: Omit<ItemPatrimonial, 'id'> = {
  nome: '',
  tipo: 'ativo',
  categoria: 'imovel',
  classificacao: 'nao_circulante',
  valor: 0,
  observacao: '',
}

export default function Patrimonio() {
  const itens = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const categoriasDisponiveis = form.tipo === 'ativo' ? CATEGORIAS_ATIVO : CATEGORIAS_PASSIVO
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const patrimonio =
    contas && lancamentos && itens ? calcularPatrimonio(contas, lancamentos, itens, cotacoes) : null

  async function salvar() {
    setErro(null)
    if (!form.nome.trim()) return setErro('Informe um nome.')
    if (!Number.isFinite(form.valor) || form.valor <= 0) return setErro('O valor deve ser maior que zero.')

    const payload: Omit<ItemPatrimonial, 'id'> = { ...form, observacao: form.observacao?.trim() || undefined }
    await db.transaction('rw', [db.itensPatrimoniais, db.auditoria], async () => {
      if (editandoId != null) {
        await db.itensPatrimoniais.update(editandoId, payload)
      } else {
        await db.itensPatrimoniais.add(payload)
      }
    })
    setEditandoId(null)
    setForm(vazio)
  }

  function editar(item: ItemPatrimonial) {
    setErro(null)
    setEditandoId(item.id!)
    setForm({
      nome: item.nome,
      tipo: item.tipo,
      categoria: item.categoria,
      classificacao: item.classificacao,
      valor: item.valor,
      observacao: item.observacao ?? '',
      taxaJurosMensal: item.taxaJurosMensal,
      valorOriginal: item.valorOriginal,
    })
  }

  async function excluir(id: number) {
    await db.transaction('rw', [db.itensPatrimoniais, db.auditoria], () => db.itensPatrimoniais.delete(id))
  }

  function mudarTipo(tipo: TipoItemPatrimonial) {
    const categorias = tipo === 'ativo' ? CATEGORIAS_ATIVO : CATEGORIAS_PASSIVO
    setForm({ ...form, tipo, categoria: categorias[0].value })
  }

  const ativos = (itens ?? []).filter((i) => i.tipo === 'ativo')
  const passivos = (itens ?? []).filter((i) => i.tipo === 'passivo')

  return (
    <div>
      <PageHeader
        title="Patrimônio"
        subtitle="O que a família tem (imóvel, carro, investimentos) e deve (financiamentos, empréstimos) além do dia a dia das contas."
      />

      {patrimonio && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Ativo total" value={formatBRL(patrimonio.ativoTotal)} tone="good" />
          <StatCard label="Passivo total" value={formatBRL(patrimonio.passivoTotal)} tone="critical" />
          <StatCard
            label="Patrimônio líquido"
            value={formatBRL(patrimonio.patrimonioLiquido)}
            tone={patrimonio.patrimonioLiquido >= 0 ? 'good' : 'critical'}
          />
        </div>
      )}

      <p className="mb-4 text-xs text-ink-secondary">
        As contas cadastradas em "Contas" já entram automaticamente no patrimônio (saldo positivo conta como ativo,
        saldo negativo — como fatura de cartão em aberto — conta como passivo). Aqui você cadastra o que não é uma
        conta do dia a dia: imóveis, veículos, financiamentos e empréstimos.
        {temMoedaEstrangeira && ' Contas em moeda estrangeira entram convertidas pra Reais pela cotação cadastrada em "Configurações".'}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <h3 className="mb-3 text-sm font-semibold text-ink">Ativos</h3>
            {ativos.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum ativo cadastrado.</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {ativos.map((item) => (
                  <li key={item.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{item.nome}</p>
                      <p className="text-xs text-ink-secondary">
                        {CATEGORIAS_ATIVO.find((c) => c.value === item.categoria)?.label} ·{' '}
                        {item.classificacao === 'circulante' ? 'Curto prazo' : 'Longo prazo'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-semibold tabular-nums text-ink">{formatBRL(item.valor)}</span>
                      <div className="flex gap-2 text-xs">
                        <button onClick={() => editar(item)} className="font-medium text-accent hover:underline">
                          Editar
                        </button>
                        <button
                          onClick={() => excluir(item.id!)}
                          className="font-medium text-ink-muted hover:text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold text-ink">Passivos (dívidas)</h3>
            {passivos.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma dívida de longo prazo cadastrada.</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {passivos.map((item) => (
                  <li key={item.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{item.nome}</p>
                      <p className="text-xs text-ink-secondary">
                        {CATEGORIAS_PASSIVO.find((c) => c.value === item.categoria)?.label} ·{' '}
                        {item.classificacao === 'circulante' ? 'Curto prazo' : 'Longo prazo'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-semibold tabular-nums text-[#d03b3b]">{formatBRL(item.valor)}</span>
                      <div className="flex gap-2 text-xs">
                        <button onClick={() => editar(item)} className="font-medium text-accent hover:underline">
                          Editar
                        </button>
                        <button
                          onClick={() => excluir(item.id!)}
                          className="font-medium text-ink-muted hover:text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar item' : 'Novo item'}
          </h3>
          <div className="space-y-3">
            <div>
              <Label>Tipo</Label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => mudarTipo('ativo')}
                  className={clsx(
                    'flex-1 rounded-md border px-3 py-2 text-sm font-medium',
                    form.tipo === 'ativo'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-hairline-strong text-ink-secondary',
                  )}
                >
                  Ativo
                </button>
                <button
                  type="button"
                  onClick={() => mudarTipo('passivo')}
                  className={clsx(
                    'flex-1 rounded-md border px-3 py-2 text-sm font-medium',
                    form.tipo === 'passivo'
                      ? 'border-red-600 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300'
                      : 'border-hairline-strong text-ink-secondary',
                  )}
                >
                  Passivo (dívida)
                </button>
              </div>
            </div>
            <div>
              <Label>Nome</Label>
              <Input
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                placeholder={form.tipo === 'ativo' ? 'Ex: Apartamento' : 'Ex: Financiamento do apartamento'}
              />
            </div>
            <div>
              <Label>Categoria</Label>
              <Select
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value as CategoriaItemPatrimonial })}
              >
                {categoriasDisponiveis.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Prazo</Label>
              <Select
                value={form.classificacao}
                onChange={(e) => setForm({ ...form, classificacao: e.target.value as ClassificacaoPatrimonial })}
              >
                <option value="nao_circulante">Longo prazo</option>
                <option value="circulante">Curto prazo (menos de 1 ano)</option>
              </Select>
            </div>
            <div>
              <Label>{form.tipo === 'ativo' ? 'Valor de mercado atual' : 'Saldo devedor atual'}</Label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={form.valor || ''}
                onChange={(e) => setForm({ ...form, valor: Number(e.target.value) })}
              />
            </div>
            {form.tipo === 'passivo' && (
              <>
                <div>
                  <Label>Taxa de juros mensal (%, opcional)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.taxaJurosMensal ?? ''}
                    onChange={(e) => setForm({ ...form, taxaJurosMensal: Number(e.target.value) })}
                  />
                  <p className="mt-1 text-xs text-ink-muted">Usada no Planejador de Dívidas pra priorizar por juros (Avalanche).</p>
                </div>
                <div>
                  <Label>Valor original da dívida (opcional)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.valorOriginal ?? ''}
                    onChange={(e) => setForm({ ...form, valorOriginal: Number(e.target.value) })}
                  />
                  <p className="mt-1 text-xs text-ink-muted">Pra acompanhar o progresso real de quanto já foi pago.</p>
                </div>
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
