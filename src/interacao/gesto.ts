/**
 * Lógica pura do gesto de arrastar a gaveta (menu) no celular.
 * Separada do DOM para ser testável: o Layout só alimenta números aqui.
 */

/** Largura da faixa da borda esquerda que inicia o gesto de abrir. */
export const BORDA_ABRIR_PX = 24
/** Deslocamento mínimo para o gesto "pegar" e passar a acompanhar o dedo. */
export const LIMIAR_PEGAR_PX = 8
/** Velocidade (px/ms) a partir da qual um "flick" decide sozinho. */
export const VELOCIDADE_FLICK = 0.45

export interface PontoToque {
  x: number
  y: number
  t: number
}

/** O movimento é predominantemente horizontal? (não briga com rolagem vertical) */
export function ehHorizontal(dx: number, dy: number): boolean {
  return Math.abs(dx) > LIMIAR_PEGAR_PX && Math.abs(dx) > Math.abs(dy) * 1.4
}

/**
 * Progresso de abertura (0 = fechada, 1 = aberta) dado o deslocamento do dedo.
 * Abrindo: parte de 0 e soma dx. Fechando: parte de 1 e soma dx (negativo).
 */
export function progressoArrasto(aberto: boolean, dx: number, largura: number): number {
  if (largura <= 0) return aberto ? 1 : 0
  const base = aberto ? 1 : 0
  return Math.min(1, Math.max(0, base + dx / largura))
}

/** Velocidade horizontal em px/ms entre dois pontos (0 se tempo inválido). */
export function velocidadeX(inicio: PontoToque, fim: PontoToque): number {
  const dt = fim.t - inicio.t
  if (dt <= 0) return 0
  return (fim.x - inicio.x) / dt
}

/**
 * Ao soltar o dedo: abre ou fecha?
 * Flick rápido decide pela direção; senão, passa da metade abre, aquém fecha.
 */
export function decidirGesto(progresso: number, velocidade: number): 'abrir' | 'fechar' {
  if (velocidade >= VELOCIDADE_FLICK) return 'abrir'
  if (velocidade <= -VELOCIDADE_FLICK) return 'fechar'
  return progresso >= 0.5 ? 'abrir' : 'fechar'
}

/** O toque começou onde pode iniciar o gesto? Borda esquerda (fechada) ou gaveta/fundo (aberta). */
export function podeIniciarGesto(aberto: boolean, xInicial: number, larguraGaveta: number): boolean {
  if (aberto) return true // qualquer ponto: sobre a gaveta ou sobre o fundo escurecido
  return xInicial <= BORDA_ABRIR_PX && larguraGaveta > 0
}
