import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { faturasDoCartao } from '../domain/cartao'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { Card, Select } from '../components/ui'
import { Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta } from './nova/comum'
import { salvarLimiteCartao, useAnaliseFinanceira } from '../components/useAnaliseFinanceira'
import { formatBRL, formatDataCurta } from '../domain/format'
import { reaisDe } from '../domain/assinaturas'

export default function Cartoes() {
  const { contas, categorias, lancamentos, centralCartoes, limitesReais, carregando } = useAnaliseFinanceira()
  const [cartaoId, setCartaoId] = useState<number | null>(null)
  const [limites, setLimites] = useState<Record<number, number>>(limitesReais)
  const cartoesConta = contas.filter((c) => c.tipo === 'cartao' && !c.arquivada)
  const selecionadoCentral = centralCartoes.cartoes.find((c) => c.contaId === cartaoId) ?? centralCartoes.cartoes.find((c) => !c.arquivada) ?? centralCartoes.cartoes[0]
  const contaSelecionada = contas.find((c) => c.id === selecionadoCentral?.contaId)
  const faturas = useMemo(
    () => (contaSelecionada ? faturasDoCartao(contaSelecionada, lancamentos, categorias) : []),
    [contaSelecionada, lancamentos, categorias],
  )

  function guardarLimite(contaId: number, texto: string) {
    const valor = Number(texto.replace(/\./g, '').replace(',', '.'))
    setLimites(salvarLimiteCartao(contaId, valor > 0 ? valor : null))
  }

  if (carregando) return <p className="text-sm text-ink-secondary">Juntando seus cartões…</p>

  return (
    <div>
      <TituloPergunta
        pergunta="Como estão todos os meus cartões?"
        apoio="Próxima fatura, fechamento, limite quando informado, parceladas e assinaturas de cada cartão — sem inventar limite que o banco não compartilhou."
      />
      {cartoesConta.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum cartão de crédito cadastrado"
          texto="Crie uma conta do tipo Cartão de Crédito em Contas, com dia de fechamento e vencimento. Se conectar o banco e ele compartilhar o cartão, a fatura aparece aqui."
          acao={<Link to="/contas" className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white">Cadastrar cartão</Link>}
        />
      ) : (
        <>
          <HeroRelatorio
            tom={centralCartoes.proximoVencimento ? 'warn' : 'neutro'}
            rotulo="Faturas atuais somadas"
            valor={formatBRL(reaisDe(centralCartoes.totalFaturaAtualCentavos))}
            frase={centralCartoes.proximoVencimento ? <>Próximo vencimento: {centralCartoes.proximoVencimento.nome}, {formatDataCurta(centralCartoes.proximoVencimento.dataISO)}.</> : 'Nenhuma fatura atual com lançamento ainda.'}
            selo={`${cartoesConta.length} cartão(ões)`}
            contas={[
              { rotulo: 'Comprometido', valor: formatBRL(reaisDe(centralCartoes.totalComprometidoCentavos)) },
              { rotulo: 'Parceladas futuras', valor: formatBRL(reaisDe(centralCartoes.totalParceladasFuturasCentavos)) },
              { rotulo: 'Assinaturas/mês', valor: formatBRL(reaisDe(centralCartoes.totalAssinaturasMensalCentavos)) },
              { rotulo: 'Sem limite informado', valor: String(centralCartoes.cartoesSemLimiteInformado) },
            ]}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            {centralCartoes.cartoes.filter((c) => !c.arquivada).map((cartao) => (
              <Card key={cartao.contaId} className={clsx('animar-subir', selecionadoCentral?.contaId === cartao.contaId && 'ring-2 ring-accent/40')}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-ink">{cartao.nome}</h3>
                    <p className="text-xs text-ink-secondary">
                      Fecha dia {cartao.diaFechamento}{!cartao.fechamentoConfigurado ? ' (padrão, confira em Contas)' : ''} · vence dia {cartao.diaVencimento}{!cartao.vencimentoConfigurado ? ' (padrão)' : ''}
                    </p>
                  </div>
                  <button type="button" onClick={() => setCartaoId(cartao.contaId)} className="text-sm font-semibold text-accent hover:underline">
                    Ver faturas
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-surface-2/70 p-3">
                    <p className="text-xs text-ink-secondary">Fatura atual</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                      {cartao.faturaAtual ? formatBRL(reaisDe(cartao.faturaAtual.totalCentavos)) : 'sem lançamento'}
                    </p>
                    <p className="text-xs text-ink-muted">vence {formatDataCurta(cartao.proximoVencimentoISO)}</p>
                  </div>
                  <div className="rounded-2xl bg-surface-2/70 p-3">
                    <p className="text-xs text-ink-secondary">Comprometido</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">{formatBRL(reaisDe(cartao.comprometidoCentavos))}</p>
                    <p className="text-xs text-ink-muted">atual + futuras já lançadas</p>
                  </div>
                </div>

                {cartao.limiteCentavos != null ? (
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-ink-secondary">
                      <span>Limite usado {cartao.percentualLimite ?? 0}%</span>
                      <span>livre {formatBRL(reaisDe(cartao.disponivelCentavos ?? 0))} de {formatBRL(reaisDe(cartao.limiteCentavos))}</span>
                    </div>
                    <div className="mt-1"><Barra percentual={cartao.percentualLimite ?? 0} tom={(cartao.percentualLimite ?? 0) >= 90 ? 'bad' : (cartao.percentualLimite ?? 0) >= 70 ? 'warn' : 'good'} /></div>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl bg-[var(--c-warn-soft)] px-3 py-2 text-xs text-[var(--c-warn)]">
                    Limite não informado/compartilhado. Informe abaixo se quiser acompanhar; o app não estima.
                  </p>
                )}
                <label className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                  Limite do cartão (R$)
                  <input
                    inputMode="decimal"
                    defaultValue={limites[cartao.contaId] ? String(limites[cartao.contaId]).replace('.', ',') : ''}
                    placeholder="informar"
                    onBlur={(e) => guardarLimite(cartao.contaId, e.target.value)}
                    className="w-28 rounded-lg border border-hairline-strong bg-white/60 px-2 py-1 text-xs text-ink dark:bg-white/5"
                    aria-label={`Limite do cartão ${cartao.nome}`}
                  />
                </label>

                <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-ink">Parceladas futuras</p>
                    {cartao.parceladasFuturas.length === 0 ? <p className="text-ink-secondary">Nenhuma.</p> : (
                      <ul className="mt-1 space-y-1 text-ink-secondary">
                        {cartao.parceladasFuturas.slice(0, 4).map((p) => (
                          <li key={p.chave} className="flex justify-between gap-2"><span className="truncate">{p.descricao} · {p.parcelasRestantes}x</span><strong className="text-ink">{formatBRL(reaisDe(p.totalRestanteCentavos))}</strong></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-ink">Assinaturas neste cartão</p>
                    {cartao.assinaturas.length === 0 ? <p className="text-ink-secondary">Nenhuma detectada.</p> : (
                      <>
                        <p className="text-ink-secondary">{formatBRL(reaisDe(cartao.assinaturasMensalCentavos))}/mês · {formatBRL(reaisDe(cartao.assinaturasAnualCentavos))}/ano</p>
                        <Link to="/assinaturas" className="text-sm font-semibold text-accent hover:underline">Revisar assinaturas →</Link>
                      </>
                    )}
                  </div>
                </div>

                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer font-semibold text-accent">Comprometimento dos próximos meses</summary>
                  <ul className="mt-2 divide-y divide-hairline">
                    {cartao.comprometimentoProximosMeses.map((mes) => (
                      <li key={mes.competencia} className="flex flex-wrap justify-between gap-2 py-2">
                        <span>{mes.competencia}</span>
                        <span className="text-right">
                          <strong className="tabular-nums text-ink">{formatBRL(reaisDe(mes.totalCentavos))}</strong>
                          <span className="block text-xs text-ink-muted">parceladas {formatBRL(reaisDe(mes.parceladasCentavos))} · assinaturas {formatBRL(reaisDe(mes.assinaturasCentavos))} (já dentro do total)</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </Card>
            ))}
          </div>

          {contaSelecionada && (
            <section className="mt-6" aria-label="Faturas detalhadas">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-xl font-semibold text-ink">Faturas de {contaSelecionada.nome}</h3>
                {cartoesConta.length > 1 && (
                  <div className="w-56">
                    <Select value={contaSelecionada.id ?? ''} onChange={(e) => setCartaoId(Number(e.target.value))} aria-label="Escolher cartão">
                      {cartoesConta.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  </div>
                )}
              </div>
              <div className="space-y-4">
                {faturas.map((fatura) => (
                  <Card key={fatura.competencia}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">{fatura.competenciaLabel}</p>
                        <p className="text-xs text-ink-secondary">Vence em {formatDataCurta(fatura.vencimento)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {fatura.competencia === selecionadoCentral?.competenciaAtual && <Selo tom="warn">atual</Selo>}
                        <p className="text-lg font-semibold tabular-nums text-ink">{formatMoeda(fatura.total, moedaDaConta(contaSelecionada))}</p>
                      </div>
                    </div>
                    <ul className="divide-y divide-hairline text-sm">
                      {fatura.linhas.map((linha) => (
                        <li key={linha.categoriaId ?? linha.nome} className="flex items-center justify-between py-1.5">
                          <span className="flex items-center gap-2 text-ink-secondary"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: linha.cor }} />{linha.nome}</span>
                          <span className="tabular-nums text-ink">{formatMoeda(linha.total, moedaDaConta(contaSelecionada))}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
                {faturas.length === 0 && <Card><p className="text-sm text-ink-muted">Nenhuma despesa lançada neste cartão ainda.</p></Card>}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
