import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { calcularMargemSeguranca, listarDividas, progressoReal, simularQuitacaoDividas, type EstrategiaQuitacao } from '../domain/planejadorDividas'
import { saldoConta } from '../domain/reports'
import { formatBRL } from '../domain/format'
import { Card, FormError, Input, Label, PageHeader, Select, StatCard } from '../components/ui'
import clsx from 'clsx'

export default function PlanejadorDividas() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  const [reservaSobrevivencia, setReservaSobrevivencia] = useState(0)
  const [estrategia, setEstrategia] = useState<EstrategiaQuitacao>('bola_de_neve')
  const [excluidas, setExcluidas] = useState<Set<string>>(new Set())
  const [taxasOverride, setTaxasOverride] = useState<Record<string, number>>({})

  const pronto = contas && lancamentos && categorias && itensPatrimoniais

  const margem = useMemo(
    () => (pronto ? calcularMargemSeguranca(contas, lancamentos, categorias, reservaSobrevivencia) : null),
    [pronto, contas, lancamentos, categorias, reservaSobrevivencia],
  )

  const temCategoriaEssencial = (categorias ?? []).some((c) => c.essencial)

  const dividasBase = useMemo(
    () => (pronto ? listarDividas(contas, lancamentos, itensPatrimoniais, cotacoes ?? [], saldoConta) : []),
    [pronto, contas, lancamentos, itensPatrimoniais, cotacoes],
  )

  const dividasParaSimular = useMemo(
    () =>
      dividasBase
        .filter((d) => !excluidas.has(d.chave))
        .map((d) => ({ ...d, taxaJurosMensal: taxasOverride[d.chave] ?? d.taxaJurosMensal })),
    [dividasBase, excluidas, taxasOverride],
  )

  const resultado = useMemo(
    () => (margem ? simularQuitacaoDividas(dividasParaSimular, margem.valorMaximoSeguro, estrategia) : null),
    [dividasParaSimular, margem, estrategia],
  )

  function alternarInclusao(chave: string) {
    const novo = new Set(excluidas)
    if (novo.has(chave)) novo.delete(chave)
    else novo.add(chave)
    setExcluidas(novo)
  }

  const resultadoPorChave = new Map((resultado?.dividas ?? []).map((d) => [d.chave, d]))

  return (
    <div>
      <PageHeader
        title="Planejador de Dívidas"
        subtitle='"Sem corda no pescoço" — um plano de quitação que respeita uma margem de segurança, em vez de comprometer tudo que sobra do mês.'
      />

      {margem && (
        <Card className="mb-6">
          <h3 className="mb-1 text-sm font-semibold text-ink">Margem de Segurança</h3>
          <p className="mb-4 text-xs text-ink-secondary">
            Renda líquida média (últimos 3 meses completos) menos as despesas fixas essenciais e uma reserva de
            sobrevivência — o resto é o que pode ir pras dívidas sem sufocar o orçamento.
          </p>

          {!temCategoriaEssencial && (
            <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Nenhuma categoria está marcada como "essencial" ainda, então as despesas essenciais estão contando
              como R$ 0,00 — o valor seguro abaixo está superestimado. Marque em "Plano de Contas" quais despesas
              são fixas e necessárias (moradia, alimentação básica, saúde, transporte necessário).
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Renda líquida média" value={formatBRL(margem.rendaLiquidaMedia)} tone="good" />
            <StatCard label="Despesas essenciais" value={formatBRL(margem.despesasEssenciais)} tone="critical" />
            <div>
              <Label>Reserva de sobrevivência (mensal)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={reservaSobrevivencia || ''}
                onChange={(e) => setReservaSobrevivencia(Number(e.target.value))}
              />
              <p className="mt-1 text-xs text-ink-muted">Uma folga extra que você não quer comprometer.</p>
            </div>
            <StatCard
              label="Valor máximo seguro pra dívidas"
              value={formatBRL(margem.valorMaximoSeguro)}
              tone={margem.valorMaximoSeguro > 0 ? 'good' : 'critical'}
            />
          </div>
        </Card>
      )}

      <Card className="mb-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">Suas dívidas</h3>
              <div className="w-56">
                <Select value={estrategia} onChange={(e) => setEstrategia(e.target.value as EstrategiaQuitacao)}>
                  <option value="bola_de_neve">Bola de Neve (menor saldo primeiro)</option>
                  <option value="avalanche">Avalanche (maior juro primeiro)</option>
                </Select>
              </div>
            </div>

            {dividasBase.length === 0 ? (
              <p className="text-sm text-ink-muted">
                Nenhuma dívida cadastrada. Cadastre financiamentos/empréstimos em "Patrimônio" (como Passivo) — faturas
                de cartão em aberto entram automaticamente aqui.
              </p>
            ) : (
              <div className="space-y-3">
                {dividasBase.map((d) => {
                  const incluida = !excluidas.has(d.chave)
                  const res = resultadoPorChave.get(d.chave)
                  return (
                    <div key={d.chave} className={clsx('rounded-md border border-hairline p-3', !incluida && 'opacity-50')}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={incluida} onChange={() => alternarInclusao(d.chave)} />
                          <span className="text-sm font-medium text-ink">{d.nome}</span>
                        </label>
                        <div className="flex items-center gap-4">
                          <span className="text-sm font-semibold tabular-nums text-[#d03b3b]">{formatBRL(d.saldoDevedor)}</span>
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              value={taxasOverride[d.chave] ?? d.taxaJurosMensal}
                              onChange={(e) => setTaxasOverride({ ...taxasOverride, [d.chave]: Number(e.target.value) })}
                              className="w-20"
                            />
                            <span className="text-xs text-ink-muted">% a.m.</span>
                          </div>
                        </div>
                      </div>

                      {(() => {
                        const progresso = progressoReal(d)
                        return (
                          progresso != null && (
                            <div className="mt-2">
                              <div className="mb-1 flex justify-between text-xs text-ink-secondary">
                                <span>Já pago (real)</span>
                                <span>{progresso.toFixed(0)}%</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                                <div className="h-full rounded-full bg-[#0ca30c]" style={{ width: `${Math.max(2, progresso)}%` }} />
                              </div>
                            </div>
                          )
                        )
                      })()}

                      {incluida && res && resultado && margem && margem.valorMaximoSeguro > 0 && (
                        <div className="mt-2">
                          <div className="mb-1 flex justify-between text-xs text-ink-secondary">
                            <span>No plano: {res.mesQuitacao ? `quitada no mês ${res.mesQuitacao}` : 'não quita no horizonte simulado'}</span>
                            {resultado.mesesAtePlanoZerado && <span>de {resultado.mesesAtePlanoZerado} meses</span>}
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                            <div
                              className="h-full rounded-full bg-blue-500"
                              style={{
                                width: `${
                                  resultado.mesesAtePlanoZerado && res.mesQuitacao
                                    ? Math.max(2, (res.mesQuitacao / resultado.mesesAtePlanoZerado) * 100)
                                    : 100
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {margem && margem.valorMaximoSeguro <= 0 ? (
            <Card>
              <h3 className="mb-1 text-sm font-semibold text-ink">Resultado da simulação</h3>
              <p className="text-sm text-ink-secondary">
                Não há margem segura disponível agora pra acelerar dívidas sem comprometer o essencial. Isso não
                significa que nada pode ser feito — considere renegociar prazos/juros com os credores, aumentar a
                renda, ou revisar se as despesas marcadas como essenciais realmente precisam ser todas assim. Os
                saldos e o progresso real de cada dívida acima continuam valendo, só a simulação de prazo fica em
                espera até haver alguma margem.
              </p>
            </Card>
          ) : (
            resultado &&
            dividasParaSimular.length > 0 && (
              <Card>
                <h3 className="mb-4 text-sm font-semibold text-ink">Resultado da simulação</h3>
                {!resultado.quitavel ? (
                  <FormError>
                    Com {formatBRL(margem!.valorMaximoSeguro)}/mês, essa(s) dívida(s) não quitam dentro de 50 anos de
                    simulação — os juros estão consumindo mais do que o valor disponível consegue amortizar. Aumente a
                    margem disponível ou tente renegociar as taxas de juros.
                  </FormError>
                ) : (
                  <>
                    <div className="mb-4 grid gap-4 sm:grid-cols-3">
                      <StatCard
                        label="Prazo estimado"
                        value={resultado.mesesAtePlanoZerado === 1 ? '1 mês' : `${resultado.mesesAtePlanoZerado} meses`}
                        tone="good"
                      />
                      <StatCard label="Total das dívidas hoje" value={formatBRL(resultado.totalDividas)} tone="critical" />
                      <StatCard label="Juros projetados no período" value={formatBRL(resultado.totalJurosProjetados)} tone="critical" />
                    </div>
                    <p className="text-xs text-ink-muted">
                      Simulação com {formatBRL(margem!.valorMaximoSeguro)}/mês, estratégia{' '}
                      {estrategia === 'bola_de_neve' ? 'Bola de Neve' : 'Avalanche'}. Juros e valores considerados fixos
                      ao longo do tempo — mudanças de renda, despesas ou taxas exigem refazer a simulação.
                    </p>
                  </>
                )}
              </Card>
            )
          )}
    </div>
  )
}
