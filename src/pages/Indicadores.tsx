import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { calcularIndicadores, type FormatoIndicador, type Indicador, type StatusIndicador } from '../domain/indicadores'
import { formatBRL } from '../domain/format'
import { contaTemMoedaEstrangeira } from '../domain/moeda'
import { Card, PageHeader, StatCard } from '../components/ui'
import { STATUS } from '../domain/palette'
import clsx from 'clsx'

function formatarValor(valor: number | null, formato: FormatoIndicador): string {
  if (valor == null || !isFinite(valor)) return '—'
  if (formato === 'percentual') return `${(valor * 100).toFixed(1)}%`
  if (formato === 'dias') return `${valor.toFixed(0)} dias`
  return `${valor.toFixed(2)}x`
}

const ROTULO_STATUS: Record<StatusIndicador, string | null> = {
  good: 'Bom',
  warning: 'Atenção',
  critical: 'Crítico',
  neutro: null,
}

function corStatus(status: StatusIndicador): string {
  if (status === 'good') return STATUS.good
  if (status === 'warning') return STATUS.warning
  if (status === 'critical') return STATUS.critical
  return '#94a3b8'
}

function CardIndicador({ ind }: { ind: Indicador }) {
  const rotulo = ROTULO_STATUS[ind.status]
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-ink">{ind.nome}</p>
        {rotulo && (
          <span
            className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
            style={{ backgroundColor: `${corStatus(ind.status)}1a`, color: corStatus(ind.status) }}
          >
            {rotulo}
          </span>
        )}
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{formatarValor(ind.valor, ind.formato)}</p>
      <p className="mt-2 text-xs text-ink-secondary">{ind.descricao}</p>
    </Card>
  )
}

function Secao({ titulo, indicadores }: { titulo: string; indicadores: Indicador[] }) {
  return (
    <div className="mb-8">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-secondary">{titulo}</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {indicadores.map((ind) => (
          <CardIndicador key={ind.chave} ind={ind} />
        ))}
      </div>
    </div>
  )
}

export default function Indicadores() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const itens = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const painel =
    contas && lancamentos && categorias && itens ? calcularIndicadores(contas, lancamentos, categorias, itens, cotacoes) : null

  return (
    <div>
      <PageHeader
        title="Indicadores"
        subtitle="Os mesmos índices usados pra analisar o balanço de uma empresa, adaptados para a saúde financeira da família (últimos 12 meses)."
      />

      {!painel ? null : (
        <>
          <div className="mb-8 grid gap-4 sm:grid-cols-3">
            <StatCard label="Ativo total" value={formatBRL(painel.patrimonio.ativoTotal)} />
            <StatCard label="Passivo total" value={formatBRL(painel.patrimonio.passivoTotal)} />
            <StatCard
              label="Patrimônio líquido"
              value={formatBRL(painel.patrimonio.patrimonioLiquido)}
              tone={painel.patrimonio.patrimonioLiquido >= 0 ? 'good' : 'critical'}
            />
          </div>

          <Secao titulo="I — Índices de Liquidez" indicadores={painel.liquidez} />
          <Secao titulo="II — Índices de Rotatividade" indicadores={painel.rotatividade} />
          <Secao titulo="III — Índices de Rentabilidade" indicadores={painel.rentabilidade} />
          <Secao titulo="IV — Índices de Risco" indicadores={painel.risco} />

          <p className={clsx('text-xs text-ink-muted')}>
            Cálculos com base nos lançamentos "realizados" dos últimos 12 meses e no patrimônio cadastrado em "Contas" e
            "Patrimônio". As faixas de "Bom / Atenção / Crítico" são referências gerais, não recomendação financeira.
            {temMoedaEstrangeira &&
              ' O Patrimônio (Ativo/Passivo) já converte contas em moeda estrangeira pra Reais pela cotação cadastrada; os índices de Rentabilidade e Rotatividade, porém, não incluem os lançamentos dessas contas.'}
          </p>
        </>
      )}
    </div>
  )
}
