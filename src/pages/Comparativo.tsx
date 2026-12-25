import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { compararGastosPorCategoria, type LinhaComparativa } from '../domain/sazonalidade'
import { formatBRL, formatBRLTooltip, formatMesAno } from '../domain/format'
import { filtrarPorVisao, ultimosMeses } from '../domain/reports'
import { apenasContasBRL, contaTemMoedaEstrangeira } from '../domain/moeda'
import { paletaGrafico } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { useVisao, VISAO_CASAL } from '../contexts/VisaoContext'
import { Card, Select } from '../components/ui'
import { AvisoMoeda, Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta, type TomHero } from './nova/comum'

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
  const carregando = !contas || !lancamentos || !categorias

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
  const rotuloBaseCurto = base === 'anterior' ? rotuloBase : 'Média 3 meses'
  const rotuloAtual = formatMesAno(mesAtual)

  const dadosGrafico = comAtividade.map((l) => ({
    nome: l.nome,
    atual: l.atual,
    baseValor: base === 'anterior' ? l.anterior : l.media3Meses,
  }))

  function variacaoDaLinha(l: LinhaComparativa): number | null {
    return base === 'anterior' ? l.variacaoAnterior : l.variacaoMedia3Meses
  }

  function baseDaLinha(l: LinhaComparativa): number {
    return base === 'anterior' ? l.anterior : l.media3Meses
  }

  // Maior alta em reais (impacto no bolso) entre as categorias que subiram.
  const maiorAlta = comAtividade
    .filter((l) => {
      const variacao = variacaoDaLinha(l)
      return variacao != null && variacao > 0
    })
    .reduce<LinhaComparativa | null>(
      (maior, l) => (maior == null || l.atual - baseDaLinha(l) > maior.atual - baseDaLinha(maior) ? l : maior),
      null,
    )
  const gastoNovo = comAtividade
    .filter((l) => variacaoDaLinha(l) == null && l.atual > 0)
    .reduce<LinhaComparativa | null>((maior, l) => (maior == null || l.atual > maior.atual ? l : maior), null)
  const totalAtual = comAtividade.reduce((a, l) => a + l.atual, 0)
  const totalBase = comAtividade.reduce((a, l) => a + baseDaLinha(l), 0)

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TituloPergunta
          pergunta="Onde o gasto fugiu do padrão?"
          apoio={
            visao === VISAO_CASAL
              ? 'Onde os gastos por categoria subiram ou caíram em relação ao mês anterior ou à média recente — para detectar variações fora do padrão.'
              : `Só os gastos de ${visao} (mude a visão na barra lateral).`
          }
        />
        <Select
          value={base}
          onChange={(e) => setBase(e.target.value as Base)}
          className="w-full shrink-0 sm:w-64"
          aria-label="Base de comparação"
        >
          <option value="anterior">Comparar com mês anterior</option>
          <option value="media3">Comparar com média de 3 meses</option>
        </Select>
      </div>

      {temMoedaEstrangeira && (
        <AvisoMoeda texto="Este comparativo não inclui contas em moeda estrangeira (ainda não convertidas pra Reais aqui)." />
      )}

      {carregando ? (
        <p className="text-sm text-ink-secondary">Carregando seus dados…</p>
      ) : comAtividade.length === 0 ? (
        <EstadoVazio
          titulo="Sem despesas para comparar ainda"
          texto="Quando houver gastos neste mês e na base de comparação, as categorias que fugirem do padrão aparecem aqui."
        />
      ) : (
        <>
          {maiorAlta ? (
            <HeroRelatorio
              tom="bad"
              rotulo={`Maior alta em reais vs. ${rotuloBase}`}
              valor={`+${((variacaoDaLinha(maiorAlta) ?? 0) * 100).toFixed(0)}%`}
              selo="Subiu"
              frase={`${maiorAlta.nome}: ${formatBRL(maiorAlta.atual)} em ${rotuloAtual} contra ${formatBRL(baseDaLinha(maiorAlta))} na base — ${formatBRL(maiorAlta.atual - baseDaLinha(maiorAlta))} a mais.`}
              contas={[
                { rotulo: maiorAlta.nome, valor: formatBRL(maiorAlta.atual) },
                { rotulo: rotuloBaseCurto, valor: formatBRL(baseDaLinha(maiorAlta)) },
                { rotulo: 'Diferença', valor: `+${formatBRL(maiorAlta.atual - baseDaLinha(maiorAlta))}` },
              ]}
            />
          ) : gastoNovo ? (
            <HeroRelatorio
              tom="warn"
              rotulo="Gasto novo no mês"
              valor={formatBRL(gastoNovo.atual)}
              selo="Novo"
              frase={`${gastoNovo.nome} não aparecia na base (${rotuloBase}) e entrou com ${formatBRL(gastoNovo.atual)} em ${rotuloAtual}.`}
              contas={[
                { rotulo: gastoNovo.nome, valor: formatBRL(gastoNovo.atual) },
                { rotulo: rotuloBaseCurto, valor: formatBRL(baseDaLinha(gastoNovo)) },
                { rotulo: 'Diferença', valor: `+${formatBRL(gastoNovo.atual - baseDaLinha(gastoNovo))}` },
              ]}
            />
          ) : (
            <HeroRelatorio
              tom="good"
              rotulo={`Gasto do mês (${rotuloAtual})`}
              valor={formatBRL(totalAtual)}
              selo="Sob controle"
              frase={`Nenhuma categoria subiu em relação a ${rotuloBase}.`}
              contas={[
                { rotulo: rotuloAtual, valor: formatBRL(totalAtual) },
                { rotulo: rotuloBaseCurto, valor: formatBRL(totalBase) },
                {
                  rotulo: 'Diferença',
                  valor: `${totalAtual - totalBase > 0 ? '+' : ''}${formatBRL(totalAtual - totalBase)}`,
                },
              ]}
            />
          )}

          <Card className="animar-subir animar-subir-2 mb-6">
            <h3 className="font-display mb-4 text-lg font-bold text-ink">
              {rotuloAtual} vs. {rotuloBase}
            </h3>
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
                  contentStyle={{ borderRadius: 12, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="baseValor" name={rotuloBase} fill={paleta.outros} radius={4} maxBarSize={14} />
                <Bar dataKey="atual" name={rotuloAtual} fill={paleta.categorical[0]} radius={4} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <Card className="animar-subir animar-subir-3">
            <h3 className="font-display mb-2 text-lg font-bold text-ink">Categoria por categoria</h3>
            <ul className="divide-y divide-hairline">
              {comAtividade.map((l) => {
                const variacao = variacaoDaLinha(l)
                const valorBase = baseDaLinha(l)
                const maiorValor = Math.max(l.atual, valorBase)
                const tomAtual: TomHero =
                  variacao == null ? 'warn' : variacao > 0 ? 'bad' : variacao < 0 ? 'good' : 'neutro'
                return (
                  <li key={l.categoriaId} className="py-4 first:pt-2 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-ink">{l.nome}</p>
                      {variacao == null ? (
                        <Selo tom="warn">Novo</Selo>
                      ) : variacao === 0 ? (
                        <Selo tom="neutro">Igual</Selo>
                      ) : (
                        <Selo tom={variacao > 0 ? 'bad' : 'good'}>
                          {variacao > 0 ? '+' : ''}
                          {(variacao * 100).toFixed(0)}%
                        </Selo>
                      )}
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      <div className="flex items-center gap-3">
                        <span className="w-28 shrink-0 truncate text-xs text-ink-secondary">{rotuloAtual}</span>
                        <div className="min-w-0 flex-1">
                          <Barra percentual={maiorValor > 0 ? (l.atual / maiorValor) * 100 : 0} tom={tomAtual} />
                        </div>
                        <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-ink">
                          {formatBRL(l.atual)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="w-28 shrink-0 truncate text-xs text-ink-secondary">{rotuloBaseCurto}</span>
                        <div className="min-w-0 flex-1">
                          <Barra percentual={maiorValor > 0 ? (valorBase / maiorValor) * 100 : 0} tom="neutro" />
                        </div>
                        <span className="w-24 shrink-0 text-right text-sm tabular-nums text-ink-secondary">
                          {formatBRL(valorBase)}
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}
