import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import clsx from 'clsx'
import { db } from '../db/db'
import { calcularFluxoCaixa, ultimosMeses } from '../domain/reports'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { apenasContasBRL, contaTemMoedaEstrangeira, contasBRL } from '../domain/moeda'
import { paletaGrafico } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { Card, Label, Select } from '../components/ui'
import { AvisoMoeda, Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta } from './nova/comum'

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

  const ultimo = pontos[pontos.length - 1]
  const semMovimento = pontos.length > 0 && pontos.every((p) => p.entradas === 0 && p.saidas === 0)
  const totalEntradas = pontos.reduce((a, p) => a + p.entradas, 0)
  const totalSaidas = pontos.reduce((a, p) => a + p.saidas, 0)
  const maiorValor = Math.max(0, ...pontos.flatMap((p) => [p.entradas, p.saidas]))

  const frase = !ultimo
    ? undefined
    : semMovimento
      ? `Nenhuma entrada nem saída ${status === 'realizado' ? 'realizada' : 'prevista'} nos últimos ${janela} meses — o saldo é só o saldo inicial das contas.`
      : ultimo.resultado > 0
        ? `Em ${formatMesAno(ultimo.mes)} entrou ${formatBRL(ultimo.entradas)} e saiu ${formatBRL(ultimo.saidas)}: sobrou ${formatBRL(ultimo.resultado)} no mês.`
        : ultimo.resultado < 0
          ? `Em ${formatMesAno(ultimo.mes)} entrou ${formatBRL(ultimo.entradas)} e saiu ${formatBRL(ultimo.saidas)}: faltou ${formatBRL(Math.abs(ultimo.resultado))} no mês.`
          : ultimo.entradas > 0
            ? `Em ${formatMesAno(ultimo.mes)} entrou exatamente o que saiu (${formatBRL(ultimo.entradas)}): resultado zero no mês.`
            : `Em ${formatMesAno(ultimo.mes)} ainda não entrou nem saiu nada ${status === 'realizado' ? 'realizado' : 'previsto'}.`

  return (
    <div>
      <TituloPergunta
        pergunta="Quando o dinheiro entra e sai?"
        apoio={
          status === 'realizado'
            ? 'Fluxo de caixa da família mês a mês, só com o que já entrou e saiu de verdade.'
            : 'Fluxo de caixa da família mês a mês, só com os lançamentos marcados como previstos.'
        }
      />

      <div className="animar-subir mb-6 grid grid-cols-2 gap-3 sm:flex">
        <div>
          <Label>Tipo</Label>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'realizado' | 'previsto')}
            className="w-full sm:w-40"
          >
            <option value="realizado">Realizado</option>
            <option value="previsto">Previsto</option>
          </Select>
        </div>
        <div>
          <Label>Período</Label>
          <Select value={janela} onChange={(e) => setJanela(Number(e.target.value))} className="w-full sm:w-36">
            <option value={3}>3 meses</option>
            <option value={6}>6 meses</option>
            <option value={12}>12 meses</option>
          </Select>
        </div>
      </div>

      {temMoedaEstrangeira && (
        <AvisoMoeda texto="Este fluxo de caixa não inclui contas em moeda estrangeira (ainda não convertidas pra Reais aqui)." />
      )}

      {ultimo && (
        <HeroRelatorio
          tom={semMovimento ? 'neutro' : ultimo.saldoAcumulado >= 0 ? 'good' : 'bad'}
          rotulo={`Saldo acumulado até ${formatMesAno(ultimo.mes)}`}
          valor={formatBRL(ultimo.saldoAcumulado)}
          frase={frase}
          selo={semMovimento ? 'sem movimento no período' : ultimo.saldoAcumulado >= 0 ? 'no azul' : 'no vermelho'}
          contas={[
            { rotulo: `Entradas em ${janela} meses`, valor: formatBRL(totalEntradas) },
            { rotulo: `Saídas em ${janela} meses`, valor: formatBRL(totalSaidas) },
            { rotulo: 'Resultado do período', valor: formatBRL(totalEntradas - totalSaidas) },
            { rotulo: `Resultado de ${formatMesAno(ultimo.mes)}`, valor: formatBRL(ultimo.resultado) },
          ]}
        />
      )}

      {pontos.length === 0 ? (
        <EstadoVazio
          titulo="Ainda sem dados pra montar o fluxo"
          texto="Cadastre suas contas e lançamentos pra ver, mês a mês, quando o dinheiro entra, quando sai e como o saldo se mexe."
        />
      ) : semMovimento ? (
        <EstadoVazio
          titulo="Nada se mexeu neste período"
          texto={`Sem entradas nem saídas ${status === 'realizado' ? 'realizadas' : 'previstas'} nos últimos ${janela} meses, não há gráfico nem lista pra mostrar — o saldo acima é o saldo inicial das suas contas.`}
        />
      ) : (
        <>
          <Card className="animar-subir animar-subir-2 mb-6">
            <h3 className="font-display text-base font-semibold text-ink">Saldo acumulado mês a mês</h3>
            <p className="mb-4 mt-0.5 text-sm text-ink-secondary">
              A linha sobe nos meses em que entrou mais do que saiu, e desce nos meses contrários.
            </p>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={dadosGrafico} margin={{ left: 0, right: 16, top: 8 }}>
                <defs>
                  <linearGradient id="saldoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={paleta.categorical[0]} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={paleta.categorical[0]} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={paleta.ink.grid} />
                <XAxis
                  dataKey="mesLabel"
                  stroke={paleta.ink.muted}
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: paleta.ink.baseline }}
                />
                <YAxis
                  stroke={paleta.ink.muted}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatBRL(v)}
                  width={78}
                />
                <Tooltip
                  formatter={formatBRLTooltip}
                  labelFormatter={(l) => l}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: paleta.ink.grid,
                    fontSize: 12,
                    backgroundColor: paleta.surface,
                    color: paleta.ink.primary,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="saldoAcumulado"
                  name="Saldo acumulado"
                  stroke={paleta.categorical[0]}
                  strokeWidth={2}
                  fill="url(#saldoFill)"
                  dot={{ r: 3, fill: paleta.categorical[0], strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </Card>

          <Card className="animar-subir animar-subir-3">
            <h3 className="font-display text-base font-semibold text-ink">Mês a mês</h3>
            <p className="mb-2 mt-0.5 text-sm text-ink-secondary">
              As barras comparam entradas e saídas na mesma escala em todo o período.
            </p>
            <div className="divide-y divide-hairline">
              {pontos.map((p, i) => (
                <section
                  key={p.mes}
                  className={clsx('py-4 first:pt-2', i === pontos.length - 1 && '-mx-3 rounded-2xl bg-surface-2/60 px-3')}
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h4 className="min-w-0 flex-1 truncate font-semibold text-ink">{formatMesAno(p.mes)}</h4>
                    {i === pontos.length - 1 && <Selo tom="neutro">mês atual</Selo>}
                    <p
                      className={clsx(
                        'numero-grande text-lg font-bold tabular-nums',
                        p.resultado >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
                      )}
                    >
                      {formatBRL(p.resultado)}
                    </p>
                  </div>
                  <p className="mt-0.5 text-sm text-ink-secondary">
                    Saldo acumulado: <span className="font-semibold tabular-nums text-ink">{formatBRL(p.saldoAcumulado)}</span>
                  </p>
                  <div className="mt-3 space-y-2.5">
                    <div>
                      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-ink-secondary">Entradas</span>
                        <span className="tabular-nums text-[var(--c-good)]">{formatBRL(p.entradas)}</span>
                      </div>
                      <Barra percentual={maiorValor > 0 ? (p.entradas / maiorValor) * 100 : 0} tom="good" />
                    </div>
                    <div>
                      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-ink-secondary">Saídas</span>
                        <span className="tabular-nums text-[var(--c-bad)]">{formatBRL(p.saidas)}</span>
                      </div>
                      <Barra percentual={maiorValor > 0 ? (p.saidas / maiorValor) * 100 : 0} tom="bad" />
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
