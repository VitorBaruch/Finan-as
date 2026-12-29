import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { db } from '../../db/db'
import { Card } from '../../components/ui'
import { BoletoRapido } from '../../components/BoletoRapido'
import { AlertasVencimento } from '../../components/AlertasVencimento'
import { contasAPagar, type VencimentoProximo } from '../../domain/projecao'
import { formatBRL, formatDataCurta, hojeISO } from '../../domain/format'
import type { Lancamento } from '../../domain/types'
import { EstadoVazio, Selo, TituloPergunta, useDados } from './comum'
import { ContasEsperadasCard } from '../../components/ContasEsperadasCard'
import { Link } from 'react-router-dom'
import { useReceitasTrabalho } from '../../components/useReceitasTrabalho'

function rotuloPrazo(dias: number): { texto: string; tom: 'bad' | 'warn' | 'neutro' } {
  if (dias < 0) return { texto: `venceu há ${Math.abs(dias)} dia(s)`, tom: 'bad' }
  if (dias === 0) return { texto: 'vence hoje', tom: 'warn' }
  if (dias === 1) return { texto: 'vence amanhã', tom: 'warn' }
  return { texto: `em ${dias} dias · ${''}`, tom: 'neutro' }
}

export default function Vencimentos() {
  const { contas, categorias, lancamentos, carregando } = useDados()
  const [horizonte, setHorizonte] = useState(30)
  const [pagando, setPagando] = useState<number | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const trabalho = useReceitasTrabalho()
  const pagar = useMemo(() => contasAPagar(lancamentos, horizonte), [lancamentos, horizonte])
  const receitasPrevistas = useMemo(
    () =>
      [...lancamentos, ...trabalho.lancamentosVirtuais]
        .filter((l) => l.tipo === 'receita' && l.status === 'previsto' && l.data >= hojeISO())
        .sort((a, b) => a.data.localeCompare(b.data))
        .slice(0, 8),
    [lancamentos, trabalho.lancamentosVirtuais],
  )

  async function marcarPago(l: Lancamento) {
    if (l.id == null) return
    setPagando(l.id)
    try {
      await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
        db.lancamentos.update(l.id!, { status: 'realizado', data: hojeISO() }),
      )
      setAviso(`Pago: ${l.descricao} · ${formatBRL(l.valor)}. O livre por dia já recalculou.`)
    } finally {
      setPagando(null)
    }
  }

  function Linha({ v }: { v: VencimentoProximo }) {
    const l = v.lancamento
    const prazo = rotuloPrazo(v.diasRestantes)
    const conta = contas.find((c) => c.id === l.contaId)
    const categoria = categorias.find((c) => c.id === l.categoriaId)
    return (
      <li className="flex items-center gap-3 py-3">
        <div
          className={clsx(
            'flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl text-center',
            prazo.tom === 'bad'
              ? 'bg-[var(--c-bad-soft)] text-[var(--c-bad)]'
              : prazo.tom === 'warn'
                ? 'bg-[var(--c-warn-soft)] text-[var(--c-warn)]'
                : 'bg-surface-2 text-ink-secondary',
          )}
          aria-hidden="true"
        >
          <span className="font-display text-base font-bold leading-none">{l.data.slice(8, 10)}</span>
          <span className="text-[10px] font-semibold uppercase">{formatDataCurta(l.data).split(' ')[1] ?? ''}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{l.descricao}</p>
          <p className="text-xs text-ink-muted">
            {prazo.tom === 'neutro' ? `vence ${formatDataCurta(l.data)}` : prazo.texto}
            {categoria ? ` · ${categoria.nome}` : ''}
            {conta ? ` · ${conta.nome}` : ''}
            {l.numeroParcela ? ` · parcela ${l.numeroParcela}` : ''}
          </p>
        </div>
        <span className="font-semibold tabular-nums text-ink">{formatBRL(l.valor)}</span>
        <button
          type="button"
          onClick={() => marcarPago(l)}
          disabled={pagando === l.id}
          className="shrink-0 rounded-xl bg-[var(--c-good)] px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
          aria-label={`Marcar ${l.descricao} como pago`}
        >
          {pagando === l.id ? '…' : 'Paguei'}
        </button>
      </li>
    )
  }

  if (carregando) return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>

  return (
    <div>
      <TituloPergunta
        pergunta="O que vence e ainda não paguei?"
        apoio="Linha do tempo honesta: vencida não some, e pagar aqui recalcula o livre por dia na hora."
      />

      <div className="mb-4"><ContasEsperadasCard detalhado /></div>

      {aviso && (
        <p className="mb-4 rounded-2xl bg-[var(--c-good-soft)] px-4 py-3 text-sm font-medium text-[var(--c-good)]" aria-live="polite">
          {aviso}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Horizonte de vencimentos">
        {[7, 15, 30, 60].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setHorizonte(d)}
            aria-pressed={horizonte === d}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              horizonte === d ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow' : 'bg-surface-2 text-ink-secondary hover:text-ink',
            )}
          >
            {d} dias
          </button>
        ))}
        <span className="ml-auto text-sm text-ink-secondary">
          Total no período: <strong className="text-ink">{formatBRL(pagar.total)}</strong>
        </span>
      </div>

      {pagar.total === 0 ? (
        <EstadoVazio
          titulo="Nada a pagar nesse horizonte"
          texto="Nenhuma despesa prevista vencida ou vencendo no período. Se chegou um boleto novo, lança ele aqui embaixo pela linha digitável ou código de barras."
        />
      ) : (
        <div className="space-y-4">
          {pagar.vencidas.length > 0 && (
            <Card className="animar-subir border-[var(--c-bad)]/30">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[var(--c-bad)]">Vencidas</h3>
                <Selo tom="bad">{formatBRL(pagar.totalVencidas)}</Selo>
              </div>
              <ul className="divide-y divide-hairline">
                {pagar.vencidas.map((v) => (
                  <Linha key={v.lancamento.id} v={v} />
                ))}
              </ul>
            </Card>
          )}
          {pagar.proximas.length > 0 && (
            <Card className="animar-subir animar-subir-1">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-ink">A caminho</h3>
                <Selo tom="neutro">{formatBRL(pagar.totalProximas)}</Selo>
              </div>
              <ul className="divide-y divide-hairline">
                {pagar.proximas.map((v) => (
                  <Linha key={v.lancamento.id} v={v} />
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {receitasPrevistas.length > 0 && (
        <Card className="animar-subir animar-subir-2 mt-4">
          <h3 className="font-display text-lg font-semibold text-ink">E o que vai entrar</h3>
          <ul className="mt-2 divide-y divide-hairline text-sm">
            {receitasPrevistas.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {l.descricao}
                    {l.id != null && l.id < 0 && <Selo tom="warn">Estimativa do ponto</Selo>}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {formatDataCurta(l.data)}
                    {l.id != null && l.id < 0 && (
                      <>
                        {' · '}
                        <Link to="/meu-trabalho" className="font-semibold text-accent hover:underline">
                          caiu? confirmar em Meu trabalho
                        </Link>
                      </>
                    )}
                  </span>
                </span>
                <span className="font-semibold tabular-nums text-[var(--c-good)]">+{formatBRL(l.valor)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Chegou um boleto?</h3>
        <p className="mb-3 text-sm text-ink-secondary">
          Cola a linha digitável ou lê o código de barras com a câmera: valor e vencimento entram sozinhos como conta
          a pagar.
        </p>
        <BoletoRapido />
      </Card>

      <div className="mt-4">
        <AlertasVencimento />
      </div>
    </div>
  )
}
