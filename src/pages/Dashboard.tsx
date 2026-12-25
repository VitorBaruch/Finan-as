import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import type { Lancamento } from '../domain/types'
import { calcularDRE, calcularFluxoCaixa, filtrarPorVisao, gastosPorCategoria, saldoPorRestricao, ultimosMeses } from '../domain/reports'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { comCorCategorica, paletaGrafico } from '../domain/palette'
import { alertaCaixaSemana, calcularSaldoRealDisponivel, contasAPagar } from '../domain/projecao'
import { calcularSaudeFinanceira } from '../domain/saudeFinanceira'
import { apenasContasBRL, contaTemMoedaEstrangeira, contasBRL, formatMoeda, moedaDaConta } from '../domain/moeda'
import { compararGastosPorCategoria } from '../domain/sazonalidade'
import { calcularComprometimentoFuturo, proximosMeses } from '../domain/comprometimento'
import { useTema } from '../contexts/ThemeContext'
import { Card, PageHeader, Select, StatCard } from '../components/ui'
import { EntradaRapida } from '../components/EntradaRapida'
import clsx from 'clsx'

// Limiar da detecção de anomalia: sobe mais de 50% sobre a média dos últimos 3 meses e tem um valor absoluto
// que já importa (evita "explodir" um alerta por uma categoria de R$ 5 que virou R$ 15).
const LIMIAR_VARIACAO_ANOMALIA = 0.5
const LIMIAR_VALOR_ANOMALIA = 50

function formatPercentual(valor: number | null): string {
  if (valor == null || !isFinite(valor)) return '—'
  return `${(valor * 100).toFixed(1)}%`
}

function toneMaiorMelhor(valor: number | null, bom: number, atencao: number): 'neutral' | 'good' | 'warning' | 'critical' {
  if (valor == null) return 'neutral'
  if (valor >= bom) return 'good'
  if (valor >= atencao) return 'warning'
  return 'critical'
}

function toneMenorMelhor(valor: number | null, bom: number, atencao: number): 'neutral' | 'good' | 'warning' | 'critical' {
  if (valor == null) return 'neutral'
  if (valor <= bom) return 'good'
  if (valor <= atencao) return 'warning'
  return 'critical'
}

export default function Dashboard() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const { visao } = useVisao()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  const mesAtual = new Date().toISOString().slice(0, 7)
  const meses6 = useMemo(() => ultimosMeses(6), [])
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false
  const lancamentosBRL = contas && lancamentos ? apenasContasBRL(contas, lancamentos) : lancamentos
  const excluidosPorMoeda = lancamentos && lancamentosBRL ? lancamentos.length - lancamentosBRL.length : 0
  // Receitas/despesas/gráficos respeitam a visão (casal ou um titular); saldo e patrimônio continuam sempre da família toda.
  const lancamentosVisao = contas && lancamentosBRL ? filtrarPorVisao(lancamentosBRL, contas, visao) : lancamentosBRL

  const { livre: saldoLivre, restrito: saldoRestrito } =
    contas && lancamentos ? saldoPorRestricao(contas, lancamentos, cotacoes) : { livre: 0, restrito: 0 }
  const dre = lancamentosVisao && categorias ? calcularDRE(lancamentosVisao, categorias, mesAtual) : null
  // O gráfico de saldo acumulado é sempre da família toda — "saldo de uma pessoa" não é bem definido quando as
  // contas são compartilhadas, então filtrar por visão deixaria o ponto de partida (saldo inicial de todas as
  // contas) descolado das entradas/saídas (só de uma pessoa).
  const fluxo = contas && lancamentosBRL ? calcularFluxoCaixa(contasBRL(contas), lancamentosBRL, meses6) : []
  const top = lancamentosVisao && categorias ? gastosPorCategoria(lancamentosVisao, categorias, mesAtual) : []
  const topComCor = comCorCategorica(top, paleta, 7)
  const alerta = contas && lancamentos ? alertaCaixaSemana(contas, lancamentos, new Date(), cotacoes) : null
  const saude =
    contas && lancamentos && categorias && itensPatrimoniais && metas
      ? calcularSaudeFinanceira(contas, lancamentos, categorias, itensPatrimoniais, metas, mesAtual, cotacoes)
      : null

  const dadosFluxo = fluxo.map((p) => ({ ...p, mesLabel: formatMesAno(p.mes) }))

  const saldoReal = contas && lancamentos ? calcularSaldoRealDisponivel(contas, lancamentos, cotacoes) : null
  const comprometimento = useMemo(
    () => (lancamentosVisao ? calcularComprometimentoFuturo(lancamentosVisao, proximosMeses(3)) : []),
    [lancamentosVisao],
  )

  // --- Anomalias de consumo: categorias que dispararam bem acima da média recente ---
  const anomalias = useMemo(() => {
    if (!lancamentosVisao || !categorias) return []
    return compararGastosPorCategoria(lancamentosVisao, categorias)
      .filter((l) => l.atual >= LIMIAR_VALOR_ANOMALIA && l.variacaoMedia3Meses != null && l.variacaoMedia3Meses > LIMIAR_VARIACAO_ANOMALIA)
      .sort((a, b) => (b.variacaoMedia3Meses ?? 0) - (a.variacaoMedia3Meses ?? 0))
  }, [lancamentosVisao, categorias])

  // --- Próximos vencimentos ---
  const [horizonteVencimentos, setHorizonteVencimentos] = useState(7)
  const aPagar = lancamentos ? contasAPagar(lancamentos, horizonteVencimentos) : null
  const vencimentos = aPagar ? [...aPagar.vencidas, ...aPagar.proximas] : []

  function nomeConta(id?: number) {
    return contas?.find((c) => c.id === id)?.nome ?? '—'
  }
  function nomeCategoria(id?: number) {
    return categorias?.find((c) => c.id === id)?.nome ?? '—'
  }

  async function marcarComoPago(id: number) {
    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.update(id, { status: 'realizado' } as Partial<Lancamento>),
    )
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={
          visao === VISAO_CASAL
            ? `Visão geral da família — ${formatMesAno(mesAtual)}`
            : `Visão individual — ${visao} — ${formatMesAno(mesAtual)}`
        }
      />

      {visao !== VISAO_CASAL && (
        <div className="mb-6 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          Receitas, despesas e gráficos abaixo mostram só os lançamentos de <strong>{visao}</strong>. Saldo, saldo real
          disponível e patrimônio continuam sempre da família toda — não é possível "dividir" o saldo de uma conta
          compartilhada por pessoa.
        </div>
      )}

      {saldoReal && (
        <Card className="mb-6 border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            Saldo Real Disponível
          </p>
          <p className={clsx('mt-1 text-3xl font-semibold tabular-nums', saldoReal.valor >= 0 ? 'text-ink' : 'text-[#d03b3b]')}>
            {formatBRL(saldoReal.valor)}
          </p>
          <p className="mt-2 text-xs text-ink-secondary">
            {saldoReal.diasRestantesNoMes === 0
              ? 'Hoje é o último dia do mês — este valor já é o saldo atual das contas.'
              : `Saldo atual das contas + ${formatBRL(saldoReal.receitasAteFimDoMes)} em receitas previstas − ${formatBRL(saldoReal.despesasAteFimDoMes)} em contas/faturas que ainda vencem nos próximos ${saldoReal.diasRestantesNoMes} dia(s) até o fim do mês.`}
          </p>
        </Card>
      )}

      {comprometimento.some((c) => c.receitaEsperada > 0 || c.comprometido > 0) && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Comprometimento de Renda Futura</h3>
          <p className="mb-3 text-xs text-ink-secondary">
            Quanto da receita esperada de cada mês já está "carimbado" com faturas de cartão e parcelamentos já
            lançados como previsto — o que sobra é o que ainda dá pra planejar livremente.
          </p>
          <div className="space-y-3">
            {comprometimento.map((c) => (
              <div key={c.mes}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">{formatMesAno(c.mes)}</span>
                  <span className="text-ink-secondary">
                    {formatBRL(c.comprometido)} de {formatBRL(c.receitaEsperada)}
                    {c.percentualComprometido != null && ` (${(c.percentualComprometido * 100).toFixed(0)}%)`}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={clsx(
                      'h-full rounded-full',
                      (c.percentualComprometido ?? 0) > 0.8 ? 'bg-[#d03b3b]' : (c.percentualComprometido ?? 0) > 0.5 ? 'bg-[#fab219]' : 'bg-[#0ca30c]',
                    )}
                    style={{ width: `${Math.min(100, Math.max(2, (c.percentualComprometido ?? 0) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {saude && (
        <div className="mb-6">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-secondary">Saúde Financeira</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Taxa de poupança do mês"
              value={formatPercentual(saude.taxaPoupancaMensal)}
              tone={toneMaiorMelhor(saude.taxaPoupancaMensal, 0.2, 0.05)}
            />
            <StatCard
              label="Índice de endividamento"
              value={formatPercentual(saude.indiceEndividamento)}
              tone={toneMenorMelhor(saude.indiceEndividamento, 0.3, 0.5)}
            />
            <StatCard
              label="Dias de cobertura da reserva"
              value={
                !saude.temReserva
                  ? 'Sem reserva cadastrada'
                  : saude.diasCoberturaReserva != null
                    ? `${saude.diasCoberturaReserva.toFixed(0)} dias`
                    : 'Sem histórico suficiente'
              }
              tone={saude.temReserva ? toneMaiorMelhor(saude.diasCoberturaReserva, 90, 30) : 'neutral'}
            />
          </div>
        </div>
      )}

      {alerta && (
        <div className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <strong>Atenção:</strong> as despesas previstas para os próximos 7 dias ({formatBRL(alerta.despesasSemana)})
          superam o saldo disponível nas contas líquidas ({formatBRL(alerta.saldoDisponivel)}) em{' '}
          <strong>{formatBRL(alerta.deficit)}</strong>.
        </div>
      )}

      {temMoedaEstrangeira && excluidosPorMoeda > 0 && (
        <div className="mb-6 rounded-md border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Os totais acima (receitas, despesas, resultado, gráficos) não incluem {excluidosPorMoeda} lançamento(s) de
          contas em moeda estrangeira — só o "Saldo livre"/"Saldo restrito" convertem esse dinheiro pra Reais.
        </div>
      )}

      {anomalias.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Anomalias de Consumo</h3>
          <p className="mb-3 text-xs text-ink-secondary">
            Categorias que este mês já gastaram bem acima da média dos últimos 3 meses — vale conferir se é um gasto
            pontual esperado ou se saiu do controle.
          </p>
          <ul className="divide-y divide-hairline">
            {anomalias.map((a) => (
              <li key={a.categoriaId} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm font-medium text-ink">{a.nome}</span>
                <div className="flex items-center gap-3">
                  <span className="whitespace-nowrap text-xs text-ink-secondary">
                    média: {formatBRL(a.media3Meses)}
                  </span>
                  <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">{formatBRL(a.atual)}</span>
                  <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    +{((a.variacaoMedia3Meses ?? 0) * 100).toFixed(0)}%
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {vencimentos.length > 0 && (
        <Card className="mb-6">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Contas a Pagar</h3>
            <Select
              value={horizonteVencimentos}
              onChange={(e) => setHorizonteVencimentos(Number(e.target.value))}
              className="w-32"
            >
              <option value={7}>7 dias</option>
              <option value={15}>15 dias</option>
              <option value={30}>30 dias</option>
            </Select>
          </div>
          {aPagar && (
            <p className="mb-3 text-xs text-ink-secondary">
              Total a pagar: <strong className="text-ink">{formatBRL(aPagar.total)}</strong>
              {aPagar.vencidas.length > 0 && (
                <>
                  {' '}· <span className="font-medium text-[#d03b3b]">{formatBRL(aPagar.totalVencidas)} vencido</span> em{' '}
                  {aPagar.vencidas.length} conta(s)
                </>
              )}
              {aPagar.proximas.length > 0 && <> · {formatBRL(aPagar.totalProximas)} nos próximos {horizonteVencimentos} dias</>}
            </p>
          )}
          <ul className="divide-y divide-hairline">
            {vencimentos.map((v) => (
              <li key={v.lancamento.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{v.lancamento.descricao}</p>
                  <p className="truncate text-xs text-ink-secondary">
                    {nomeCategoria(v.lancamento.categoriaId)} · {nomeConta(v.lancamento.contaId)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span
                    className={clsx(
                      'whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
                      v.diasRestantes <= 1
                        ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                        : v.diasRestantes <= 3
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'bg-surface-2 text-ink-secondary',
                    )}
                  >
                    {v.diasRestantes < 0
                      ? `Venceu há ${-v.diasRestantes} dia(s)`
                      : v.diasRestantes === 0
                        ? 'Vence hoje'
                        : v.diasRestantes === 1
                          ? 'Vence amanhã'
                          : `Em ${v.diasRestantes} dias`}
                  </span>
                  <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
                    {formatMoeda(v.lancamento.valor, moedaDaConta(contas?.find((c) => c.id === v.lancamento.contaId)))}
                  </span>
                  <button
                    onClick={() => marcarComoPago(v.lancamento.id!)}
                    className="whitespace-nowrap text-xs font-medium text-accent hover:underline"
                  >
                    Marcar como pago
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(contas ?? []).length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-3 text-sm font-semibold text-ink">Entrada rápida</h3>
          <EntradaRapida />
        </Card>
      )}

      <div className={clsx('mb-6 grid gap-4 sm:grid-cols-2', saldoRestrito !== 0 ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
        <StatCard label="Saldo livre" value={formatBRL(saldoLivre)} />
        {saldoRestrito !== 0 && <StatCard label="Saldo restrito (VR/VA)" value={formatBRL(saldoRestrito)} />}
        <StatCard label="Receitas do mês" value={formatBRL(dre?.totalReceitas ?? 0)} tone="good" />
        <StatCard label="Despesas do mês" value={formatBRL(dre?.totalDespesas ?? 0)} tone="critical" />
        <StatCard
          label="Resultado do mês"
          value={formatBRL(dre?.resultado ?? 0)}
          tone={(dre?.resultado ?? 0) >= 0 ? 'good' : 'critical'}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-4 text-sm font-semibold text-ink">Saldo acumulado — últimos 6 meses</h3>
          {dadosFluxo.length === 0 ? (
            <p className="text-sm text-ink-muted">Sem lançamentos ainda.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={dadosFluxo} margin={{ left: 8, right: 16, top: 8 }}>
                <defs>
                  <linearGradient id="dashSaldoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={paleta.categorical[0]} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={paleta.categorical[0]} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={paleta.ink.grid} />
                <XAxis dataKey="mesLabel" stroke={paleta.ink.muted} fontSize={12} tickLine={false} axisLine={{ stroke: paleta.ink.baseline }} />
                <YAxis stroke={paleta.ink.muted} fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => formatBRL(v)} width={90} />
                <Tooltip
                  formatter={formatBRLTooltip}
                  contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                />
                <Area
                  type="monotone"
                  dataKey="saldoAcumulado"
                  stroke={paleta.categorical[0]}
                  strokeWidth={2}
                  fill="url(#dashSaldoFill)"
                  dot={{ r: 3, fill: paleta.categorical[0], strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <h3 className="mb-4 text-sm font-semibold text-ink">Despesas por categoria — {formatMesAno(mesAtual)}</h3>
          {topComCor.length === 0 ? (
            <p className="text-sm text-ink-muted">Sem despesas neste mês.</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(160, topComCor.length * 36)}>
              <BarChart data={topComCor} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="nome" stroke={paleta.ink.secondary} fontSize={12} tickLine={false} axisLine={false} width={140} />
                <Tooltip
                  formatter={formatBRLTooltip}
                  contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                />
                <Bar dataKey="total" radius={4} maxBarSize={20}>
                  {topComCor.map((d, i) => (
                    <Cell key={i} fill={d.cor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>
    </div>
  )
}
