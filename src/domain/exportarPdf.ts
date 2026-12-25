import type { ResultadoDRE } from './reports'
import { formatBRL } from './format'

const TITULO = 'Finanças da Família'

export async function exportarDrePdf(dre: ResultadoDRE, mesLabel: string) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF()

  doc.setFontSize(16)
  doc.text(TITULO, 14, 18)
  doc.setFontSize(12)
  doc.text(`DRE — ${mesLabel}`, 14, 26)

  doc.setFontSize(10)
  doc.text(`Receitas: ${formatBRL(dre.totalReceitas)}`, 14, 36)
  doc.text(`Despesas: ${formatBRL(dre.totalDespesas)}`, 14, 42)
  doc.text(`Resultado do período: ${formatBRL(dre.resultado)}`, 14, 48)

  const linhas: (string | number)[][] = []
  for (const g of dre.grupos) {
    const pct = dre.totalReceitas > 0 ? `${((g.total / dre.totalReceitas) * 100).toFixed(0)}%` : '—'
    linhas.push([g.grupo, formatBRL(g.total), pct])
    for (const l of g.linhas) {
      const pctLinha = dre.totalReceitas > 0 ? `${((l.total / dre.totalReceitas) * 100).toFixed(0)}%` : '—'
      linhas.push([`   ${l.nome}`, formatBRL(l.total), pctLinha])
    }
  }

  autoTable(doc, {
    startY: 56,
    head: [['Grupo / Categoria', 'Valor', '% da Receita']],
    body: linhas,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [42, 120, 214] },
  })

  doc.save(`dre-${mesLabel.replace(/\s+/g, '-').toLowerCase()}.pdf`)
}

export interface LinhaDivisaoPdf {
  titular: string
  gasto: number
  percentual: number
  ideal: number
  diferenca: number
}

export async function exportarDivisaoPdf(linhas: LinhaDivisaoPdf[], mesLabel: string, totalGeral: number) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF()

  doc.setFontSize(16)
  doc.text(TITULO, 14, 18)
  doc.setFontSize(12)
  doc.text(`Divisão de Despesas — ${mesLabel}`, 14, 26)
  doc.setFontSize(10)
  doc.text(`Total do mês considerado: ${formatBRL(totalGeral)}`, 14, 34)

  autoTable(doc, {
    startY: 42,
    head: [['Titular', '% acordado', 'Deveria pagar', 'Já pagou', 'Diferença']],
    body: linhas.map((l) => [
      l.titular,
      `${l.percentual.toFixed(0)}%`,
      formatBRL(l.ideal),
      formatBRL(l.gasto),
      (l.diferenca >= 0 ? '+' : '') + formatBRL(l.diferenca),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [42, 120, 214] },
  })

  doc.save(`divisao-despesas-${mesLabel.replace(/\s+/g, '-').toLowerCase()}.pdf`)
}

/** Fechamento do controle de ponto (Meu trabalho) em PDF para imprimir/guardar. */
export async function exportarFechamentoTrabalhoPdf(
  mesLabel: string,
  linhas: [string, string][],
  dias: [string, string, string, string][],
) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text(TITULO, 14, 18)
  doc.setFontSize(12)
  doc.text(`Meu trabalho — fechamento de ${mesLabel}`, 14, 26)
  doc.setFontSize(9)
  doc.text('Estimativa do controle de ponto para conferir com o holerite; não é folha oficial.', 14, 32)
  autoTable(doc, {
    startY: 38,
    head: [['Item', 'Valor']],
    body: linhas,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [42, 120, 214] },
  })
  const fimResumo = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90
  autoTable(doc, {
    startY: fimResumo + 8,
    head: [['Data', 'Tipo', 'Batidas', 'Extra']],
    body: dias,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [42, 120, 214] },
  })
  doc.save(`meu-trabalho-${mesLabel.replace(/\s+/g, '-').toLowerCase()}.pdf`)
}
