import { useMemo, useState } from 'react'
import { AvisoEstimativa } from '../components/AceiteTermos'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { salvarEstadoPlanoDividas, useEstadoPlanoDividas } from '../cloud/planoDividas'
import {
  acompanhamento,
  alertasDividas,
  aplicarEstadoPlano,
  calcularMargemSeguranca,
  compararEstrategias,
  listarDividas,
  progressoReal,
  renegociacao,
  sugerirEssenciais,
  type DividaEntrada,
  type EstadoPlanoDividas,
  type EstrategiaQuitacao,
  type OrigemDivida,
} from '../domain/planejadorDividas'
import { calcularFolego } from '../domain/folego'
import { saldoConta } from '../domain/reports'
import { chaveMes, formatBRL, formatDataCurta, formatMesAno, hojeISO } from '../domain/format'
import { Button, Card, Input, Label, PageHeader, Select, StatCard } from '../components/ui'

const ROTULO_ORIGEM: Record<OrigemDivida, string> = {
  cartao: 'Cartão',
  parcelada: 'Compra parcelada',
  emprestimo: 'Empréstimo/financiamento',
  vencida: 'Conta vencida',
  manual: 'Cadastrada por você',
}

const ROTULO_ESTRATEGIA: Record<EstrategiaQuitacao, { nome: string; explicacao: string }> = {
  avalanche: { nome: 'Maior juros primeiro', explicacao: 'Ataca a dívida mais cara antes. Costuma pagar menos juros no total.' },
  bola_de_neve: { nome: 'Menor saldo primeiro', explicacao: 'Quita a menor antes e ganha fôlego rápido para a próxima.' },
  vencida_primeiro: { nome: 'Vencida primeiro', explicacao: 'Limpa o que já atrasou antes, para parar multa e risco de nome sujo.' },
}

function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  ajuda,
  sufixo,
}: {
  rotulo: string
  valor: number
  aoMudar: (v: number) => void
  ajuda?: string
  sufixo?: string
}) {
  return (
    <div>
      <Label>{rotulo}</Label>
      <div className="flex items-center gap-1">
        <Input
          type="number"
          min={0}
          step="0.01"
          value={valor || ''}
          placeholder="0"
          onChange={(e) => aoMudar(Math.max(0, Number(e.target.value) || 0))}
        />
        {sufixo && <span className="shrink-0 text-xs text-ink-muted">{sufixo}</span>}
      </div>
      {ajuda && <p className="mt-1 text-xs text-ink-muted">{ajuda}</p>}
    </div>
  )
}

export default function PlanejadorDividas() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const estado = useEstadoPlanoDividas()

  const [mostrarPlanoTodo, setMostrarPlanoTodo] = useState(false)
  const [dividaRenegociar, setDividaRenegociar] = useState<string>('')
  const [descontoAlvo, setDescontoAlvo] = useState(30)
  const [novaManual, setNovaManual] = useState({ nome: '', saldo: 0, taxa: 0, parcela: 0, vencimento: '' })
  const [erroManual, setErroManual] = useState('')

  const pronto = contas && lancamentos && categorias && itensPatrimoniais && estado

  const salvar = (mudanca: Partial<EstadoPlanoDividas>) => {
    if (!estado) return
    void salvarEstadoPlanoDividas({ ...estado, ...mudanca, atualizadoEm: new Date().toISOString() })
  }

  const sugestoes = useMemo(
    () =>
      pronto
        ? sugerirEssenciais(categorias, lancamentos).filter(
            (s) => s.categoria.id == null || !estado.essenciaisDispensadas.includes(s.categoria.id),
          )
        : [],
    [pronto, categorias, lancamentos, estado],
  )

  const margem = useMemo(
    () => (pronto ? calcularMargemSeguranca(contas, lancamentos, categorias, estado.reservaMensal) : null),
    [pronto, contas, lancamentos, categorias, estado],
  )

  const dividasBase = useMemo(
    () =>
      pronto
        ? listarDividas(
            contas,
            lancamentos,
            itensPatrimoniais,
            cotacoes ?? [],
            saldoConta,
            recorrentes ?? [],
            estado.dividasManuais,
          )
        : [],
    [pronto, contas, lancamentos, itensPatrimoniais, cotacoes, recorrentes, estado],
  )

  const dividasPlano = useMemo(
    () => (estado ? aplicarEstadoPlano(dividasBase, estado) : []),
    [dividasBase, estado],
  )

  const comparacao = useMemo(
    () =>
      margem && estado
        ? compararEstrategias(dividasPlano, margem.valorMaximoSeguro, {
            aporteExtraMensal: estado.aporteExtraMensal,
            aporteUnico: estado.aporteUnico,
            aporteUnicoMes: estado.aporteUnicoMes,
          })
        : null,
    [margem, estado, dividasPlano],
  )

  const resultado = comparacao?.resultados.find((r) => r.estrategia === estado?.estrategia)
  const resultadoPorChave = new Map((resultado?.dividas ?? []).map((d) => [d.chave, d]))
  const alertas = useMemo(() => alertasDividas(dividasPlano), [dividasPlano])

  const folego = useMemo(
    () => (pronto ? calcularFolego(contas, categorias, lancamentos, recorrentes ?? [], orcamentos ?? []) : null),
    [pronto, contas, categorias, lancamentos, recorrentes, orcamentos],
  )

  const competenciaAtual = chaveMes(hojeISO())
  const acomp = estado ? acompanhamento(estado, competenciaAtual) : null
  const pagasEsteMes = new Set((acomp?.pagosEsteMes ?? []).map((p) => p.chave))

  if (!pronto) {
    return (
      <div>
        <PageHeader title="Planejador de Dívidas" subtitle="Carregando suas dívidas e seu histórico…" />
      </div>
    )
  }

  const confirmarEssenciais = async (ids: number[]) => {
    await db.categorias.where('id').anyOf(ids).modify({ essencial: true })
  }

  const dispensarSugestoes = () => {
    const ids = sugestoes.map((s) => s.categoria.id).filter((id): id is number => id != null)
    salvar({ essenciaisDispensadas: [...new Set([...estado.essenciaisDispensadas, ...ids])] })
  }

  const alternarInclusao = (chave: string) => {
    const excluidas = estado.excluidas.includes(chave)
      ? estado.excluidas.filter((c) => c !== chave)
      : [...estado.excluidas, chave]
    salvar({ excluidas })
  }

  const adicionarManual = () => {
    if (!novaManual.nome.trim() || novaManual.saldo <= 0) {
      setErroManual('Dê um nome e informe quanto ainda deve.')
      return
    }
    setErroManual('')
    salvar({
      dividasManuais: [
        ...estado.dividasManuais,
        {
          id: `${Date.now()}`,
          nome: novaManual.nome.trim(),
          saldoDevedor: novaManual.saldo,
          taxaJurosMensal: novaManual.taxa,
          parcelaMensal: novaManual.parcela > 0 ? novaManual.parcela : undefined,
          vencimento: novaManual.vencimento || undefined,
        },
      ],
    })
    setNovaManual({ nome: '', saldo: 0, taxa: 0, parcela: 0, vencimento: '' })
  }

  const removerManual = (chave: string) => {
    const id = chave.replace(/^manual-/, '')
    salvar({ dividasManuais: estado.dividasManuais.filter((d) => d.id !== id) })
  }

  const registrarPagamento = (divida: DividaEntrada) => {
    const valor = Math.min(divida.parcelaMensal ?? divida.saldoDevedor, divida.saldoDevedor)
    const pagamentos = [
      ...estado.pagamentos,
      { chave: divida.chave, mes: competenciaAtual, valor, data: hojeISO() },
    ]
    // Dívida manual: o pagamento abate o saldo cadastrado e o plano recalcula na hora.
    const dividasManuais = estado.dividasManuais.map((d) =>
      `manual-${d.id}` === divida.chave
        ? { ...d, saldoDevedor: Math.max(0, Math.round((d.saldoDevedor - valor) * 100) / 100) }
        : d,
    )
    salvar({ pagamentos, dividasManuais })
  }

  const dividaParaRenegociar =
    dividasPlano.find((d) => d.chave === dividaRenegociar) ?? dividasPlano[0]
  const proposta = dividaParaRenegociar ? renegociacao(dividaParaRenegociar, descontoAlvo) : null
  const planoVisivel = resultado ? (mostrarPlanoTodo ? resultado.plano : resultado.plano.slice(0, 12)) : []

  return (
    <div>
      <PageHeader
        title="Planejador de Dívidas"
        subtitle='"Sem corda no pescoço" — inventário, ordem de ataque e plano mês a mês que respeita o essencial da casa.'
      />

      {comparacao && (
        <Card className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">O plano em uma frase</p>
          <p className="mt-1 font-display text-xl font-bold text-ink">{comparacao.veredito}</p>
          {resultado && dividasPlano.length > 0 && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total das dívidas no plano" value={formatBRL(resultado.totalDividas)} tone="critical" />
              <StatCard
                label="Quitação estimada"
                value={
                  resultado.dataQuitacao
                    ? `${formatMesAno(resultado.dataQuitacao)} (${resultado.mesesAtePlanoZerado} ${resultado.mesesAtePlanoZerado === 1 ? 'mês' : 'meses'})`
                    : 'Não quita com essa margem'
                }
                tone={resultado.quitavel ? 'good' : 'critical'}
              />
              <StatCard label="Juros no caminho" value={formatBRL(resultado.totalJurosProjetados)} tone="warning" />
              <StatCard
                label="Caixa liberado ao quitar tudo"
                value={`${formatBRL(resultado.caixaLiberadoFinal)}/mês`}
                tone="good"
              />
            </div>
          )}
          {folego && resultado && dividasPlano.length > 0 && (
            <p className="mt-3 text-sm text-ink-secondary">
              Hoje seu fôlego é de {folego.diasFolego} dia(s) de custo essencial. Ao fim do plano, os{' '}
              {formatBRL(resultado.caixaLiberadoFinal)}/mês das parcelas viram folga no{' '}
              <Link to="/folego" className="font-semibold text-accent hover:underline">fôlego do mês</Link> e no
              livre por dia da <Link to="/" className="font-semibold text-accent hover:underline">tela Hoje</Link>.
              Contas vencendo você acompanha em{' '}
              <Link to="/vencimentos" className="font-semibold text-accent hover:underline">Vencimentos</Link> e a
              quitação antecipada de uma compra, no{' '}
              <Link to="/simulador" className="font-semibold text-accent hover:underline">Simulador de Cenários</Link>.
            </p>
          )}
        </Card>
      )}

      {alertas.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-2 text-sm font-semibold text-ink">Atrasos para cuidar primeiro</h3>
          <ul className="space-y-2">
            {alertas.map((a) => (
              <li
                key={a.chave}
                className={clsx(
                  'rounded-xl px-3 py-2 text-sm',
                  a.nivel === 'urgente'
                    ? 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200'
                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
                )}
              >
                <strong>{a.nome}:</strong> {a.texto}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sugestoes.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Essenciais da casa, sem você precisar caçar</h3>
          <p className="mb-3 text-sm text-ink-secondary">
            Pelo nome das suas categorias, estas parecem despesas que não podem faltar. Enquanto você não confirma, o
            plano já usa uma <strong>estimativa</strong> pelo seu histórico — nada fica zerado por esquecimento.
            Confirmar marca de verdade e melhora o fôlego e os relatórios também.
          </p>
          <ul className="mb-4 space-y-2">
            {sugestoes.map((s) => (
              <li key={s.categoria.id ?? s.categoria.nome} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline px-3 py-2">
                <span className="text-sm text-ink">
                  <strong>{s.categoria.nome}</strong>{' '}
                  <span className="text-ink-muted">— {s.motivo}</span>
                </span>
                <span className="text-sm tabular-nums text-ink-secondary">
                  {s.gastoMedioMensal > 0 ? `${formatBRL(s.gastoMedioMensal)}/mês no histórico` : 'sem gasto recente'}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                void confirmarEssenciais(
                  sugestoes.map((s) => s.categoria.id).filter((id): id is number => id != null),
                )
              }
            >
              Confirmar todas como essenciais
            </Button>
            <Button variant="secondary" onClick={dispensarSugestoes}>
              Agora não
            </Button>
          </div>
        </Card>
      )}

      {margem && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Quanto dá para atacar por mês, sem sufocar</h3>
          <p className="mb-4 text-xs text-ink-secondary">
            Renda média dos meses fechados, menos o essencial da casa e menos uma reserva que você não quer
            comprometer. O resto é o valor seguro do plano.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={`Renda média (${margem.mesesRenda} mês(es) com receita)`} value={formatBRL(margem.rendaLiquidaMedia)} tone="good" />
            <StatCard
              label={
                margem.fonteEssenciais === 'estimativa'
                  ? 'Essenciais (estimativa pelo histórico)'
                  : margem.fonteEssenciais === 'marcadas'
                    ? 'Essenciais confirmados'
                    : 'Essenciais (sem histórico ainda)'
              }
              value={formatBRL(margem.despesasEssenciais)}
              tone="critical"
            />
            <CampoNumero
              rotulo="Reserva mensal intocável"
              valor={estado.reservaMensal}
              aoMudar={(v) => salvar({ reservaMensal: v })}
              ajuda="Folga extra que o plano não usa."
              sufixo="R$"
            />
            <StatCard
              label="Valor seguro para dívidas"
              value={`${formatBRL(margem.valorMaximoSeguro)}/mês`}
              tone={margem.valorMaximoSeguro > 0 ? 'good' : 'critical'}
            />
          </div>
          {margem.valorMaximoSeguro <= 0 && (
            <p className="mt-3 text-sm text-ink-secondary">
              Hoje não sobra margem segura: o essencial consome a renda. O plano abaixo continua mostrando o
              inventário e a renegociação — e qualquer aporte extra que você simular entra como cenário, sem fingir
              que o mês aguenta sozinho.
            </p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <CampoNumero
              rotulo="Aporte extra por mês (freelance, hora extra…)"
              valor={estado.aporteExtraMensal}
              aoMudar={(v) => salvar({ aporteExtraMensal: v })}
              sufixo="R$"
            />
            <CampoNumero
              rotulo="Aporte único (13º, venda, restituição…)"
              valor={estado.aporteUnico}
              aoMudar={(v) => salvar({ aporteUnico: v })}
              sufixo="R$"
            />
            <CampoNumero
              rotulo="Em quantos meses o aporte único entra"
              valor={estado.aporteUnicoMes}
              aoMudar={(v) => salvar({ aporteUnicoMes: Math.max(1, Math.round(v) || 1) })}
              ajuda="1 = mês que vem."
              sufixo="mês(es)"
            />
          </div>
        </Card>
      )}

      <Card className="mb-6">
        <h3 className="mb-1 text-sm font-semibold text-ink">Inventário: tudo que você deve, num lugar só</h3>
        <p className="mb-4 text-xs text-ink-secondary">
          Cartão, compras parceladas, empréstimos do Patrimônio e contas vencidas entram dos seus dados reais.
          Desmarque o que não quer no plano e ajuste a taxa se souber a verdadeira.
        </p>
        {dividasBase.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nenhuma dívida encontrada nos seus dados. Se deve algo fora do app, cadastre aqui embaixo que o plano
            passa a contar com ela.
          </p>
        ) : (
          <div className="space-y-3">
            {dividasBase.map((d) => {
              const incluida = !estado.excluidas.includes(d.chave)
              const res = resultadoPorChave.get(d.chave)
              const progresso = progressoReal(d)
              return (
                <div key={d.chave} className={clsx('rounded-xl border border-hairline p-3', !incluida && 'opacity-50')}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex min-w-0 items-center gap-2">
                      <input type="checkbox" checked={incluida} onChange={() => alternarInclusao(d.chave)} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{d.nome}</span>
                        <span className="block text-xs text-ink-muted">
                          {ROTULO_ORIGEM[d.origem]}
                          {d.parcelaMensal ? ` · parcela de ${formatBRL(d.parcelaMensal)}` : ''}
                          {d.vencimento ? ` · vence ${formatDataCurta(d.vencimento)}` : ''}
                          {d.diasAtraso > 0 ? ` · ${d.diasAtraso} dia(s) de atraso` : ''}
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold tabular-nums text-[#d03b3b]">{formatBRL(d.saldoDevedor)}</span>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label={`Taxa de juros de ${d.nome}`}
                          value={estado.taxasOverride[d.chave] ?? d.taxaJurosMensal}
                          onChange={(e) =>
                            salvar({
                              taxasOverride: { ...estado.taxasOverride, [d.chave]: Math.max(0, Number(e.target.value) || 0) },
                            })
                          }
                          className="w-20"
                        />
                        <span className="text-xs text-ink-muted">% a.m.</span>
                      </div>
                      {d.origem === 'manual' && (
                        <Button variant="danger" onClick={() => removerManual(d.chave)}>
                          Excluir
                        </Button>
                      )}
                    </div>
                  </div>
                  {progresso != null && (
                    <div className="mt-2">
                      <div className="mb-1 flex justify-between text-xs text-ink-secondary">
                        <span>Já pago na vida real</span>
                        <span>{progresso.toFixed(0)}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-[#0ca30c]" style={{ width: `${Math.max(2, progresso)}%` }} />
                      </div>
                    </div>
                  )}
                  {incluida && res && (
                    <p className="mt-2 text-xs text-ink-secondary">
                      {res.dataQuitacao
                        ? `No plano: quita em ${formatMesAno(res.dataQuitacao)}, com ${formatBRL(res.totalJurosPagos)} de juros no caminho.`
                        : 'No plano: não quita com a margem atual — renegociar ou aportar extra muda esse quadro.'}
                    </p>
                  )}
                  {incluida && (
                    <div className="mt-2">
                      {pagasEsteMes.has(d.chave) ? (
                        <span className="text-xs font-semibold text-[#0ca30c]">✓ Pago este mês — plano recalculado</span>
                      ) : (
                        <Button variant="secondary" onClick={() => registrarPagamento(d)}>
                          Paguei este mês
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <div className="mt-5 border-t border-hairline pt-4">
          <h4 className="mb-3 text-sm font-semibold text-ink">Deve algo fora do app? Cadastre</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <Label>Nome (ex.: Empréstimo do banco, fiado da loja)</Label>
              <Input value={novaManual.nome} onChange={(e) => setNovaManual({ ...novaManual, nome: e.target.value })} />
            </div>
            <CampoNumero rotulo="Quanto ainda deve" valor={novaManual.saldo} aoMudar={(v) => setNovaManual({ ...novaManual, saldo: v })} sufixo="R$" />
            <CampoNumero rotulo="Parcela mensal" valor={novaManual.parcela} aoMudar={(v) => setNovaManual({ ...novaManual, parcela: v })} sufixo="R$" />
            <CampoNumero rotulo="Juros ao mês" valor={novaManual.taxa} aoMudar={(v) => setNovaManual({ ...novaManual, taxa: v })} sufixo="%" />
            <div>
              <Label>Vencimento (se já venceu, ponha a data)</Label>
              <Input type="date" value={novaManual.vencimento} onChange={(e) => setNovaManual({ ...novaManual, vencimento: e.target.value })} />
            </div>
          </div>
          {erroManual && <p className="mt-2 text-xs font-medium text-[#d03b3b]">{erroManual}</p>}
          <Button className="mt-3" onClick={adicionarManual}>
            Adicionar ao inventário
          </Button>
        </div>
      </Card>

      {comparacao && dividasPlano.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Ordem de ataque: compare antes de escolher</h3>
          <p className="mb-4 text-xs text-ink-secondary">
            As três pagam as parcelas mínimas de todas; muda para onde vai o dinheiro extra. Toque numa para ver o
            plano mês a mês dela.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {comparacao.resultados.map((r) => {
              const ativa = estado.estrategia === r.estrategia
              return (
                <button
                  key={r.estrategia}
                  type="button"
                  onClick={() => salvar({ estrategia: r.estrategia })}
                  className={clsx(
                    'rounded-2xl border p-4 text-left transition',
                    ativa ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'border-hairline hover:bg-surface-2',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-ink">{ROTULO_ESTRATEGIA[r.estrategia].nome}</strong>
                    {comparacao.recomendada === r.estrategia && (
                      <span className="rounded-full bg-[#0ca30c]/15 px-2 py-0.5 text-xs font-semibold text-[#0ca30c]">
                        Recomendada
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-ink-secondary">{ROTULO_ESTRATEGIA[r.estrategia].explicacao}</span>
                  <span className="mt-3 block text-sm text-ink">
                    {r.dataQuitacao
                      ? `Livre em ${formatMesAno(r.dataQuitacao)} · ${r.mesesAtePlanoZerado} mês(es)`
                      : 'Não quita com a margem atual'}
                  </span>
                  <span className="block text-sm text-ink-secondary">
                    Juros no total: {formatBRL(r.totalJurosProjetados)}
                  </span>
                  <span className="block text-sm text-ink-secondary">
                    Caixa liberado ao fim: {formatBRL(r.caixaLiberadoFinal)}/mês
                  </span>
                </button>
              )
            })}
          </div>
        </Card>
      )}

      {resultado && resultado.plano.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">
            Plano mês a mês — {ROTULO_ESTRATEGIA[resultado.estrategia].nome.toLowerCase()}
          </h3>
          <p className="mb-4 text-xs text-ink-secondary">
            Quanto sai, para quem vai, quanto falta e quanto o mês seguinte respira quando uma dívida cai.
          </p>
          <div className="space-y-2">
            {planoVisivel.map((linha) => (
              <div key={linha.mes} className="rounded-xl border border-hairline px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong className="text-sm capitalize text-ink">{formatMesAno(linha.competencia)}</strong>
                  <span className="text-sm tabular-nums text-ink">
                    sai {formatBRL(linha.totalPago)} · falta {formatBRL(linha.saldoRestante)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {linha.pagamentos.map((p) => `${p.nome}: ${formatBRL(p.valor)}`).join(' · ')}
                  {linha.jurosMes > 0 ? ` · juros do mês ${formatBRL(linha.jurosMes)}` : ''}
                  {linha.caixaLiberadoMes > 0 ? ` · já libera ${formatBRL(linha.caixaLiberadoMes)}/mês` : ''}
                </p>
                {linha.quitadasNesteMes.length > 0 && (
                  <p className="mt-0.5 text-xs font-semibold text-[#0ca30c]">
                    ✓ Quita neste mês: {linha.quitadasNesteMes.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
          {resultado.plano.length > 12 && (
            <Button variant="secondary" className="mt-3" onClick={() => setMostrarPlanoTodo(!mostrarPlanoTodo)}>
              {mostrarPlanoTodo ? 'Mostrar só o primeiro ano' : `Ver os ${resultado.plano.length} meses do plano`}
            </Button>
          )}
          {acomp && acomp.pagosEsteMes.length > 0 && (
            <p className="mt-3 text-sm text-ink-secondary">
              Acompanhamento: {acomp.pagosEsteMes.length} pagamento(s) registrados em {formatMesAno(competenciaAtual)},
              somando {formatBRL(acomp.totalPagoEsteMes)}. Atrasou algum? O plano já recalcula com os saldos de hoje —
              sem bronca, só número novo.
            </p>
          )}
        </Card>
      )}

      {dividasPlano.length > 0 && proposta && dividaParaRenegociar && (
        <Card>
          <h3 className="mb-1 text-sm font-semibold text-ink">Renegociar: chegue com proposta, não com pedido</h3>
          <p className="mb-4 text-xs text-ink-secondary">
            Escolha a dívida e o desconto que quer pedir. A proposta à vista e a parcelada sem juros são o seu piso de
            negociação — credor costuma aceitar melhor quem já sabe quanto pode pagar.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Dívida</Label>
              <Select value={dividaParaRenegociar.chave} onChange={(e) => setDividaRenegociar(e.target.value)}>
                {dividasPlano.map((d) => (
                  <option key={d.chave} value={d.chave}>
                    {d.nome} — {formatBRL(d.saldoDevedor)}
                  </option>
                ))}
              </Select>
            </div>
            <CampoNumero rotulo="Desconto alvo" valor={descontoAlvo} aoMudar={(v) => setDescontoAlvo(Math.min(100, v))} sufixo="%" />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <StatCard label="Proposta à vista" value={formatBRL(proposta.propostaAVista)} tone="good" />
            <StatCard label="Você economiza" value={formatBRL(proposta.economia)} tone="good" />
            <StatCard label="Ou 12x sem juros de" value={formatBRL(proposta.parcelado12x)} />
          </div>
          <p className="mt-3 text-sm text-ink-secondary">
            Roteiro curto: ligue, diga que quer quitar, ofereça {formatBRL(proposta.propostaAVista)} à vista ou 12x de{' '}
            {formatBRL(proposta.parcelado12x)} sem juros, e peça a proposta por escrito antes de pagar qualquer coisa.
            Nunca pague boleto que chegou sem você pedir.
          </p>
        </Card>
      )}
      <AvisoEstimativa />
    </div>
  )
}
