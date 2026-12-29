import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import clsx from 'clsx'
import { db } from '../db/db'
import { calcularDRE, filtrarPorVisao } from '../domain/reports'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { apenasContasBRL, contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { exportarDrePdf } from '../domain/exportarPdf'
import { Button, Card, Input, Label } from '../components/ui'
import { demonstracaoAtiva } from '../demonstracao/modo'
import { AvisoMoeda, Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta } from './nova/comum'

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
  const semLancamentos = !!dre && dre.grupos.length === 0
  const mesLabel = formatMesAno(mes)

  async function exportarPdf() {
    if (!dre) return
    if (demonstracaoAtiva()) {
      window.alert('Na demonstração, o PDF é fictício e nenhum arquivo real é baixado.')
      return
    }
    await exportarDrePdf(dre, formatMesAno(mes))
  }

  const frase =
    dre && dre.totalReceitas === 0 && dre.totalDespesas > 0
      ? `Saiu ${formatBRL(dre.totalDespesas)} e não entrou nada em ${mesLabel} — por isso não há margem pra calcular.`
      : dre && dre.resultado > 0
        ? `Sobrou ${formatBRL(dre.resultado)} em ${mesLabel}: de cada R$ 100 que entraram, ficaram ${margem.toFixed(0)}.`
        : dre && dre.resultado < 0
          ? `Faltou ${formatBRL(Math.abs(dre.resultado))} em ${mesLabel}: saiu mais do que entrou (margem de ${margem.toFixed(0)}%).`
          : `Empatou em ${mesLabel}: entrou exatamente o que saiu, margem de 0%.`

  return (
    <div>
      <TituloPergunta
        pergunta="A casa deu lucro esse mês?"
        apoio={
          visao === VISAO_CASAL
            ? `DRE (Demonstração do Resultado) de ${mesLabel}: receitas menos despesas da família, só com lançamentos realizados.`
            : `DRE (Demonstração do Resultado) de ${mesLabel}: só os lançamentos de ${visao}, já realizados. Mude a visão na barra lateral.`
        }
      />

      <div className="animar-subir mb-6 flex flex-wrap items-end gap-3">
        <div>
          <Label>Mês</Label>
          <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-44" />
        </div>
        {dre && !semLancamentos && (
          <Button variant="secondary" onClick={exportarPdf} className="ml-auto">
            Exportar PDF
          </Button>
        )}
      </div>

      {temMoedaEstrangeira && (
        <AvisoMoeda texto="Este DRE não inclui lançamentos de contas em moeda estrangeira (ainda não convertidas pra Reais aqui)." />
      )}

      {dre && semLancamentos && (
        <EstadoVazio
          titulo={`Nada lançado em ${mesLabel}`}
          texto="Sem receitas nem despesas realizadas neste mês, não há resultado pra mostrar. Escolha outro mês acima ou lance o que entrou e saiu."
        />
      )}

      {dre && !semLancamentos && (
        <>
          <HeroRelatorio
            tom={dre.resultado >= 0 ? 'good' : 'bad'}
            rotulo={`Resultado de ${mesLabel}`}
            valor={formatBRL(dre.resultado)}
            frase={frase}
            selo={dre.totalReceitas > 0 ? `margem de ${margem.toFixed(0)}%` : 'sem receita no mês'}
            contas={[
              { rotulo: 'Receitas (entrou)', valor: formatBRL(dre.totalReceitas) },
              { rotulo: 'Despesas (saiu)', valor: formatBRL(dre.totalDespesas) },
              { rotulo: 'Margem sobre a receita', valor: dre.totalReceitas > 0 ? `${margem.toFixed(0)}%` : '—' },
            ]}
          />

          <Card className="animar-subir animar-subir-2 mb-6">
            <h3 className="font-display text-base font-semibold text-ink">Receitas x despesas por grupo</h3>
            <p className="mb-4 mt-0.5 text-sm text-ink-secondary">
              Barras pra direita são o que entrou; pra esquerda, o que saiu em {mesLabel}.
            </p>
            <ResponsiveContainer width="100%" height={Math.max(160, dadosGrafico.length * 44)}>
              <BarChart data={dadosGrafico} layout="vertical" margin={{ left: 0, right: 16 }}>
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatBRL(v)}
                  stroke={paleta.ink.muted}
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: paleta.ink.baseline }}
                />
                <YAxis
                  type="category"
                  dataKey="grupo"
                  stroke={paleta.ink.secondary}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={112}
                />
                <Tooltip
                  formatter={(v) => formatBRLTooltip(Math.abs(Number(v)))}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: paleta.ink.grid,
                    fontSize: 12,
                    backgroundColor: paleta.surface,
                    color: paleta.ink.primary,
                  }}
                />
                <Bar dataKey="total" radius={4} maxBarSize={28}>
                  {dadosGrafico.map((d, i) => (
                    <Cell key={i} fill={d.tipo === 'receita' ? paleta.categorical[0] : paleta.categorical[7]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <Card className="animar-subir animar-subir-3">
            <h3 className="font-display text-base font-semibold text-ink">Grupo a grupo</h3>
            <p className="mb-2 mt-0.5 text-sm text-ink-secondary">
              A barra e o percentual mostram o peso de cada grupo sobre a receita do mês.
            </p>
            <div className="divide-y divide-hairline">
              {dre.grupos.map((g) => {
                const percentual = dre.totalReceitas > 0 ? (g.total / dre.totalReceitas) * 100 : null
                return (
                  <section key={`${g.tipo}:${g.grupo}`} className="py-4 first:pt-2">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h4 className="min-w-0 flex-1 truncate font-semibold text-ink">{g.grupo}</h4>
                      <Selo tom={g.tipo === 'receita' ? 'good' : 'bad'}>
                        {g.tipo === 'receita' ? 'Receita' : 'Despesa'}
                      </Selo>
                      <p
                        className={clsx(
                          'numero-grande text-lg font-bold tabular-nums',
                          g.tipo === 'receita' ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
                        )}
                      >
                        {formatBRL(g.total)}
                      </p>
                      <p className="w-14 text-right text-sm tabular-nums text-ink-secondary">
                        {percentual !== null ? `${percentual.toFixed(0)}%` : '—'}
                      </p>
                    </div>
                    <div className="mt-2">
                      <Barra percentual={percentual ?? 0} tom={g.tipo === 'receita' ? 'good' : 'bad'} />
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {g.linhas.map((l) => (
                        <li key={l.categoriaId} className="flex items-baseline gap-3 pl-3 text-sm">
                          <span className="min-w-0 flex-1 truncate text-ink-secondary">{l.nome}</span>
                          <span className="tabular-nums text-ink-secondary">{formatBRL(l.total)}</span>
                          <span className="w-14 text-right tabular-nums text-ink-muted">
                            {dre.totalReceitas > 0 ? `${((l.total / dre.totalReceitas) * 100).toFixed(0)}%` : '—'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              })}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t-2 border-hairline pt-4">
              <p className="min-w-0 flex-1 font-semibold text-ink">Resultado do período</p>
              <p
                className={clsx(
                  'numero-grande text-lg font-bold tabular-nums',
                  dre.resultado >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
                )}
              >
                {formatBRL(dre.resultado)}
              </p>
              <p className="w-14 text-right text-sm tabular-nums text-ink-secondary">
                {dre.totalReceitas > 0 ? `${margem.toFixed(0)}%` : '—'}
              </p>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
