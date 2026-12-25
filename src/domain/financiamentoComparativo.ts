import { arredondarCentavos } from './dinheiro'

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
}

/**
 * Compara pagar à vista com financiar (tabela Price, juros compostos) e investir o valor financiado enquanto
 * paga as parcelas com o rendimento. Toda a aritmética é feita com arredondamento a centavos a cada passo,
 * pra não acumular ruído de ponto flutuante ao longo de muitos meses.
 */
export function compararFinanciamento(
  valorBem: number,
  entrada: number,
  parcelas: number,
  taxaJurosMensal: number,
  taxaRentabilidadeMensal: number,
): ResultadoComparativoFinanciamento {
  const valorFinanciado = Math.max(0, arredondarCentavos(valorBem - entrada))
  const i = Math.max(0, taxaJurosMensal) / 100
  const r = Math.max(0, taxaRentabilidadeMensal) / 100
  const n = Math.max(1, Math.round(parcelas))

  // Tabela Price (juros compostos): parcela fixa que amortiza o valor financiado em n meses à taxa i.
  const parcela =
    i === 0 ? arredondarCentavos(valorFinanciado / n) : arredondarCentavos((valorFinanciado * i) / (1 - Math.pow(1 + i, -n)))

  const totalAVista = arredondarCentavos(valorBem)
  const totalParcelado = arredondarCentavos(entrada + parcela * n)

  // Simula mês a mês: o valor financiado fica investido rendendo r%, e todo mês saca o valor da parcela.
  let saldoInvestido = valorFinanciado
  for (let mes = 0; mes < n; mes++) {
    saldoInvestido = arredondarCentavos(saldoInvestido * (1 + r) - parcela)
  }

  const diferenca = arredondarCentavos(saldoInvestido - 0)
  const vantagem = Math.abs(diferenca) < 0.01 ? 'empate' : diferenca > 0 ? 'parcelado_investindo' : 'a_vista'

  return {
    parcela,
    totalAVista,
    totalParcelado,
    saldoFinalSeInvestisseDiferenca: diferenca,
    vantagem,
  }
}
