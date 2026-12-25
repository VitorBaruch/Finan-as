import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Card } from '../../components/ui'
import { fecharMes } from '../../domain/fechamento'
import { formatBRL, formatMesAno, hojeISO } from '../../domain/format'
import { Selo, TituloPergunta, useDados } from './comum'

function mesAnterior(mes: string): string {
  const [ano, m] = mes.split('-').map(Number)
  const d = new Date(ano, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function Fechamento() {
  const { categorias, lancamentos, carregando } = useDados()
  const [mes, setMes] = useState(mesAnterior(hojeISO().slice(0, 7)))
  const f = useMemo(() => fecharMes(lancamentos, categorias, mes), [lancamentos, categorias, mes])

  if (carregando) return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>

  const taxaPoupanca = f.entrou > 0 ? (f.sobrou / f.entrou) * 100 : null

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TituloPergunta
          pergunta={`Como foi ${formatMesAno(mes)}?`}
          apoio="Fechamento em uma tela: entrou, saiu, sobrou — e a frase honesta sobre o mês."
        />
        <label className="text-sm text-ink-secondary">
          Mês{' '}
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className="rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm text-ink dark:bg-white/5"
            aria-label="Mês do fechamento"
          />
        </label>
      </div>

      <Card className="animar-subir animar-subir-1">
        <p className="font-display text-2xl font-bold leading-snug text-ink sm:text-3xl">{f.frase}</p>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-3xl bg-[var(--c-good-soft)] px-4 py-4">
            <p className="text-sm font-medium text-[var(--c-good)]">Entrou</p>
            <p className="numero-grande mt-1 text-4xl font-extrabold text-ink">{formatBRL(f.entrou)}</p>
            <p className="mt-1 text-xs text-ink-secondary">mês anterior: {formatBRL(f.entrouAnterior)}</p>
          </div>
          <div className="rounded-3xl bg-[var(--c-bad-soft)] px-4 py-4">
            <p className="text-sm font-medium text-[var(--c-bad)]">Saiu</p>
            <p className="numero-grande mt-1 text-4xl font-extrabold text-ink">{formatBRL(f.saiu)}</p>
            <p className="mt-1 text-xs text-ink-secondary">
              mês anterior: {formatBRL(f.saiuAnterior)}
              {f.variacaoSaiuPercentual != null && (
                <>
                  {' · '}
                  <span className={f.variacaoSaiuPercentual > 0 ? 'font-semibold text-[var(--c-bad)]' : 'font-semibold text-[var(--c-good)]'}>
                    {f.variacaoSaiuPercentual > 0 ? '+' : ''}
                    {f.variacaoSaiuPercentual.toFixed(0)}%
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="rounded-3xl bg-surface-2 px-4 py-4">
            <p className="text-sm font-medium text-ink-secondary">Sobrou</p>
            <p className={clsx('numero-grande mt-1 text-4xl font-extrabold', f.sobrou < 0 ? 'text-[var(--c-bad)]' : 'text-ink')}>
              {formatBRL(f.sobrou)}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              mês anterior: {formatBRL(f.sobrouAnterior)}
              {taxaPoupanca != null && <> · {taxaPoupanca.toFixed(0)}% do que entrou</>}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {f.maiorCategoria && (
            <Selo tom="neutro">
              Maior gasto: {f.maiorCategoria.nome} · {formatBRL(f.maiorCategoria.total)}
            </Selo>
          )}
          {taxaPoupanca != null && taxaPoupanca >= 20 && <Selo tom="good">Poupou 20% ou mais do que entrou</Selo>}
          {f.sobrou < 0 && <Selo tom="bad">Gastou mais do que entrou</Selo>}
        </div>
        <p className="mt-4 text-xs text-ink-muted">
          Só lançamentos realizados, sem transferências entre as próprias contas. Compra no cartão conta no mês da
          compra, não no vencimento da fatura.
        </p>
      </Card>
    </div>
  )
}
