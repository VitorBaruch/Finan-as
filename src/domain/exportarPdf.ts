import type { ResultadoDRE } from './reports'
import { formatBRL } from './format'

const TITULO = 'Finanças da Família'

type DocPdf = InstanceType<(typeof import('jspdf'))['jsPDF']>

/**
 * Logo "casa com coração" desenhado com as formas do jsPDF (sem imagem):
 * fundo roxo profundo arredondado, casa violeta-rosa, coração vazado,
 * telhado subindo como gráfico e ponto lima. Sem gradiente no PDF, as
 * cores são os tons médios do logo (src/components/Logo.tsx).
 */
function desenharLogo(doc: DocPdf, x: number, y: number, tamanho: number) {
  const k = tamanho / 512
  const px = (v: number) => x + v * k
  const py = (v: number) => y + v * k
  doc.setFillColor(52, 16, 110)
  doc.roundedRect(x, y, tamanho, tamanho, 112 * k, 112 * k, 'F')
  // Casa
  const casa: [number, number][] = [[116,284],[222,188],[292,254],[396,152],[396,398],[366,428],[146,428],[116,398]]
  doc.setFillColor(190, 82, 199)
  doc.lines(casa.slice(1).map(([cx,cy],i)=>[(cx-casa[i][0])*k,(cy-casa[i][1])*k] as [number,number]), px(116), py(284), [1,1], 'F', true)
  // Coração vazado (curvas de Bézier amostradas)
  const cubica = (p0:number[],p1:number[],p2:number[],p3:number[]) => {
    const pts: [number,number][] = []
    for (let i=1;i<=24;i++){ const t=i/24,u=1-t
      pts.push([u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0], u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1]]) }
    return pts
  }
  const coracao: [number,number][] = [[256,390],
    ...cubica([256,390],[238,366],[180,334],[180,292]),
    ...cubica([180,292],[180,263],[201,244],[226,244]),
    ...cubica([226,244],[240,244],[251,252],[256,263]),
    ...cubica([256,263],[261,252],[272,244],[286,244]),
    ...cubica([286,244],[311,244],[332,263],[332,292]),
    ...cubica([332,292],[332,334],[274,366],[256,390])]
  doc.setFillColor(42, 6, 94)
  doc.lines(coracao.slice(1).map(([cx,cy],i)=>[(cx-coracao[i][0])*k,(cy-coracao[i][1])*k] as [number,number]), px(256), py(390), [1,1], 'F', true)
  // Telhado-gráfico + ponto lima
  doc.setDrawColor(216, 121, 200)
  doc.setLineWidth(34 * k)
  doc.setLineCap('round')
  doc.setLineJoin('round')
  const telhado: [number,number][] = [[82,264],[222,126],[292,198],[390,98]]
  doc.lines(telhado.slice(1).map(([cx,cy],i)=>[(cx-telhado[i][0])*k,(cy-telhado[i][1])*k] as [number,number]), px(82), py(264), [1,1], 'S', false)
  doc.setFillColor(163, 230, 53)
  doc.circle(px(424), py(82), 27 * k, 'F')
}

/** Cabeçalho padrão dos relatórios: logo + nome do app + subtítulo. */
function cabecalho(doc: DocPdf, subtitulo: string) {
  desenharLogo(doc, 14, 10, 14)
  doc.setTextColor(34, 26, 18)
  doc.setFontSize(16)
  doc.text(TITULO, 31, 17)
  doc.setFontSize(12)
  doc.text(subtitulo, 31, 24.5)
}

export async function exportarDrePdf(dre: ResultadoDRE, mesLabel: string) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF()

  cabecalho(doc, `DRE — ${mesLabel}`)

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
    headStyles: { fillColor: [109, 40, 217] },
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

  cabecalho(doc, `Divisão de Despesas — ${mesLabel}`)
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
    headStyles: { fillColor: [109, 40, 217] },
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
  cabecalho(doc, `Meu trabalho — fechamento de ${mesLabel}`)
  doc.setFontSize(9)
  doc.text('Estimativa do controle de ponto para conferir com o holerite; não é folha oficial.', 14, 32)
  autoTable(doc, {
    startY: 38,
    head: [['Item', 'Valor']],
    body: linhas,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [109, 40, 217] },
  })
  const fimResumo = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90
  autoTable(doc, {
    startY: fimResumo + 8,
    head: [['Data', 'Tipo', 'Batidas', 'Extra']],
    body: dias,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [109, 40, 217] },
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

  desenharLogo(doc, centro - 8, 17, 16)
  doc.setTextColor(109, 40, 217)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('FINANÇAS DA FAMÍLIA · ACADEMIA CFO', centro, 41, { align: 'center' })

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
