import type { PerfilConsultor } from '../../cloud/consultor'
import { formatBRL, formatMesAno } from '../../domain/format'
import type { AnaliseFamilia } from './tipos'
import { ROTULO_SEMAFORO, formatarTaxa } from './comum'

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = hex.replace('#', '')
  const completo = limpo.length === 3 ? limpo.split('').map((c) => c + c).join('') : limpo
  const numero = Number.parseInt(completo, 16)
  if (!Number.isFinite(numero) || completo.length !== 6) return [37, 99, 235]
  return [(numero >> 16) & 255, (numero >> 8) & 255, numero & 255]
}

/** Baixa a logo como data URL; se a rede/CORS impedir, o relatório sai sem logo. */
async function baixarLogo(url: string): Promise<string | null> {
  if (!url.trim()) return null
  try {
    const resposta = await fetch(url)
    if (!resposta.ok) return null
    const blob = await resposta.blob()
    if (!blob.type.startsWith('image/')) return null
    return await new Promise<string | null>((resolve) => {
      const leitor = new FileReader()
      leitor.onload = () => resolve(typeof leitor.result === 'string' ? leitor.result : null)
      leitor.onerror = () => resolve(null)
      leitor.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/**
 * Relatório da família em PDF, com a marca do consultor.
 * Leitura remota dos dados que a família autorizou compartilhar.
 */
export async function gerarRelatorioFamiliaPdf(opcoes: {
  perfil: PerfilConsultor
  nomeFamilia: string
  analise: AnaliseFamilia
  proximoPasso?: string
}): Promise<void> {
  const { perfil, nomeFamilia, analise, proximoPasso } = opcoes
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  const largura = doc.internal.pageSize.getWidth()
  const altura = doc.internal.pageSize.getHeight()
  const margem = 14
  const util = largura - margem * 2
  const [r, g, b] = hexParaRgb(perfil.corPrimaria || '#2563eb')
  const ind = analise.indicadores

  let y = 0
  function garantirEspaco(necessario: number) {
    if (y + necessario > altura - 16) {
      doc.addPage()
      y = 18
    }
  }
  function tituloSecao(texto: string) {
    garantirEspaco(12)
    doc.setFillColor(r, g, b)
    doc.rect(margem, y - 4, 3, 6, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(20, 20, 20)
    doc.text(texto, margem + 6, y + 1)
    y += 8
  }
  function paragrafo(texto: string, tamanho = 10) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(tamanho)
    doc.setTextColor(50, 50, 50)
    for (const linha of doc.splitTextToSize(texto, util) as string[]) {
      garantirEspaco(6)
      doc.text(linha, margem, y)
      y += 5
    }
  }
  function linhaIndicador(rotulo: string, valor: string) {
    garantirEspaco(7)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(90, 90, 90)
    doc.text(rotulo, margem, y)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(20, 20, 20)
    doc.text(valor, largura - margem, y, { align: 'right' })
    doc.setDrawColor(230, 230, 230)
    doc.line(margem, y + 2, largura - margem, y + 2)
    y += 7
  }

  /* cabeçalho com a marca */
  doc.setFillColor(r, g, b)
  doc.rect(0, 0, largura, 34, 'F')
  const logo = await baixarLogo(perfil.logoUrl)
  let xTexto = margem
  if (logo) {
    try {
      doc.addImage(logo, margem, 7, 20, 20)
      xTexto = margem + 25
    } catch {
      // logo ilegível para o PDF: segue só com o nome
    }
  }
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(perfil.nomeEmpresa || 'Consultoria financeira', xTexto, 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const linhaConsultor = [perfil.nomeConsultor, perfil.telefone].filter(Boolean).join(' · ')
  if (linhaConsultor) doc.text(linhaConsultor, xTexto, 22)
  doc.setFontSize(9)
  doc.text(
    `Relatório de ${nomeFamilia} · ${new Date().toLocaleDateString('pt-BR')}`,
    xTexto,
    28,
  )

  y = 46
  doc.setTextColor(20, 20, 20)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text(`Como está o mês de ${nomeFamilia}`, margem, y)
  y += 7
  paragrafo(
    `Situação geral: ${ROTULO_SEMAFORO[analise.semaforo]}` +
      (analise.semaforo !== 'sem_dados' ? ` (pontuação ${Math.round(analise.pontuacao)} de 100).` : '.'),
  )
  for (const motivo of analise.motivos) paragrafo(`• ${motivo}`)
  y += 3

  tituloSecao('Números do mês')
  linhaIndicador('Entrou no mês', formatBRL(ind.receitaMes))
  linhaIndicador('Saiu no mês', formatBRL(ind.despesaMes))
  linhaIndicador('Resultado do mês', formatBRL(ind.resultadoMes))
  linhaIndicador('Parte da renda que sobrou', formatarTaxa(ind.taxaPoupanca))
  linhaIndicador('Saldo de hoje', formatBRL(ind.saldo))
  linhaIndicador(
    'Livre por dia até o fim do mês',
    ind.livrePorDia == null ? '—' : formatBRL(ind.livrePorDia),
  )
  linhaIndicador(
    'Fôlego (dias sem entrar dinheiro)',
    ind.folegoDias == null ? '—' : `${Math.round(ind.folegoDias)} dias`,
  )
  linhaIndicador('Fatura de cartão no caminho', formatBRL(ind.faturaCartao))
  linhaIndicador(
    'Contas vencidas',
    ind.vencidasQtd > 0 ? `${ind.vencidasQtd} · ${formatBRL(ind.vencidasValor)}` : 'nenhuma',
  )
  linhaIndicador('Patrimônio líquido', formatBRL(ind.patrimonioLiquido))
  if (typeof ind.dividas === 'number' && ind.dividas > 0) {
    linhaIndicador('Dívidas em aberto', formatBRL(ind.dividas))
  }
  y += 3

  if (ind.evolucao6m.length > 0) {
    tituloSecao('Últimos 6 meses')
    const maximo = Math.max(1, ...ind.evolucao6m.flatMap((m) => [m.receita, m.despesa]))
    const larguraBarra = util - 62
    for (const mes of ind.evolucao6m) {
      garantirEspaco(14)
      const rotulo = /^\d{4}-\d{2}/.test(mes.mes) ? formatMesAno(mes.mes.slice(0, 7)) : mes.mes
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(50, 50, 50)
      doc.text(rotulo, margem, y)
      // receita (cor da marca) e despesa (cinza)
      doc.setFillColor(r, g, b)
      doc.rect(margem + 26, y - 3.4, Math.max(0.6, (mes.receita / maximo) * larguraBarra), 3, 'F')
      doc.setFillColor(180, 180, 180)
      doc.rect(margem + 26, y + 0.4, Math.max(0.6, (mes.despesa / maximo) * larguraBarra), 3, 'F')
      doc.setFontSize(8)
      doc.text(
        `${formatBRL(mes.receita)} / ${formatBRL(mes.despesa)}`,
        largura - margem,
        y,
        { align: 'right' },
      )
      y += 10
    }
    paragrafo('Barra colorida: entrou. Barra cinza: saiu.', 8)
    y += 3
  }

  if (ind.maioresCategorias.length > 0) {
    tituloSecao('Onde o dinheiro mais saiu')
    for (const categoria of ind.maioresCategorias.slice(0, 6)) {
      linhaIndicador(categoria.categoria, formatBRL(categoria.valor))
    }
    y += 3
  }

  if (ind.orcamentosEstourados.length > 0) {
    tituloSecao('Orçamentos que passaram do limite')
    for (const orcamento of ind.orcamentosEstourados) {
      linhaIndicador(
        orcamento.categoria,
        `${formatBRL(orcamento.gasto)} de ${formatBRL(orcamento.limite)}`,
      )
    }
    y += 3
  }

  if (analise.alertas.length > 0) {
    tituloSecao('Pontos de atenção')
    for (const alerta of analise.alertas) {
      paragrafo(`• ${alerta.titulo}${alerta.descricao ? ` — ${alerta.descricao}` : ''}`)
    }
    y += 3
  }

  if (proximoPasso?.trim()) {
    tituloSecao('Próximo passo combinado')
    paragrafo(proximoPasso.trim())
    y += 3
  }

  garantirEspaco(14)
  doc.setFontSize(8)
  doc.setTextColor(130, 130, 130)
  const rodape = doc.splitTextToSize(
    'Relatório gerado a partir dos dados que a família autorizou compartilhar no Finanças da Família. ' +
      'É uma leitura do momento, não uma promessa de resultado.',
    util,
  ) as string[]
  for (const linha of rodape) {
    doc.text(linha, margem, y)
    y += 4
  }

  const nomeArquivo = nomeFamilia
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  doc.save(`relatorio-${nomeArquivo || 'familia'}.pdf`)
}
