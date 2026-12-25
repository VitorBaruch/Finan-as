import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { compararGastosPorCategoria, type LinhaComparativa } from '../domain/sazonalidade'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { filtrarPorVisao, ultimosMeses } from '../domain/reports'
import { apenasContasBRL, contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico, STATUS } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { Card, PageHeader, Select } from '../components/ui'

type Base = 'anterior' | 'media3'

export default function Comparativo() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const { visao } = useVisao()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const [base, setBase] = useState<Base>('anterior')
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const linhas = useMemo(
    () =>
      contas && lancamentos && categorias
        ? compararGastosPorCategoria(filtrarPorVisao(apenasContasBRL(contas, lancamentos), contas, visao), categorias)
        : [],
    [contas, lancamentos, categorias, visao],
  )
  const [tresMesesAtras, , mesAnterior, mesAtual] = useMemo(() => ultimosMeses(4), [])

  const comAtividade = linhas.filter((l) => l.atual > 0 || l.anterior > 0 || l.media3Meses > 0)
  const rotuloBase = base === 'anterior' ? formatMesAno(mesAnterior) : `Média ${formatMesAno(tresMesesAtras)}–${formatMesAno(mesAnterior)}`
  const rotuloAtual = formatMesAno(mesAtual)

  const dadosGrafico = comAtividade.map((l) => ({
    nome: l.nome,
    atual: l.atual,
    baseValor: base === 'anterior' ? l.anterior : l.media3Meses,
  }))

  function variacaoDaLinha(l: LinhaComparativa): number | null {
    return base === 'anterior' ? l.variacaoAnterior : l.variacaoMedia3Meses
  }

  return (
    <div>
      <PageHeader
        title="Comparativo de Gastos"
        subtitle={
          visao === VISAO_CASAL
            ? 'Onde os gastos por categoria subiram ou caíram em relação ao mês anterior ou à média recente — para detectar variações fora do padrão.'
            : `Só os gastos de ${visao} (mude a visão na barra lateral).`
        }
        action={
          <Select value={base} onChange={(e) => setBase(e.target.value as Base)} className="w-64">
            <option value="anterior">Comparar com mês anterior</option>
            <option value="media3">Comparar com média de 3 meses</option>
          </Select>
        }
      />

      {temMoedaEstrangeira && (
        <div className="mb-6 rounded-md border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Este comparativo não inclui contas em moeda estrangeira (ainda não convertidas pra Reais aqui).
        </div>
      )}

      <Card className="mb-6">
        <h3 className="mb-4 text-sm font-semibold text-ink">
          {rotuloAtual} vs. {rotuloBase}
        </h3>
        {dadosGrafico.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem despesas suficientes para comparar ainda.</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(200, dadosGrafico.length * 44)}>
            <BarChart data={dadosGrafico} layout="vertical" margin={{ left: 8, right: 24 }} barGap={4}>
              <CartesianGrid horizontal={false} stroke={paleta.ink.grid} />
              <XAxis
                type="number"
                stroke={paleta.ink.muted}
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: paleta.ink.baseline }}
                tickFormatter={(v) => formatBRL(v)}
              />
              <YAxis type="category" dataKey="nome" stroke={paleta.ink.secondary} fontSize={12} tickLine={false} axisLine={false} width={140} />
              <Tooltip
                formatter={formatBRLTooltip}
                contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="baseValor" name={rotuloBase} fill={paleta.outros} radius={4} maxBarSize={14} />
              <Bar dataKey="atual" name={rotuloAtual} fill={paleta.categorical[0]} radius={4} maxBarSize={14} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="px-3 py-2">Categoria</th>
              <th className="px-3 py-2 text-right">{rotuloAtual}</th>
              <th className="px-3 py-2 text-right">{rotuloBase}</th>
              <th className="px-3 py-2 text-right">Variação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {comAtividade.map((l) => {
              const variacao = variacaoDaLinha(l)
              const valorBase = base === 'anterior' ? l.anterior : l.media3Meses
              return (
                <tr key={l.categoriaId}>
                  <td className="px-3 py-2 font-medium text-ink">{l.nome}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">{formatBRL(l.atual)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink-secondary">{formatBRL(valorBase)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums font-medium">
                    {variacao == null ? (
                      <span style={{ color: STATUS.serious }}>Novo</span>
                    ) : variacao === 0 ? (
                      <span className="text-ink-muted">—</span>
                    ) : (
                      <span style={{ color: variacao > 0 ? STATUS.critical : STATUS.good }}>
                        {variacao > 0 ? '+' : ''}
                        {(variacao * 100).toFixed(0)}%
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
            {comAtividade.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">
                  Sem despesas para comparar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
