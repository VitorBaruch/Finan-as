import { useMemo } from 'react'
import {
  cenarioEmpresa,
  cenarioFilho,
  cenarioFinanciarVsAlugar,
  cenarioTrocarEmprego,
} from '../../domain/avancadoCenarios'
import type { CenariosAvancado } from '../../domain/avancadoEstado'
import { formatBRL } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoNumero, Grade, HeroRelatorio, Secao, Selo,
} from './comum'
import { useEstadoAvancado } from '../../cloud/avancado'

function Comparativo({
  esquerda,
  direita,
}: {
  esquerda: { titulo: string; valor: string; detalhe: string; melhor?: boolean }
  direita: { titulo: string; valor: string; detalhe: string; melhor?: boolean }
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {[esquerda, direita].map((lado) => (
        <div key={lado.titulo} className="rounded-2xl bg-surface-2/70 p-4">
          <p className="flex items-center gap-2 font-semibold text-ink">
            {lado.titulo} {lado.melhor && <Selo tom="good">melhor aqui</Selo>}
          </p>
          <p className="numero-grande mt-1 text-2xl font-bold text-ink">{lado.valor}</p>
          <p className="mt-1 text-sm text-ink-secondary">{lado.detalhe}</p>
        </div>
      ))}
    </div>
  )
}

export default function CenariosAvancado() {
  const { estado, atualizar } = useEstadoAvancado()
  const c = estado.cenarios
  const emprego = useMemo(() => cenarioTrocarEmprego(c.emprego), [c.emprego])
  const imovel = useMemo(() => cenarioFinanciarVsAlugar(c.imovel), [c.imovel])
  const filho = useMemo(() => cenarioFilho(c.filho), [c.filho])
  const empresa = useMemo(() => cenarioEmpresa(c.empresa), [c.empresa])
  const set = <K extends keyof CenariosAvancado>(chave: K, patch: Partial<CenariosAvancado[K]>) =>
    atualizar((e) => ({ ...e, cenarios: { ...e.cenarios, [chave]: { ...e.cenarios[chave], ...patch } } }))

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="E se a vida mudar?"
        apoio="Quatro cenários com números comparáveis: emprego, imóvel, filho e empresa."
        ajuda="Aprofunda o evento de vida do Casal que prospera: cada cenário mostra os dois lados (ou o custo e a reserva) com as mesmas premissas, para decidir com número — não com achismo."
        primeiroPasso="Abra o cenário que está na sua cabeça e preencha os valores de hoje."
      />
      <HeroRelatorio
        tom="neutro"
        rotulo="Resumo dos cenários"
        valor={formatBRL(Math.max(filho.faltamReserva, empresa.faltamReserva))}
        frase="Maior falta de reserva entre filho e empresa, nas premissas atuais. Detalhe de cada cenário abaixo."
        contas={[
          { rotulo: 'Troca de emprego: ganho/mês', valor: formatBRL(emprego.ganhoMensal) },
          { rotulo: 'Imóvel: parcela estimada', valor: formatBRL(imovel.parcelaMensal) },
          { rotulo: 'Filho: custo no período', valor: formatBRL(filho.custoTotalPeriodo) },
          { rotulo: 'Empresa: resultado/mês', valor: formatBRL(empresa.resultadoMensalEsperado) },
        ]}
      />

      <Secao titulo="Trocar de emprego" apoio="Pacote completo (salário + benefícios) dos dois lados, menos o custo da transição." aberta>
        <Grade>
          <CampoNumero rotulo="Salário atual (R$/mês)" valor={c.emprego.salarioAtual} aoMudar={(salarioAtual) => set('emprego', { salarioAtual })} />
          <CampoNumero rotulo="Benefícios atuais (R$/mês)" valor={c.emprego.beneficiosAtual} aoMudar={(beneficiosAtual) => set('emprego', { beneficiosAtual })} />
          <CampoNumero rotulo="Salário novo (R$/mês)" valor={c.emprego.salarioNovo} aoMudar={(salarioNovo) => set('emprego', { salarioNovo })} />
          <CampoNumero rotulo="Benefícios novos (R$/mês)" valor={c.emprego.beneficiosNovo} aoMudar={(beneficiosNovo) => set('emprego', { beneficiosNovo })} />
          <CampoNumero rotulo="Custo extra mensal (transporte etc.)" valor={c.emprego.custoExtraMensal} aoMudar={(custoExtraMensal) => set('emprego', { custoExtraMensal })} />
          <CampoNumero rotulo="Meses sem renda na troca" valor={c.emprego.mesesSemRenda} aoMudar={(mesesSemRenda) => set('emprego', { mesesSemRenda })} />
          <CampoNumero rotulo="Custo único da troca (R$)" valor={c.emprego.custoUnicoTroca} aoMudar={(custoUnicoTroca) => set('emprego', { custoUnicoTroca })} />
          <CampoNumero rotulo="Avaliar em quantos meses" valor={c.emprego.mesesAvaliacao} passo="1" aoMudar={(mesesAvaliacao) => set('emprego', { mesesAvaliacao })} />
        </Grade>
        <Comparativo
          esquerda={{
            titulo: 'Ficar',
            valor: `${formatBRL(emprego.pacoteAtualMensal)}/mês`,
            detalhe: 'Pacote atual completo.',
            melhor: !emprego.valeFinanceiramente && emprego.ganhoMensal <= 0,
          }}
          direita={{
            titulo: 'Trocar',
            valor: `${formatBRL(emprego.pacoteNovoMensal)}/mês`,
            detalhe: `Ganho de ${formatBRL(emprego.ganhoMensal)}/mês; transição custa ${formatBRL(emprego.impactoTransicao)}` +
              (emprego.paybackMeses != null ? ` e se paga em ${emprego.paybackMeses} mês(es).` : '.') +
              ` Em ${c.emprego.mesesAvaliacao} meses: ${formatBRL(emprego.ganhoNoPeriodo)}.`,
            melhor: emprego.valeFinanceiramente,
          }}
        />
        <p className="text-sm text-ink-secondary">
          Dinheiro não é tudo: estabilidade, aprendizado e qualidade de vida entram na decisão — mas agora com o preço à mostra.
        </p>
      </Secao>

      <Secao titulo="Financiar ou alugar?" apoio="Patrimônio ao fim do prazo nos dois caminhos, com premissas editáveis.">
        <Grade>
          <CampoNumero rotulo="Valor do imóvel (R$)" valor={c.imovel.valorImovel} aoMudar={(valorImovel) => set('imovel', { valorImovel })} />
          <CampoNumero rotulo="Entrada (R$)" valor={c.imovel.entrada} aoMudar={(entrada) => set('imovel', { entrada })} />
          <CampoNumero rotulo="Taxa do financiamento (% ao ano)" valor={c.imovel.taxaFinanciamentoAnualPct} aoMudar={(taxaFinanciamentoAnualPct) => set('imovel', { taxaFinanciamentoAnualPct })} />
          <CampoNumero rotulo="Prazo (anos)" valor={c.imovel.anosFinanciamento} passo="1" aoMudar={(anosFinanciamento) => set('imovel', { anosFinanciamento })} />
          <CampoNumero rotulo="Aluguel equivalente (R$/mês)" valor={c.imovel.aluguelMensal} aoMudar={(aluguelMensal) => set('imovel', { aluguelMensal })} />
          <CampoNumero rotulo="Reajuste do aluguel (% ao ano)" valor={c.imovel.reajusteAluguelAnualPct} aoMudar={(reajusteAluguelAnualPct) => set('imovel', { reajusteAluguelAnualPct })} />
          <CampoNumero rotulo="Valorização do imóvel (% ao ano)" valor={c.imovel.valorizacaoImovelAnualPct} aoMudar={(valorizacaoImovelAnualPct) => set('imovel', { valorizacaoImovelAnualPct })} />
          <CampoNumero rotulo="Retorno do investimento (% ao ano)" valor={c.imovel.retornoInvestimentoAnualPct} aoMudar={(retornoInvestimentoAnualPct) => set('imovel', { retornoInvestimentoAnualPct })} />
          <CampoNumero rotulo="Custos de compra (% do valor)" valor={c.imovel.custosCompraPct} aoMudar={(custosCompraPct) => set('imovel', { custosCompraPct })} />
        </Grade>
        <Comparativo
          esquerda={{
            titulo: 'Financiar',
            valor: formatBRL(imovel.patrimonioFinanciando),
            detalhe: `Parcela de ${formatBRL(imovel.parcelaMensal)}/mês; total pago ${formatBRL(imovel.totalPagoFinanciamento)} (entrada + custos de ${formatBRL(imovel.custosCompra)} + parcelas). Patrimônio = imóvel valorizado ao fim.`,
            melhor: imovel.melhor === 'financiar',
          }}
          direita={{
            titulo: 'Alugar e investir',
            valor: formatBRL(imovel.patrimonioAlugando),
            detalhe: `Aluguel total pago ${formatBRL(imovel.totalAluguelPago)}; entrada e diferença (parcela − aluguel) investidas todo mês.`,
            melhor: imovel.melhor === 'alugar',
          }}
        />
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {imovel.premissas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="Ter um filho" apoio="Custo no período e a reserva para a fase de queda de renda.">
        <Grade>
          <CampoNumero rotulo="Custo único inicial (R$)" valor={c.filho.custoUnico} aoMudar={(custoUnico) => set('filho', { custoUnico })} />
          <CampoNumero rotulo="Custo mensal extra (R$/mês)" valor={c.filho.custoMensal} aoMudar={(custoMensal) => set('filho', { custoMensal })} />
          <CampoNumero rotulo="Anos desse custo" valor={c.filho.anosCusto} passo="1" aoMudar={(anosCusto) => set('filho', { anosCusto })} />
          <CampoNumero rotulo="Queda de renda (R$/mês)" valor={c.filho.quedaRendaMensal} aoMudar={(quedaRendaMensal) => set('filho', { quedaRendaMensal })} />
          <CampoNumero rotulo="Meses de queda" valor={c.filho.mesesQuedaRenda} passo="1" aoMudar={(mesesQuedaRenda) => set('filho', { mesesQuedaRenda })} />
          <CampoNumero rotulo="Benefício/licença (R$/mês)" valor={c.filho.beneficioMensal} aoMudar={(beneficioMensal) => set('filho', { beneficioMensal })} />
          <CampoNumero rotulo="Reserva atual (R$)" valor={c.filho.reservaAtual} aoMudar={(reservaAtual) => set('filho', { reservaAtual })} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Custo total no período: <strong className="text-ink">{formatBRL(filho.custoTotalPeriodo)}</strong>. Para a
          fase inicial, reserva necessária de <strong className="text-ink">{formatBRL(filho.reservaNecessaria)}</strong>
          {filho.faltamReserva > 0
            ? <> — faltam <strong className="text-ink">{formatBRL(filho.faltamReserva)}</strong>.</>
            : ' — sua reserva já cobre.'}
        </p>
      </Secao>

      <Secao titulo="Empresa própria" apoio="Resultado esperado, payback e reserva até emplacar.">
        <Grade>
          <CampoNumero rotulo="Investimento inicial (R$)" valor={c.empresa.investimentoInicial} aoMudar={(investimentoInicial) => set('empresa', { investimentoInicial })} />
          <CampoNumero rotulo="Receita esperada (R$/mês)" valor={c.empresa.receitaMensalEsperada} aoMudar={(receitaMensalEsperada) => set('empresa', { receitaMensalEsperada })} />
          <CampoNumero rotulo="Custos (R$/mês)" valor={c.empresa.custosMensais} aoMudar={(custosMensais) => set('empresa', { custosMensais })} />
          <CampoNumero rotulo="Renda atual a substituir (R$/mês)" valor={c.empresa.rendaAtualASubstituir} aoMudar={(rendaAtualASubstituir) => set('empresa', { rendaAtualASubstituir })} />
          <CampoNumero rotulo="Meses até emplacar" valor={c.empresa.mesesParaEmplacar} passo="1" aoMudar={(mesesParaEmplacar) => set('empresa', { mesesParaEmplacar })} />
          <CampoNumero rotulo="Reserva atual (R$)" valor={c.empresa.reservaAtual} aoMudar={(reservaAtual) => set('empresa', { reservaAtual })} />
        </Grade>
        <Comparativo
          esquerda={{
            titulo: 'Hoje (renda atual)',
            valor: `${formatBRL(c.empresa.rendaAtualASubstituir)}/mês`,
            detalhe: 'O que a empresa precisa substituir.',
            melhor: empresa.ganhoSobreRendaAtual < 0,
          }}
          direita={{
            titulo: 'Empresa (resultado esperado)',
            valor: `${formatBRL(empresa.resultadoMensalEsperado)}/mês`,
            detalhe:
              (empresa.paybackMeses != null
                ? `Investimento se paga em ${empresa.paybackMeses} mês(es). `
                : 'Sem sobra, o investimento não se paga. ') +
              `Reserva necessária até emplacar: ${formatBRL(empresa.reservaNecessaria)}` +
              (empresa.faltamReserva > 0 ? ` (faltam ${formatBRL(empresa.faltamReserva)}).` : ' (reserva cobre).'),
            melhor: empresa.ganhoSobreRendaAtual > 0,
          }}
        />
      </Secao>
      <AvisoEstimativa />
    </div>
  )
}
