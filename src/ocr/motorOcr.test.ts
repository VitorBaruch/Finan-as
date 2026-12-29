import { describe, expect, it } from 'vitest'
import { caminhosOcr, PASTA_OCR, suportaSimdWasm } from './motorOcr'

describe('OCR local empacotado', () => {
  it('todos os caminhos são da mesma origem (nada de CDN)', () => {
    for (const simd of [true, false]) {
      const c = caminhosOcr(simd)
      expect(c.workerPath.startsWith(PASTA_OCR)).toBe(true)
      expect(c.corePath.startsWith(PASTA_OCR)).toBe(true)
      expect(c.langPath.startsWith(PASTA_OCR)).toBe(true)
      expect(c.workerBlobURL).toBe(false)
      expect(c.gzip).toBe(true)
    }
  })

  it('escolhe a variante do núcleo conforme o SIMD do aparelho', () => {
    expect(caminhosOcr(true).corePath).toContain('tesseract-core-simd-lstm.wasm.js')
    expect(caminhosOcr(false).corePath).toContain('tesseract-core-lstm.wasm.js')
    expect(caminhosOcr(false).corePath).not.toContain('simd')
  })

  it('sondagem de SIMD responde booleano sem quebrar', () => {
    expect(typeof suportaSimdWasm()).toBe('boolean')
  })
})
