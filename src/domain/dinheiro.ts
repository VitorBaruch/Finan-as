/**
 * Divide um valor em partes proporcionais aos pesos informados (ex: percentuais), garantindo que a soma das
 * partes já arredondadas a centavos bata exatamente com o valor original — sem isso, arredondar cada parte
 * separadamente (ex: 50% de R$ 10,01 = R$ 5,005 → R$ 5,01 duas vezes) faz a soma "vazar" um centavo pra mais ou
 * pra menos. Aqui a conta toda é feita em centavos (inteiros), pelo método do maior resto: cada parte começa
 * no piso da sua cota exata e os centavos que sobram vão um a um para as partes de maior resto fracionário
 * (empate: maior peso, depois a ordem original). Valor negativo é dividido pelo módulo e negado no fim, para
 * a divisão ser simétrica (-10,01 em 50/50 = [-5,01, -5,00], espelho da positiva). Peso zero, negativo ou
 * não-finito não recebe nada; sem nenhum peso positivo, todas as partes são 0.
 */
export function dividirProporcional(valorTotal: number, pesos: number[]): number[] {
  const pesosValidos = pesos.map((p) => (Number.isFinite(p) && p > 0 ? p : 0))
  const somaPesos = pesosValidos.reduce((a, b) => a + b, 0)
  if (pesos.length === 0 || somaPesos <= 0 || !Number.isFinite(valorTotal)) return pesos.map(() => 0)

  const sinal = valorTotal < 0 ? -1 : 1
  const totalCentavos = Math.round(Math.abs(valorTotal) * 100)
  const cotas = pesosValidos.map((peso) => (totalCentavos * peso) / somaPesos)
  const partesCentavos = cotas.map((cota) => Math.floor(cota))
  let resto = totalCentavos - partesCentavos.reduce((a, b) => a + b, 0)

  // Maior resto fracionário primeiro; empate desfeito pelo maior peso e pela ordem original.
  const ordem = pesosValidos
    .map((_, i) => i)
    .filter((i) => pesosValidos[i] > 0)
    .sort(
      (a, b) =>
        cotas[b] - partesCentavos[b] - (cotas[a] - partesCentavos[a]) ||
        pesosValidos[b] - pesosValidos[a] ||
        a - b,
    )
  for (let i = 0; resto > 0 && ordem.length > 0; i++, resto--) {
    partesCentavos[ordem[i % ordem.length]] += 1
  }

  return partesCentavos.map((centavos) => (sinal * centavos) / 100)
}

/**
 * Arredonda pra centavo mais próximo (meio centavo pra longe de zero, como em folha de pagamento),
 * passando por inteiro — evita que juros/saldos compostos mês a mês acumulem ruído de ponto flutuante.
 * O épsilon corrige o clássico 1,005 × 100 = 100,49999… em binário, que arredondaria pra baixo.
 * Valor não-finito vira 0 em vez de propagar NaN para a tela.
 */
export function arredondarCentavos(valor: number): number {
  if (!Number.isFinite(valor)) return 0
  const sinal = valor < 0 ? -1 : 1
  return (sinal * Math.round(Math.abs(valor) * 100 + 1e-9)) / 100
}
