import type { Honorario, PerfilConsultor } from '../../cloud/consultor'
import { formatBRL, formatMesAno } from '../../domain/format'

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = hex.replace('#', '')
  const completo = limpo.length === 3 ? limpo.split('').map((c) => c + c).join('') : limpo
  const numero = Number.parseInt(completo, 16)
  if (!Number.isFinite(numero) || completo.length !== 6) return [37, 99, 235]
  return [(numero >> 16) & 255, (numero >> 8) & 255, numero & 255]
}

function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [ano, mes, dia] = iso.slice(0, 10).split('-')
  return dia ? `${dia}/${mes}/${ano}` : iso
}

/**
 * Recibo de honorário em PDF, com a marca do consultor. É um recibo
 * simples de prestação de serviço (não é nota fiscal): valor,
 * competência, família, vencimento e pagamento.
 */
export async function gerarReciboHonorarioPdf(opcoes: {
  perfil: PerfilConsultor
  nomeFamilia: string
  honorario: Honorario
  escopo?: string
}): Promise<void> {
  const { perfil, nomeFamilia, honorario, escopo } = opcoes
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  const largura = doc.internal.pageSize.getWidth()
  const margem = 16
  const util = largura - margem * 2
  const [r, g, b] = hexParaRgb(perfil.corPrimaria || '#2563eb')

  doc.setFillColor(r, g, b)
  doc.rect(0, 0, largura, 30, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(perfil.nomeEmpresa || perfil.nomeConsultor || 'Consultoria financeira', margem, 14)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const linha = [perfil.nomeConsultor, perfil.telefone].filter(Boolean).join(' · ')
  if (linha) doc.text(linha, margem, 21)
  doc.setFontSize(9)
  doc.text(`Recibo emitido em ${new Date().toLocaleDateString('pt-BR')}`, margem, 26)

  let y = 44
  doc.setTextColor(20, 20, 20)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('Recibo de honorários', margem, y)
  y += 10

  const quem = perfil.nomeEmpresa || perfil.nomeConsultor || 'o consultor'
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(50, 50, 50)
  const texto =
    `Recebi de ${nomeFamilia} o valor de ${formatBRL(honorario.valor)}, ` +
    `referente aos honorários de consultoria financeira de ${formatMesAno(honorario.competencia)}` +
    (escopo?.trim() ? ` (${escopo.trim()})` : '') +
    '.'
  for (const parte of doc.splitTextToSize(texto, util) as string[]) {
    doc.text(parte, margem, y)
    y += 6
  }
  y += 4

  const linhas: [string, string][] = [
    ['Família', nomeFamilia],
    ['Competência', formatMesAno(honorario.competencia)],
    ['Valor', formatBRL(honorario.valor)],
    ['Vencimento', dataBR(honorario.vencimento)],
    ['Pagamento', honorario.pagoEm ? `Pago em ${dataBR(honorario.pagoEm)}` : 'Em aberto'],
    ['Prestador', quem],
  ]
  for (const [rotulo, valor] of linhas) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(90, 90, 90)
    doc.text(rotulo, margem, y)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(20, 20, 20)
    const valorLinhas = doc.splitTextToSize(valor, util - 45) as string[]
    valorLinhas.forEach((parte, i) => {
      doc.text(parte, largura - margem, y + i * 5, { align: 'right' })
    })
    y += Math.max(7, valorLinhas.length * 5 + 2)
    doc.setDrawColor(230, 230, 230)
    doc.line(margem, y - 2, largura - margem, y - 2)
  }

  y += 10
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(130, 130, 130)
  for (const parte of doc.splitTextToSize(
    'Recibo simples gerado no Finanças da Família a partir do honorário registrado pelo consultor. Não substitui nota fiscal quando ela for exigida.',
    util,
  ) as string[]) {
    doc.text(parte, margem, y)
    y += 4.5
  }

  const nomeArquivo = nomeFamilia
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  doc.save(`recibo-${nomeArquivo || 'familia'}-${honorario.competencia}.pdf`)
}
