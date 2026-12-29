/**
 * Lê XLSX/XLS (Mobills, Organizze ou planilha própria) como matriz de
 * textos, para o mesmo caminho do CSV. A biblioteca `xlsx` já é
 * dependência do app (exportação) e entra sob demanda: quem nunca
 * importa planilha não baixa nada.
 *
 * Datas viram yyyy-MM-dd e números viram texto com ponto decimal,
 * para parseDataBR/parseValorBR lerem sem ambiguidade.
 */
export async function lerPlanilhaComoMatriz(arquivo: File): Promise<string[][]> {
  const XLSX = await import('xlsx')
  const buffer = await arquivo.arrayBuffer()
  const pasta = XLSX.read(buffer, { type: 'array', cellDates: true })
  const nomeAba = pasta.SheetNames[0]
  if (!nomeAba) return []
  const aba = pasta.Sheets[nomeAba]
  const linhas = XLSX.utils.sheet_to_json<unknown[]>(aba, {
    header: 1,
    raw: true,
    defval: '',
  })
  return linhas.map((linha) =>
    (linha ?? []).map((celula) => {
      if (celula == null) return ''
      if (celula instanceof Date) {
        // Data da planilha é dia civil: usa os componentes locais, sem fuso.
        const ano = celula.getFullYear()
        const mes = String(celula.getMonth() + 1).padStart(2, '0')
        const dia = String(celula.getDate()).padStart(2, '0')
        return `${ano}-${mes}-${dia}`
      }
      if (typeof celula === 'number') return String(celula)
      return String(celula).trim()
    }),
  )
}

export function ehPlanilhaXlsx(nomeArquivo: string): boolean {
  return /\.(xlsx|xls)$/i.test(nomeArquivo)
}
