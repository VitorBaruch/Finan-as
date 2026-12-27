import { arredondarCentavos } from './dinheiro'

export type SistemaAmortizacao = 'price' | 'sac'

export interface LinhaAmortizacao {
  mes: number
  saldoInicial: number
  juros: number
  amortizacao: number
  /** Seguro + taxas administrativas do mês (premissa, fora da amortização). */
  seguroTaxas: number
  /** Prestação total do mês: amortização + juros + seguro/taxas. */
  prestacao: number
  saldoFinal: number
}

export interface ResumoAnoAmortizacao {
  ano: number
  prestacaoMediaMensal: number
  prestacaoUltimoMes: number
  jurosAno: number
  amortizacaoAno: number
  seguroTaxasAno: number
  saldoDevedorFimAno: number
}

export interface TabelaAmortizacao {
  sistema: SistemaAmortizacao
  valorFinanciado: number
  meses: number
  taxaMensalPct: number
  /** Price: prestação (sem seguro/taxas). SAC: primeira prestação. */
  primeiraPrestacaoSemSeguro: number
  ultimaPrestacaoSemSeguro: number
  totalJuros: number
  totalAmortizacao: number
  totalSeguroTaxas: number
  totalPrestacoes: number
  linhas: LinhaAmortizacao[]
  resumoAnual: ResumoAnoAmortizacao[]
}

export interface OpcoesAmortizacao {
  sistema?: SistemaAmortizacao
  /** Seguro (MIP/DFI) + taxa de administração, R$/mês no início. */
  seguroTaxasMensais?: number
  /** Reajuste anual do seguro/taxas, % ao ano (premissa). */
  reajusteSeguroTaxasAnualPct?: number
}

const naoNeg = (v: number | undefined) =>
  Math.max(0, Number.isFinite(v) ? (v as number) : 0)

/**
 * Tabela mês a mês Price ou SAC, com arredondamento a centavos a cada
 * mês (como o banco cobra) e a última prestação ajustada para zerar o
 * saldo. Seguro/taxas entram na prestação, mas não amortizam.
 *
 * Price: prestação (amortização+juros) fixa.
 * SAC: amortização fixa; prestação cai mês a mês.
 */
export function simularAmortizacao(
  valorFinanciadoBruto: number,
  mesesBruto: number,
  taxaMensalPctBruta: number,
  opcoes: OpcoesAmortizacao = {},
): TabelaAmortizacao {
  const sistema = opcoes.sistema ?? 'price'
  const valorFinanciado = arredondarCentavos(naoNeg(valorFinanciadoBruto))
  const meses = Math.max(1, Math.round(naoNeg(mesesBruto) || 1))
  const taxaMensalPct = naoNeg(taxaMensalPctBruta)
  const i = taxaMensalPct / 100
  const seguroBase = naoNeg(opcoes.seguroTaxasMensais)
  const reajusteSeguro = naoNeg(opcoes.reajusteSeguroTaxasAnualPct) / 100

  const prestacaoPrice =
    valorFinanciado <= 0
      ? 0
      : i === 0
        ? valorFinanciado / meses
        : (valorFinanciado * i) / (1 - Math.pow(1 + i, -meses))
  const amortizacaoSac = valorFinanciado / meses

  const linhas: LinhaAmortizacao[] = []
  let saldo = valorFinanciado
  for (let mes = 1; mes <= meses; mes++) {
    const saldoInicial = saldo
    const juros = arredondarCentavos(saldoInicial * i)
    let amortizacao = sistema === 'sac' ? amortizacaoSac : prestacaoPrice - juros
    if (mes === meses || amortizacao >= saldoInicial) amortizacao = saldoInicial
    amortizacao = arredondarCentavos(Math.max(0, amortizacao))
    const anoIndice = Math.floor((mes - 1) / 12)
    const seguroTaxas = arredondarCentavos(
      seguroBase * Math.pow(1 + reajusteSeguro, anoIndice),
    )
    saldo = arredondarCentavos(saldoInicial - amortizacao)
    linhas.push({
      mes,
      saldoInicial: arredondarCentavos(saldoInicial),
      juros,
      amortizacao,
      seguroTaxas,
      prestacao: arredondarCentavos(amortizacao + juros + seguroTaxas),
      saldoFinal: saldo,
    })
  }

  const resumoAnual: ResumoAnoAmortizacao[] = []
  for (let inicio = 0; inicio < linhas.length; inicio += 12) {
    const bloco = linhas.slice(inicio, inicio + 12)
    resumoAnual.push({
      ano: inicio / 12 + 1,
      prestacaoMediaMensal: arredondarCentavos(
        bloco.reduce((s, l) => s + l.prestacao, 0) / bloco.length,
      ),
      prestacaoUltimoMes: bloco[bloco.length - 1].prestacao,
      jurosAno: arredondarCentavos(bloco.reduce((s, l) => s + l.juros, 0)),
      amortizacaoAno: arredondarCentavos(bloco.reduce((s, l) => s + l.amortizacao, 0)),
      seguroTaxasAno: arredondarCentavos(bloco.reduce((s, l) => s + l.seguroTaxas, 0)),
      saldoDevedorFimAno: bloco[bloco.length - 1].saldoFinal,
    })
  }

  const semSeguro = (l: LinhaAmortizacao | undefined) =>
    l ? arredondarCentavos(l.prestacao - l.seguroTaxas) : 0
  return {
    sistema,
    valorFinanciado,
    meses,
    taxaMensalPct,
    primeiraPrestacaoSemSeguro: semSeguro(linhas[0]),
    ultimaPrestacaoSemSeguro: semSeguro(linhas[linhas.length - 1]),
    totalJuros: arredondarCentavos(linhas.reduce((s, l) => s + l.juros, 0)),
    totalAmortizacao: arredondarCentavos(linhas.reduce((s, l) => s + l.amortizacao, 0)),
    totalSeguroTaxas: arredondarCentavos(linhas.reduce((s, l) => s + l.seguroTaxas, 0)),
    totalPrestacoes: arredondarCentavos(linhas.reduce((s, l) => s + l.prestacao, 0)),
    linhas,
    resumoAnual,
  }
}

export interface ResultadoComparativoFinanciamento {
  parcela: number
  totalAVista: number
  totalParcelado: number
  /**
   * Se em vez de pagar à vista você financiasse e investisse o valor financiado (rendendo a taxa de
   * rentabilidade informada), sacando uma parcela por mês pra pagar o financiamento — o que sobraria
   * investido ao final. Positivo = financiar e investir a diferença rendeu mais do que os juros do
   * financiamento custaram (parcelado ganha). Negativo = os juros do financiamento consumiram mais do que a
   * rentabilidade trouxe (à vista ganha).
   */
  saldoFinalSeInvestisseDiferenca: number
  vantagem: 'a_vista' | 'parcelado_investindo' | 'empate'
  /** Tabela completa usada (Price por padrão; SAC via opções). */
  tabela: TabelaAmortizacao
}

/**
 * Compara pagar à vista com financiar (Price por padrão, ou SAC) e
 * investir o valor financiado enquanto paga as prestações (incluindo
 * seguro/taxas, se informados) com o rendimento. Aritmética com
 * arredondamento a centavos a cada passo.
 */
export function compararFinanciamento(
  valorBem: number,
  entrada: number,
  parcelas: number,
  taxaJurosMensal: number,
  taxaRentabilidadeMensal: number,
  opcoes: OpcoesAmortizacao = {},
): ResultadoComparativoFinanciamento {
  const valorFinanciado = Math.max(0, arredondarCentavos(valorBem - entrada))
  const r = Math.max(0, taxaRentabilidadeMensal) / 100
  const n = Math.max(1, Math.round(parcelas))
  const tabela = simularAmortizacao(valorFinanciado, n, taxaJurosMensal, opcoes)

  const parcela = tabela.linhas[0]?.prestacao ?? 0
  const totalAVista = arredondarCentavos(valorBem)
  const totalParcelado = arredondarCentavos(entrada + tabela.totalPrestacoes)

  let saldoInvestido = valorFinanciado
  for (const linha of tabela.linhas) {
    saldoInvestido = arredondarCentavos(saldoInvestido * (1 + r) - linha.prestacao)
  }

  const diferenca = arredondarCentavos(saldoInvestido)
  const vantagem =
    Math.abs(diferenca) < 0.01
      ? 'empate'
      : diferenca > 0
        ? 'parcelado_investindo'
        : 'a_vista'

  return {
    parcela,
    totalAVista,
    totalParcelado,
    saldoFinalSeInvestisseDiferenca: diferenca,
    vantagem,
    tabela,
  }
}
