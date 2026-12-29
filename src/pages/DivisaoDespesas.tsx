import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { chaveMes, formatMesAno } from '../domain/format'
import { TITULAR_CASAL, titularEfetivo, titularesDisponiveis } from '../domain/reports'
import { formatBRL } from '../domain/format'
import { apenasContasBRL, contaTemMoedaEstrangeira } from '../domain/moeda'
import { dividirProporcional } from '../domain/dinheiro'
import { calcularAcerto, participantesAcerto } from '../domain/divisaoCasal'
import {
  salvarPercentuaisDivisao,
  usePercentuaisDivisao,
} from '../cloud/preferenciasCasalFamilia'
import { ehMovimentoEntrePessoas } from '../domain/revisaoDados'
import { exportarDivisaoPdf } from '../domain/exportarPdf'
import { Button, Card, Input, Label, PageHeader } from '../components/ui'
import clsx from 'clsx'
import { demonstracaoAtiva } from '../demonstracao/modo'

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

export default function DivisaoDespesas() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const [mes, setMes] = useState(hoje().slice(0, 7))
  const [percentuais, setPercentuais] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('divisao-percentuais') ?? '{}') as Record<string, number>
    } catch {
      return {}
    }
  })

  // Percentual combinado da família manda (mesmo acerto nos dois
  // aparelhos); o guardado neste aparelho é só ponto de partida.
  const percentuaisCombinados = usePercentuaisDivisao()
  useEffect(() => {
    if (percentuaisCombinados && Object.keys(percentuaisCombinados).length > 0) {
      setPercentuais((atuais) =>
        JSON.stringify(atuais) === JSON.stringify(percentuaisCombinados)
          ? atuais
          : percentuaisCombinados,
      )
    }
  }, [percentuaisCombinados])

  const titulares = titularesDisponiveis(contas ?? [], lancamentos ?? [])

  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false

  const gastoPorTitular = useMemo(() => {
    const mapa = new Map<string, number>()
    const lancamentosBRL = contas ? apenasContasBRL(contas, lancamentos ?? []) : (lancamentos ?? [])
    for (const l of lancamentosBRL) {
      if (l.status !== 'realizado' || l.tipo !== 'despesa' || chaveMes(l.data) !== mes || ehMovimentoEntrePessoas(l)) continue
      if (l.divisaoPersonalizada && l.divisaoPersonalizada.length > 0) {
        const partes = dividirProporcional(
          l.valor,
          l.divisaoPersonalizada.map((p) => p.percentual),
        )
        l.divisaoPersonalizada.forEach((parte, i) => {
          mapa.set(parte.titular, (mapa.get(parte.titular) ?? 0) + partes[i])
        })
        continue
      }
      const t = titularEfetivo(l, contas ?? [])
      mapa.set(t, (mapa.get(t) ?? 0) + l.valor)
    }
    return mapa
  }, [lancamentos, contas, mes])

  const quantidadeDivisoesPersonalizadas = useMemo(() => {
    return (lancamentos ?? []).filter(
      (l) => l.status === 'realizado' && l.tipo === 'despesa' && chaveMes(l.data) === mes && (l.divisaoPersonalizada?.length ?? 0) > 0,
    ).length
  }, [lancamentos, mes])

  const totalGeral = [...gastoPorTitular.values()].reduce((a, b) => a + b, 0)
  const gastoCasal = gastoPorTitular.get(TITULAR_CASAL) ?? 0
  const participantes = participantesAcerto(titulares, percentuais)
  const totalAcerto =
    participantes.reduce((soma, t) => soma + (gastoPorTitular.get(t) ?? 0), 0) + gastoCasal

  const percentualPadrao = participantes.length > 0 ? 100 / participantes.length : 0
  function percentualDe(t: string) {
    return percentuais[t] ?? (participantes.includes(t) ? percentualPadrao : 0)
  }
  function definirPercentual(t: string, valor: number) {
    const novos = { ...percentuais, [t]: valor }
    setPercentuais(novos)
    try {
      localStorage.setItem('divisao-percentuais', JSON.stringify(novos))
    } catch {
      // sem localStorage, o combinado sincronizado abaixo continua valendo
    }
    void salvarPercentuaisDivisao(novos)
  }

  const somaPercentuais = participantes.reduce((a, t) => a + percentualDe(t), 0)

  // Divide totalGeral pelos percentuais de cada titular em centavos, com a sobra do arredondamento alocada a
  // alguém — em vez de calcular cada "ideal" separado, o que pode fazer a soma dos valores exibidos "vazar"
  // um centavo em relação ao total (ex: 50% de R$ 10,01 arredondado duas vezes dá R$ 10,02, não R$ 10,01).
  const ideaisPorTitular = useMemo(() => {
    const partes = dividirProporcional(
      totalAcerto,
      participantes.map((t) => percentualDe(t)),
    )
    return new Map(participantes.map((t, i) => [t, partes[i]]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participantes, totalAcerto, percentuais, percentualPadrao])

  const acerto = calcularAcerto(participantes, gastoPorTitular, percentualDe, totalAcerto, gastoCasal)

  async function exportarPdf() {
    if (demonstracaoAtiva()) {
      window.alert('Na demonstração, o PDF é fictício e nenhum arquivo real é baixado.')
      return
    }
    const linhas = participantes.map((t) => {
      const ideal = ideaisPorTitular.get(t) ?? 0
      const pago = gastoPorTitular.get(t) ?? 0
      return { titular: t, gasto: pago, percentual: percentualDe(t), ideal, diferenca: pago - ideal }
    })
    await exportarDivisaoPdf(linhas, formatMesAno(mes), totalAcerto)
  }

  return (
    <div>
      <PageHeader
        title="Divisão de Despesas"
        subtitle="Quanto cada pessoa da casa gastou e quanto falta acertar entre vocês."
        action={
          <div>
            <Label>Mês</Label>
            <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-40" />
          </div>
        }
      />

      {temMoedaEstrangeira && (
        <div className="mb-6 rounded-md border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Esta divisão não inclui despesas de contas em moeda estrangeira (ainda não convertidas pra Reais aqui).
        </div>
      )}

      {titulares.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-secondary">
            Nenhum titular cadastrado ainda. Marque um titular (ex: "Você", "Cônjuge") nas contas ou lançamentos em
            "Contas" / "Lançamentos" para usar a divisão de despesas.
          </p>
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {titulares.map((t) => (
              <Card key={t}>
                <p className="text-sm font-medium text-ink-secondary">{t}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{formatBRL(gastoPorTitular.get(t) ?? 0)}</p>
              </Card>
            ))}
            {gastoCasal > 0 && (
              <Card>
                <p className="text-sm font-medium text-ink-secondary">Despesas da casa (contas compartilhadas)</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{formatBRL(gastoCasal)}</p>
              </Card>
            )}
          </div>

          {participantes.length === 2 && totalAcerto > 0 && (
            <Card className="mb-6 border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                Acerto do mês
              </p>
              <p className="mt-1 text-xl font-semibold text-ink">
                {acerto.devedor
                  ? `${acerto.devedor} deve ${formatBRL(acerto.valor)} para ${acerto.credor}`
                  : 'Está tudo acertado entre vocês neste mês'}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Considerando o que cada um pagou, as despesas da conta compartilhada e a divisão{' '}
                {participantes.map((t) => `${t} ${percentualDe(t).toFixed(0)}%`).join(' · ')}.
              </p>
            </Card>
          )}

          <div className="mb-3 flex justify-end">
            <Button variant="secondary" onClick={exportarPdf}>
              Exportar PDF
            </Button>
          </div>

          <Card>
            <h3 className="mb-1 text-sm font-semibold text-ink">Como dividir</h3>
            <p className="mb-4 text-xs text-ink-secondary">
              Some tudo (inclusive despesas do casal) e reparte pela porcentagem de cada um. Ajuste as porcentagens se
              a divisão não for 50/50.
            </p>

            <div className="space-y-3">
              {(participantes.length === 2 ? participantes : titulares).map((t) => {
                const ideal = ideaisPorTitular.get(t) ?? 0
                const pago = gastoPorTitular.get(t) ?? 0
                const diferenca = pago - ideal
                return (
                  <div key={t} className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-ink">{t}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={percentualDe(t)}
                        onChange={(e) => definirPercentual(t, Number(e.target.value))}
                        className="w-16 rounded-md border border-hairline-strong px-2 py-1 text-xs"
                      />
                      <span className="text-xs text-ink-muted">%</span>
                    </div>
                    <div className="text-right text-sm">
                      <p className="text-ink-secondary">
                        Deveria pagar <span className="font-medium text-ink">{formatBRL(ideal)}</span> · já pagou{' '}
                        <span className="font-medium text-ink">{formatBRL(pago)}</span>
                      </p>
                      <p className={clsx('text-xs font-medium', diferenca >= 0 ? 'text-[#0ca30c]' : 'text-[#d03b3b]')}>
                        {diferenca >= 0
                          ? `Pagou ${formatBRL(diferenca)} a mais — tem a receber`
                          : `Pagou ${formatBRL(-diferenca)} a menos — deve essa diferença`}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>

            {Math.round(somaPercentuais) !== 100 && (
              <p className="mt-3 text-xs font-medium text-amber-600">
                As porcentagens somam {somaPercentuais.toFixed(0)}%, não 100% — ajuste para o cálculo ficar correto.
              </p>
            )}

            <p className="mt-4 text-xs text-ink-muted">
              Total do mês considerado na divisão: {formatBRL(totalGeral)} (soma de todos os titulares + despesas do
              casal).
              {quantidadeDivisoesPersonalizadas > 0 &&
                ` ${quantidadeDivisoesPersonalizadas} lançamento(s) usaram uma divisão personalizada (em "Lançamentos") em vez do rateio padrão.`}
            </p>
          </Card>
        </>
      )}
    </div>
  )
}
