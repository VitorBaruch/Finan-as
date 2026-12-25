import { arredondarCentavos } from '../domain/dinheiro'

/**
 * Simulador de decisão "à vista vs. financiado" com entrada 100% manual — não lê nada do banco local. Compara o
 * preço à vista (com desconto) contra o custo total de financiar (juros compostos, tabela Price) e contra o
 * rendimento que o dinheiro do preço à vista renderia se, em vez de gasto, ficasse investido em renda fixa pelo
 * mesmo prazo do financiamento.
 */

export interface EntradaSimuladorCfo {
  /** Valor de tabela do bem, sem desconto. */
  valorBem: number
  /** Desconto por pagar à vista, em % (ex: 10 = 10%). */
  percentualDescontoAVista: number
  /** Taxa de juros do financiamento, em % ao mês (ex: 2 = 2% a.m.). */
  taxaJurosMensalFinanciamento: number
  /** Prazo do financiamento em meses. */
  prazoMeses: number
  /** Rendimento esperado da renda fixa, em % ao mês (ex: 1 = 1% a.m.). */
  rendimentoEsperadoMensal: number
}

export type VeredictoCfo = 'a_vista_vence' | 'financiar_e_investir_vence' | 'empate'

export interface ResultadoSimuladorCfo {
  /** Preço à vista já com o desconto aplicado. */
  precoAVista: number
  /** Parcela mensal do financiamento (tabela Price), sobre o valor cheio do bem. */
  parcelaMensal: number
  /** Soma de todas as parcelas — quanto sai do bolso ao financiar, do início ao fim. */
  custoTotalFinanciamento: number
  /** Quanto dos juros o banco embolsa: custo total financiado menos o valor cheio do bem. */
  jurosTotaisBanco: number
  /** Quanto o preço à vista renderia se, em vez de gasto, ficasse investido em renda fixa pelo mesmo prazo. */
  rendimentoPotencialInvestindo: number
  /** Quanto a mais se paga financiando frente ao preço à vista (custo total financiado - preço à vista). */
  diferencaFinanciarVsAVista: number
  /** Rendimento potencial menos a diferença de financiar — positivo favorece financiar e investir, negativo favorece à vista. */
  saldoLiquidoDaDecisao: number
  veredito: VeredictoCfo
  /** Texto pronto explicando o veredito, pra exibir direto na tela. */
  mensagemVeredito: string
}

/** Limite de meses simulados, só pra blindar contra entradas absurdas (ex: prazo de anos digitado em meses). */
const PRAZO_MAXIMO_MESES = 600

function formatBRLLocal(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function calcularSimulacaoCfo(entradaBruta: EntradaSimuladorCfo): ResultadoSimuladorCfo {
  const valorBem = Math.max(0, entradaBruta.valorBem)
  const percentualDesconto = Math.min(100, Math.max(0, entradaBruta.percentualDescontoAVista))
  const i = Math.max(0, entradaBruta.taxaJurosMensalFinanciamento) / 100
  const r = Math.max(0, entradaBruta.rendimentoEsperadoMensal) / 100
  const n = Math.min(PRAZO_MAXIMO_MESES, Math.max(1, Math.round(entradaBruta.prazoMeses)))

  const precoAVista = arredondarCentavos(valorBem * (1 - percentualDesconto / 100))

  // Tabela Price: parcela fixa que amortiza o valor cheio do bem em n meses à taxa i (financiamento não costuma
  // dar o desconto do pagamento à vista).
  const parcelaMensal =
    i === 0 ? arredondarCentavos(valorBem / n) : arredondarCentavos((valorBem * i) / (1 - Math.pow(1 + i, -n)))

  const custoTotalFinanciamento = arredondarCentavos(parcelaMensal * n)
  const jurosTotaisBanco = arredondarCentavos(custoTotalFinanciamento - valorBem)

  // Juros compostos simples sobre o preço à vista, mês a mês, arredondando a cada passo pra não acumular ruído.
  let saldoInvestido = precoAVista
  for (let mes = 0; mes < n; mes++) {
    saldoInvestido = arredondarCentavos(saldoInvestido * (1 + r))
  }
  const rendimentoPotencialInvestindo = arredondarCentavos(saldoInvestido - precoAVista)

  const diferencaFinanciarVsAVista = arredondarCentavos(custoTotalFinanciamento - precoAVista)
  const saldoLiquidoDaDecisao = arredondarCentavos(rendimentoPotencialInvestindo - diferencaFinanciarVsAVista)

  let veredito: VeredictoCfo
  let mensagemVeredito: string
  if (Math.abs(saldoLiquidoDaDecisao) < 0.01) {
    veredito = 'empate'
    mensagemVeredito = 'Nas condições informadas, financiar e investir a diferença dá praticamente no mesmo que pagar à vista.'
  } else if (saldoLiquidoDaDecisao < 0) {
    veredito = 'a_vista_vence'
    mensagemVeredito = `Pagar à vista compensa mais: financiando, o custo total fica ${formatBRLLocal(diferencaFinanciarVsAVista)} acima do preço à vista, e mesmo investindo esse valor em renda fixa pelo mesmo prazo, o rendimento (${formatBRLLocal(rendimentoPotencialInvestindo)}) não cobre a diferença — faltariam ${formatBRLLocal(-saldoLiquidoDaDecisao)}. Vale negociar mais desconto à vista antes de financiar.`
  } else {
    veredito = 'financiar_e_investir_vence'
    mensagemVeredito = `Financiar e investir o valor à vista pode compensar: o rendimento estimado em renda fixa (${formatBRLLocal(rendimentoPotencialInvestindo)}) supera em ${formatBRLLocal(saldoLiquidoDaDecisao)} o custo extra do financiamento frente ao preço à vista.`
  }

  return {
    precoAVista,
    parcelaMensal,
    custoTotalFinanciamento,
    jurosTotaisBanco,
    rendimentoPotencialInvestindo,
    diferencaFinanciarVsAVista,
    saldoLiquidoDaDecisao,
    veredito,
    mensagemVeredito,
  }
}
