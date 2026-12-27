import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { Card } from '../../components/ui'
import FamiliaCard from '../../components/FamiliaCard'
import CasalProsperar from './CasalProsperar'
import { salvarModoGestao, useModoGestao } from '../../cloud/preferenciasCasalFamilia'
import { db } from '../../db/db'
import {
  MODOS_GESTAO,
  ROTULO_COMPARTILHADO,
  contasPorTitular,
  descricaoModoGestao,
  resumoFamiliaMes,
  type ModoGestao,
} from '../../domain/casalFamilia'
import { calcularAcerto } from '../../domain/divisaoCasal'
import { ehMovimentoEntrePessoas, repassesEntreTitulares, titularDoPix } from '../../domain/revisaoDados'
import { linkWhatsApp, textoAcertoCasal } from '../../domain/acertoCompartilhavel'
import { dividirProporcional } from '../../domain/dinheiro'
import { TITULAR_CASAL, titularEfetivo, titularesDisponiveis } from '../../domain/reports'
import { apenasContasBRL } from '../../domain/moeda'
import { chaveMes, formatBRL, formatMesAno, hojeISO } from '../../domain/format'
import { EstadoVazio, Selo, TituloPergunta, useDados } from './comum'

type Escopo = 'tudo' | 'compartilhado'

/**
 * Casal e família: a gestão integrada (ou não) das contas da casa.
 * Modo de gestão escolhido, quem é da família e quem vê o quê, contas
 * de cada um e compartilhadas, o mês de cada um, contas da casa pagas
 * por quem e o acerto. Convite/membros reaproveitam o FamiliaCard das
 * Configurações; o cálculo do acerto é o de sempre (divisaoCasal.ts).
 */
export default function Casal() {
  const { contas, lancamentos, carregando } = useDados()
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const modoSalvo = useModoGestao()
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

  const modo: ModoGestao = modoSalvo ?? 'hibrido'
  const descricaoModo = descricaoModoGestao(modo)

  // Ao abrir, o escopo do acerto acompanha o modo salvo (uma vez só;
  // depois a pessoa pode trocar no seletor sem ser sobrescrita).
  const escopoAjustado = useRef(false)
  useEffect(() => {
    if (modoSalvo && !escopoAjustado.current) {
      escopoAjustado.current = true
      setEscopo(descricaoModoGestao(modoSalvo).escopoSugerido)
    }
  }, [modoSalvo])

  function escolherModo(novo: ModoGestao) {
    escopoAjustado.current = true
    setEscopo(descricaoModoGestao(novo).escopoSugerido)
    void salvarModoGestao(novo)
  }

  const titulares = titularesDisponiveis(contas, lancamentos, titularesCadastrados ?? [])
  const gruposContas = useMemo(() => contasPorTitular(contas, lancamentos), [contas, lancamentos])
  const resumoMes = useMemo(
    () => resumoFamiliaMes(contas, lancamentos, mes),
    [contas, lancamentos, mes],
  )
  const totalContasCasa = resumoMes.reduce((soma, r) => soma + r.contasDaCasaPagas, 0)

  const { gastoPorTitular, totalGeral, gastoCasal } = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const l of apenasContasBRL(contas, lancamentos)) {
      if (l.status !== 'realizado' || l.tipo !== 'despesa' || chaveMes(l.data) !== mes || ehMovimentoEntrePessoas(l)) continue
      // Pix para o outro titular é repasse, não gasto novo: abate no acerto.
      if (titularDoPix(l, titulares)) continue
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contas, lancamentos, mes, escopo, titulares.join('|')])

  const percentualPadrao = titulares.length > 0 ? 100 / titulares.length : 0
  const percentualDe = (t: string) => percentuais[t] ?? percentualPadrao
  // Repasse líquido (Pix entre titulares) vira contribuição de quem mandou.
  const gastoLiquido = useMemo(() => {
    const mapa = new Map(gastoPorTitular)
    if (titulares.length === 2) {
      for (const r of repassesEntreTitulares(apenasContasBRL(contas, lancamentos), titulares, mes)) {
        mapa.set(r.titular, (mapa.get(r.titular) ?? 0) + r.liquidoContribuido)
        const outro = titulares.find((t) => t !== r.titular)!
        mapa.set(outro, (mapa.get(outro) ?? 0) - r.liquidoContribuido)
      }
    }
    return mapa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gastoPorTitular, contas, lancamentos, mes, titulares.join('|')])
  const acerto = calcularAcerto(titulares, gastoLiquido, percentualDe, totalGeral, gastoCasal)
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
          pergunta="Como a família cuida do dinheiro junto?"
          apoio="Casal e família num lugar só: o combinado de vocês, as contas de cada um e as da casa, quem colocou e quem tirou no mês e, se precisar, o acerto."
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

      {/* Modo de gestão: integrada, separada com acerto ou híbrida. */}
      <Card className="animar-subir animar-subir-1">
        <h3 className="font-display text-lg font-semibold text-ink">O combinado de vocês</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Como o dinheiro da casa é gerido? Escolha o jeito que combina com a família; dá para mudar quando
          quiser, e a escolha fica salva para todo mundo ver o mesmo combinado.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Modo de gestão da família">
          {MODOS_GESTAO.map((opcao) => {
            const ativo = opcao.modo === modo
            return (
              <button
                key={opcao.modo}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => escolherModo(opcao.modo)}
                className={clsx(
                  'rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  ativo
                    ? 'border-accent bg-accent/10 shadow-sm dark:bg-accent/15'
                    : 'border-hairline bg-surface-2/50 hover:border-hairline-strong',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-ink">{opcao.titulo}</span>
                  {ativo && <Selo tom="good">escolhido</Selo>}
                </span>
                <span className="mt-1 block text-sm font-medium text-ink-secondary">{opcao.resumo}</span>
                <span className="mt-2 block text-xs leading-relaxed text-ink-muted">{opcao.comoFunciona}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          <strong className="text-ink-secondary">Privacidade neste modo:</strong> {descricaoModo.privacidade}{' '}
          Quem entra na família vê os gastos, contas e orçamento lançados aqui; o nível de acesso de cada pessoa
          (pode lançar ou só vê) fica logo abaixo.
        </p>
      </Card>

      {/* Acerto do mês (cálculo de sempre). */}
      <div className="mt-4">
        {titulares.length < 2 ? (
          <EstadoVazio
            titulo="Falta marcar quem é quem"
            texto="Marque o titular nas contas ou nos lançamentos (ex: Vitor, Nicole) e o acerto do casal fecha sozinho. Despesa sem titular conta como da casa, compartilhada."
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
                  <p className="text-sm font-medium text-ink-secondary">
                    Acerto de {formatMesAno(mes)}
                    {modo === 'tudo-junto' && ' (conferência: no modo tudo junto ninguém precisa transferir)'}
                  </p>
                  <p className="font-display mt-2 text-3xl font-bold leading-tight text-ink sm:text-4xl">
                    {acerto.devedor} transfere{' '}
                    <span className="numero-grande whitespace-nowrap text-[var(--c-warn)]">{formatBRL(acerto.valor)}</span>{' '}
                    para {acerto.credor}
                  </p>
                  <p className="mt-2 text-sm text-ink-secondary">
                    Total considerado: {formatBRL(totalGeral)}
                    {gastoCasal > 0 && <> · {formatBRL(gastoCasal)} saiu da conta compartilhada e já foi creditado aos dois</>}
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
                <h3 className="font-display text-lg font-semibold text-ink">A divisão combinada</h3>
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
                    "Só o compartilhado" considera despesas da casa e as com divisão personalizada; gasto pessoal de
                    cada um fica fora. Troca e vê o acerto mudar na hora.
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

      {/* O mês de cada um e as contas da casa pagas por quem. */}
      <Card className="animar-subir animar-subir-2 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">O mês de cada um em {formatMesAno(mes)}</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Quanto entrou para cada um, quanto cada um pagou e quanto das contas da casa saiu do bolso de cada um
          {totalContasCasa > 0 && (
            <>
              {' '}
              (contas da casa no mês: <strong className="text-ink">{formatBRL(totalContasCasa)}</strong>)
            </>
          )}
          . Só realizado, em conta de real.
        </p>
        {resumoMes.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">Nenhum movimento realizado neste mês ainda.</p>
        ) : (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {resumoMes.map((r, indice) => (
              <li key={r.titular} className="rounded-2xl bg-surface-2/60 p-4">
                <p className="flex items-center gap-2 font-semibold text-ink">
                  <span className="avatar-titular" data-cor={indice % 3} aria-hidden="true">
                    {r.compartilhado ? '⌂' : r.titular.trim().charAt(0).toUpperCase()}
                  </span>
                  {r.titular}
                  {r.compartilhado && <Selo tom="neutro">compartilhado</Selo>}
                </p>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Entrou</dt>
                    <dd className="font-semibold tabular-nums text-[var(--c-good)]">{formatBRL(r.entrou)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Pagou no total</dt>
                    <dd className="font-semibold tabular-nums text-ink">{formatBRL(r.pagou)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Contas da casa que pagou</dt>
                    <dd className="font-semibold tabular-nums text-ink">{formatBRL(r.contasDaCasaPagas)}</dd>
                  </div>
                  {!r.compartilhado && (
                    <>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-secondary">Gasto só dela/dele</dt>
                        <dd className="tabular-nums text-ink-secondary">{formatBRL(r.gastoIndividual)}</dd>
                      </div>
                      {(r.colocouNaCasa > 0 || r.tirouDaCasa > 0) && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-ink-secondary">Colocou na conta da casa</dt>
                          <dd className="tabular-nums text-ink-secondary">
                            {formatBRL(r.colocouNaCasa)}
                            {r.tirouDaCasa > 0 && <> · tirou {formatBRL(r.tirouDaCasa)}</>}
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Contas de cada um e compartilhadas, com saldo. */}
      <Card className="animar-subir animar-subir-2 mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">As contas da família</h3>
          <Link to="/contas" className="text-sm font-semibold text-accent hover:underline">
            Gerenciar contas
          </Link>
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          Conta com nome é de uma pessoa; conta sem nome é da casa, compartilhada. Saldo de cartão negativo é a
          fatura a pagar.
        </p>
        {gruposContas.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">Nenhuma conta ativa ainda.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {gruposContas.map((grupo) => (
              <div key={grupo.titular} className="rounded-2xl bg-surface-2/60 p-4">
                <p className="flex items-center justify-between gap-2 font-semibold text-ink">
                  <span>
                    {grupo.titular}
                    {grupo.compartilhado && (
                      <>
                        {' '}
                        <Selo tom="neutro">de todo mundo</Selo>
                      </>
                    )}
                  </span>
                  <span className="tabular-nums">{formatBRL(grupo.totalBRL)}</span>
                </p>
                <ul className="mt-2 divide-y divide-hairline">
                  {grupo.contas.map(({ conta, saldo, moeda }) => (
                    <li key={conta.id} className="flex items-baseline justify-between gap-2 py-1.5 text-sm">
                      <span className="min-w-0 truncate text-ink-secondary">
                        {conta.nome}
                        {conta.tipo === 'cartao' && <span className="text-ink-muted"> · cartão</span>}
                      </span>
                      <span className={clsx('shrink-0 font-medium tabular-nums', saldo < 0 ? 'text-[var(--c-bad)]' : 'text-ink')}>
                        {moeda === 'BRL' ? formatBRL(saldo) : `${moeda} ${saldo.toFixed(2)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Quem é da família: titulares nos lançamentos × membros com login. */}
      <Card className="animar-subir animar-subir-2 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Quem é da família</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Duas coisas diferentes: <strong className="text-ink">titular</strong> é o nome que aparece nas contas e
          nos lançamentos; <strong className="text-ink">membro</strong> é quem tem login e enxerga a família no
          aparelho dela, podendo lançar ou só ver. Dá para ter titular sem login (só para organizar) e convidar a
          pessoa depois.
        </p>
        {titulares.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Titulares da casa">
            {titulares.map((t, indice) => (
              <li key={t} className="flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-sm font-medium text-ink">
                <span className="avatar-titular" data-cor={indice % 3} aria-hidden="true">
                  {t.trim().charAt(0).toUpperCase()}
                </span>
                {t}
              </li>
            ))}
            <li className="flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-sm font-medium text-ink-secondary">
              <span className="avatar-titular" data-cor={2} aria-hidden="true">⌂</span>
              {ROTULO_COMPARTILHADO}
            </li>
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">
            Nenhum titular marcado ainda. Marque nas contas ou em Configurações → Titulares.
          </p>
        )}
        <Link to="/configuracoes" className="mt-3 inline-block text-sm font-semibold text-accent hover:underline">
          Editar titulares em Configurações
        </Link>
      </Card>

      <CasalProsperar
        titulares={titulares}
        rendas={Object.fromEntries(resumoMes.filter((r) => !r.compartilhado).map((r) => [r.titular, r.entrou]))}
        despesasComuns={totalContasCasa}
        mes={mes}
      />

      <div className="mt-4">
        <FamiliaCard />
      </div>
    </div>
  )
}
