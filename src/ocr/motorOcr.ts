import type { LinhaOcr } from '../domain/fotoCaderno'

/**
 * Motor de OCR da foto do caderno/cartão de ponto.
 *
 * Tesseract.js (grátis, português) rodando 100% no aparelho, com
 * worker, núcleo WASM e idioma empacotados na mesma origem em
 * /ocr/v7/ (scripts/preparar-ocr.mjs copia do node_modules no build;
 * nada vem de CDN e a foto nunca sai do aparelho). Quem nunca usa a
 * foto não baixa nada: o import é dinâmico e os arquivos de /ocr/ só
 * são pedidos na primeira leitura. Na web, o service worker guarda
 * esses arquivos depois da primeira vez (offline nas próximas); no
 * Android eles já vão dentro do APK/AAB.
 *
 * Só duas variantes do núcleo vão no pacote (SIMD e fallback, ambas
 * LSTM): o pacote inteiro do tesseract.js-core tem 44 MB. A escolha
 * é feita aqui e o corePath aponta direto para o arquivo — sem isso
 * a biblioteca tentaria também a variante relaxed-simd, que não
 * empacotamos. Medição e limites em docs/escala-seguranca-prontidao.md.
 *
 * Limite honesto: Tesseract é bom em texto impresso e letra de forma
 * caprichada; letra cursiva livre ele erra bastante. Por isso a tela
 * mostra confiança por linha, destaca o duvidoso e deixa o texto
 * bruto editável. A interface abaixo é o ponto de troca: um motor
 * melhor entra aqui sem mexer no parser nem na tela de aprovação.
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

/** Pasta versionada dos arquivos do OCR (mesma do script e do SW). */
export const PASTA_OCR = '/ocr/v7'

/**
 * O aparelho roda WebAssembly com SIMD? Módulo mínimo de sondagem
 * (o mesmo truque do wasm-feature-detect): valida só se o motor
 * entende a instrução v128. Sem SIMD, usa a variante comum do
 * núcleo — mais lenta, mesmo resultado.
 */
export function suportaSimdWasm(): boolean {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 9, 1, 7, 0, 65, 0, 253,
        15, 253, 98, 11,
      ]),
    )
  } catch {
    return false
  }
}

/** Caminhos locais do motor, conforme o aparelho. */
export function caminhosOcr(simd: boolean = suportaSimdWasm()) {
  return {
    workerPath: `${PASTA_OCR}/worker.min.js`,
    corePath: `${PASTA_OCR}/core/tesseract-core-${simd ? 'simd-' : ''}lstm.wasm.js`,
    langPath: `${PASTA_OCR}/lang`,
    gzip: true,
    // Sem blob: a CSP de produção (worker-src 'self') barra worker
    // criado de blob:; o arquivo local dispensa o truque.
    workerBlobURL: false,
  }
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
      ...caminhosOcr(),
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
