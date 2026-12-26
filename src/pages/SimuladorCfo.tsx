import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { calcularSimulacaoCfo, type EntradaSimuladorCfo } from '../utils/cfoSimulador'
import { formatBRL } from '../domain/format'
import { simularAulaCasa } from '../domain/academiaPersonalizada'
import { Card, Input, Label, StatCard } from '../components/ui'
import { TituloPergunta } from './nova/comum'
import { useAcademia } from './academia/dados'
import { GradeNumerosCasa, SemDadosCasa, SimuladorSlider } from './academia/componentes'

const vazio: EntradaSimuladorCfo = {
  valorBem: 0,
  percentualDescontoAVista: 10,
  taxaJurosMensalFinanciamento: 2,
  prazoMeses: 12,
  rendimentoEsperadoMensal: 1,
}

/**
 * Simulador CFO: primeiro os simuladores das aulas da casa, com os números
 * reais da família; depois o simulador genérico antigo (à vista × financiado
 * × investido), rotulado como genérico.
 */
export default function SimuladorCfo() {
  const dados = useAcademia()
  const temDados = !!dados.resumo?.temDados
  const aulasComSimulador = dados.aulasCasa.filter((aula) => aula.simulador)

  return (
    <div>
      <TituloPergunta
        pergunta="E se a gente fizer diferente?"
        apoio="Simuladores com os números reais da casa primeiro. Arrastar o controle não muda nenhum lançamento — é só para enxergar o efeito antes de decidir."
      />

      {dados.carregandoDados ? (
        <Card>
          <p className="text-sm text-ink-secondary">Carregando os números da casa…</p>
        </Card>
      ) : temDados ? (
        <div className="space-y-4">
          <Card className="animar-subir animar-subir-1">
            <h3 className="font-display mb-3 text-lg font-semibold text-ink">De onde a simulação parte</h3>
            <GradeNumerosCasa dados={dados} />
          </Card>

          {aulasComSimulador.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {aulasComSimulador.map((aula) => (
                <Card key={aula.slug} className="animar-subir animar-subir-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Da aula</p>
                  <h3 className="font-display mt-1 text-base font-semibold leading-snug text-ink">{aula.titulo}</h3>
                  <div className="mt-3">
                    <SimuladorSlider
                      titulo={aula.simulador!.titulo}
                      rotuloValor={aula.simulador!.rotuloValor}
                      valorInicial={aula.simulador!.valorInicial}
                      min={aula.simulador!.min}
                      max={aula.simulador!.max}
                      passo={aula.simulador!.passo}
                      calcular={(valor) => simularAulaCasa(aula.simulador!.tipo, dados.resumo!, valor)}
                    />
                  </div>
                  <Link
                    to="/academia?modo=casa"
                    className="mt-3 inline-block text-sm font-semibold text-accent hover:underline"
                  >
                    Abrir a aula e a missão →
                  </Link>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <p className="text-sm text-ink-secondary">
                Nenhuma aula da casa trouxe simulador com os dados de hoje. Use o simulador genérico abaixo ou abra a{' '}
                <Link to="/academia?modo=casa" className="font-semibold text-accent hover:underline">
                  trilha da casa
                </Link>
                .
              </p>
            </Card>
          )}
        </div>
      ) : (
        <SemDadosCasa />
      )}

      <SimuladorGenerico />
    </div>
  )
}

/** Simulador antigo, com números digitados — genérico, sem tocar na casa. */
function SimuladorGenerico() {
  const [entrada, setEntrada] = useState<EntradaSimuladorCfo>(vazio)
  const resultado = useMemo(
    () => (entrada.valorBem > 0 ? calcularSimulacaoCfo(entrada) : null),
    [entrada],
  )

  function campo(chave: keyof EntradaSimuladorCfo) {
    return {
      value: entrada[chave] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setEntrada({ ...entrada, [chave]: Number(e.target.value) }),
    }
  }

  return (
    <section className="mt-8" aria-label="Simulador genérico">
      <h3 className="font-display text-xl font-bold text-ink">Simulador genérico: à vista, financiado ou investido?</h3>
      <p className="mt-1 max-w-xl text-sm text-ink-secondary">
        Genérico de propósito: usa só os números que você digitar aqui, sem olhar os lançamentos da casa. Bom para
        comparar uma compra grande antes de decidir.
      </p>

      <Card className="mt-4">
        <h4 className="mb-3 text-sm font-semibold text-ink">Dados da compra</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label>Valor do bem</Label>
            <Input type="number" min={0} step="0.01" {...campo('valorBem')} />
          </div>
          <div>
            <Label>Desconto à vista (%)</Label>
            <Input type="number" min={0} max={100} step="0.1" {...campo('percentualDescontoAVista')} />
          </div>
          <div>
            <Label>Juros do financiamento (% a.m.)</Label>
            <Input type="number" min={0} step="0.01" {...campo('taxaJurosMensalFinanciamento')} />
          </div>
          <div>
            <Label>Prazo (meses)</Label>
            <Input type="number" min={1} {...campo('prazoMeses')} />
          </div>
          <div>
            <Label>Rendimento renda fixa (% a.m.)</Label>
            <Input type="number" min={0} step="0.01" {...campo('rendimentoEsperadoMensal')} />
          </div>
        </div>
      </Card>

      {resultado && (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Preço à vista (com desconto)" value={formatBRL(resultado.precoAVista)} tone="good" />
            <StatCard label="Parcela mensal do financiamento" value={formatBRL(resultado.parcelaMensal)} />
            <StatCard label="Custo total financiado" value={formatBRL(resultado.custoTotalFinanciamento)} tone="critical" />
            <StatCard label="Juros totais pro banco" value={formatBRL(resultado.jurosTotaisBanco)} tone="critical" />
            <StatCard
              label="Rendimento potencial investindo o à vista"
              value={formatBRL(resultado.rendimentoPotencialInvestindo)}
              tone="good"
            />
            <StatCard
              label="Diferença financiar vs. à vista"
              value={formatBRL(resultado.diferencaFinanciarVsAVista)}
              tone={resultado.diferencaFinanciarVsAVista > 0 ? 'critical' : 'neutral'}
            />
          </div>

          <Card className="mt-4">
            <h4 className="mb-2 text-sm font-semibold text-ink">Veredito do CFO</h4>
            <p
              className={
                resultado.veredito === 'a_vista_vence'
                  ? 'text-sm font-medium text-[#d03b3b] dark:text-[#e66767]'
                  : resultado.veredito === 'financiar_e_investir_vence'
                    ? 'text-sm font-medium text-[#0ca30c] dark:text-[#3fc23f]'
                    : 'text-sm font-medium text-ink-secondary'
              }
            >
              {resultado.mensagemVeredito}
            </p>
          </Card>
        </>
      )}
    </section>
  )
}
