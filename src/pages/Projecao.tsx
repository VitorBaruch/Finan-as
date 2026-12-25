import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { alertaCaixaSemana, projetarSaldoDiario } from '../domain/projecao'
import { formatBRL, formatBRLTooltip, formatDataCurta } from '../domain/format'
import { contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico, STATUS } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { Card, Select } from '../components/ui'
import { EstadoVazio, HeroRelatorio, TituloPergunta, type TomHero } from './nova/comum'

export default function Projecao() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const [horizonte, setHorizonte] = useState(30)
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false
  const carregando = !contas || !lancamentos
  const semDados = !carregando && contas.length === 0

  const pontos = useMemo(
    () => (contas && lancamentos ? projetarSaldoDiario(contas, lancamentos, horizonte, new Date(), cotacoes) : []),
    [contas, lancamentos, horizonte, cotacoes],
  )
  const alerta = contas && lancamentos ? alertaCaixaSemana(contas, lancamentos, new Date(), cotacoes) : null

  const dadosGrafico = pontos.map((p) => ({ ...p, dataLabel: formatDataCurta(p.data) }))
  const saldoFinal = pontos[pontos.length - 1]?.saldoProjetado ?? 0
  const pontoMinimo = pontos.reduce((min, p) => (p.saldoProjetado < (min?.saldoProjetado ?? Infinity) ? p : min), pontos[0])
  const ficaNegativo = pontoMinimo && pontoMinimo.saldoProjetado < 0

  const tom: TomHero = ficaNegativo ? 'bad' : alerta ? 'warn' : 'good'
  const corGrafico = ficaNegativo ? STATUS.critical : paleta.categorical[0]

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TituloPergunta
          pergunta="O dinheiro aguenta até quando?"
          apoio="Quanto sobra (ou falta) daqui a 30, 60 ou 90 dias, considerando o que já está previsto."
        />
        <Select
          value={horizonte}
          onChange={(e) => setHorizonte(Number(e.target.value))}
          className="w-full shrink-0 sm:w-36"
          aria-label="Horizonte da projeção"
        >
          <option value={30}>30 dias</option>
          <option value={60}>60 dias</option>
          <option value={90}>90 dias</option>
        </Select>
      </div>

      {carregando ? (
        <p className="text-sm text-ink-secondary">Carregando seus dados…</p>
      ) : semDados ? (
        <EstadoVazio
          titulo="Ainda não dá pra projetar"
          texto="Cadastre suas contas e os lançamentos previstos (contas a pagar e a receber) para ver até quando o dinheiro aguenta."
        />
      ) : (
        <>
          <HeroRelatorio
            tom={tom}
            rotulo={`Saldo projetado em ${horizonte} dias`}
            valor={formatBRL(saldoFinal)}
            selo={ficaNegativo ? 'Fica negativo' : alerta ? 'Semana apertada' : 'Aguenta o período'}
            frase={
              pontoMinimo
                ? ficaNegativo
                  ? `O ponto mais baixo é ${formatBRL(pontoMinimo.saldoProjetado)} em ${formatDataCurta(pontoMinimo.data)} — o saldo fica negativo no caminho.`
                  : `O ponto mais baixo é ${formatBRL(pontoMinimo.saldoProjetado)} em ${formatDataCurta(pontoMinimo.data)}, sem ficar negativo.`
                : undefined
            }
            contas={[
              { rotulo: `Saldo projetado em ${horizonte} dias`, valor: formatBRL(saldoFinal) },
              { rotulo: 'Menor saldo no período', valor: pontoMinimo ? formatBRL(pontoMinimo.saldoProjetado) : '—' },
              { rotulo: 'Data do menor saldo', valor: pontoMinimo ? formatDataCurta(pontoMinimo.data) : '—' },
            ]}
          />

          {alerta && (
            <div
              role="alert"
              className="animar-subir animar-subir-2 mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--c-bad)]/30 bg-[var(--c-bad-soft)] px-5 py-4"
            >
              <div className="min-w-0 max-w-xl">
                <p className="font-display text-lg font-bold text-[var(--c-bad)]">Atenção ao caixa desta semana</p>
                <p className="mt-1 text-sm text-ink">
                  As despesas previstas para os próximos 7 dias ({formatBRL(alerta.despesasSemana)}) superam o saldo
                  disponível nas contas líquidas ({formatBRL(alerta.saldoDisponivel)}).
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs font-medium text-ink-secondary">Falta</p>
                <p className="numero-grande text-4xl font-extrabold text-[var(--c-bad)]">{formatBRL(alerta.deficit)}</p>
              </div>
            </div>
          )}

          <Card className="animar-subir animar-subir-3">
            <h3 className="font-display mb-4 text-lg font-bold text-ink">Saldo projetado dia a dia</h3>
            {dadosGrafico.length === 0 ? (
              <p className="text-sm text-ink-muted">Sem dados suficientes.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={dadosGrafico} margin={{ left: 8, right: 16, top: 8 }}>
                  <defs>
                    <linearGradient id="projecaoFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={corGrafico} stopOpacity={0.25} />
                      <stop offset="100%" stopColor={corGrafico} stopOpacity={0} />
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
                    contentStyle={{ borderRadius: 12, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                  />
                  {ficaNegativo && <ReferenceLine y={0} stroke={paleta.ink.baseline} strokeDasharray="4 4" />}
                  <Area
                    type="monotone"
                    dataKey="saldoProjetado"
                    stroke={corGrafico}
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
        </>
      )}
    </div>
  )
}
