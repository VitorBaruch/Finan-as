export function formatBRL(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function formatMesAno(chaveAAAAMM: string): string {
  const [ano, mes] = chaveAAAAMM.split('-')
  const data = new Date(Number(ano), Number(mes) - 1, 1)
  const texto = data.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })
  return texto.charAt(0).toUpperCase() + texto.slice(1).replace('.', '')
}

export function chaveMes(dataISO: string): string {
  return dataISO.slice(0, 7) // yyyy-MM
}

/** Formata um valor de tooltip do recharts (pode vir como string/array/undefined). */
export function formatBRLTooltip(valor: unknown): string {
  const numero = Array.isArray(valor) ? valor[0] : valor
  return formatBRL(Number(numero ?? 0))
}

export function hojeISO(referencia = new Date()): string {
  return `${referencia.getFullYear()}-${String(referencia.getMonth() + 1).padStart(2, '0')}-${String(referencia.getDate()).padStart(2, '0')}`
}

export function adicionarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  const d = new Date(ano, mes - 1, dia + dias)
  return hojeISO(d)
}

export function formatDataCurta(dataISO: string): string {
  return new Date(dataISO + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

/** Diferença em dias inteiros entre duas datas ISO (dataFim - dataInicio). */
export function diasEntre(dataInicioISO: string, dataFimISO: string): number {
  const [a1, m1, d1] = dataInicioISO.split('-').map(Number)
  const [a2, m2, d2] = dataFimISO.split('-').map(Number)
  const ms = new Date(a2, m2 - 1, d2).getTime() - new Date(a1, m1 - 1, d1).getTime()
  return Math.round(ms / 86400000)
}
