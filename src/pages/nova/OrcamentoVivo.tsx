import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Card } from '../../components/ui'
import { calcularProgressoOrcamentos, resumirOrcamentos } from '../../domain/orcamento'
import { fecharMes } from '../../domain/fechamento'
import { formatBRL, formatMesAno, hojeISO } from '../../domain/format'
import { EstadoVazio, Selo, TituloPergunta, useDados } from './comum'

export default function OrcamentoVivo() {
  const { categorias, lancamentos, orcamentos, metas, contas, carregando } = useDados()
  const [mes, setMes] = useState(hojeISO().slice(0, 7))

  const progressos = useMemo(
    () => calcularProgressoOrcamentos(orcamentos, categorias, lancamentos, mes),
    [orcamentos, categorias, lancamentos, mes],
  )
  const resumo = useMemo(() => resumirOrcamentos(progressos), [progressos])
  const fechamento = useMemo(() => fecharMes(lancamentos, categorias, mes), [lancamentos, categorias, mes])

  const hoje = new Date()
  const mesAtual = hojeISO().slice(0, 7)
  const ritmoMes =
    mes === mesAtual ? (hoje.getDate() / new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate()) * 100 : 100

  if (carregando) return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TituloPergunta
          pergunta="O orçamento está vivo ou já estourou?"
          apoio="A marca vertical é o ritmo do mês: se a barra passou dela, você está gastando mais rápido que o calendário."
        />
        <label className="text-sm text-ink-secondary">
          Mês{' '}
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className="rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm text-ink dark:bg-white/5"
            aria-label="Mês do orçamento"
          />
        </label>
      </div>

      {progressos.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum limite definido ainda"
          texto="Defina um teto mensal para as categorias que mais pesam (mercado, transporte, contas da casa) e esta tela passa a mostrar o ritmo de cada uma."
          acao={
            <Link to="/orcamento-detalhado" className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white">
              Definir limites
            </Link>
          }
        />
      ) : (
        <>
          <Card className="animar-subir animar-subir-1">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm text-ink-secondary">Folga projetada de {formatMesAno(mes)}</p>
                <p
                  className={clsx(
                    'numero-grande mt-1 text-5xl font-extrabold',
                    resumo.folgaProjetada < 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]',
                  )}
                >
                  {formatBRL(resumo.folgaProjetada)}
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Limite {formatBRL(resumo.limiteTotal)} · já gasto {formatBRL(resumo.gastoTotal)} · já contratado{' '}
                  {formatBRL(resumo.previstoTotal)}.
                </p>
              </div>
              <div className="flex gap-2">
                {resumo.categoriasEstouradas > 0 && <Selo tom="bad">{resumo.categoriasEstouradas} estourada(s)</Selo>}
                {resumo.categoriasEmRisco > 0 && <Selo tom="warn">{resumo.categoriasEmRisco} em risco</Selo>}
                {resumo.categoriasEmAtencao > 0 && <Selo tom="warn">{resumo.categoriasEmAtencao} em atenção</Selo>}
                {resumo.categoriasEstouradas === 0 && resumo.categoriasEmRisco === 0 && resumo.categoriasEmAtencao === 0 && <Selo tom="good">Tudo no ritmo</Selo>}
              </div>
            </div>
          </Card>

          <Card className="animar-subir animar-subir-2 mt-4">
            <ul className="space-y-5">
              {progressos.map((p) => {
                const percentual = Math.min(100, p.percentual)
                const percentualProjetado = Math.min(100, p.percentualProjetado)
                const cor =
                  p.status === 'estourado'
                    ? 'bg-[var(--c-bad)]'
                    : p.status === 'atencao' || p.percentual > ritmoMes + 10
                      ? 'bg-[var(--c-warn)]'
                      : 'bg-[var(--c-good)]'
                return (
                  <li key={p.orcamento.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-semibold text-ink">
                        <span
                          className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                          style={{ backgroundColor: p.categoria?.cor ?? '#94a3b8' }}
                          aria-hidden="true"
                        />
                        {p.categoria?.nome ?? 'Categoria removida'}
                      </span>
                      <span className="tabular-nums text-ink-secondary">
                        <strong className="text-ink">{formatBRL(p.gasto)}</strong> de {formatBRL(p.orcamento.valorLimite)}
                        {p.previsto > 0 && <> · +{formatBRL(p.previsto)} contratado</>}
                        {' · '}
                        {p.restante >= 0 ? (
                          <span className="text-[var(--c-good)]">sobram {formatBRL(p.restante)}</span>
                        ) : (
                          <span className="font-semibold text-[var(--c-bad)]">passou {formatBRL(Math.abs(p.restante))}</span>
                        )}
                      </span>
                    </div>
                    <div
                      className="relative mt-1.5 h-3 overflow-hidden rounded-full bg-surface-2"
                      role="progressbar"
                      aria-valuenow={Math.round(p.percentual)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${p.categoria?.nome ?? 'Categoria'}: ${Math.round(p.percentual)}% do limite, ritmo do mês em ${Math.round(ritmoMes)}%`}
                    >
                      <div className="absolute inset-y-0 left-0 rounded-full bg-ink/15" style={{ width: `${percentualProjetado}%` }} />
                      <div className={clsx('absolute inset-y-0 left-0 rounded-full transition-all', cor)} style={{ width: `${percentual}%` }} />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-ink/70"
                        style={{ left: `calc(${Math.min(100, ritmoMes)}% - 1px)` }}
                        title="Ritmo do mês"
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
            <p className="mt-4 text-xs text-ink-muted">
              Barra colorida = já gasto. Fundo cinza = gasto + já contratado (previsto). Linha = onde o mês já andou (
              {Math.round(ritmoMes)}%).
            </p>
            <Link to="/orcamento-detalhado" className="mt-2 inline-block text-sm font-semibold text-accent hover:underline">
              Ajustar limites e ver detalhes
            </Link>
          </Card>
        </>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="animar-subir animar-subir-3">
          <h3 className="font-display text-lg font-semibold text-ink">DRE da família · {formatMesAno(mes)}</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-secondary">Entrou</dt>
              <dd className="font-semibold tabular-nums text-[var(--c-good)]">{formatBRL(fechamento.entrou)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-secondary">Saiu</dt>
              <dd className="font-semibold tabular-nums text-[var(--c-bad)]">{formatBRL(fechamento.saiu)}</dd>
            </div>
            <div className="flex justify-between border-t border-hairline pt-2">
              <dt className="font-medium text-ink">Sobrou</dt>
              <dd className={clsx('font-display text-xl font-bold tabular-nums', fechamento.sobrou < 0 ? 'text-[var(--c-bad)]' : 'text-ink')}>
                {formatBRL(fechamento.sobrou)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-ink-secondary">{fechamento.frase}</p>
          <Link to="/fechamento" className="mt-2 inline-block text-sm font-semibold text-accent hover:underline">
            Fechamento completo do mês
          </Link>
        </Card>

        <Card className="animar-subir animar-subir-3">
          <h3 className="font-display text-lg font-semibold text-ink">Metas</h3>
          {metas.length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              Nenhuma meta ainda. Uma boa primeira: a carta de motorista ou uma reserva de um mês de contas.{' '}
              <Link to="/metas" className="font-semibold text-accent hover:underline">
                Criar meta
              </Link>
            </p>
          ) : (
            <ul className="mt-3 space-y-4">
              {metas.slice(0, 4).map((m) => {
                const conta = contas.find((c) => c.id === m.contaId)
                const guardado = lancamentos
                  .filter((l) => l.status === 'realizado' && (l.contaId === m.contaId || l.contaDestinoId === m.contaId))
                  .reduce((acc, l) => {
                    if (l.tipo === 'receita' && l.contaId === m.contaId) return acc + l.valor
                    if (l.tipo === 'despesa' && l.contaId === m.contaId) return acc - l.valor
                    if (l.tipo === 'transferencia' && l.contaDestinoId === m.contaId) return acc + l.valor
                    if (l.tipo === 'transferencia' && l.contaId === m.contaId) return acc - l.valor
                    return acc
                  }, conta?.saldoInicial ?? 0)
                const percentual = m.valorAlvo > 0 ? Math.min(100, Math.max(0, (guardado / m.valorAlvo) * 100)) : 0
                return (
                  <li key={m.id}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="font-semibold text-ink">{m.nome}</span>
                      <span className="tabular-nums text-ink-secondary">
                        {formatBRL(Math.max(0, guardado))} de {formatBRL(m.valorAlvo)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(percentual)} aria-valuemin={0} aria-valuemax={100} aria-label={`Meta ${m.nome}`}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${percentual}%`, backgroundColor: m.cor }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
