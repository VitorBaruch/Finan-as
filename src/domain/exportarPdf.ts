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

/**
 * Certificado da trilha "Aprender do zero" da Academia CFO: paisagem, com nome,
 * data de hoje e aviso de que é conteúdo educativo (não é certificação
 * profissional nem recomendação de investimento).
 */
export async function exportarCertificadoAcademiaPdf(
  nome?: string,
  opcoes?: { totalAulas?: number; xp?: number },
) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const largura = doc.internal.pageSize.getWidth() // 297
  const altura = doc.internal.pageSize.getHeight() // 210
  const centro = largura / 2
  const nomeLimpo = nome?.trim() || 'Aluno(a) da Academia CFO'
  const dataHoje = new Date().toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // Fundo creme + moldura dupla violeta/lima (identidade Colorido).
  doc.setFillColor(255, 250, 240)
  doc.rect(0, 0, largura, altura, 'F')
  doc.setDrawColor(109, 40, 217)
  doc.setLineWidth(1.2)
  doc.rect(10, 10, largura - 20, altura - 20)
  doc.setDrawColor(101, 163, 13)
  doc.setLineWidth(0.4)
  doc.rect(13.5, 13.5, largura - 27, altura - 27)

  doc.setTextColor(109, 40, 217)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('FINANÇAS DA FAMÍLIA · ACADEMIA CFO', centro, 34, { align: 'center' })

  doc.setTextColor(34, 26, 18)
  doc.setFontSize(34)
  doc.text('Certificado de conclusão', centro, 56, { align: 'center' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.setTextColor(93, 76, 56)
  doc.text('Certificamos que', centro, 74, { align: 'center' })

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(30)
  doc.setTextColor(34, 26, 18)
  doc.text(nomeLimpo, centro, 92, { align: 'center' })

  // Linha sob o nome.
  doc.setDrawColor(101, 163, 13)
  doc.setLineWidth(0.7)
  doc.line(centro - 70, 97, centro + 70, 97)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.setTextColor(93, 76, 56)
  const detalheAulas =
    opcoes?.totalAulas != null ? `, com ${opcoes.totalAulas} aulas concluídas` : ''
  const detalheXp = opcoes?.xp != null ? ` e ${opcoes.xp} XP conquistados` : ''
  const texto = doc.splitTextToSize(
    `concluiu a trilha "Aprender do zero" da Academia CFO${detalheAulas}${detalheXp}, ` +
      'passando por orçamento, cartão de crédito, dívidas, reserva de emergência e patrimônio.',
    210,
  )
  doc.text(texto, centro, 112, { align: 'center' })

  doc.setFontSize(13)
  doc.setTextColor(34, 26, 18)
  doc.text(dataHoje, centro, 142, { align: 'center' })

  // Assinatura simbólica da casa.
  doc.setDrawColor(109, 40, 217)
  doc.setLineWidth(0.4)
  doc.line(centro - 45, 164, centro + 45, 164)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Academia CFO — Finanças da Família', centro, 171, { align: 'center' })

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9)
  doc.setTextColor(138, 117, 90)
  doc.text(
    'Conteúdo educativo para a família: este certificado celebra o aprendizado e não é certificação ' +
      'profissional, diploma ou recomendação de investimento.',
    centro,
    188,
    { align: 'center', maxWidth: 230 },
  )

  const slugNome = nomeLimpo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  doc.save(`certificado-academia-cfo${slugNome ? `-${slugNome}` : ''}.pdf`)
}
