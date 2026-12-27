/**
 * Lógica pura dos atalhos de teclado. O Layout traduz o KeyboardEvent
 * para este formato e executa a ação devolvida; aqui só decide.
 */

export type AcaoAtalho =
  | { tipo: 'busca' }
  | { tipo: 'novo-lancamento' }
  | { tipo: 'nova-receita' }
  | { tipo: 'menu' }
  | { tipo: 'tema' }
  | { tipo: 'aparencia' }
  | { tipo: 'ajuda' }
  | { tipo: 'fechar' }
  | { tipo: 'navegar'; rota: string }
  | { tipo: 'aguardar-sequencia' }
  | null

export interface TeclaEvento {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  /** O foco está num input/textarea/select/contentEditable? */
  emCampo: boolean
  /** A tecla anterior foi "g" há pouco (sequência de navegação)? */
  sequenciaG: boolean
}

/** Destinos da sequência G + letra. */
export const SEQUENCIA_G: Record<string, string> = {
  h: '/',
  v: '/vencimentos',
  o: '/orcamento',
  c: '/casal',
  f: '/fechamento',
  i: '/investimentos',
  d: '/dre',
  b: '/balanco',
  l: '/lancamentos',
  t: '/meu-trabalho',
}

/** O elemento focado é um campo de digitação? */
export function ehCampoDeDigitacao(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return (el as HTMLElement).isContentEditable === true
}

export function classificarTecla(e: TeclaEvento): AcaoAtalho {
  const tecla = e.key.toLowerCase()
  const comModificador = Boolean(e.ctrlKey || e.metaKey)

  // Esc e Ctrl/Cmd+K funcionam mesmo digitando.
  if (e.key === 'Escape') return { tipo: 'fechar' }
  if (comModificador && tecla === 'k') return { tipo: 'busca' }
  if (comModificador && tecla === 'b') return { tipo: 'menu' }

  // Digitando num campo, o resto é texto — nunca atalho.
  if (e.emCampo) return null
  // Com Alt/Ctrl/Cmd sobrando, deixa o navegador/sistema em paz.
  if (comModificador || e.altKey) return null

  // Sequência G + letra (o Layout mantém a janela de tempo).
  if (e.sequenciaG) {
    const rota = SEQUENCIA_G[tecla]
    return rota ? { tipo: 'navegar', rota } : null
  }
  if (tecla === 'g') return { tipo: 'aguardar-sequencia' }

  if (tecla === 'n' || tecla === '+') return { tipo: 'novo-lancamento' }
  if (tecla === 'r') return { tipo: 'nova-receita' }
  if (tecla === 'm') return { tipo: 'menu' }
  if (tecla === 't') return e.shiftKey ? { tipo: 'aparencia' } : { tipo: 'tema' }
  if (tecla === '?' || (tecla === '/' && e.shiftKey)) return { tipo: 'ajuda' }
  return null
}

/** Normaliza texto para busca da palette (sem acento, minúsculas). */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

export function filtrarItens<T extends { label: string; grupo?: string }>(itens: T[], consulta: string): T[] {
  const q = normalizarBusca(consulta)
  if (!q) return itens
  const termos = q.split(/\s+/)
  return itens.filter((item) => {
    const alvo = normalizarBusca(`${item.label} ${item.grupo ?? ''}`)
    return termos.every((termo) => alvo.includes(termo))
  })
}
