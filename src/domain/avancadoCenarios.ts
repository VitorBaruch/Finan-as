import { simularEventoDeVida } from './casalProsperar'
import type { CenariosAvancado } from './avancadoEstado'

/**
 * Cenários de evento de vida com números comparáveis lado a lado:
 * trocar de emprego, financiar × alugar, filho e empresa própria.
 * A parte de "queda de renda + custos − benefícios" reaproveita
 * `simularEventoDeVida` do Casal que prospera.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)

export interface CenarioEmprego {
  pacoteAtualMensal: number
  pacoteNovoMensal: number
  ganhoMensal: number
  impactoTransicao: number
  ganhoNoPeriodo: number
  /** Meses até o ganho pagar a transição; null se não ganha. */
  paybackMeses: number | null
  valeFinanceiramente: boolean
}

export function cenarioTrocarEmprego(c: CenariosAvancado['emprego']): CenarioEmprego {
  const pacoteAtual = naoNeg(c.salarioAtual) + naoNeg(c.beneficiosAtual)
  const pacoteNovo = naoNeg(c.salarioNovo) + naoNeg(c.beneficiosNovo) - naoNeg(c.custoExtraMensal)
  const ganhoMensal = pacoteNovo - pacoteAtual
  const transicao = simularEventoDeVida({
    rendaMensalTotalAtual: pacoteAtual,
    quedaRendaMensal: pacoteAtual,
    duracaoMeses: naoNeg(c.mesesSemRenda),
    custoUnico: naoNeg(c.custoUnicoTroca),
  })
  const meses = Math.max(1, naoNeg(c.mesesAvaliacao))
  const ganhoNoPeriodo = ganhoMensal * meses - transicao.reservaNecessaria
  return {
    pacoteAtualMensal: dinheiro(pacoteAtual),
    pacoteNovoMensal: dinheiro(pacoteNovo),
    ganhoMensal: dinheiro(ganhoMensal),
    impactoTransicao: transicao.reservaNecessaria,
    ganhoNoPeriodo: dinheiro(ganhoNoPeriodo),
    paybackMeses:
      ganhoMensal > 0 ? Math.ceil(transicao.reservaNecessaria / ganhoMensal) : null,
    valeFinanceiramente: ganhoNoPeriodo > 0,
  }
}

export interface CenarioImovel {
  valorFinanciado: number
  parcelaMensal: number
  totalPagoFinanciamento: number
  custosCompra: number
  /** Patrimônio líquido ao fim do prazo financiando (imóvel − saldo). */
  patrimonioFinanciando: number
  /** Patrimônio ao fim alugando e investindo entrada + diferença mensal. */
  patrimonioAlugando: number
  totalAluguelPago: number
  melhor: 'financiar' | 'alugar' | 'empate'
  premissas: string[]
}

export function cenarioFinanciarVsAlugar(c: CenariosAvancado['imovel']): CenarioImovel {
  const valor = naoNeg(c.valorImovel)
  const entrada = Math.min(naoNeg(c.entrada), valor)
  const financiado = valor - entrada
  const anos = Math.max(1, Math.round(naoNeg(c.anosFinanciamento)))
  const meses = anos * 12
  const taxaMes = Math.pow(1 + naoNeg(c.taxaFinanciamentoAnualPct) / 100, 1 / 12) - 1
  const parcela =
    financiado <= 0
      ? 0
      : taxaMes === 0
        ? financiado / meses
        : (financiado * taxaMes) / (1 - Math.pow(1 + taxaMes, -meses))
  const custosCompra = (valor * naoNeg(c.custosCompraPct)) / 100

  // Financiando: imóvel valorizado ao fim (saldo zero no fim do prazo).
  const imovelFim = valor * Math.pow(1 + naoNeg(c.valorizacaoImovelAnualPct) / 100, anos)
  const patrimonioFinanciando = imovelFim

  // Alugando: entrada + custos de compra investidos; a cada mês, investe
  // (parcela − aluguel do mês) quando sobra; aluguel reajusta 1x ao ano.
  const retornoMes = Math.pow(1 + naoNeg(c.retornoInvestimentoAnualPct) / 100, 1 / 12) - 1
  let investido = entrada + custosCompra
  let totalAluguel = 0
  for (let m = 0; m < meses; m++) {
    const ano = Math.floor(m / 12)
    const aluguelMes =
      naoNeg(c.aluguelMensal) * Math.pow(1 + naoNeg(c.reajusteAluguelAnualPct) / 100, ano)
    totalAluguel += aluguelMes
    investido = investido * (1 + retornoMes) + Math.max(0, parcela - aluguelMes)
  }

  const diferenca = patrimonioFinanciando - investido
  return {
    valorFinanciado: dinheiro(financiado),
    parcelaMensal: dinheiro(parcela),
    totalPagoFinanciamento: dinheiro(entrada + custosCompra + parcela * meses),
    custosCompra: dinheiro(custosCompra),
    patrimonioFinanciando: dinheiro(patrimonioFinanciando),
    patrimonioAlugando: dinheiro(investido),
    totalAluguelPago: dinheiro(totalAluguel),
    melhor: Math.abs(diferenca) < 1 ? 'empate' : diferenca > 0 ? 'financiar' : 'alugar',
    premissas: [
      'Parcela fixa estilo Price, sem seguros/taxas do banco nem amortização extra.',
      'Alugando, a entrada e a diferença (parcela − aluguel) são investidas todo mês, sem falhar.',
      'Não inclui IPTU, condomínio, manutenção nem imposto sobre o investimento.',
    ],
  }
}

export interface CenarioFilho {
  custoTotalPeriodo: number
  impactoQuedaRenda: number
  beneficiosTotais: number
  reservaNecessaria: number
  faltamReserva: number
}

export function cenarioFilho(c: CenariosAvancado['filho']): CenarioFilho {
  const evento = simularEventoDeVida({
    quedaRendaMensal: naoNeg(c.quedaRendaMensal),
    duracaoMeses: naoNeg(c.mesesQuedaRenda),
    custoUnico: naoNeg(c.custoUnico),
    beneficiosMensais: naoNeg(c.beneficioMensal),
    reservaAtual: naoNeg(c.reservaAtual),
  })
  const custoMensalTotal = naoNeg(c.custoMensal) * 12 * naoNeg(c.anosCusto)
  return {
    custoTotalPeriodo: dinheiro(naoNeg(c.custoUnico) + custoMensalTotal),
    impactoQuedaRenda: evento.impactoQuedaRenda,
    beneficiosTotais: evento.beneficiosTotais,
    reservaNecessaria: evento.reservaNecessaria,
    faltamReserva: evento.faltamReserva,
  }
}

export interface CenarioEmpresa {
  resultadoMensalEsperado: number
  /** Sobra depois de substituir a renda atual. */
  ganhoSobreRendaAtual: number
  /** Meses de resultado para pagar o investimento; null se não sobra. */
  paybackMeses: number | null
  reservaNecessaria: number
  faltamReserva: number
}

export function cenarioEmpresa(c: CenariosAvancado['empresa']): CenarioEmpresa {
  const resultado = naoNeg(c.receitaMensalEsperada) - naoNeg(c.custosMensais)
  const evento = simularEventoDeVida({
    rendaMensalTotalAtual: naoNeg(c.rendaAtualASubstituir),
    quedaRendaMensal: naoNeg(c.rendaAtualASubstituir),
    duracaoMeses: naoNeg(c.mesesParaEmplacar),
    custoUnico: naoNeg(c.investimentoInicial),
    beneficiosMensais: Math.max(0, resultado),
    reservaAtual: naoNeg(c.reservaAtual),
  })
  return {
    resultadoMensalEsperado: dinheiro(resultado),
    ganhoSobreRendaAtual: dinheiro(resultado - naoNeg(c.rendaAtualASubstituir)),
    paybackMeses:
      resultado > 0 ? Math.ceil(naoNeg(c.investimentoInicial) / resultado) : null,
    reservaNecessaria: evento.reservaNecessaria,
    faltamReserva: evento.faltamReserva,
  }
}
