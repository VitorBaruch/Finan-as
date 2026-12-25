import { Fragment, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { calcularDRE, filtrarPorVisao } from '../domain/reports'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { apenasContasBRL, contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { exportarDrePdf } from '../domain/exportarPdf'
import { Button, Card, Input, PageHeader, StatCard } from '../components/ui'
import clsx from 'clsx'

export default function DRE() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const { visao } = useVisao()
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7))

  const lancamentosFiltrados = useMemo(() => {
    if (!lancamentos || !contas) return lancamentos
    return filtrarPorVisao(apenasContasBRL(contas, lancamentos), contas, visao)
  }, [lancamentos, contas, visao])

  const dre = useMemo(
    () => (lancamentosFiltrados && categorias ? calcularDRE(lancamentosFiltrados, categorias, mes) : null),
    [lancamentosFiltrados, categorias, mes],
  )

  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const dadosGrafico = useMemo(() => {
    if (!dre) return []
    return dre.grupos.map((g) => ({
      grupo: g.grupo,
      total: g.tipo === 'despesa' ? -g.total : g.total,
      tipo: g.tipo,
    }))
  }, [dre])

  const margem = dre && dre.totalReceitas > 0 ? (dre.resultado / dre.totalReceitas) * 100 : 0

  async function exportarPdf() {
    if (!dre) return
    await exportarDrePdf(dre, formatMesAno(mes))
  }

  return (
    <div>
      <PageHeader
        title="DRE"
        subtitle={
          visao === VISAO_CASAL
            ? 'Demonstração do Resultado — receitas menos despesas da família no período.'
            : `Demonstração do Resultado — só os lançamentos de ${visao} (mude a visão na barra lateral).`
        }
        action={<Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-40" />}
      />

      {temMoedaEstrangeira && (
        <div className="mb-6 rounded-md border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Este DRE não inclui lançamentos de contas em moeda estrangeira (ainda não convertidas pra Reais aqui).
        </div>
      )}

      {dre && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <StatCard label="Receitas" value={formatBRL(dre.totalReceitas)} tone="good" />
            <StatCard label="Despesas" value={formatBRL(dre.totalDespesas)} tone="critical" />
            <StatCard
              label="Resultado (margem)"
              value={`${formatBRL(dre.resultado)}  ·  ${margem.toFixed(0)}%`}
              tone={dre.resultado >= 0 ? 'good' : 'critical'}
            />
          </div>

          <Card className="mb-6">
            <h3 className="mb-4 text-sm font-semibold text-ink">Receitas x Despesas por grupo — {formatMesAno(mes)}</h3>
            {dadosGrafico.length === 0 ? (
              <p className="text-sm text-ink-muted">Sem lançamentos realizados neste mês.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, dadosGrafico.length * 44)}>
                <BarChart data={dadosGrafico} layout="vertical" margin={{ left: 24, right: 24 }}>
                  <XAxis type="number" tickFormatter={(v) => formatBRL(v)} stroke={paleta.ink.muted} fontSize={12} tickLine={false} axisLine={{ stroke: paleta.ink.baseline }} />
                  <YAxis type="category" dataKey="grupo" stroke={paleta.ink.secondary} fontSize={12} tickLine={false} axisLine={false} width={160} />
                  <Tooltip
                    formatter={(v) => formatBRLTooltip(Math.abs(Number(v)))}
                    contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                  />
                  <Bar dataKey="total" radius={4} maxBarSize={28}>
                    {dadosGrafico.map((d, i) => (
                      <Cell key={i} fill={d.tipo === 'receita' ? paleta.categorical[0] : paleta.categorical[7]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>

          <div className="mb-3 flex justify-end">
            <Button variant="secondary" onClick={exportarPdf}>
              Exportar PDF
            </Button>
          </div>

          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-4 py-2">Grupo / Categoria</th>
                  <th className="px-4 py-2 text-right">Valor</th>
                  <th className="px-4 py-2 text-right">% da Receita</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {dre.grupos.map((g) => (
                  <Fragment key={g.grupo}>
                    <tr className="bg-surface-2/60">
                      <td className="px-4 py-2 font-semibold text-ink">{g.grupo}</td>
                      <td
                        className={clsx(
                          'px-4 py-2 text-right font-semibold tabular-nums',
                          g.tipo === 'receita' ? 'text-[#0ca30c]' : 'text-[#d03b3b]',
                        )}
                      >
                        {formatBRL(g.total)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-ink-secondary">
                        {dre.totalReceitas > 0 ? `${((g.total / dre.totalReceitas) * 100).toFixed(0)}%` : '—'}
                      </td>
                    </tr>
                    {g.linhas.map((l) => (
                      <tr key={l.categoriaId}>
                        <td className="px-4 py-2 pl-8 text-ink-secondary">{l.nome}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-ink-secondary">{formatBRL(l.total)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-ink-muted">
                          {dre.totalReceitas > 0 ? `${((l.total / dre.totalReceitas) * 100).toFixed(0)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                <tr className="border-t-2 border-hairline">
                  <td className="px-4 py-3 font-semibold text-ink">Resultado do período</td>
                  <td
                    className={clsx(
                      'px-4 py-3 text-right font-semibold tabular-nums',
                      dre.resultado >= 0 ? 'text-[#0ca30c]' : 'text-[#d03b3b]',
                    )}
                  >
                    {formatBRL(dre.resultado)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-secondary">{margem.toFixed(0)}%</td>
                </tr>
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  )
}
