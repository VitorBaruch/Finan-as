import { simularEventoDeVida } from './casalProsperar'
import type { CenariosAvancado } from './avancadoEstado'
import {
  simularAmortizacao,
  type SistemaAmortizacao,
  type TabelaAmortizacao,
} from './financiamentoComparativo'

/**
 * Cenários de evento de vida com números comparáveis lado a lado:
 * trocar de emprego, financiar × alugar, filho e empresa própria.
 * A parte de "queda de renda + custos − benefícios" reaproveita
 * `simularEventoDeVida` do Casal que prospera.
 *
 * Premissas novas são campos OPCIONAIS (extensões locais): o estado
 * antigo continua válido, com os padrões de antes (Price, sem custos
 * extras, sem inflação). A normalização das seções preserva as chaves.
 */

const dinheiro = (v: number) => Math.round(v * 100) / 100
const naoNeg = (v: number | undefined) =>
  Math.max(0, Number.isFinite(v) ? (v as number) : 0)
const pct2 = (v: number) => Math.round(v * 100) / 100

/* ------------------------------------------------------------------ */
/* Emprego                                                             */
/* ------------------------------------------------------------------ */

export type EmpregoEstendido = CenariosAvancado['emprego'] & {
  /** Salário líquido atual (se informado, o pacote usa líquido, não bruto). */
  salarioAtualLiquido?: number
  salarioNovoLiquido?: number
  /** FGTS mensal sobre o salário bruto, % (padrão legal: 8%). */
  fgtsPct?: number
  /** Incluir o FGTS mensal no pacote comparado (padrão: mostrar à parte). */
  incluirFgtsNoPacote?: boolean
  /** Saldo estimado do FGTS hoje, para o cenário de demissão. */
  saldoFgtsAtual?: number
  /** Multa rescisória sobre o saldo, % (demissão sem justa causa: 40%). */
  multaFgtsPct?: number
  /**
   * Cenário: sair por demissão sem justa causa (multa + saque do saldo)
   * abatendo esse valor do custo de transição. Padrão: não (pedido de
   * demissão não tem multa nem saque imediato).
   */
  cenarioDemissaoSemJustaCausa?: boolean
}

export interface CenarioEmprego {
  pacoteAtualMensal: number
  pacoteNovoMensal: number
  ganhoMensal: number
  impactoTransicao: number
  ganhoNoPeriodo: number
  /** Meses até o ganho pagar a transição; null se não ganha. */
  paybackMeses: number | null
  valeFinanceiramente: boolean
  /** True se os dois pacotes usam salário líquido informado. */
  usandoLiquido: boolean
  fgtsMensalAtual: number
  fgtsMensalNovo: number
  /** FGTS que o emprego novo depositaria no período de avaliação. */
  fgtsNovoNoPeriodo: number
  /** Cenário demissão sem justa causa no emprego atual (premissa). */
  demissaoSemJustaCausa: {
    saldoFgts: number
    multaFgts: number
    totalSaqueEstimado: number
    abatidoDaTransicao: boolean
  }
  avisos: string[]
}

export function cenarioTrocarEmprego(c: EmpregoEstendido): CenarioEmprego {
  const usandoLiquido =
    naoNeg(c.salarioAtualLiquido) > 0 && naoNeg(c.salarioNovoLiquido) > 0
  const salarioAtual = usandoLiquido
    ? naoNeg(c.salarioAtualLiquido)
    : naoNeg(c.salarioAtual)
  const salarioNovo = usandoLiquido
    ? naoNeg(c.salarioNovoLiquido)
    : naoNeg(c.salarioNovo)
  const fgtsPct = c.fgtsPct != null ? naoNeg(c.fgtsPct) : 8
  // FGTS incide sobre a remuneração bruta, mesmo comparando líquidos.
  const fgtsMensalAtual = (naoNeg(c.salarioAtual) * fgtsPct) / 100
  const fgtsMensalNovo = (naoNeg(c.salarioNovo) * fgtsPct) / 100
  const fgtsNoPacote = c.incluirFgtsNoPacote === true

  const pacoteAtual =
    salarioAtual + naoNeg(c.beneficiosAtual) + (fgtsNoPacote ? fgtsMensalAtual : 0)
  const pacoteNovo =
    salarioNovo +
    naoNeg(c.beneficiosNovo) -
    naoNeg(c.custoExtraMensal) +
    (fgtsNoPacote ? fgtsMensalNovo : 0)
  const ganhoMensal = pacoteNovo - pacoteAtual

  const saldoFgts = naoNeg(c.saldoFgtsAtual)
  const multaFgts = (saldoFgts * (c.multaFgtsPct != null ? naoNeg(c.multaFgtsPct) : 40)) / 100
  const abatido = c.cenarioDemissaoSemJustaCausa === true
  const creditoDemissao = abatido ? saldoFgts + multaFgts : 0

  const transicao = simularEventoDeVida({
    rendaMensalTotalAtual: pacoteAtual,
    quedaRendaMensal: pacoteAtual,
    duracaoMeses: naoNeg(c.mesesSemRenda),
    custoUnico: naoNeg(c.custoUnicoTroca),
    beneficioUnico: creditoDemissao,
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
    usandoLiquido,
    fgtsMensalAtual: dinheiro(fgtsMensalAtual),
    fgtsMensalNovo: dinheiro(fgtsMensalNovo),
    fgtsNovoNoPeriodo: dinheiro(fgtsMensalNovo * meses),
    demissaoSemJustaCausa: {
      saldoFgts: dinheiro(saldoFgts),
      multaFgts: dinheiro(multaFgts),
      totalSaqueEstimado: dinheiro(saldoFgts + multaFgts),
      abatidoDaTransicao: abatido,
    },
    avisos: [
      usandoLiquido
        ? 'Pacotes com o salário líquido informado (+ benefícios). Confira se os benefícios também são líquidos/comparáveis.'
        : 'Pacotes com salário BRUTO: INSS/IR e descontos diferentes entre os empregos podem mudar o ganho real. Informe os líquidos para comparar o que cai na conta.',
      `FGTS de ${fgtsPct}% sobre o salário bruto mostrado à parte${fgtsNoPacote ? ' e incluído no pacote' : ' (não incluído no pacote: é poupança forçada, não renda do mês)'}.`,
      abatido
        ? 'Cenário de demissão sem justa causa: saldo do FGTS + multa de 40% (premissa) abatidos da transição. Aviso prévio, férias e 13º proporcionais não entraram.'
        : 'Pedindo demissão não há multa de 40% nem saque imediato do FGTS; o cenário de demissão sem justa causa é premissa separada.',
    ],
  }
}

/* ------------------------------------------------------------------ */
/* Imóvel: financiar × alugar                                          */
/* ------------------------------------------------------------------ */

export type ImovelEstendido = CenariosAvancado['imovel'] & {
  sistemaAmortizacao?: SistemaAmortizacao
  /** Taxa mensal direta (% a.m.); se informada, vence a conversão da anual. */
  taxaFinanciamentoMensalPct?: number
  /** Seguro do financiamento (MIP/DFI) + taxa adm., R$/mês iniciais. */
  seguroTaxasMensais?: number
  /** IPTU do proprietário, R$/ano iniciais. */
  iptuAnual?: number
  /** Condomínio R$/mês (premissa: os dois lados pagam, salvo desligar). */
  condominioMensal?: number
  condominioAlugando?: boolean
  iptuAlugando?: boolean
  /** Manutenção do proprietário, % do valor do imóvel ao ano. */
  manutencaoAnualPctValor?: number
  /** Reajuste anual de IPTU/condomínio/manutenção/seguro, % (padrão: reajuste do aluguel). */
  reajusteCustosMoradiaAnualPct?: number
  /** Custo de venda ao fim (corretagem/impostos), % do valor final. */
  custosVendaPct?: number
  /** Taxa de desconto p/ valor presente, % a.a. (padrão: retorno do investimento). */
  taxaDescontoAnualPct?: number
}

export interface AnoFinanciarVsAlugar {
  ano: number
  prestacaoMediaMensal: number
  jurosAno: number
  amortizacaoAno: number
  saldoDevedorFimAno: number
  valorImovelFimAno: number
  patrimonioFinanciandoFimAno: number
  aluguelAno: number
  custosProprietarioAno: number
  /** Custo mensal médio total de cada caminho no ano. */
  custoMensalFinanciando: number
  custoMensalAlugando: number
  investidoAlugandoFimAno: number
}

export interface CenarioImovel {
  sistemaAmortizacao: SistemaAmortizacao
  valorFinanciado: number
  /** Primeira prestação (Price: fixa sem seguro; SAC: a maior). */
  parcelaMensal: number
  ultimaParcelaMensal: number
  totalJuros: number
  totalSeguroTaxas: number
  totalPagoFinanciamento: number
  custosCompra: number
  totalCustosProprietario: number
  /** Patrimônio líquido ao fim financiando (imóvel − saldo − custo de venda). */
  patrimonioFinanciando: number
  /** Patrimônio ao fim alugando (pode ficar negativo: diferença saiu do investido). */
  patrimonioAlugando: number
  diferencaPatrimonio: number
  totalAluguelPago: number
  /** Valores presentes dos patrimônios finais, à taxa de desconto premissa. */
  valorPresenteFinanciando: number
  valorPresenteAlugando: number
  taxaDescontoAnualPct: number
  tabela: TabelaAmortizacao
  resumoAnual: AnoFinanciarVsAlugar[]
  melhor: 'financiar' | 'alugar' | 'empate'
  premissas: string[]
}

export function cenarioFinanciarVsAlugar(c: ImovelEstendido): CenarioImovel {
  const valor = naoNeg(c.valorImovel)
  const entrada = Math.min(naoNeg(c.entrada), valor)
  const financiado = valor - entrada
  const anos = Math.max(1, Math.round(naoNeg(c.anosFinanciamento)))
  const meses = anos * 12
  const sistema: SistemaAmortizacao =
    c.sistemaAmortizacao === 'sac' ? 'sac' : 'price'
  const taxaMensalPct =
    c.taxaFinanciamentoMensalPct != null && c.taxaFinanciamentoMensalPct > 0
      ? naoNeg(c.taxaFinanciamentoMensalPct)
      : (Math.pow(1 + naoNeg(c.taxaFinanciamentoAnualPct) / 100, 1 / 12) - 1) * 100
  const reajusteCustosPct =
    c.reajusteCustosMoradiaAnualPct != null
      ? naoNeg(c.reajusteCustosMoradiaAnualPct)
      : naoNeg(c.reajusteAluguelAnualPct)

  const tabela = simularAmortizacao(financiado, meses, taxaMensalPct, {
    sistema,
    seguroTaxasMensais: naoNeg(c.seguroTaxasMensais),
    reajusteSeguroTaxasAnualPct: reajusteCustosPct,
  })
  const custosCompra = (valor * naoNeg(c.custosCompraPct)) / 100
  const retornoMes =
    Math.pow(1 + naoNeg(c.retornoInvestimentoAnualPct) / 100, 1 / 12) - 1
  const valorizacao = naoNeg(c.valorizacaoImovelAnualPct) / 100
  const condominioAlugando = c.condominioAlugando !== false
  const iptuAlugando = c.iptuAlugando === true

  // Custo de oportunidade SIMÉTRICO: todo mês, quem aluga investe
  // (custo total de financiar − custo total de alugar). Se o aluguel
  // passar da prestação, a diferença SAI do investido (pode negativar:
  // é o que faltaria tirar de outra reserva). Antes a diferença negativa
  // era ignorada, o que inflava o caminho de alugar.
  let investido = entrada + custosCompra
  let totalAluguel = 0
  let totalCustosProprietario = 0
  const resumoAnual: AnoFinanciarVsAlugar[] = []
  for (let ano = 0; ano < anos; ano++) {
    const fatorCustos = Math.pow(1 + reajusteCustosPct / 100, ano)
    const iptuMes = (naoNeg(c.iptuAnual) / 12) * fatorCustos
    const condominioMes = naoNeg(c.condominioMensal) * fatorCustos
    const manutencaoMes =
      ((valor * Math.pow(1 + valorizacao, ano) * naoNeg(c.manutencaoAnualPctValor)) /
        100 /
        12) *
      1 // manutenção já acompanha o valor do imóvel; sem reajuste extra
    const custosProprietarioMes = iptuMes + condominioMes + manutencaoMes
    const aluguelMes =
      naoNeg(c.aluguelMensal) *
      Math.pow(1 + naoNeg(c.reajusteAluguelAnualPct) / 100, ano)
    const custosAlugandoMes =
      (condominioAlugando ? condominioMes : 0) + (iptuAlugando ? iptuMes : 0)

    let prestacoesAno = 0
    for (let m = 0; m < 12; m++) {
      const linha = tabela.linhas[ano * 12 + m]
      const custoFinanciarMes = linha.prestacao + custosProprietarioMes
      const custoAlugarMes = aluguelMes + custosAlugandoMes
      prestacoesAno += linha.prestacao
      investido = investido * (1 + retornoMes) + (custoFinanciarMes - custoAlugarMes)
    }
    totalAluguel += aluguelMes * 12
    totalCustosProprietario += custosProprietarioMes * 12
    const valorImovelFimAno = valor * Math.pow(1 + valorizacao, ano + 1)
    const saldoFimAno = tabela.resumoAnual[ano].saldoDevedorFimAno
    resumoAnual.push({
      ano: ano + 1,
      prestacaoMediaMensal: dinheiro(prestacoesAno / 12),
      jurosAno: tabela.resumoAnual[ano].jurosAno,
      amortizacaoAno: tabela.resumoAnual[ano].amortizacaoAno,
      saldoDevedorFimAno: saldoFimAno,
      valorImovelFimAno: dinheiro(valorImovelFimAno),
      patrimonioFinanciandoFimAno: dinheiro(valorImovelFimAno - saldoFimAno),
      aluguelAno: dinheiro(aluguelMes * 12),
      custosProprietarioAno: dinheiro(custosProprietarioMes * 12),
      custoMensalFinanciando: dinheiro(prestacoesAno / 12 + custosProprietarioMes),
      custoMensalAlugando: dinheiro(aluguelMes + custosAlugandoMes),
      investidoAlugandoFimAno: dinheiro(investido),
    })
  }

  const imovelFim = valor * Math.pow(1 + valorizacao, anos)
  const custosVenda = (imovelFim * naoNeg(c.custosVendaPct)) / 100
  const patrimonioFinanciando = imovelFim - custosVenda // saldo zero no fim
  const diferenca = patrimonioFinanciando - investido
  const taxaDescontoPct =
    c.taxaDescontoAnualPct != null
      ? naoNeg(c.taxaDescontoAnualPct)
      : naoNeg(c.retornoInvestimentoAnualPct)
  const fatorDesconto = Math.pow(1 + taxaDescontoPct / 100, anos)

  return {
    sistemaAmortizacao: sistema,
    valorFinanciado: dinheiro(financiado),
    parcelaMensal: tabela.linhas[0]?.prestacao ?? 0,
    ultimaParcelaMensal: tabela.linhas[tabela.linhas.length - 1]?.prestacao ?? 0,
    totalJuros: tabela.totalJuros,
    totalSeguroTaxas: tabela.totalSeguroTaxas,
    totalPagoFinanciamento: dinheiro(
      entrada + custosCompra + tabela.totalPrestacoes + totalCustosProprietario,
    ),
    custosCompra: dinheiro(custosCompra),
    totalCustosProprietario: dinheiro(totalCustosProprietario),
    patrimonioFinanciando: dinheiro(patrimonioFinanciando),
    patrimonioAlugando: dinheiro(investido),
    diferencaPatrimonio: dinheiro(diferenca),
    totalAluguelPago: dinheiro(totalAluguel),
    valorPresenteFinanciando: dinheiro(patrimonioFinanciando / fatorDesconto),
    valorPresenteAlugando: dinheiro(investido / fatorDesconto),
    taxaDescontoAnualPct: taxaDescontoPct,
    tabela,
    resumoAnual,
    melhor: Math.abs(diferenca) < 1 ? 'empate' : diferenca > 0 ? 'financiar' : 'alugar',
    premissas: [
      sistema === 'sac'
        ? 'SAC: amortização fixa, prestação cai mês a mês (tabela completa mês a mês, resumida ano a ano).'
        : 'Price: prestação (amortização + juros) fixa, sem amortização extra (tabela completa mês a mês, resumida ano a ano).',
      c.taxaFinanciamentoMensalPct != null && c.taxaFinanciamentoMensalPct > 0
        ? `Taxa mensal informada de ${pct2(taxaMensalPct)}% ao mês.`
        : `Taxa anual convertida para mensal pela equivalência (1+anual)^(1/12)−1 = ${pct2(taxaMensalPct)}% ao mês — confira se o banco cota taxa nominal (anual÷12) ou efetiva.`,
      `Seguro/taxas do financiamento: ${dinheiro(naoNeg(c.seguroTaxasMensais))}/mês iniciais, reajuste de ${reajusteCustosPct}% ao ano (premissa).`,
      `Custos do proprietário (IPTU, condomínio, manutenção) entram no custo de financiar; condomínio ${condominioAlugando ? 'também' : 'não'} entra no alugar e IPTU ${iptuAlugando ? 'também' : 'não'} (premissas editáveis).`,
      'Custo de oportunidade simétrico: alugando, entrada + custos de compra ficam investidos e todo mês entra (custo de financiar − custo de alugar); quando o aluguel passa da prestação, a diferença sai do investido.',
      `Valor presente desconta os patrimônios finais a ${taxaDescontoPct}% ao ano (premissa); imposto sobre o investimento e sobre ganho de capital na venda não entraram${naoNeg(c.custosVendaPct) > 0 ? `, além do custo de venda de ${naoNeg(c.custosVendaPct)}%` : ''}.`,
    ],
  }
}

/* ------------------------------------------------------------------ */
/* Filho                                                               */
/* ------------------------------------------------------------------ */

export type FilhoEstendido = CenariosAvancado['filho'] & {
  /** Inflação premissa (% a.a.) reajustando o custo mensal ano a ano. */
  inflacaoAnualPct?: number
  /** Desconto p/ valor presente (% a.a.); padrão: a própria inflação. */
  taxaDescontoAnualPct?: number
}

export interface CenarioFilho {
  /** Soma nominal no período (custo mensal reajustado pela inflação). */
  custoTotalPeriodo: number
  /** O mesmo custo em moeda de hoje (valor presente). */
  custoTotalValorPresente: number
  custoMensalPrimeiroAno: number
  custoMensalUltimoAno: number
  impactoQuedaRenda: number
  beneficiosTotais: number
  reservaNecessaria: number
  faltamReserva: number
  premissas: string[]
}

export function cenarioFilho(c: FilhoEstendido): CenarioFilho {
  const evento = simularEventoDeVida({
    quedaRendaMensal: naoNeg(c.quedaRendaMensal),
    duracaoMeses: naoNeg(c.mesesQuedaRenda),
    custoUnico: naoNeg(c.custoUnico),
    beneficiosMensais: naoNeg(c.beneficioMensal),
    reservaAtual: naoNeg(c.reservaAtual),
  })
  const inflacao = naoNeg(c.inflacaoAnualPct) / 100
  const desconto =
    (c.taxaDescontoAnualPct != null
      ? naoNeg(c.taxaDescontoAnualPct)
      : naoNeg(c.inflacaoAnualPct)) / 100
  const anos = naoNeg(c.anosCusto)
  const anosInteiros = Math.floor(anos)
  let custoMensalNominal = 0
  let custoMensalVP = 0
  for (let ano = 0; ano < anosInteiros; ano++) {
    const custoAno = naoNeg(c.custoMensal) * 12 * Math.pow(1 + inflacao, ano)
    custoMensalNominal += custoAno
    custoMensalVP += custoAno / Math.pow(1 + desconto, ano)
  }
  const fracao = anos - anosInteiros
  if (fracao > 0) {
    const custoAno =
      naoNeg(c.custoMensal) * 12 * fracao * Math.pow(1 + inflacao, anosInteiros)
    custoMensalNominal += custoAno
    custoMensalVP += custoAno / Math.pow(1 + desconto, anosInteiros)
  }
  return {
    custoTotalPeriodo: dinheiro(naoNeg(c.custoUnico) + custoMensalNominal),
    custoTotalValorPresente: dinheiro(naoNeg(c.custoUnico) + custoMensalVP),
    custoMensalPrimeiroAno: dinheiro(naoNeg(c.custoMensal)),
    custoMensalUltimoAno: dinheiro(
      naoNeg(c.custoMensal) * Math.pow(1 + inflacao, Math.max(0, anosInteiros - 1)),
    ),
    impactoQuedaRenda: evento.impactoQuedaRenda,
    beneficiosTotais: evento.beneficiosTotais,
    reservaNecessaria: evento.reservaNecessaria,
    faltamReserva: evento.faltamReserva,
    premissas: [
      inflacao > 0
        ? `Custo mensal reajustado pela inflação premissa de ${naoNeg(c.inflacaoAnualPct)}% ao ano; o total nominal soma os valores de cada ano e o valor presente traduz para moeda de hoje (desconto de ${pct2(desconto * 100)}% ao ano).`
        : 'Sem inflação premissa: custo mensal constante no período (informe a inflação para ver o custo nominal ano a ano).',
      'A reserva da fase inicial (queda de renda − benefício + custo único) está em valores de hoje, sem reajuste.',
    ],
  }
}

/* ------------------------------------------------------------------ */
/* Empresa                                                             */
/* ------------------------------------------------------------------ */

export type EmpresaEstendida = CenariosAvancado['empresa'] & {
  /** Impostos sobre a receita, % (Simples/presumido etc. — premissa sua). */
  impostosPctReceita?: number
  /** Pró-labore mensal do dono (custo da empresa, renda do dono). */
  proLaboreMensal?: number
  /** Encargos sobre o pró-labore, % (INSS patronal etc. — premissa). */
  encargosProLaborePct?: number
}

export interface CenarioEmpresa {
  impostosMensais: number
  proLaboreMensal: number
  encargosProLaboreMensais: number
  /** Resultado da empresa depois de custos, impostos e pró-labore. */
  resultadoMensalEsperado: number
  /** Pró-labore + resultado: o que sobra para o dono no mês esperado. */
  rendaTotalDonoMensal: number
  margemResultadoPct: number | null
  /** Renda do dono menos a renda atual a substituir. */
  ganhoSobreRendaAtual: number
  /** Meses de resultado da empresa para pagar o investimento. */
  paybackMeses: number | null
  reservaNecessaria: number
  faltamReserva: number
  premissas: string[]
}

export function cenarioEmpresa(c: EmpresaEstendida): CenarioEmpresa {
  const receita = naoNeg(c.receitaMensalEsperada)
  const impostos = (receita * naoNeg(c.impostosPctReceita)) / 100
  const proLabore = naoNeg(c.proLaboreMensal)
  const encargos = (proLabore * naoNeg(c.encargosProLaborePct)) / 100
  const resultado =
    receita - naoNeg(c.custosMensais) - impostos - proLabore - encargos
  const rendaDono = proLabore + resultado
  const evento = simularEventoDeVida({
    rendaMensalTotalAtual: naoNeg(c.rendaAtualASubstituir),
    quedaRendaMensal: naoNeg(c.rendaAtualASubstituir),
    duracaoMeses: naoNeg(c.mesesParaEmplacar),
    custoUnico: naoNeg(c.investimentoInicial),
    // Na rampa, o que entra para o dono é pró-labore + resultado (se positivo).
    beneficiosMensais: Math.max(0, rendaDono),
    reservaAtual: naoNeg(c.reservaAtual),
  })
  return {
    impostosMensais: dinheiro(impostos),
    proLaboreMensal: dinheiro(proLabore),
    encargosProLaboreMensais: dinheiro(encargos),
    resultadoMensalEsperado: dinheiro(resultado),
    rendaTotalDonoMensal: dinheiro(rendaDono),
    margemResultadoPct: receita > 0 ? pct2((resultado / receita) * 100) : null,
    ganhoSobreRendaAtual: dinheiro(rendaDono - naoNeg(c.rendaAtualASubstituir)),
    paybackMeses:
      resultado > 0 ? Math.ceil(naoNeg(c.investimentoInicial) / resultado) : null,
    reservaNecessaria: evento.reservaNecessaria,
    faltamReserva: evento.faltamReserva,
    premissas: [
      naoNeg(c.impostosPctReceita) > 0
        ? `Impostos estimados em ${naoNeg(c.impostosPctReceita)}% da receita (premissa — o regime real muda tudo: Simples, presumido, atividade).`
        : 'Impostos zerados nas premissas: informe o % sobre a receita do seu regime para a conta não ficar otimista.',
      proLabore > 0
        ? `Pró-labore de ${dinheiro(proLabore)}/mês é custo da empresa e renda do dono (encargos de ${naoNeg(c.encargosProLaborePct)}% à parte); IR/INSS pessoal sobre ele não entraram.`
        : 'Sem pró-labore nas premissas: todo o resultado aparece como sobra do dono, o que mistura salário com lucro.',
      'Payback pelo resultado da empresa (depois do pró-labore); reserva da rampa supõe a renda do dono já no nível esperado — se a receita demora, a reserva real é maior.',
    ],
  }
}
