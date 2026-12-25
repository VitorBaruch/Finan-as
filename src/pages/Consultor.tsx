import { Fragment, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { conferirSenha, definirSenha, existeSenhaConfigurada, removerSenha } from '../domain/senhaLocal'
import { calcularDiagnosticoCfo, type EntradaDiagnosticoCfo } from '../utils/cfoDiagnostics'
import { useConsultorBranding } from '../contexts/ConsultorBrandingContext'
import { formatBRL } from '../domain/format'
import type { ConsultorTenant } from '../domain/types'
import { Button, Card, FormError, Input, Label, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

function hoje() {
  return new Date().toISOString()
}

export default function Consultor() {
  const [carregando, setCarregando] = useState(true)
  const [temSenha, setTemSenha] = useState(false)
  const [desbloqueado, setDesbloqueado] = useState(false)
  const [senhaDigitada, setSenhaDigitada] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    existeSenhaConfigurada().then((existe) => {
      setTemSenha(existe)
      setCarregando(false)
    })
  }, [])

  async function entrar() {
    setErro(null)
    if (await conferirSenha(senhaDigitada)) {
      setDesbloqueado(true)
      setSenhaDigitada('')
    } else {
      setErro('Senha incorreta.')
    }
  }

  async function configurarSenha() {
    setErro(null)
    if (novaSenha.trim().length < 4) return setErro('Use uma senha com pelo menos 4 caracteres.')
    await definirSenha(novaSenha.trim())
    setNovaSenha('')
    setTemSenha(true)
    setDesbloqueado(true)
  }

  if (carregando) return null

  if (!desbloqueado) {
    return (
      <div>
        <PageHeader title="Painel do Consultor" subtitle="Área reservada — Fase B2B." />
        <Card className="mx-auto max-w-md">
          {!temSenha ? (
            <>
              <h3 className="mb-2 text-sm font-semibold text-ink">Configurar senha de acesso</h3>
              <p className="mb-3 text-xs text-ink-secondary">
                Ainda não há senha definida pra esta área. Escolha uma — ela fica só neste navegador.
              </p>
              <Label>Nova senha</Label>
              <Input type="password" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} className="mb-3" />
              <FormError>{erro}</FormError>
              <Button onClick={configurarSenha} className="w-full">
                Definir senha e entrar
              </Button>
            </>
          ) : (
            <>
              <h3 className="mb-2 text-sm font-semibold text-ink">Senha de acesso</h3>
              <Label>Senha</Label>
              <Input
                type="password"
                value={senhaDigitada}
                onChange={(e) => setSenhaDigitada(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && entrar()}
                className="mb-3"
              />
              <FormError>{erro}</FormError>
              <Button onClick={entrar} className="w-full">
                Entrar
              </Button>
            </>
          )}
        </Card>
        <p className="mx-auto mt-4 max-w-md text-center text-xs text-ink-muted">
          Essa senha só protege contra abrir a tela sem querer — como o app não tem servidor, ela fica salva neste
          navegador e não impede alguém com acesso técnico ao computador de contornar essa trava.
        </p>
      </div>
    )
  }

  return <PainelConsultorDesbloqueado onSair={() => setDesbloqueado(false)} />
}

type Aba = 'clientes' | 'metas' | 'marca'

const ABAS: { id: Aba; label: string }[] = [
  { id: 'clientes', label: 'Clientes' },
  { id: 'metas', label: 'Metas atribuídas' },
  { id: 'marca', label: 'Marca (White-Label)' },
]

function PainelConsultorDesbloqueado({ onSair }: { onSair: () => void }) {
  const [aba, setAba] = useState<Aba>('clientes')

  function sairEDesligarSenha() {
    removerSenha()
    onSair()
  }

  return (
    <div>
      <PageHeader title="Painel do Consultor" subtitle="Gestão de clientes, metas e marca — Fase B2B." />

      <div className="mb-6 rounded-md border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
        <strong>Isto ainda não é um painel multi-cliente de verdade.</strong> Hoje existe uma única base de dados
        local (a deste navegador) — cadastrar um "cliente" aqui só guarda um nome numa lista, não cria uma cópia
        separada dos dados dele. Os números financeiros de cada cliente abaixo são digitados manualmente por você
        (ex: depois de uma conversa), não sincronizados automaticamente do app dele. As metas atribuídas ficam
        salvas como anotação aqui — não existe um canal que as "empurre" pro app da família cliente. Uma
        integração de verdade (dados isolados por cliente, sincronização, notificações) exigiria um servidor.
      </div>

      <div className="mb-6 flex gap-1 border-b border-hairline">
        {ABAS.map((a) => (
          <button
            key={a.id}
            onClick={() => setAba(a.id)}
            className={clsx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              aba === a.id ? 'border-accent text-ink' : 'border-transparent text-ink-secondary hover:text-ink',
            )}
          >
            {a.label}
          </button>
        ))}
      </div>

      {aba === 'clientes' && <AbaClientes />}
      {aba === 'metas' && <AbaMetas />}
      {aba === 'marca' && <AbaMarca />}

      <div className="mt-6">
        <Button variant="secondary" onClick={onSair}>
          Bloquear painel
        </Button>{' '}
        <Button variant="danger" onClick={sairEDesligarSenha}>
          Esquecer senha (pede pra configurar de novo)
        </Button>
      </div>
    </div>
  )
}

const COR_NIVEL_BADGE: Record<'vermelho' | 'amarelo' | 'verde', string> = {
  vermelho: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
  amarelo: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  verde: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
}

const formVazio: EntradaDiagnosticoCfo = { rendaTotal: 0, despesasFixas: 0, gastoMoradia: 0, jurosCartao: 0, totalPoupado: 0 }

function AbaClientes() {
  const tenants = useLiveQuery(() => db.consultorTenants.toArray(), [])
  const [nome, setNome] = useState('')
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formDiag, setFormDiag] = useState<EntradaDiagnosticoCfo>(formVazio)

  async function adicionar() {
    setErro(null)
    if (!nome.trim()) return setErro('Informe o nome do cliente.')
    await db.consultorTenants.add({ nome: nome.trim(), observacao: observacao.trim() || undefined, criadoEm: hoje() })
    setNome('')
    setObservacao('')
  }

  async function remover(id: number) {
    await db.transaction('rw', [db.consultorTenants, db.consultorMetas], async () => {
      await db.consultorTenants.delete(id)
      await db.consultorMetas.where('tenantId').equals(id).delete()
    })
  }

  function abrirDiagnostico(t: ConsultorTenant) {
    setEditandoId(t.id!)
    setFormDiag({
      rendaTotal: t.rendaTotal ?? 0,
      despesasFixas: t.despesasFixas ?? 0,
      gastoMoradia: t.gastoMoradia ?? 0,
      jurosCartao: t.jurosCartao ?? 0,
      totalPoupado: t.totalPoupado ?? 0,
    })
  }

  async function salvarDiagnostico() {
    if (editandoId == null) return
    await db.consultorTenants.update(editandoId, { ...formDiag, atualizadoEm: hoje() })
    setEditandoId(null)
  }

  function campo(chave: keyof EntradaDiagnosticoCfo) {
    return {
      value: formDiag[chave] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setFormDiag({ ...formDiag, [chave]: Number(e.target.value) }),
    }
  }

  return (
    <div>
      <Card className="mb-6">
        <h3 className="mb-3 text-sm font-semibold text-ink">Novo cliente</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Família Silva" />
          </div>
          <div>
            <Label>Observação (opcional)</Label>
            <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex: contrato mensal" />
          </div>
        </div>
        <FormError>{erro}</FormError>
        <Button onClick={adicionar} className="mt-3">
          Adicionar cliente
        </Button>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="px-4 py-2">Nome</th>
              <th className="px-4 py-2">Renda total</th>
              <th className="px-4 py-2">Taxa de poupança</th>
              <th className="px-4 py-2">Nível</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {(tenants ?? []).map((t) => {
              const diag = t.atualizadoEm
                ? calcularDiagnosticoCfo({
                    rendaTotal: t.rendaTotal ?? 0,
                    despesasFixas: t.despesasFixas ?? 0,
                    gastoMoradia: t.gastoMoradia ?? 0,
                    jurosCartao: t.jurosCartao ?? 0,
                    totalPoupado: t.totalPoupado ?? 0,
                  })
                : null
              return (
                <Fragment key={t.id}>
                  <tr>
                    <td className="px-4 py-2 font-medium text-ink">
                      {t.nome}
                      {t.observacao && <span className="block text-xs font-normal text-ink-muted">{t.observacao}</span>}
                    </td>
                    <td className="px-4 py-2 text-ink-secondary">{diag ? formatBRL(t.rendaTotal ?? 0) : '—'}</td>
                    <td className="px-4 py-2 text-ink-secondary">
                      {diag?.taxaPoupanca != null ? `${(diag.taxaPoupanca * 100).toFixed(0)}%` : '—'}
                    </td>
                    <td className="px-4 py-2">
                      {diag ? (
                        <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', COR_NIVEL_BADGE[diag.corTema])}>
                          {diag.nivel} · {diag.rotulo}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-muted">Sem diagnóstico ainda</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      <button onClick={() => abrirDiagnostico(t)} className="mr-3 text-xs font-medium text-accent hover:underline">
                        Editar diagnóstico
                      </button>
                      <button onClick={() => remover(t.id!)} className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline">
                        Excluir
                      </button>
                    </td>
                  </tr>
                  {editandoId === t.id && (
                    <tr>
                      <td colSpan={5} className="bg-surface-2/60 px-4 py-4">
                        <p className="mb-2 text-xs text-ink-secondary">
                          Retrato financeiro digitado manualmente (ex: depois de uma conversa com o cliente) — não é
                          sincronizado automaticamente do app dele.
                        </p>
                        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                          <div>
                            <Label>Renda total mensal</Label>
                            <Input type="number" min={0} step="0.01" {...campo('rendaTotal')} />
                          </div>
                          <div>
                            <Label>Despesas fixas mensais</Label>
                            <Input type="number" min={0} step="0.01" {...campo('despesasFixas')} />
                          </div>
                          <div>
                            <Label>Gasto com moradia</Label>
                            <Input type="number" min={0} step="0.01" {...campo('gastoMoradia')} />
                          </div>
                          <div>
                            <Label>Juros de rotativo (mês)</Label>
                            <Input type="number" min={0} step="0.01" {...campo('jurosCartao')} />
                          </div>
                          <div>
                            <Label>Total poupado</Label>
                            <Input type="number" min={0} step="0.01" {...campo('totalPoupado')} />
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <Button onClick={salvarDiagnostico}>Salvar</Button>
                          <Button variant="secondary" onClick={() => setEditandoId(null)}>
                            Cancelar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {(tenants ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                  Nenhum cliente cadastrado ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function AbaMetas() {
  const tenants = useLiveQuery(() => db.consultorTenants.toArray(), [])
  const metas = useLiveQuery(() => db.consultorMetas.orderBy('id').reverse().toArray(), [])
  const [tenantId, setTenantId] = useState<number | ''>('')
  const [categoriaNome, setCategoriaNome] = useState('')
  const [tetoValor, setTetoValor] = useState(0)
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  async function adicionar() {
    setErro(null)
    if (!tenantId) return setErro('Selecione o cliente.')
    if (!categoriaNome.trim()) return setErro('Informe a categoria ou o nome da meta.')
    if (!Number.isFinite(tetoValor) || tetoValor <= 0) return setErro('O teto deve ser maior que zero.')
    await db.consultorMetas.add({
      tenantId,
      categoriaNome: categoriaNome.trim(),
      tetoValor,
      descricao: descricao.trim() || undefined,
      criadoEm: hoje(),
    })
    setCategoriaNome('')
    setTetoValor(0)
    setDescricao('')
  }

  async function remover(id: number) {
    await db.consultorMetas.delete(id)
  }

  function nomeCliente(id: number) {
    return tenants?.find((t) => t.id === id)?.nome ?? '—'
  }

  return (
    <div>
      <div className="mb-6 rounded-md border border-hairline-strong bg-surface-2/60 px-4 py-3 text-xs text-ink-secondary">
        Isso guarda uma diretriz/anotação vinculada ao cliente selecionado — não existe um canal automático que
        "empurre" essa meta pro app da família (cada família usa o app isolada, no próprio navegador). Use como
        lembrete pra combinar isso na próxima conversa com o cliente.
      </div>

      <Card className="mb-6">
        <h3 className="mb-3 text-sm font-semibold text-ink">Nova meta / diretriz</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Cliente</Label>
            <Select value={tenantId} onChange={(e) => setTenantId(Number(e.target.value))}>
              <option value="">Selecione</option>
              {(tenants ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Categoria / nome da meta</Label>
            <Input value={categoriaNome} onChange={(e) => setCategoriaNome(e.target.value)} placeholder="Ex: Alimentação" />
          </div>
          <div>
            <Label>Teto de gasto / meta (R$)</Label>
            <Input type="number" min={0} step="0.01" value={tetoValor || ''} onChange={(e) => setTetoValor(Number(e.target.value))} />
          </div>
          <div>
            <Label>Descrição (opcional)</Label>
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: reduzir 15% até dezembro" />
          </div>
        </div>
        <FormError>{erro}</FormError>
        <Button onClick={adicionar} className="mt-3">
          Adicionar meta
        </Button>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="px-4 py-2">Cliente</th>
              <th className="px-4 py-2">Categoria/meta</th>
              <th className="px-4 py-2 text-right">Teto</th>
              <th className="px-4 py-2">Descrição</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {(metas ?? []).map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2 text-ink">{nomeCliente(m.tenantId)}</td>
                <td className="px-4 py-2 text-ink">{m.categoriaNome}</td>
                <td className="px-4 py-2 text-right tabular-nums text-ink-secondary">{formatBRL(m.tetoValor)}</td>
                <td className="px-4 py-2 text-ink-secondary">{m.descricao ?? '—'}</td>
                <td className="px-4 py-2 text-right">
                  <button onClick={() => remover(m.id!)} className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline">
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
            {(metas ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                  Nenhuma meta atribuída ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function AbaMarca() {
  const { modoAtivo, definirModoAtivo, config } = useConsultorBranding()
  const [nomeEmpresa, setNomeEmpresa] = useState(config?.nomeEmpresa ?? '')
  const [logoUrl, setLogoUrl] = useState(config?.logoUrl ?? '')
  const [corPrimaria, setCorPrimaria] = useState(config?.corPrimaria ?? '#2a78d6')
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  // Sincroniza os campos quando o config carrega/atualiza — evita sobrescrever o que já tá salvo com valores vazios.
  useEffect(() => {
    if (config) {
      setNomeEmpresa(config.nomeEmpresa)
      setLogoUrl(config.logoUrl ?? '')
      setCorPrimaria(config.corPrimaria)
    }
  }, [config])

  async function salvar() {
    setErro(null)
    setMensagem(null)
    if (!nomeEmpresa.trim()) return setErro('Informe o nome da consultoria.')
    const payload = { nomeEmpresa: nomeEmpresa.trim(), logoUrl: logoUrl.trim() || undefined, corPrimaria }
    // Lê e escreve dentro da mesma transação (em vez de confiar no `config` já carregado em memória) pra não
    // duplicar a linha de configuração se o botão for clicado duas vezes rápido antes do React re-renderizar.
    await db.transaction('rw', db.consultorConfig, async () => {
      const existentes = await db.consultorConfig.toArray()
      if (existentes.length > 0) {
        await db.consultorConfig.update(existentes[0].id!, payload)
        if (existentes.length > 1) await db.consultorConfig.bulkDelete(existentes.slice(1).map((c) => c.id!))
      } else {
        await db.consultorConfig.add(payload)
      }
    })
    setMensagem('Marca salva.')
  }

  return (
    <div>
      <Card className="mb-6">
        <h3 className="mb-3 text-sm font-semibold text-ink">Configurações da consultoria</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Nome da empresa de consultoria</Label>
            <Input value={nomeEmpresa} onChange={(e) => setNomeEmpresa(e.target.value)} placeholder="Ex: Prosperar Consultoria Financeira" />
          </div>
          <div>
            <Label>URL do logotipo (opcional)</Label>
            <Input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." />
          </div>
          <div>
            <Label>Cor de destaque (primary accent)</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={corPrimaria}
                onChange={(e) => setCorPrimaria(e.target.value)}
                className="h-9 w-16 rounded border border-hairline-strong"
              />
              <Input value={corPrimaria} onChange={(e) => setCorPrimaria(e.target.value)} className="w-32" />
            </div>
          </div>
        </div>
        <FormError>{erro}</FormError>
        {mensagem && <p className="mt-2 text-xs font-medium text-[#0ca30c]">{mensagem}</p>}
        <Button onClick={salvar} className="mt-3">
          Salvar marca
        </Button>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Modo consultor neste navegador</h3>
            <p className="max-w-xl text-xs text-ink-secondary">
              Quando ativado, o cabeçalho do app passa a mostrar o nome/logo da consultoria e a cor de destaque acima
              — só neste navegador. Não existe propagação pra outros dispositivos ou pro app de outras famílias, já
              que não há servidor por trás disso.
            </p>
          </div>
          <button
            onClick={() => definirModoAtivo(!modoAtivo)}
            className={clsx(
              'shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors',
              modoAtivo ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink-secondary',
            )}
          >
            {modoAtivo ? 'Ativado' : 'Desativado'}
          </button>
        </div>
      </Card>
    </div>
  )
}
