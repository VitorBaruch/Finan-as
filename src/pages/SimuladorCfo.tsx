import { useMemo, useState } from 'react'
import { calcularSimulacaoCfo, type EntradaSimuladorCfo } from '../utils/cfoSimulador'
import { formatBRL } from '../domain/format'
import { Card, Input, Label, PageHeader, StatCard } from '../components/ui'

const vazio: EntradaSimuladorCfo = {
  valorBem: 0,
  percentualDescontoAVista: 10,
  taxaJurosMensalFinanciamento: 2,
  prazoMeses: 12,
  rendimentoEsperadoMensal: 1,
}

export default function SimuladorCfo() {
  const [entrada, setEntrada] = useState<EntradaSimuladorCfo>(vazio)

  const resultado = useMemo(() => (entrada.valorBem > 0 ? calcularSimulacaoCfo(entrada) : null), [entrada])

  function campo(chave: keyof EntradaSimuladorCfo) {
    return {
      value: entrada[chave] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEntrada({ ...entrada, [chave]: Number(e.target.value) }),
    }
  }

  return (
    <div>
      <PageHeader
        title="Simulador CFO"
        subtitle='Versão com entrada manual — compare à vista, financiado e investido sem precisar cadastrar nada no app.'
      />

      <Card className="mb-6">
        <h3 className="mb-3 text-sm font-semibold text-ink">Dados da compra</h3>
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
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Preço à vista (com desconto)" value={formatBRL(resultado.precoAVista)} tone="good" />
            <StatCard label="Parcela mensal do financiamento" value={formatBRL(resultado.parcelaMensal)} />
            <StatCard label="Custo total financiado" value={formatBRL(resultado.custoTotalFinanciamento)} tone="critical" />
            <StatCard label="Juros totais pro banco" value={formatBRL(resultado.jurosTotaisBanco)} tone="critical" />
            <StatCard label="Rendimento potencial investindo o à vista" value={formatBRL(resultado.rendimentoPotencialInvestindo)} tone="good" />
            <StatCard
              label="Diferença financiar vs. à vista"
              value={formatBRL(resultado.diferencaFinanciarVsAVista)}
              tone={resultado.diferencaFinanciarVsAVista > 0 ? 'critical' : 'neutral'}
            />
          </div>

          <Card>
            <h3 className="mb-2 text-sm font-semibold text-ink">Veredito do CFO</h3>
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
    </div>
  )
}
