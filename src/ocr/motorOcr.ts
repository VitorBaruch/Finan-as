import type { LinhaOcr } from '../domain/fotoCaderno'

/**
 * Motor de OCR da foto do caderno/cartão de ponto.
 *
 * Hoje: Tesseract.js (grátis, roda no aparelho, português), carregado
 * sob demanda — quem nunca usa a foto não baixa nada. Na primeira vez
 * ele baixa o motor + o idioma português (alguns MB, precisa de
 * internet); depois fica em cache do navegador.
 *
 * Limite honesto: Tesseract é bom em texto impresso e letra de forma
 * caprichada; letra cursiva livre ele erra bastante. Por isso a tela
 * mostra confiança por linha, destaca o duvidoso e deixa o texto
 * bruto editável. A interface abaixo é o ponto de troca: um motor
 * melhor (ex.: OCR em nuvem) entra aqui sem mexer no parser nem na
 * tela de aprovação.
 */

export interface ResultadoOcr {
  texto: string
  linhas: LinhaOcr[]
}

export interface MotorOcr {
  nome: string
  reconhecer(
    imagem: Blob,
    aoProgredir?: (progresso: number, etapa: string) => void,
  ): Promise<ResultadoOcr>
}

/**
 * Prepara a foto para o OCR: amplia fotos pequenas, tons de cinza e
 * contraste. Letra à mão em papel pautado lê bem melhor assim.
 */
async function prepararImagem(imagem: Blob): Promise<HTMLCanvasElement | Blob> {
  try {
    const bitmap = await createImageBitmap(imagem)
    const maiorLado = Math.max(bitmap.width, bitmap.height)
    const escala = maiorLado < 1600 ? Math.min(2.5, 1600 / maiorLado) : maiorLado > 3000 ? 3000 / maiorLado : 1
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * escala)
    canvas.height = Math.round(bitmap.height * escala)
    const ctx = canvas.getContext('2d')
    if (!ctx) return imagem
    ctx.filter = 'grayscale(1) contrast(1.25) brightness(1.05)'
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return canvas
  } catch {
    return imagem
  }
}

const motorTesseract: MotorOcr = {
  nome: 'Tesseract (no aparelho, português)',
  async reconhecer(imagem, aoProgredir) {
    const { createWorker } = await import('tesseract.js')
    const preparada = await prepararImagem(imagem)
    const worker = await createWorker('por', undefined, {
      logger: (mensagem) => {
        aoProgredir?.(mensagem.progress ?? 0, mensagem.status ?? '')
      },
    })
    try {
      // Bloco único de texto: lista do caderno e tabela do ponto são
      // uma coluna só; espaços preservados ajudam o parser.
      await worker.setParameters({
        tessedit_pageseg_mode: '6' as never,
        preserve_interword_spaces: '1',
      })
      const { data } = await worker.recognize(preparada as never, {}, { text: true, blocks: true })
      const linhas: LinhaOcr[] = []
      for (const bloco of data.blocks ?? []) {
        for (const paragrafo of bloco.paragraphs) {
          for (const linha of paragrafo.lines) {
            const texto = linha.text.trim()
            if (texto) linhas.push({ texto, confianca: linha.confidence ?? null })
          }
        }
      }
      if (linhas.length === 0 && data.text.trim()) {
        for (const texto of data.text.split('\n')) {
          if (texto.trim()) linhas.push({ texto: texto.trim(), confianca: data.confidence ?? null })
        }
      }
      return { texto: data.text, linhas }
    } finally {
      await worker.terminate()
    }
  },
}

/** Motor atual. Trocar aqui quando houver um OCR melhor. */
export const motorOcr: MotorOcr = motorTesseract
