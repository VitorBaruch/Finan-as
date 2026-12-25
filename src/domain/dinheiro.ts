/**
 * Divide um valor em partes proporcionais aos pesos informados (ex: percentuais), garantindo que a soma das
 * partes já arredondadas a centavos bata exatamente com o valor original — sem isso, arredondar cada parte
 * separadamente (ex: 50% de R$ 10,01 = R$ 5,005 → R$ 5,01 duas vezes) faz a soma "vazar" um centavo pra mais ou
 * pra menos. Aqui a conta toda é feita em centavos (inteiros), e a sobra do arredondamento é distribuída um
 * centavo de cada vez pras partes de maior peso, até fechar exatamente.
 */
export function dividirProporcional(valorTotal: number, pesos: number[]): number[] {
  const somaPesos = pesos.reduce((a, b) => a + b, 0)
  if (pesos.length === 0 || somaPesos <= 0) return pesos.map(() => 0)

  const totalCentavos = Math.round(valorTotal * 100)
  const partesCentavos = pesos.map((peso) => Math.floor((totalCentavos * peso) / somaPesos))
  let resto = totalCentavos - partesCentavos.reduce((a, b) => a + b, 0)

  // As maiores partes recebem a sobra primeiro (método do maior resto) — em caso de empate, a ordem original.
  const ordemPorPeso = pesos.map((_, i) => i).sort((a, b) => pesos[b] - pesos[a])
  let i = 0
  while (resto !== 0 && ordemPorPeso.length > 0) {
    const idx = ordemPorPeso[i % ordemPorPeso.length]
    partesCentavos[idx] += resto > 0 ? 1 : -1
    resto += resto > 0 ? -1 : 1
    i++
  }

  return partesCentavos.map((centavos) => centavos / 100)
}

/** Arredonda pra centavo mais próximo, passando por inteiro — evita que juros/saldos compostos mês a mês acumulem ruído de ponto flutuante. */
export function arredondarCentavos(valor: number): number {
  return Math.round(valor * 100) / 100
}

