import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { alertaCaixaSemana, projetarSaldoDiario } from '../domain/projecao'
import { formatBRL, formatBRLTooltip, formatDataCurta } from '../domain/format'
import { contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico, STATUS } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { Card, PageHeader, Select, StatCard } from '../components/ui'

export default function Projecao() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const [horizonte, setHorizonte] = useState(30)
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const pontos = useMemo(
    () => (contas && lancamentos ? projetarSaldoDiario(contas, lancamentos, horizonte, new Date(), cotacoes) : []),
    [contas, lancamentos, horizonte, cotacoes],
  )
  const alerta = contas && lancamentos ? alertaCaixaSemana(contas, lancamentos, new Date(), cotacoes) : null

  const dadosGrafico = pontos.map((p) => ({ ...p, dataLabel: formatDataCurta(p.data) }))
  const saldoFinal = pontos[pontos.length - 1]?.saldoProjetado ?? 0
  const pontoMinimo = pontos.reduce((min, p) => (p.saldoProjetado < (min?.saldoProjetado ?? Infinity) ? p : min), pontos[0])
  const ficaNegativo = pontoMinimo && pontoMinimo.saldoProjetado < 0

  return (
    <div>
      <PageHeader
        title="Projeção de Caixa"
        subtitle="Quanto sobra (ou falta) daqui a 30, 60 ou 90 dias, considerando o que já está previsto."
        action={
          <Select value={horizonte} onChange={(e) => setHorizonte(Number(e.target.value))} className="w-36">
            <option value={30}>30 dias</option>
            <option value={60}>60 dias</option>
            <option value={90}>90 dias</option>
          </Select>
        }
      />

      {alerta && (
        <div className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <strong>Atenção:</strong> as despesas previstas para os próximos 7 dias ({formatBRL(alerta.despesasSemana)})
          superam o saldo disponível nas contas líquidas ({formatBRL(alerta.saldoDisponivel)}) em{' '}
          <strong>{formatBRL(alerta.deficit)}</strong>.
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={`Saldo projetado em ${horizonte} dias`} value={formatBRL(saldoFinal)} tone={saldoFinal >= 0 ? 'good' : 'critical'} />
        <StatCard
          label="Menor saldo no período"
          value={pontoMinimo ? formatBRL(pontoMinimo.saldoProjetado) : '—'}
          tone={ficaNegativo ? 'critical' : 'neutral'}
        />
        <StatCard
          label="Data do menor saldo"
          value={pontoMinimo ? formatDataCurta(pontoMinimo.data) : '—'}
        />
      </div>

      <Card>
        <h3 className="mb-4 text-sm font-semibold text-ink">Saldo projetado dia a dia</h3>
        {dadosGrafico.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem dados suficientes.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={dadosGrafico} margin={{ left: 8, right: 16, top: 8 }}>
              <defs>
                <linearGradient id="projecaoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={paleta.categorical[0]} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={paleta.categorical[0]} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={paleta.ink.grid} />
              <XAxis
                dataKey="dataLabel"
                stroke={paleta.ink.muted}
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: paleta.ink.baseline }}
                interval={Math.max(0, Math.floor(dadosGrafico.length / 8) - 1)}
              />
              <YAxis stroke={paleta.ink.muted} fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => formatBRL(v)} width={90} />
              <Tooltip
                formatter={formatBRLTooltip}
                contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
              />
              <Area
                type="monotone"
                dataKey="saldoProjetado"
                stroke={ficaNegativo ? STATUS.critical : paleta.categorical[0]}
                strokeWidth={2}
                fill="url(#projecaoFill)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </Card>

      <p className="mt-3 text-xs text-ink-muted">
        Considera o saldo atual das contas mais os lançamentos previstos (contas a pagar/receber, faturas de cartão já
        lançadas, recorrências e parcelas). Não inclui despesas que ainda não foram lançadas de nenhuma forma.
        {temMoedaEstrangeira &&
          ' O saldo atual já converte contas em moeda estrangeira pra Reais, mas os lançamentos futuros previstos dessas contas não entram na projeção.'}
      </p>
    </div>
  )
}
