/**
 * Empacota o OCR local (Tesseract) em public/ocr/v7/, a partir do
 * node_modules já instalado — sem baixar binário novo e sem custo.
 *
 * Por quê: sem isto, o tesseract.js busca worker, núcleo WASM e o
 * idioma português em CDN na primeira foto (precisa de internet,
 * depende de terceiro e a CSP de produção bloqueia). Com os arquivos
 * na mesma origem, a foto é lida 100% no aparelho: na web eles só
 * baixam quando a pessoa usa a foto (e depois ficam no cache do
 * service worker, offline); no Android vão dentro do APK/AAB e o OCR
 * funciona offline desde a primeira foto.
 *
 * O que entra (medido em 29/12/2026, tesseract.js/core 7.0.0):
 * - worker.min.js .......................... ~111 KB
 * - tesseract-core-simd-lstm.wasm.js ....... ~3,9 MB (aparelhos com SIMD)
 * - tesseract-core-lstm.wasm.js ............ ~3,9 MB (fallback sem SIMD)
 * - por.traineddata.gz (4.0.0_best_int) .... ~1,4 MB (mesmo modelo do CDN)
 * Total no APK: ~8,9 MB crus (~4,3 MB comprimidos no pacote). Na web,
 * a primeira foto baixa só UMA variante do núcleo + worker + idioma
 * (~5,4 MB crus, ~2,9 MB com gzip); o carregamento inicial do app
 * não muda, porque nada disso entra no bundle JS.
 *
 * As outras variantes do núcleo (legacy/relaxed-simd) ficam de fora
 * de propósito: o motor roda em LSTM_ONLY e src/ocr/motorOcr.ts
 * escolhe entre as duas variantes acima. Copiar o pacote inteiro do
 * tesseract.js-core seriam 44 MB.
 *
 * Roda sozinho via "prebuild"/"predev" do package.json. public/ocr/
 * é gerado (está no .gitignore): não versionar binário nem deixar
 * arquivo velho quando a dependência atualizar. Ao subir a versão
 * maior do tesseract, troque o "v7" aqui, em src/ocr/motorOcr.ts e
 * no cache do public/sw.js.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const destino = join(raiz, 'public', 'ocr', 'v7')

const arquivos = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz', 'lang/por.traineddata.gz'],
  // Avisos de licença (Apache-2.0) acompanham os binários empacotados.
  ['node_modules/tesseract.js-core/LICENSE', 'LICENSE-tesseract-core'],
  ['node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt'],
]

let total = 0
for (const [origemRel, destinoRel] of arquivos) {
  const origem = join(raiz, origemRel)
  if (!existsSync(origem)) {
    console.error(`OCR local: arquivo não encontrado: ${origemRel}. Rode "npm install" antes do build.`)
    process.exit(1)
  }
  const alvo = join(destino, destinoRel)
  mkdirSync(dirname(alvo), { recursive: true })
  copyFileSync(origem, alvo)
  total += statSync(alvo).size
}
console.log(`OCR local empacotado em public/ocr/v7 (${(total / 1024 / 1024).toFixed(1)} MB crus, sob demanda).`)
