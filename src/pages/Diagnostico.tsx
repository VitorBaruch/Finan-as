import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useNivelSaudeFinanceira } from '../hooks/useNivelSaudeFinanceira'
import { detectarAlertasViloes } from '../domain/alertasViloes'
import { formatMesAno } from '../domain/format'
import { Button, Card, PageHeader } from '../components/ui'
import clsx from 'clsx'

const COR_NIVEL: Record<1 | 2 | 3, string> = {
  1: 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30',
  2: 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30',
  3: 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30',
}
const TEXTO_NIVEL: Record<1 | 2 | 3, string> = {
  1: 'text-red-700 dark:text-red-300',
  2: 'text-amber-700 dark:text-amber-300',
  3: 'text-emerald-700 dark:text-emerald-300',
}

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

export default function Diagnostico() {
  const nivelInfo = useNivelSaudeFinanceira()
  const nivel = nivelInfo?.resultado ?? null
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const diagnosticos = useLiveQuery(() => db.cfoDiagnosticos.orderBy('mes').reverse().toArray(), [])
  const [mensagem, setMensagem] = useState<string | null>(null)

  const alertas = contas && lancamentos && recorrentes ? detectarAlertasViloes(contas, lancamentos, recorrentes) : []

  async function salvarDiagnostico() {
    if (!nivelInfo) return
    const mes = hoje().slice(0, 7)
    const payload = {
      mes,
      nivel: nivelInfo.resultado.nivel,
      taxaPoupancaMensal: nivelInfo.metricas.taxaPoupancaMensal,
      indiceEndividamento: nivelInfo.metricas.indiceEndividamento,
      diasCoberturaReserva: nivelInfo.metricas.diasCoberturaReserva,
      alertas: alertas.map((a) => a.titulo),
      criadoEm: new Date().toISOString(),
    }
    // Um retrato por mês — salvar de novo no mesmo mês atualiza o retrato em vez de duplicar a linha no histórico.
    // Lê e escreve dentro da mesma transação pra não duplicar se o botão for clicado duas vezes rápido.
    await db.transaction('rw', db.cfoDiagnosticos, async () => {
      const existentes = await db.cfoDiagnosticos.where('mes').equals(mes).toArray()
      if (existentes.length > 0) {
        await db.cfoDiagnosticos.update(existentes[0].id!, payload)
        if (existentes.length > 1) await db.cfoDiagnosticos.bulkDelete(existentes.slice(1).map((d) => d.id!))
      } else {
        await db.cfoDiagnosticos.add(payload)
      }
    })
    setMensagem(`Diagnóstico de ${formatMesAno(mes)} salvo.`)
  }

  return (
    <div>
      <PageHeader
        title="Diagnóstico Financeiro"
        subtitle='"O veredito do CFO" — um raio-X rápido de onde a família está agora, sem enrolação.'
      />

      {nivel && (
        <Card className={clsx('mb-6 border-2', COR_NIVEL[nivel.nivel])}>
          <p className={clsx('text-xs font-semibold uppercase tracking-wide', TEXTO_NIVEL[nivel.nivel])}>
            Nível {nivel.nivel} de 3
          </p>
          <p className={clsx('mt-1 text-3xl font-bold', TEXTO_NIVEL[nivel.nivel])}>{nivel.rotulo}</p>
          <p className="mt-2 text-sm text-ink-secondary">{nivel.descricao}</p>
          <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-ink-secondary">
            {nivel.motivos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className={clsx('rounded-full px-2 py-1 font-medium', nivel.simuladoresLiberados.quitacaoAntecipada ? 'bg-white/60 dark:bg-black/20' : 'opacity-40')}>
              {nivel.simuladoresLiberados.quitacaoAntecipada ? '✓' : '✕'} Quitação de dívidas
            </span>
            <span className={clsx('rounded-full px-2 py-1 font-medium', nivel.simuladoresLiberados.quedaRenda ? 'bg-white/60 dark:bg-black/20' : 'opacity-40')}>
              {nivel.simuladoresLiberados.quedaRenda ? '✓' : '✕'} Simulação de queda de renda
            </span>
            <span className={clsx('rounded-full px-2 py-1 font-medium', nivel.simuladoresLiberados.financiamentoInvestimento ? 'bg-white/60 dark:bg-black/20' : 'opacity-40')}>
              {nivel.simuladoresLiberados.financiamentoInvestimento ? '✓' : '✕'} Financiar vs. investir
            </span>
          </div>
        </Card>
      )}

      {alertas.length > 0 && (
        <Card className="mb-6">
          <h3 className="mb-3 text-sm font-semibold text-ink">Alertas — os vilões financeiros mais comuns no Brasil</h3>
          <div className="space-y-3">
            {alertas.map((a) => (
              <div key={a.titulo} className="rounded-md border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900 dark:bg-red-950/30">
                <p className="text-sm font-semibold text-red-800 dark:text-red-200">{a.titulo}</p>
                <p className="text-xs text-red-700 dark:text-red-300">{a.descricao}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Raio-X do mês</h3>
            <p className="text-xs text-ink-secondary">Salva um retrato deste diagnóstico pra comparar com os meses seguintes.</p>
          </div>
          <Button onClick={salvarDiagnostico}>Salvar diagnóstico de {formatMesAno(hoje().slice(0, 7))}</Button>
        </div>
        {mensagem && <p className="mt-2 text-xs font-medium text-[#0ca30c]">{mensagem}</p>}
      </Card>

      {diagnosticos && diagnosticos.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
              <tr>
                <th className="px-4 py-2">Mês</th>
                <th className="px-4 py-2">Nível</th>
                <th className="px-4 py-2">Alertas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {diagnosticos.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2 text-ink">{formatMesAno(d.mes)}</td>
                  <td className={clsx('px-4 py-2 font-medium', TEXTO_NIVEL[d.nivel])}>
                    {d.nivel} · {d.nivel === 1 ? 'Sobrevivência' : d.nivel === 2 ? 'Estabilidade' : 'Crescimento'}
                  </td>
                  <td className="px-4 py-2 text-ink-secondary">{d.alertas.length === 0 ? '—' : d.alertas.join('; ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
