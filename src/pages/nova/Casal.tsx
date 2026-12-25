import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Card } from '../../components/ui'
import { calcularAcerto } from '../../domain/divisaoCasal'
import { linkWhatsApp, textoAcertoCasal } from '../../domain/acertoCompartilhavel'
import { dividirProporcional } from '../../domain/dinheiro'
import { TITULAR_CASAL, titularEfetivo, titularesDisponiveis } from '../../domain/reports'
import { apenasContasBRL } from '../../domain/moeda'
import { chaveMes, formatBRL, formatMesAno, hojeISO } from '../../domain/format'
import { EstadoVazio, Selo, TituloPergunta, useDados } from './comum'

type Escopo = 'tudo' | 'compartilhado'

export default function Casal() {
  const { contas, lancamentos, carregando } = useDados()
  const [mes, setMes] = useState(hojeISO().slice(0, 7))
  const [escopo, setEscopo] = useState<Escopo>('tudo')
  const [copiado, setCopiado] = useState(false)
  const [percentuais, setPercentuais] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('divisao-percentuais') ?? '{}') as Record<string, number>
    } catch {
      return {}
    }
  })

  const titulares = titularesDisponiveis(contas, lancamentos)

  const { gastoPorTitular, totalGeral, gastoCasal } = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const l of apenasContasBRL(contas, lancamentos)) {
      if (l.status !== 'realizado' || l.tipo !== 'despesa' || chaveMes(l.data) !== mes) continue
      const t = titularEfetivo(l, contas)
      // Escopo "só compartilhado": entram despesas do casal e as com divisão personalizada.
      if (escopo === 'compartilhado' && t !== TITULAR_CASAL && !(l.divisaoPersonalizada?.length)) continue
      if (l.divisaoPersonalizada?.length) {
        const partes = dividirProporcional(
          l.valor,
          l.divisaoPersonalizada.map((p) => p.percentual),
        )
        l.divisaoPersonalizada.forEach((parte, i) => mapa.set(parte.titular, (mapa.get(parte.titular) ?? 0) + partes[i]))
        continue
      }
      mapa.set(t, (mapa.get(t) ?? 0) + l.valor)
    }
    return {
      gastoPorTitular: mapa,
      totalGeral: [...mapa.values()].reduce((a, b) => a + b, 0),
      gastoCasal: mapa.get(TITULAR_CASAL) ?? 0,
    }
  }, [contas, lancamentos, mes, escopo])

  const percentualPadrao = titulares.length > 0 ? 100 / titulares.length : 0
  const percentualDe = (t: string) => percentuais[t] ?? percentualPadrao
  const acerto = calcularAcerto(titulares, gastoPorTitular, percentualDe, totalGeral, gastoCasal)
  const ideais = useMemo(() => {
    const partes = dividirProporcional(
      totalGeral,
      titulares.map((t) => percentualDe(t)),
    )
    return new Map(titulares.map((t, i) => [t, partes[i]]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titulares.join('|'), totalGeral, percentuais])

  const texto = textoAcertoCasal({
    devedor: acerto.devedor,
    credor: acerto.credor,
    valor: acerto.valor,
    mesLabel: formatMesAno(mes),
    detalhes: titulares.map((t) => ({
      titular: t,
      pago: gastoPorTitular.get(t) ?? 0,
      ideal: ideais.get(t) ?? 0,
    })),
  })

  function definirPercentual(t: string, valor: number) {
    // Ajusta o outro para fechar 100 quando são duas pessoas.
    const novos = { ...percentuais, [t]: valor }
    if (titulares.length === 2) {
      const outro = titulares.find((x) => x !== t)!
      novos[outro] = 100 - valor
    }
    setPercentuais(novos)
    try {
      localStorage.setItem('divisao-percentuais', JSON.stringify(novos))
    } catch {
      // vale só nesta visita
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setCopiado(false)
    }
  }

  if (carregando) return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TituloPergunta
          pergunta="Quem deve quanto para quem?"
          apoio="Uma frase, um Pix, assunto encerrado. Sem planilha de conferência no fim do mês."
        />
        <label className="text-sm text-ink-secondary">
          Mês{' '}
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className="rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm text-ink dark:bg-white/5"
            aria-label="Mês do acerto"
          />
        </label>
      </div>

      {titulares.length < 2 ? (
        <EstadoVazio
          titulo="Falta marcar quem é quem"
          texto="Marque o titular nas contas ou nos lançamentos (ex: Vitor, Nicole) e esta tela passa a fechar o acerto do casal sozinha. Despesa sem titular conta como do casal."
          acao={
            <Link to="/contas" className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white">
              Marcar titulares nas contas
            </Link>
          }
        />
      ) : (
        <>
          <Card className="animar-subir animar-subir-1 text-center">
            {totalGeral === 0 ? (
              <>
                <p className="font-display text-2xl font-bold text-ink">Nenhuma despesa em {formatMesAno(mes)} ainda</p>
                <p className="mt-1 text-sm text-ink-secondary">Quando vocês lançarem, o acerto aparece aqui.</p>
              </>
            ) : acerto.devedor && acerto.credor ? (
              <>
                <p className="text-sm font-medium text-ink-secondary">Acerto de {formatMesAno(mes)}</p>
                <p className="font-display mt-2 text-3xl font-bold leading-tight text-ink sm:text-4xl">
                  {acerto.devedor} transfere{' '}
                  <span className="numero-grande whitespace-nowrap text-[var(--c-warn)]">{formatBRL(acerto.valor)}</span>{' '}
                  para {acerto.credor}
                </p>
                <p className="mt-2 text-sm text-ink-secondary">
                  Total considerado: {formatBRL(totalGeral)}
                  {gastoCasal > 0 && <> · {formatBRL(gastoCasal)} saiu da conta do casal e já foi creditado aos dois</>}
                </p>
              </>
            ) : (
              <>
                <p className="font-display text-3xl font-bold text-[var(--c-good)]">Está tudo acertado 🎉</p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Ninguém deve nada em {formatMesAno(mes)} (total de {formatBRL(totalGeral)}).
                </p>
              </>
            )}

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <a
                href={linkWhatsApp(texto)}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-[#128c4a] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                Mandar no WhatsApp
              </a>
              <button
                type="button"
                onClick={copiar}
                className="rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-hairline-strong/40"
                aria-live="polite"
              >
                {copiado ? 'Copiado ✓' : 'Copiar resumo'}
              </button>
            </div>
            <p className="mx-auto mt-3 max-w-md text-xs text-ink-muted">
              O resumo vai pronto, com os números. Quem recebe vê o mesmo acerto, sem precisar entrar no app.
            </p>
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="animar-subir animar-subir-2">
              <h3 className="font-display text-lg font-semibold text-ink">Como cada um ficou</h3>
              <ul className="mt-3 space-y-4">
                {titulares.map((t, indice) => {
                  const pago = gastoPorTitular.get(t) ?? 0
                  const ideal = ideais.get(t) ?? 0
                  const diferenca = pago - ideal
                  return (
                    <li key={t}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2 font-semibold text-ink"><span className="avatar-titular" data-cor={indice % 3} aria-hidden="true">{t.trim().charAt(0).toUpperCase()}</span>{t}</span>
                        <span className="tabular-nums text-ink-secondary">
                          pagou <strong className="text-ink">{formatBRL(pago)}</strong> · ideal {formatBRL(ideal)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className={clsx('h-full rounded-full transition-all', diferenca >= 0 ? 'bg-[var(--c-good)]' : 'bg-[var(--c-warn)]')}
                          style={{ width: `${totalGeral > 0 ? Math.min(100, (pago / totalGeral) * 100) : 0}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        {Math.abs(diferenca) < 0.01
                          ? 'exatamente na parte combinada'
                          : diferenca > 0
                            ? `${formatBRL(diferenca)} acima da parte combinada`
                            : `${formatBRL(Math.abs(diferenca))} abaixo da parte combinada`}
                      </p>
                    </li>
                  )
                })}
              </ul>
            </Card>

            <Card className="animar-subir animar-subir-2">
              <h3 className="font-display text-lg font-semibold text-ink">O combinado de vocês</h3>
              <div className="mt-3 space-y-4">
                {titulares.map((t) => (
                  <div key={t}>
                    <label className="flex items-center justify-between text-sm" htmlFor={`pct-${t}`}>
                      <span className="font-medium text-ink">{t}</span>
                      <Selo tom="neutro">{percentualDe(t).toFixed(0)}%</Selo>
                    </label>
                    <input
                      id={`pct-${t}`}
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={percentualDe(t)}
                      onChange={(e) => definirPercentual(t, Number(e.target.value))}
                      className="mt-1 w-full accent-[#2563eb]"
                      aria-label={`Percentual de ${t} na divisão`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-5 border-t border-hairline pt-4">
                <p className="text-sm font-medium text-ink">O que entra na conta?</p>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="group" aria-label="Escopo da divisão">
                  {(
                    [
                      ['tudo', 'Todo gasto do mês'],
                      ['compartilhado', 'Só o compartilhado'],
                    ] as [Escopo, string][]
                  ).map(([valor, rotulo]) => (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={escopo === valor}
                      onClick={() => setEscopo(valor)}
                      className={clsx(
                        'rounded-xl px-3 py-2 text-sm font-semibold transition',
                        escopo === valor ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow' : 'text-ink-secondary hover:text-ink',
                      )}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  "Só o compartilhado" considera despesas do casal e as com divisão personalizada; gasto pessoal de cada
                  um fica fora. Troca e vê o acerto mudar na hora.
                </p>
              </div>
              <Link to="/divisao-despesas" className="mt-4 inline-block text-sm font-semibold text-accent hover:underline">
                Ver divisão detalhada e exportar PDF
              </Link>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
