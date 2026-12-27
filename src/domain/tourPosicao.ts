/**
 * Posicionamento do cartão do passeio guiado.
 *
 * O cartão nunca pode tapar o elemento destacado: no desktop ele
 * procura o espaço livre ao redor do destaque (abaixo, acima, ao
 * lado), e no celular fica embaixo, com o destaque rolado para
 * acima dele. Lógica pura, testável sem navegador.
 */

export interface Retangulo {
  left: number
  top: number
  width: number
  height: number
}

export interface Tamanho {
  largura: number
  altura: number
}

export type LadoCartao = 'abaixo' | 'acima' | 'esquerda' | 'direita' | 'embaixo' | 'centro'

export interface PosicaoCartao {
  left: number
  top: number
  lado: LadoCartao
  /** Deslocamento da seta ao longo da borda do cartão, em px desde o início da borda. */
  setaDeslocamento: number | null
}

export interface EntradaPosicao {
  destaque: Retangulo | null
  janela: Tamanho
  cartao: Tamanho
  /** true = celular: cartão embaixo, largura quase toda. */
  celular: boolean
  margem?: number
  /** Respiro entre o destaque e o cartão. */
  distancia?: number
}

const limitar = (valor: number, minimo: number, maximo: number) =>
  Math.min(Math.max(valor, minimo), Math.max(minimo, maximo))

function areaSobreposicao(a: Retangulo, b: Retangulo): number {
  const largura = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const altura = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  return largura > 0 && altura > 0 ? largura * altura : 0
}

/**
 * Onde rolar a página para o destaque caber junto com o cartão:
 * devolve o deslocamento vertical a somar na rolagem atual
 * (0 = já está bom). Elemento fixo na tela não entra aqui, quem
 * chama decide não rolar.
 */
export function deslocamentoRolagemTour(entrada: {
  destaque: Retangulo
  janela: Tamanho
  alturaCartao: number
  celular: boolean
  margem?: number
}): number {
  const { destaque, janela, alturaCartao, celular } = entrada
  const margem = entrada.margem ?? 16
  // Área útil para o destaque: no celular o cartão ocupa a parte de
  // baixo; no desktop ele fica ao lado/acima/abaixo, então basta o
  // destaque não encostar nas bordas.
  const fundoUtil = celular ? janela.altura - alturaCartao - margem * 2 : janela.altura - margem
  const alturaUtil = Math.max(80, fundoUtil - margem)
  let topoDesejado: number
  if (destaque.height >= alturaUtil) {
    // Destaque maior que a área útil: alinha o topo e mostra o começo.
    topoDesejado = margem
  } else if (celular) {
    // Centraliza na área acima do cartão.
    topoDesejado = margem + (alturaUtil - destaque.height) / 2
  } else {
    // Um pouco acima do centro: sobra espaço embaixo para o cartão.
    topoDesejado = Math.max(margem, janela.altura * 0.42 - destaque.height / 2)
    if (topoDesejado + destaque.height > janela.altura - margem) {
      topoDesejado = janela.altura - margem - destaque.height
    }
  }
  const delta = destaque.top - topoDesejado
  // Deslocamento pequeno não vale o solavanco.
  return Math.abs(delta) < 24 ? 0 : delta
}

export function posicionarCartaoTour(entrada: EntradaPosicao): PosicaoCartao {
  const { destaque, janela, cartao, celular } = entrada
  const margem = entrada.margem ?? 16
  const distancia = entrada.distancia ?? 18
  const largura = Math.min(cartao.largura, janela.largura - margem * 2)
  const altura = Math.min(cartao.altura, janela.altura - margem * 2)

  if (celular) {
    return {
      left: margem,
      top: janela.altura - altura - margem,
      lado: 'embaixo',
      setaDeslocamento: null,
    }
  }

  if (!destaque) {
    return {
      left: (janela.largura - largura) / 2,
      top: (janela.altura - altura) / 2,
      lado: 'centro',
      setaDeslocamento: null,
    }
  }

  const centroX = destaque.left + destaque.width / 2
  const centroY = destaque.top + destaque.height / 2
  const esquerdaAlinhada = limitar(
    centroX - largura / 2,
    margem,
    janela.largura - largura - margem,
  )
  const topoAlinhado = limitar(
    centroY - altura / 2,
    margem,
    janela.altura - altura - margem,
  )

  const candidatos: { lado: LadoCartao; left: number; top: number }[] = [
    { lado: 'abaixo', left: esquerdaAlinhada, top: destaque.top + destaque.height + distancia },
    { lado: 'acima', left: esquerdaAlinhada, top: destaque.top - altura - distancia },
    { lado: 'direita', left: destaque.left + destaque.width + distancia, top: topoAlinhado },
    { lado: 'esquerda', left: destaque.left - largura - distancia, top: topoAlinhado },
  ]

  // Pontuação: caber inteiro na janela vale mais; depois, não tapar
  // o destaque (com o respiro da moldura); por fim a ordem de
  // preferência abaixo > acima > lados.
  const destaqueComRespiro: Retangulo = {
    left: destaque.left - 8,
    top: destaque.top - 8,
    width: destaque.width + 16,
    height: destaque.height + 16,
  }
  let melhor: { lado: LadoCartao; left: number; top: number; pontos: number } | null = null
  candidatos.forEach((candidato, ordem) => {
    const cabe =
      candidato.left >= margem &&
      candidato.top >= margem &&
      candidato.left + largura <= janela.largura - margem &&
      candidato.top + altura <= janela.altura - margem
    const sobreposicao = areaSobreposicao(
      { left: candidato.left, top: candidato.top, width: largura, height: altura },
      destaqueComRespiro,
    )
    const pontos = (cabe ? 0 : 1_000_000) + sobreposicao + ordem
    if (!melhor || pontos < melhor.pontos) {
      melhor = { ...candidato, pontos }
    }
  })

  // candidatos nunca é vazio, então sempre há um escolhido.
  const escolhido = melhor!
  const left = limitar(escolhido.left, margem, janela.largura - largura - margem)
  const top = limitar(escolhido.top, margem, janela.altura - altura - margem)

  // Seta na borda voltada para o destaque, apontando para o centro dele.
  const horizontal = escolhido.lado === 'abaixo' || escolhido.lado === 'acima'
  const setaDeslocamento = horizontal
    ? limitar(centroX - left, 28, largura - 28)
    : limitar(centroY - top, 28, altura - 28)

  return { left, top, lado: escolhido.lado, setaDeslocamento }
}
