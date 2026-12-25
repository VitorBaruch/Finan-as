import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { calcularFluxoCaixa, ultimosMeses } from '../domain/reports'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { apenasContasBRL, contaTemMoedaEstrangeira, contasBRL } from '../domain/moeda'
import { paletaGrafico } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { Card, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

export default function FluxoDeCaixa() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const [status, setStatus] = useState<'realizado' | 'previsto'>('realizado')
  const [janela, setJanela] = useState(6)

  const meses = useMemo(() => ultimosMeses(janela), [janela])
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const pontos = useMemo(
    () =>
      contas && lancamentos ? calcularFluxoCaixa(contasBRL(contas), apenasContasBRL(contas, lancamentos), meses, status) : [],
    [contas, lancamentos, meses, status],
  )

  const dadosGrafico = pontos.map((p) => ({ ...p, mesLabel: formatMesAno(p.mes) }))

  return (
    <div>
      <PageHeader
        title="Fluxo de Caixa"
        subtitle="Entradas, saídas e saldo acumulado da família mês a mês."
        action={
          <div className="flex gap-3">
            <Select value={status} onChange={(e) => setStatus(e.target.value as 'realizado' | 'previsto')} className="w-40">
              <option value="realizado">Realizado</option>
              <option value="previsto">Previsto</option>
            </Select>
            <Select value={janela} onChange={(e) => setJanela(Number(e.target.value))} className="w-36">
              <option value={3}>3 meses</option>
              <option value={6}>6 meses</option>
              <option value={12}>12 meses</option>
            </Select>
          </div>
        }
      />

      {temMoedaEstrangeira && (
        <div className="mb-6 rounded-md border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Este fluxo de caixa não inclui contas em moeda estrangeira (ainda não convertidas pra Reais aqui).
        </div>
      )}

      <Card className="mb-6">
        <h3 className="mb-4 text-sm font-semibold text-ink">Saldo acumulado</h3>
        {dadosGrafico.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem dados suficientes.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={dadosGrafico} margin={{ left: 8, right: 16, top: 8 }}>
              <defs>
                <linearGradient id="saldoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={paleta.categorical[0]} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={paleta.categorical[0]} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={paleta.ink.grid} />
              <XAxis dataKey="mesLabel" stroke={paleta.ink.muted} fontSize={12} tickLine={false} axisLine={{ stroke: paleta.ink.baseline }} />
              <YAxis
                stroke={paleta.ink.muted}
                fontSize={12}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => formatBRL(v)}
                width={90}
              />
              <Tooltip
                formatter={formatBRLTooltip}
                labelFormatter={(l) => l}
                contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
              />
              <Area
                type="monotone"
                dataKey="saldoAcumulado"
                stroke={paleta.categorical[0]}
                strokeWidth={2}
                fill="url(#saldoFill)"
                dot={{ r: 3, fill: paleta.categorical[0], strokeWidth: 0 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="px-4 py-2">Mês</th>
              <th className="px-4 py-2 text-right">Entradas</th>
              <th className="px-4 py-2 text-right">Saídas</th>
              <th className="px-4 py-2 text-right">Resultado</th>
              <th className="px-4 py-2 text-right">Saldo acumulado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {pontos.map((p) => (
              <tr key={p.mes}>
                <td className="px-4 py-2 text-ink">{formatMesAno(p.mes)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-[#0ca30c]">{formatBRL(p.entradas)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-[#d03b3b]">{formatBRL(p.saidas)}</td>
                <td
                  className={clsx(
                    'px-4 py-2 text-right tabular-nums font-medium',
                    p.resultado >= 0 ? 'text-[#0ca30c]' : 'text-[#d03b3b]',
                  )}
                >
                  {formatBRL(p.resultado)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums font-semibold text-ink">
                  {formatBRL(p.saldoAcumulado)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
