import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../db/db'
import { formatBRL, hojeISO } from '../domain/format'
import {
  filtrarMovimento,
  JANELA_NOVO_DO_BANCO_MS,
  movimentoDoDia,
  type FiltroMovimento,
} from '../domain/movimentoDoDia'
import type { Categoria, ContaFinanceira, Lancamento } from '../domain/types'
import { Card } from './ui'

/**
 * "O que entrou e o que saiu hoje?" — logo abaixo do livre por dia, sem
 * precisar caçar na lista do mês. Totais do realizado em destaque, lista
 * cronológica do dia, filtro entrou/saiu/tudo e toque para editar.
 * Lançamento que acabou de chegar do banco conectado ganha selo "novo
 * do banco" (auditoria de criação neste aparelho, janela de 48h).
 */
export function MovimentoDoDiaCard({
  contas,
  categorias,
  lancamentos,
}: {
  contas: ContaFinanceira[]
  categorias: Categoria[]
  lancamentos: Lancamento[]
}) {
  const navigate = useNavigate()
  const [filtro, setFiltro] = useState<FiltroMovimento>('tudo')
  const hoje = hojeISO()

  // Quando cada lançamento de hoje entrou neste aparelho (sincronização
  // do banco, nuvem ou lançamento manual): ordena a lista e marca o novo.
  const idsDeHoje = useMemo(
    () => new Set(lancamentos.filter((l) => l.data === hoje && l.id != null).map((l) => l.id!)),
    [lancamentos, hoje],
  )
  const chegouEmPorId = useLiveQuery(async () => {
    if (idsDeHoje.size === 0) return new Map<number, string>()
    const corte = new Date(Date.now() - JANELA_NOVO_DO_BANCO_MS - 24 * 60 * 60 * 1000).toISOString()
    const registros = await db.auditoria.where('quando').above(corte).toArray()
    const mapa = new Map<number, string>()
    for (const r of registros) {
      if (r.entidade !== 'lancamento' || r.acao !== 'criar' || !idsDeHoje.has(r.entidadeId)) continue
      const atual = mapa.get(r.entidadeId)
      if (!atual || r.quando < atual) mapa.set(r.entidadeId, r.quando)
    }
    return mapa
  }, [idsDeHoje])

  const movimento = useMemo(
    () => movimentoDoDia(lancamentos, contas, categorias, hoje, { chegouEmPorId }),
    [lancamentos, contas, categorias, hoje, chegouEmPorId],
  )
  const itensVisiveis = filtrarMovimento(movimento.itens, filtro)
  const saldoPositivo = movimento.saldoDoDia >= 0

  return (
    <Card className="animar-subir animar-subir-1 mt-4" data-tour="movimento-do-dia">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">O que entrou e saiu hoje</h3>
          <p className="text-sm text-ink-secondary">
            {movimento.quantidadeRealizados === 0
              ? 'Nada realizado ainda hoje.'
              : `${movimento.quantidadeRealizados} lançamento(s) realizado(s) hoje.`}
            {movimento.novosDoBanco > 0 && (
              <span className="font-semibold text-[var(--c-good)]">
                {' '}
                {movimento.novosDoBanco} novo(s) do banco conectado.
              </span>
            )}
          </p>
        </div>
        <Link to="/lancamentos" className="text-sm font-semibold text-accent hover:underline">
          Ver o mês
        </Link>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
          <dt className="text-xs text-ink-secondary">Entrou hoje</dt>
          <dd className="numero-grande mt-0.5 text-lg font-bold tabular-nums text-[var(--c-good)]">
            +{formatBRL(movimento.entrou)}
          </dd>
        </div>
        <div className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
          <dt className="text-xs text-ink-secondary">Saiu hoje</dt>
          <dd className="numero-grande mt-0.5 text-lg font-bold tabular-nums text-[var(--c-bad)]">
            −{formatBRL(movimento.saiu)}
          </dd>
        </div>
        <div className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
          <dt className="text-xs text-ink-secondary">Saldo do dia</dt>
          <dd
            className={clsx(
              'numero-grande mt-0.5 text-lg font-bold tabular-nums',
              saldoPositivo ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
            )}
          >
            {saldoPositivo ? '+' : '−'}
            {formatBRL(Math.abs(movimento.saldoDoDia))}
          </dd>
        </div>
      </dl>

      {(movimento.previstoEntrar > 0 || movimento.previstoSair > 0) && (
        <p className="mt-2 text-xs text-ink-muted">
          Fora desses totais, previsto para hoje:{' '}
          {movimento.previstoEntrar > 0 && <>entrar {formatBRL(movimento.previstoEntrar)}</>}
          {movimento.previstoEntrar > 0 && movimento.previstoSair > 0 && ' · '}
          {movimento.previstoSair > 0 && <>sair {formatBRL(movimento.previstoSair)}</>}. Só entra na conta
          quando acontecer de verdade.
        </p>
      )}

      {movimento.itens.length === 0 ? (
        <p className="mt-4 text-sm text-ink-secondary">
          Nenhum lançamento com a data de hoje por aqui. Se você recebeu uma transferência e ela não aparece, ela
          ainda não foi lançada nem sincronizou do banco conectado — sincronize em Configurações ou lance em um
          toque aqui embaixo.
        </p>
      ) : (
        <>
          <div className="mt-4 flex gap-2" role="group" aria-label="Filtrar movimento de hoje">
            {(
              [
                ['tudo', 'Tudo'],
                ['entrou', 'Entrou'],
                ['saiu', 'Saiu'],
              ] as [FiltroMovimento, string][]
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setFiltro(valor)}
                aria-pressed={filtro === valor}
                className={clsx(
                  'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
                  filtro === valor
                    ? 'bg-accent text-white'
                    : 'bg-surface-2 text-ink-secondary hover:text-ink',
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>

          {itensVisiveis.length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              {filtro === 'entrou' ? 'Nada entrou hoje ainda.' : 'Nada saiu hoje ainda.'}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {itensVisiveis.map((item) => {
                const l = item.lancamento
                const detalhes = [
                  item.direcao === 'transferencia' && item.contaDestinoNome
                    ? `${item.contaNome} → ${item.contaDestinoNome}`
                    : item.contaNome,
                  item.titular,
                  item.naturezaRotulo ?? item.categoriaNome,
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <li key={l.id ?? `${l.descricao}-${l.valor}`}>
                    <button
                      type="button"
                      onClick={() => l.id != null && navigate('/lancamentos', { state: { editarId: l.id } })}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:opacity-80"
                      aria-label={`Editar lançamento ${l.descricao}`}
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-medium text-ink">{l.descricao}</span>
                          {item.novoDoBanco && (
                            <span className="inline-flex items-center rounded-full bg-[var(--c-good-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--c-good)]">
                              novo do banco
                            </span>
                          )}
                          {item.previsto && (
                            <span className="inline-flex items-center rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--c-warn)]">
                              previsto
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-muted">{detalhes}</span>
                      </span>
                      <span
                        className={clsx(
                          'shrink-0 font-semibold tabular-nums',
                          item.direcao === 'entrou' && 'text-[var(--c-good)]',
                          item.direcao === 'saiu' && 'text-[var(--c-bad)]',
                          item.direcao === 'transferencia' && 'text-ink-secondary',
                          item.previsto && 'opacity-60',
                        )}
                      >
                        {item.direcao === 'entrou' ? '+' : item.direcao === 'saiu' ? '−' : ''}
                        {formatBRL(l.valor)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-2 text-xs text-ink-muted">
            Toque em um lançamento para editar. Transferência entre suas contas aparece na lista, mas não entra
            nos totais: o dinheiro só mudou de bolso.
          </p>
        </>
      )}
    </Card>
  )
}
