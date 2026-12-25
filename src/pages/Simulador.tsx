import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../db/db'
import { simularQuedaRenda, simularQuitacaoAntecipada } from '../domain/simulador'
import { compararFinanciamento } from '../domain/financiamentoComparativo'
import { useNivelSaudeFinanceira } from '../hooks/useNivelSaudeFinanceira'
import { formatBRL, formatBRLTooltip, formatDataCurta } from '../domain/format'
import { formatMoeda } from '../domain/moeda'
import { paletaGrafico, STATUS } from '../domain/palette'
import { useTema } from '../contexts/ThemeContext'
import { Button, Card, FormError, Input, Label, PageHeader, Select, StatCard } from '../components/ui'
import clsx from 'clsx'

function CenarioBloqueado({ motivo }: { motivo: string }) {
  return (
    <Card>
      <p className="text-sm text-ink-secondary">
        <strong>Ainda não liberado.</strong> {motivo} Veja o "Diagnóstico Financeiro" pra entender o motivo e o que
        fazer pra evoluir de nível.
      </p>
    </Card>
  )
}

export default function Simulador() {
  const { resolvido } = useTema()
  const paleta = paletaGrafico(resolvido)
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const nivelInfo = useNivelSaudeFinanceira()
  const liberados = nivelInfo?.resultado.simuladoresLiberados

  // --- Cenário 1: quitação antecipada ---
  const parceladas = (recorrentes ?? []).filter((r) => r.ativo && r.totalParcelas)
  const [recorrenteId, setRecorrenteId] = useState<number | ''>('')
  const [desconto, setDesconto] = useState(0)

  const recorrenteSelecionada = parceladas.find((r) => r.id === recorrenteId)

  const resultadoQuitacao = useMemo(() => {
    if (!recorrenteSelecionada || !contas || !lancamentos) return null
    return simularQuitacaoAntecipada(recorrenteSelecionada, contas, lancamentos, desconto, cotacoes)
  }, [recorrenteSelecionada, contas, lancamentos, desconto, cotacoes])

  const dadosGraficoQuitacao = useMemo(() => {
    if (!resultadoQuitacao) return []
    return resultadoQuitacao.projecaoAtual.map((p, i) => ({
      dataLabel: formatDataCurta(p.data),
      mantendo: p.saldoProjetado,
      quitando: resultadoQuitacao.projecaoComQuitacao[i]?.saldoProjetado ?? null,
    }))
  }, [resultadoQuitacao])

  // --- Cenário 2: queda de renda ---
  const [quedaPercentual, setQuedaPercentual] = useState(20)

  const resultadoQueda = useMemo(() => {
    if (!contas || !lancamentos || !categorias) return null
    return simularQuedaRenda(contas, lancamentos, categorias, quedaPercentual, cotacoes)
  }, [contas, lancamentos, categorias, quedaPercentual, cotacoes])

  // --- Cenário 3: à vista vs. parcelado vs. investido ---
  const [nomeSimulacao, setNomeSimulacao] = useState('')
  const [valorBem, setValorBem] = useState(0)
  const [entradaFinanciamento, setEntradaFinanciamento] = useState(0)
  const [parcelasFinanciamento, setParcelasFinanciamento] = useState(12)
  const [taxaJurosFinanciamento, setTaxaJurosFinanciamento] = useState(2)
  const [taxaRentabilidade, setTaxaRentabilidade] = useState(1)
  const [erroSimulacao, setErroSimulacao] = useState<string | null>(null)
  const [mensagemSimulacao, setMensagemSimulacao] = useState<string | null>(null)
  const simulacoesSalvas = useLiveQuery(() => db.cfoSimulacoes.orderBy('id').reverse().toArray(), [])

  const resultadoFinanciamento = useMemo(() => {
    if (valorBem <= 0) return null
    return compararFinanciamento(valorBem, entradaFinanciamento, parcelasFinanciamento, taxaJurosFinanciamento, taxaRentabilidade)
  }, [valorBem, entradaFinanciamento, parcelasFinanciamento, taxaJurosFinanciamento, taxaRentabilidade])

  async function salvarSimulacao() {
    setErroSimulacao(null)
    setMensagemSimulacao(null)
    if (!nomeSimulacao.trim()) return setErroSimulacao('Dê um nome pra essa simulação (ex: "Geladeira nova").')
    if (!resultadoFinanciamento) return setErroSimulacao('Informe o valor do bem primeiro.')
    await db.cfoSimulacoes.add({
      nome: nomeSimulacao.trim(),
      criadoEm: new Date().toISOString(),
      valorBem,
      entrada: entradaFinanciamento,
      parcelas: parcelasFinanciamento,
      taxaJurosMensal: taxaJurosFinanciamento,
      taxaRentabilidadeMensal: taxaRentabilidade,
      totalAVista: resultadoFinanciamento.totalAVista,
      totalParcelado: resultadoFinanciamento.totalParcelado,
      saldoFinalSeInvestisseDiferenca: resultadoFinanciamento.saldoFinalSeInvestisseDiferenca,
    })
    setMensagemSimulacao('Simulação salva.')
    setNomeSimulacao('')
  }

  async function excluirSimulacaoSalva(id: number) {
    await db.cfoSimulacoes.delete(id)
  }

  return (
    <div>
      <PageHeader
        title="Simulador de Cenários"
        subtitle='Teste o impacto de uma decisão antes de tomá-la — "e se eu antecipar esta parcela?", "e se minha renda cair?".'
      />

      <Card className="mb-6">
        <h3 className="mb-1 text-sm font-semibold text-ink">Cenário 1 — Quitar uma compra parcelada antecipadamente</h3>
        <p className="mb-4 text-xs text-ink-secondary">
          Só funciona com recorrências parceladas (com número de parcelas definido). O app não conhece a taxa de
          juros do parcelamento — se o credor oferecer desconto por antecipar, informe o percentual abaixo; sem
          desconto, o valor a pagar hoje é simplesmente a soma das parcelas restantes.
        </p>

        {parceladas.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nenhuma recorrência parcelada ativa cadastrada. Cadastre uma compra parcelada em "Recorrências" pra
            simular a quitação antecipada dela aqui.
          </p>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Compra parcelada</Label>
                <Select value={recorrenteId} onChange={(e) => setRecorrenteId(Number(e.target.value))}>
                  <option value="">Selecione</option>
                  {parceladas.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.descricao} ({formatBRL(r.valor)}/mês)
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Desconto por quitação antecipada (%, opcional)</Label>
                <Input type="number" min={0} max={100} value={desconto} onChange={(e) => setDesconto(Number(e.target.value))} />
              </div>
            </div>

            {resultadoQuitacao && (
              <>
                <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Parcelas restantes" value={String(resultadoQuitacao.parcelasRestantes)} />
                  <StatCard label="Valor total restante" value={formatMoeda(resultadoQuitacao.valorTotalRestante, resultadoQuitacao.moeda)} />
                  <StatCard
                    label="Valor a pagar hoje"
                    value={formatMoeda(resultadoQuitacao.valorAPagarHoje, resultadoQuitacao.moeda)}
                    tone="critical"
                  />
                  <StatCard
                    label="Economia com desconto"
                    value={formatMoeda(resultadoQuitacao.economiaComDesconto, resultadoQuitacao.moeda)}
                    tone={resultadoQuitacao.economiaComDesconto > 0 ? 'good' : 'neutral'}
                  />
                </div>

                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={dadosGraficoQuitacao} margin={{ left: 8, right: 16, top: 8 }}>
                    <XAxis
                      dataKey="dataLabel"
                      stroke={paleta.ink.muted}
                      fontSize={12}
                      tickLine={false}
                      axisLine={{ stroke: paleta.ink.baseline }}
                      interval={Math.max(0, Math.floor(dadosGraficoQuitacao.length / 8) - 1)}
                    />
                    <YAxis
                      stroke={paleta.ink.muted}
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => formatBRL(v)}
                      width={90}
                    />
                    <Tooltip
                      formatter={formatBRLTooltip}
                      contentStyle={{ borderRadius: 8, borderColor: paleta.ink.grid, fontSize: 12, backgroundColor: paleta.surface, color: paleta.ink.primary }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="mantendo" name="Mantendo as parcelas" stroke={paleta.outros} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="quitando" name="Quitando hoje" stroke={paleta.categorical[0]} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </>
            )}
          </>
        )}
      </Card>

      <div className="mb-6">
      {liberados && !liberados.quedaRenda ? (
        <CenarioBloqueado motivo='Simulações de queda de renda ficam em espera enquanto o foco é sair do Nível 1 (Sobrevivência).' />
      ) : (
      <Card>
        <h3 className="mb-1 text-sm font-semibold text-ink">Cenário 2 — Queda de renda</h3>
        <p className="mb-4 text-xs text-ink-secondary">
          Considera a receita e a despesa médias dos últimos 3 meses completos (só contas em Reais) e aplica a
          queda percentual só na receita, mantendo a despesa como está.
        </p>

        <div className="mb-4 max-w-xs">
          <Label>Queda na renda mensal (%)</Label>
          <Input type="number" min={0} max={100} value={quedaPercentual} onChange={(e) => setQuedaPercentual(Number(e.target.value))} />
        </div>

        {resultadoQueda && (
          <>
            <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Receita média atual" value={formatBRL(resultadoQueda.receitaMediaAtual)} />
              <StatCard label={`Receita com queda de ${quedaPercentual}%`} value={formatBRL(resultadoQueda.receitaMediaComQueda)} tone="critical" />
              <StatCard
                label="Resultado mensal atual"
                value={formatBRL(resultadoQueda.resultadoMensalAtual)}
                tone={resultadoQueda.resultadoMensalAtual >= 0 ? 'good' : 'critical'}
              />
              <StatCard
                label="Resultado mensal com queda"
                value={formatBRL(resultadoQueda.resultadoMensalComQueda)}
                tone={resultadoQueda.resultadoMensalComQueda >= 0 ? 'good' : 'critical'}
              />
            </div>

            <div className="rounded-md border border-hairline bg-surface-2/60 px-4 py-3 text-sm">
              {resultadoQueda.diasAteZerarSaldo == null ? (
                <p className="text-[#0ca30c]">
                  Mesmo com a queda de {quedaPercentual}%, o resultado mensal continua positivo ou zerado — o saldo
                  disponível ({formatBRL(resultadoQueda.saldoDisponivelHoje)}) não é consumido nesse ritmo.
                </p>
              ) : (
                <p style={{ color: STATUS.critical }}>
                  Nesse ritmo, o saldo disponível hoje ({formatBRL(resultadoQueda.saldoDisponivelHoje)}) se esgotaria em
                  cerca de <strong>{resultadoQueda.diasAteZerarSaldo.toFixed(0)} dias</strong>.
                </p>
              )}
            </div>
          </>
        )}
      </Card>
      )}
      </div>

      {liberados && !liberados.financiamentoInvestimento ? (
        <CenarioBloqueado motivo='O comparativo "À Vista vs. Parcelado vs. Investido" só é liberado no Nível 3 (Crescimento), com uma reserva de emergência já estruturada — arriscar rentabilidade sem essa base é trocar segurança por um ganho incerto.' />
      ) : (
        <Card>
          <h3 className="mb-1 text-sm font-semibold text-ink">Cenário 3 — À Vista vs. Parcelado vs. Investido</h3>
          <p className="mb-4 text-xs text-ink-secondary">
            Compara pagar à vista com financiar (juros compostos, tabela Price) e manter o valor financiado
            investido, sacando uma parcela por mês pra pagar o financiamento.
          </p>

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <Label>Valor do bem</Label>
              <Input type="number" min={0} step="0.01" value={valorBem || ''} onChange={(e) => setValorBem(Number(e.target.value))} />
            </div>
            <div>
              <Label>Entrada</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={entradaFinanciamento || ''}
                onChange={(e) => setEntradaFinanciamento(Number(e.target.value))}
              />
            </div>
            <div>
              <Label>Parcelas</Label>
              <Input
                type="number"
                min={1}
                value={parcelasFinanciamento}
                onChange={(e) => setParcelasFinanciamento(Number(e.target.value))}
              />
            </div>
            <div>
              <Label>Juros do financiamento (% a.m.)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={taxaJurosFinanciamento}
                onChange={(e) => setTaxaJurosFinanciamento(Number(e.target.value))}
              />
            </div>
            <div>
              <Label>Rentabilidade se investir (% a.m.)</Label>
              <Input type="number" min={0} step="0.01" value={taxaRentabilidade} onChange={(e) => setTaxaRentabilidade(Number(e.target.value))} />
            </div>
          </div>

          {resultadoFinanciamento && (
            <>
              <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Parcela mensal" value={formatBRL(resultadoFinanciamento.parcela)} />
                <StatCard label="Total à vista" value={formatBRL(resultadoFinanciamento.totalAVista)} />
                <StatCard label="Total parcelado" value={formatBRL(resultadoFinanciamento.totalParcelado)} tone="critical" />
                <StatCard
                  label="Saldo se investir a diferença"
                  value={formatBRL(resultadoFinanciamento.saldoFinalSeInvestisseDiferenca)}
                  tone={resultadoFinanciamento.saldoFinalSeInvestisseDiferenca >= 0 ? 'good' : 'critical'}
                />
              </div>

              <div className="mb-4 rounded-md border border-hairline bg-surface-2/60 px-4 py-3 text-sm">
                {resultadoFinanciamento.vantagem === 'empate' ? (
                  <p>Nas taxas informadas, as duas opções dão praticamente no mesmo.</p>
                ) : resultadoFinanciamento.vantagem === 'parcelado_investindo' ? (
                  <p style={{ color: STATUS.good }}>
                    Financiar e investir a diferença compensa mais: sobrariam {formatBRL(resultadoFinanciamento.saldoFinalSeInvestisseDiferenca)}{' '}
                    investidos no final, além do bem comprado.
                  </p>
                ) : (
                  <p style={{ color: STATUS.critical }}>
                    Pagar à vista compensa mais — financiando, faltariam{' '}
                    {formatBRL(-resultadoFinanciamento.saldoFinalSeInvestisseDiferenca)} pra cobrir o que os juros do
                    financiamento consumiram além da rentabilidade do investimento.
                  </p>
                )}
              </div>

              <div className="mb-4 flex flex-wrap items-end gap-2">
                <div className="flex-1">
                  <Label>Nome pra salvar essa simulação</Label>
                  <Input value={nomeSimulacao} onChange={(e) => setNomeSimulacao(e.target.value)} placeholder="Ex: Geladeira nova" />
                </div>
                <Button onClick={salvarSimulacao}>Salvar simulação</Button>
              </div>
              <FormError>{erroSimulacao}</FormError>
              {mensagemSimulacao && <p className="text-xs font-medium text-[#0ca30c]">{mensagemSimulacao}</p>}
            </>
          )}

          {simulacoesSalvas && simulacoesSalvas.length > 0 && (
            <div className="mt-4 overflow-x-auto border-t border-hairline pt-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Simulações salvas</h4>
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="py-1 pr-3">Nome</th>
                    <th className="py-1 pr-3 text-right">À vista</th>
                    <th className="py-1 pr-3 text-right">Parcelado</th>
                    <th className="py-1 pr-3 text-right">Saldo investindo</th>
                    <th className="py-1"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {simulacoesSalvas.map((s) => (
                    <tr key={s.id}>
                      <td className="py-1.5 pr-3 text-ink">{s.nome}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums text-ink-secondary">{formatBRL(s.totalAVista)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums text-ink-secondary">{formatBRL(s.totalParcelado)}</td>
                      <td
                        className={clsx(
                          'py-1.5 pr-3 text-right tabular-nums font-medium',
                          s.saldoFinalSeInvestisseDiferenca >= 0 ? 'text-[#0ca30c]' : 'text-[#d03b3b]',
                        )}
                      >
                        {formatBRL(s.saldoFinalSeInvestisseDiferenca)}
                      </td>
                      <td className="py-1.5 text-right">
                        <button
                          onClick={() => excluirSimulacaoSalva(s.id!)}
                          className="text-xs font-medium text-ink-muted hover:text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
