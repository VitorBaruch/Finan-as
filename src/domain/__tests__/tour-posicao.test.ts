import { describe, expect, it } from 'vitest'
import { deslocamentoRolagemTour, posicionarCartaoTour } from '../tourPosicao'

const janelaPc = { largura: 1366, altura: 768 }
const cartaoPc = { largura: 352, altura: 300 }

function sobrepoe(
  posicao: { left: number; top: number },
  cartao: { largura: number; altura: number },
  destaque: { left: number; top: number; width: number; height: number },
) {
  return (
    posicao.left < destaque.left + destaque.width &&
    posicao.left + cartao.largura > destaque.left &&
    posicao.top < destaque.top + destaque.height &&
    posicao.top + cartao.altura > destaque.top
  )
}

describe('posicionarCartaoTour no PC', () => {
  it('botão + fixo embaixo à direita: cartão vai para cima, sem tapar', () => {
    // Print do Vitor: passo 2, FAB de 56px no canto inferior direito.
    const fab = { left: 1366 - 20 - 56, top: 768 - 20 - 56, width: 56, height: 56 }
    const posicao = posicionarCartaoTour({
      destaque: fab,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(posicao.lado).toBe('acima')
    expect(sobrepoe(posicao, cartaoPc, fab)).toBe(false)
    expect(posicao.top + cartaoPc.altura).toBeLessThan(fab.top)
    expect(posicao.setaDeslocamento).not.toBeNull()
  })

  it('título no topo da tela: cartão vai para baixo do destaque', () => {
    const titulo = { left: 320, top: 32, width: 700, height: 64 }
    const posicao = posicionarCartaoTour({
      destaque: titulo,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(posicao.lado).toBe('abaixo')
    expect(sobrepoe(posicao, cartaoPc, titulo)).toBe(false)
  })

  it('destaque grande no meio: escolhe o lado livre sem sobrepor', () => {
    const hero = { left: 320, top: 120, width: 900, height: 260 }
    const posicao = posicionarCartaoTour({
      destaque: hero,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(sobrepoe(posicao, cartaoPc, hero)).toBe(false)
    expect(posicao.left).toBeGreaterThanOrEqual(16)
    expect(posicao.top + cartaoPc.altura).toBeLessThanOrEqual(janelaPc.altura - 16)
  })

  it('destaque encostado na esquerda: cartão não sai da janela', () => {
    const menu = { left: 0, top: 300, width: 240, height: 200 }
    const posicao = posicionarCartaoTour({
      destaque: menu,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(posicao.left).toBeGreaterThanOrEqual(16)
    expect(sobrepoe(posicao, cartaoPc, menu)).toBe(false)
  })

  it('sem destaque: cartão no centro, sem seta', () => {
    const posicao = posicionarCartaoTour({
      destaque: null,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(posicao.lado).toBe('centro')
    expect(posicao.setaDeslocamento).toBeNull()
    expect(posicao.left).toBeCloseTo((janelaPc.largura - cartaoPc.largura) / 2)
  })

  it('seta fica dentro da borda do cartão', () => {
    const fab = { left: 1290, top: 692, width: 56, height: 56 }
    const posicao = posicionarCartaoTour({
      destaque: fab,
      janela: janelaPc,
      cartao: cartaoPc,
      celular: false,
    })
    expect(posicao.setaDeslocamento).toBeGreaterThanOrEqual(28)
    expect(posicao.setaDeslocamento).toBeLessThanOrEqual(cartaoPc.largura - 28)
  })
})

describe('posicionarCartaoTour no celular', () => {
  it('cartão embaixo, largura quase toda, sem seta', () => {
    const janela = { largura: 390, altura: 844 }
    const cartao = { largura: 358, altura: 320 }
    const posicao = posicionarCartaoTour({
      destaque: { left: 167, top: 760, width: 56, height: 56 },
      janela,
      cartao,
      celular: true,
    })
    expect(posicao.lado).toBe('embaixo')
    expect(posicao.left).toBe(16)
    expect(posicao.top + cartao.altura).toBe(janela.altura - 16)
    expect(posicao.setaDeslocamento).toBeNull()
  })
})

describe('deslocamentoRolagemTour', () => {
  it('celular: destaque atrás do cartão rola para cima dele', () => {
    const janela = { largura: 390, altura: 844 }
    const destaque = { left: 16, top: 620, width: 358, height: 120 }
    const delta = deslocamentoRolagemTour({
      destaque,
      janela,
      alturaCartao: 320,
      celular: true,
    })
    expect(delta).toBeGreaterThan(0)
    // Depois de rolar, o destaque termina acima do cartão.
    expect(destaque.top - delta + destaque.height).toBeLessThan(janela.altura - 320)
  })

  it('destaque já bem posicionado não rola', () => {
    const delta = deslocamentoRolagemTour({
      destaque: { left: 320, top: 240, width: 700, height: 160 },
      janela: janelaPc,
      alturaCartao: 300,
      celular: false,
    })
    expect(delta).toBe(0)
  })

  it('destaque abaixo da tela rola para entrar', () => {
    const delta = deslocamentoRolagemTour({
      destaque: { left: 320, top: 1100, width: 700, height: 160 },
      janela: janelaPc,
      alturaCartao: 300,
      celular: false,
    })
    expect(delta).toBeGreaterThan(300)
  })

  it('destaque maior que a área útil alinha o topo', () => {
    const janela = { largura: 390, altura: 844 }
    const delta = deslocamentoRolagemTour({
      destaque: { left: 16, top: 300, width: 358, height: 600 },
      janela,
      alturaCartao: 320,
      celular: true,
    })
    expect(300 - delta).toBe(16)
  })
})
