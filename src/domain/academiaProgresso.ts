/**
 * Progresso e XP da Academia CFO nos dois modos:
 * - `zero`: ensinamento completo do zero (TRILHA_ZERO);
 * - `casa`: aulas personalizadas com os dados reais da família.
 *
 * Regras:
 * - Só registro com status de concluída conta (aceita 'concluida',
 *   'concluido', 'completa', 'done' e variações com acento/caixa).
 * - Aula repetida não infla o progresso: conta uma vez por modo+slug, e o XP
 *   dela é o maior já registrado (refazer a aula não vira farm de XP).
 * - Percentuais são 0–100 com uma casa decimal, teto em 100.
 * - Certificado só com a trilha zero completa — modo casa não certifica.
 */

export interface RegistroProgressoAcademia {
  modo: string
  aulaSlug: string
  status: string
  xp: number
}

export interface ProgressoAcademia {
  xpTotal: number
  concluidasZero: number
  concluidasCasa: number
  percentualZero: number
  percentualCasa: number
  certificadoZero: boolean
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function modoDoRegistro(modo: string): 'zero' | 'casa' | null {
  const m = normalizar(modo)
  if (m.includes('zero') || m.includes('ensinamento')) return 'zero'
  if (m.includes('casa') || m.includes('personaliz')) return 'casa'
  return null
}

function estaConcluida(status: string): boolean {
  const s = normalizar(status)
  return s.startsWith('conclu') || s.startsWith('complet') || s === 'done' || s === 'feita'
}

function percentual(concluidas: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.round((concluidas / total) * 1000) / 10)
}

export function calcularProgressoAcademia(
  registros: { modo: string; aulaSlug: string; status: string; xp: number }[],
  totalZero: number,
  totalCasa: number,
): {
  xpTotal: number
  concluidasZero: number
  concluidasCasa: number
  percentualZero: number
  percentualCasa: number
  certificadoZero: boolean
} {
  const melhorXpPorAula = new Map<string, number>()
  const slugsZero = new Set<string>()
  const slugsCasa = new Set<string>()

  for (const registro of registros) {
    if (!estaConcluida(registro.status)) continue
    const modo = modoDoRegistro(registro.modo)
    if (modo == null || !registro.aulaSlug) continue
    if (modo === 'zero') slugsZero.add(registro.aulaSlug)
    else slugsCasa.add(registro.aulaSlug)
    const chave = `${modo}:${registro.aulaSlug}`
    const xp = Number.isFinite(registro.xp) ? Math.max(0, registro.xp) : 0
    melhorXpPorAula.set(chave, Math.max(melhorXpPorAula.get(chave) ?? 0, xp))
  }

  const concluidasZero = slugsZero.size
  const concluidasCasa = slugsCasa.size
  const xpTotal = [...melhorXpPorAula.values()].reduce((a, xp) => a + xp, 0)

  return {
    xpTotal,
    concluidasZero,
    concluidasCasa,
    percentualZero: percentual(concluidasZero, totalZero),
    percentualCasa: percentual(concluidasCasa, totalCasa),
    certificadoZero: totalZero > 0 && concluidasZero >= totalZero,
  }
}
