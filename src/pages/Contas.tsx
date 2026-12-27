import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { ClassificacaoPatrimonial, ContaFinanceira, Moeda, TipoConta } from '../domain/types'
import { contaRestrita, saldoConta, titularesDisponiveis } from '../domain/reports'
import { formatMoeda, moedaDaConta, NOME_MOEDA, temCotacao } from '../domain/moeda'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import { mesclarContas } from '../cloud/contasMescla'
import { useAuthNuvem } from '../cloud/AuthContext'

const TIPOS: { value: TipoConta; label: string }[] = [
  { value: 'corrente', label: 'Conta Corrente' },
  { value: 'poupanca', label: 'Poupança' },
  { value: 'carteira', label: 'Carteira (dinheiro)' },
  { value: 'cartao', label: 'Cartão de Crédito' },
  { value: 'investimento', label: 'Investimento' },
]

const vazio: Omit<ContaFinanceira, 'id'> = {
  nome: '',
  tipo: 'corrente',
  saldoInicial: 0,
  cor: '#2a78d6',
  titular: '',
  categoriasPermitidasIds: [],
  classificacaoPatrimonial: 'circulante',
  diaFechamentoFatura: 1,
  diaVencimentoFatura: 10,
  moeda: 'BRL',
}

export default function Contas() {
  const { usuario } = useAuthNuvem()
  const todasContas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categoriasDespesa = useLiveQuery(() => db.categorias.where('tipo').equals('despesa').toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const [form, setForm] = useState(vazio)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [restringir, setRestringir] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [mesclandoId, setMesclandoId] = useState<number | null>(null)
  const [destinoMescla, setDestinoMescla] = useState('')
  const [executandoMescla, setExecutandoMescla] = useState(false)
  const [avisoMescla, setAvisoMescla] = useState('')

  const listaContas = (todasContas ?? []).filter((c) => !c.arquivada)
  const titulares = titularesDisponiveis(todasContas ?? [], lancamentos ?? [], titularesCadastrados ?? [])

  async function salvar() {
    setErro(null)
    if (!form.nome.trim()) return setErro('Informe um nome para a conta.')
    if (!Number.isFinite(form.saldoInicial)) return setErro('Saldo inicial inválido.')
    if (restringir && (form.categoriasPermitidasIds ?? []).length === 0) {
      return setErro('Selecione ao menos uma categoria permitida, ou desmarque a restrição de uso.')
    }
    if (form.tipo === 'cartao') {
      const fechamentoValido = Number.isInteger(form.diaFechamentoFatura) && form.diaFechamentoFatura! >= 1 && form.diaFechamentoFatura! <= 31
      const vencimentoValido = Number.isInteger(form.diaVencimentoFatura) && form.diaVencimentoFatura! >= 1 && form.diaVencimentoFatura! <= 31
      if (!fechamentoValido || !vencimentoValido) return setErro('Dia de fechamento e vencimento devem ser entre 1 e 31.')
    }

    const payload: Omit<ContaFinanceira, 'id'> = {
      ...form,
      titular: form.titular?.trim() || undefined,
      categoriasPermitidasIds: restringir ? form.categoriasPermitidasIds : [],
    }
    await db.transaction('rw', [db.contas, db.lancamentos, db.auditoria], async () => {
      if (editandoId != null) {
        const anterior = await db.contas.get(editandoId)
        await db.contas.update(editandoId, payload)
        // Conta privada esconde também os lançamentos dela (origem ou
        // destino); desmarcar devolve os que estavam privados dela.
        // Sem a cascata, a família não via a conta, mas via cada gasto.
        if (anterior && anterior.privadoDe !== payload.privadoDe) {
          const dela = await db.lancamentos
            .filter((l) => l.contaId === editandoId || l.contaDestinoId === editandoId)
            .toArray()
          for (const l of dela) {
            if (payload.privadoDe && !l.privadoDe) {
              await db.lancamentos.update(l.id!, { privadoDe: payload.privadoDe })
            } else if (!payload.privadoDe && l.privadoDe === anterior.privadoDe) {
              await db.lancamentos.update(l.id!, { privadoDe: undefined })
            }
          }
        }
      } else {
        await db.contas.add(payload)
      }
    })
    setEditandoId(null)
    setForm(vazio)
    setRestringir(false)
  }

  function editar(conta: ContaFinanceira) {
    setErro(null)
    setEditandoId(conta.id!)
    setForm({
      nome: conta.nome,
      tipo: conta.tipo,
      saldoInicial: conta.saldoInicial,
      cor: conta.cor,
      titular: conta.titular ?? '',
      categoriasPermitidasIds: conta.categoriasPermitidasIds ?? [],
      classificacaoPatrimonial: conta.classificacaoPatrimonial ?? 'circulante',
      diaFechamentoFatura: conta.diaFechamentoFatura ?? 1,
      diaVencimentoFatura: conta.diaVencimentoFatura ?? 10,
      moeda: conta.moeda ?? 'BRL',
      privadoDe: conta.privadoDe,
    })
    setRestringir(contaRestrita(conta))
  }

  async function arquivar(id: number) {
    await db.transaction('rw', [db.contas, db.auditoria], () => db.contas.update(id, { arquivada: true }))
  }

  function alternarCategoria(id: number) {
    const atuais = form.categoriasPermitidasIds ?? []
    const proximas = atuais.includes(id) ? atuais.filter((c) => c !== id) : [...atuais, id]
    setForm({ ...form, categoriasPermitidasIds: proximas })
  }

  return (
    <div>
      <PageHeader
        title="Contas"
        subtitle="Onde o dinheiro da família está: bancos, carteira, cartões. Titulares se editam em Configurações → Titulares."
      />
      {avisoMescla && (
        <p className="mb-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {avisoMescla}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {listaContas.map((conta) => (
              <Card key={conta.id}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-medium text-ink">{conta.nome}</p>
                    <p className="text-xs text-ink-secondary">{TIPOS.find((t) => t.value === conta.tipo)?.label}</p>
                  </div>
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: conta.cor }} />
                </div>
                <p className="mt-3 text-lg font-semibold tabular-nums text-ink">
                  {lancamentos ? formatMoeda(saldoConta(conta, lancamentos), moedaDaConta(conta)) : '—'}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {conta.titular && (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                      {conta.titular}
                    </span>
                  )}
                  {contaRestrita(conta) && (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                      Uso restrito
                    </span>
                  )}
                  {conta.classificacaoPatrimonial === 'nao_circulante' && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                      Longo prazo
                    </span>
                  )}
                  {moedaDaConta(conta) !== 'BRL' && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                      {moedaDaConta(conta)}
                    </span>
                  )}
                  {moedaDaConta(conta) !== 'BRL' && !temCotacao(moedaDaConta(conta), cotacoes ?? []) && (
                    <span
                      className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300"
                      title='Sem cotação cadastrada — configure em "Configurações" pra essa conta entrar corretamente nos totais em Reais'
                    >
                      Sem cotação
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => editar(conta)} className="text-xs font-medium text-accent hover:underline">
                    Editar
                  </button>
                  <button
                    onClick={() => {
                      setMesclandoId(mesclandoId === conta.id ? null : conta.id!)
                      setDestinoMescla('')
                      setAvisoMescla('')
                    }}
                    className="text-xs font-medium text-ink-muted hover:text-accent hover:underline"
                  >
                    Mesclar em outra conta
                  </button>
                  <button
                    onClick={() => arquivar(conta.id!)}
                    className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline"
                  >
                    Arquivar
                  </button>
                </div>
                {mesclandoId === conta.id && (
                  <div className="mt-3 space-y-2 border-t border-hairline pt-3">
                    <Label>{conta.nome} é a mesma conta que qual outra?</Label>
                    <Select value={destinoMescla} onChange={(e) => setDestinoMescla(e.target.value)}>
                      <option value="">Escolha a conta que fica…</option>
                      {listaContas
                        .filter((outra) => outra.id !== conta.id)
                        .map((outra) => (
                          <option key={outra.id} value={outra.id}>
                            {outra.nome}
                            {outra.titular ? ` (${outra.titular})` : ''}
                          </option>
                        ))}
                    </Select>
                    <p className="text-xs text-ink-muted">
                      Os lançamentos de {conta.nome} passam para a conta escolhida, o saldo inicial
                      soma (o saldo total não muda), a conexão do banco passa a apontar para ela e{' '}
                      {conta.nome} some. Nenhum lançamento é apagado.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={executandoMescla || !destinoMescla}
                        onClick={async () => {
                          setExecutandoMescla(true)
                          setErro(null)
                          try {
                            const destino = listaContas.find((c) => c.id === Number(destinoMescla))
                            const r = await mesclarContas(conta.id!, Number(destinoMescla))
                            setMesclandoId(null)
                            setAvisoMescla(
                              `${conta.nome} foi mesclada em ${destino?.nome ?? 'outra conta'}: ` +
                                `${r.lancamentos} lançamento(s), ${r.recorrentes} recorrência(s) e ${r.metas} meta(s) movidos.`,
                            )
                          } catch (err) {
                            setErro(err instanceof Error ? err.message : 'Não foi possível mesclar agora.')
                          } finally {
                            setExecutandoMescla(false)
                          }
                        }}
                      >
                        {executandoMescla ? 'Mesclando…' : 'Mesclar contas'}
                      </Button>
                      <Button variant="secondary" disabled={executandoMescla} onClick={() => setMesclandoId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            ))}
            {listaContas.length === 0 && (
              <p className="text-sm text-ink-secondary">Nenhuma conta cadastrada ainda.</p>
            )}
          </div>
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {editandoId != null ? 'Editar conta' : 'Nova conta'}
          </h3>
          <div className="space-y-3">
            <div>
              <Label>Nome</Label>
              <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex: Nubank" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoConta })}>
                {TIPOS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Moeda</Label>
              <Select value={form.moeda ?? 'BRL'} onChange={(e) => setForm({ ...form, moeda: e.target.value as Moeda })}>
                {(Object.keys(NOME_MOEDA) as Moeda[]).map((m) => (
                  <option key={m} value={m}>
                    {m} — {NOME_MOEDA[m]}
                  </option>
                ))}
              </Select>
              {form.moeda && form.moeda !== 'BRL' && (
                <p className="mt-1 text-xs text-ink-muted">
                  Pensado pra viagens/investimentos no exterior. Cadastre a cotação em "Configurações" pra essa conta
                  entrar corretamente nos totais consolidados em Reais.
                </p>
              )}
            </div>
            <div>
              <Label>Saldo inicial ({form.moeda ?? 'BRL'})</Label>
              <Input
                type="number"
                step="0.01"
                value={form.saldoInicial}
                onChange={(e) => setForm({ ...form, saldoInicial: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label>Titular (opcional)</Label>
              <Input
                value={form.titular}
                onChange={(e) => setForm({ ...form, titular: e.target.value })}
                placeholder="Ex: Você, Cônjuge..."
                list="titulares-existentes"
              />
              <datalist id="titulares-existentes">
                {titulares.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <label className="flex items-start gap-2 text-sm text-ink-secondary">
              <input type="checkbox" className="mt-1" disabled={!usuario} checked={!!form.privadoDe} onChange={(e) => setForm({ ...form, privadoDe: e.target.checked ? usuario?.id : undefined })} />
              <span>Conta privada: só eu vejo na nuvem. Família e consultor não veem esta conta nem os lançamentos dela (marcar/desmarcar vale também para os que já existem). Cópia já baixada em outro aparelho some na próxima atualização dele. Sem login, fica só neste aparelho.</span>
            </label>
            <div>
              <Label>Cor</Label>
              <input
                type="color"
                value={form.cor}
                onChange={(e) => setForm({ ...form, cor: e.target.value })}
                className="h-9 w-16 rounded border border-hairline-strong"
              />
            </div>
            {form.tipo === 'cartao' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Dia do fechamento</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={form.diaFechamentoFatura ?? ''}
                    onChange={(e) => setForm({ ...form, diaFechamentoFatura: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>Dia do vencimento</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={form.diaVencimentoFatura ?? ''}
                    onChange={(e) => setForm({ ...form, diaVencimentoFatura: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
            <div>
              <Label>Prazo (para os indicadores de liquidez)</Label>
              <Select
                value={form.classificacaoPatrimonial}
                onChange={(e) => setForm({ ...form, classificacaoPatrimonial: e.target.value as ClassificacaoPatrimonial })}
              >
                <option value="circulante">Curto prazo (acesso rápido)</option>
                <option value="nao_circulante">Longo prazo (resgate demorado)</option>
              </Select>
            </div>

            <div className="border-t border-hairline pt-3">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={restringir} onChange={(e) => setRestringir(e.target.checked)} />
                Restringir uso a categorias específicas (ex: VR/VA)
              </label>
              {restringir && (
                <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-md border border-hairline p-2">
                  {(categoriasDespesa ?? []).length === 0 && (
                    <p className="text-xs text-ink-muted">Cadastre categorias de despesa primeiro.</p>
                  )}
                  {(categoriasDespesa ?? []).map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs text-ink-secondary">
                      <input
                        type="checkbox"
                        checked={(form.categoriasPermitidasIds ?? []).includes(c.id!)}
                        onChange={() => alternarCategoria(c.id!)}
                      />
                      {c.grupo} · {c.nome}
                    </label>
                  ))}
                </div>
              )}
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
                    setRestringir(false)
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
