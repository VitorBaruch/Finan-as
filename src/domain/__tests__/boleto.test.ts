import { describe, expect, it } from 'vitest'
import { interpretarBoleto } from '../boleto'
import { diasEntre } from '../format'

// Fixtures construídas programaticamente: monta o código e calcula os DVs pelas regras
// FEBRABAN, em vez de colar um boleto real de alguém no teste.

function dvMod10(digitos: string): number {
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    const produto = Number(digitos[i]) * peso
    soma += Math.floor(produto / 10) + (produto % 10)
    peso = peso === 2 ? 1 : 2
  }
  return (10 - (soma % 10)) % 10
}

function restoMod11(digitos: string): number {
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  return soma % 11
}

function montarBancario(fator: number, valorCentavos: number) {
  const bancoMoeda = '0019'
  const campoLivre = '1234567890123456789012345' // 25 dígitos
  const fatorValor = String(fator).padStart(4, '0') + String(valorCentavos).padStart(10, '0')
  const semDv = bancoMoeda + fatorValor + campoLivre
  const dvBruto = 11 - restoMod11(semDv)
  const dvGeral = dvBruto === 0 || dvBruto === 10 || dvBruto === 11 ? 1 : dvBruto
  const codigoBarras = bancoMoeda + dvGeral + fatorValor + campoLivre
  const campo1 = bancoMoeda + campoLivre.slice(0, 5)
  const campo2 = campoLivre.slice(5, 15)
  const campo3 = campoLivre.slice(15, 25)
  const linhaDigitavel =
    campo1 + dvMod10(campo1) + campo2 + dvMod10(campo2) + campo3 + dvMod10(campo3) + dvGeral + fatorValor
  return { codigoBarras, linhaDigitavel }
}

function montarConvenio(identificador: string, valorCentavos: number) {
  const prefixo = `82${identificador}` // 8 = arrecadação, 2 = segmento, identificador do valor
  const resto = String(valorCentavos).padStart(11, '0') + '12345678901234567890123456789' // valor + campo livre
  const semDv = prefixo + resto
  const dvGeral =
    identificador === '6' || identificador === '7'
      ? dvMod10(semDv)
      : (() => {
          const dv = 11 - restoMod11(semDv)
          return dv === 10 || dv === 11 ? 0 : dv
        })()
  const codigoBarras = prefixo + dvGeral + resto
  let linhaDigitavel = ''
  for (let bloco = 0; bloco < 4; bloco++) {
    const dados = codigoBarras.slice(bloco * 11, bloco * 11 + 11)
    const dv =
      identificador === '6' || identificador === '7'
        ? dvMod10(dados)
        : (() => {
            const bruto = 11 - restoMod11(dados)
            return bruto === 10 || bruto === 11 ? 0 : bruto
          })()
    linhaDigitavel += dados + dv
  }
  return { codigoBarras, linhaDigitavel }
}

// Fator do ciclo novo: 1000 em 22/02/2025, +1 por dia.
const fatorPara = (dataISO: string) => 1000 + diasEntre('2025-02-22', dataISO)

describe('interpretarBoleto bancário', () => {
  it('linha digitável válida extrai valor e vencimento', () => {
    const { linhaDigitavel, codigoBarras } = montarBancario(fatorPara('2026-12-30'), 12345)
    expect(linhaDigitavel).toHaveLength(47)
    expect(interpretarBoleto(linhaDigitavel)).toEqual({
      valido: true,
      tipo: 'bancario',
      valor: 123.45,
      vencimento: '2026-12-30',
      codigoBarras,
      erro: null,
    })
  })

  it('código de barras de 44 dígitos também funciona, com formatação', () => {
    const { codigoBarras } = montarBancario(fatorPara('2027-01-08'), 326000)
    const formatado = codigoBarras.replace(/(\d{5})(?=\d)/g, '$1.')
    const r = interpretarBoleto(formatado)
    expect(r.valido).toBe(true)
    expect(r.valor).toBe(3260)
    expect(r.vencimento).toBe('2027-01-08')
  })

  it('virada FEBRABAN: fator 1000 vence 22/02/2025 e fator 9999 vence 21/02/2025', () => {
    expect(interpretarBoleto(montarBancario(1000, 1000).linhaDigitavel).vencimento).toBe('2025-02-22')
    expect(interpretarBoleto(montarBancario(9999, 1000).linhaDigitavel).vencimento).toBe('2025-02-21')
  })

  it('fator e valor zerados viram null, sem invalidar', () => {
    const r = interpretarBoleto(montarBancario(0, 0).linhaDigitavel)
    expect(r).toMatchObject({ valido: true, valor: null, vencimento: null })
  })

  it('dígito trocado na linha digitável invalida sem devolver valor', () => {
    const { linhaDigitavel } = montarBancario(fatorPara('2026-12-30'), 12345)
    const adulterada = linhaDigitavel.slice(0, 5) + (linhaDigitavel[5] === '1' ? '2' : '1') + linhaDigitavel.slice(6)
    const r = interpretarBoleto(adulterada)
    expect(r.valido).toBe(false)
    expect(r.tipo).toBe('bancario')
    expect(r.valor).toBeNull()
    expect(r.erro).toContain('verificador')
  })

  it('DV geral errado no código de barras invalida', () => {
    const { codigoBarras } = montarBancario(fatorPara('2026-12-30'), 12345)
    const dvErrado = codigoBarras.slice(0, 4) + ((Number(codigoBarras[4]) + 1) % 10) + codigoBarras.slice(5)
    const r = interpretarBoleto(dvErrado)
    expect(r.valido).toBe(false)
    expect(r.erro).toContain('verificador geral')
  })
})

describe('interpretarBoleto convênio', () => {
  it('linha de 48 dígitos módulo 10 (identificador 6) extrai valor, sem vencimento', () => {
    const { linhaDigitavel, codigoBarras } = montarConvenio('6', 8765)
    expect(linhaDigitavel).toHaveLength(48)
    expect(interpretarBoleto(linhaDigitavel)).toEqual({
      valido: true,
      tipo: 'convenio',
      valor: 87.65,
      vencimento: null,
      codigoBarras,
      erro: null,
    })
  })

  it('identificador 8 usa módulo 11 e também extrai valor em R$', () => {
    const { codigoBarras } = montarConvenio('8', 15000)
    const r = interpretarBoleto(codigoBarras)
    expect(r).toMatchObject({ valido: true, tipo: 'convenio', valor: 150, vencimento: null })
  })

  it('identificador 7 é quantidade de moeda: valor null', () => {
    const { linhaDigitavel } = montarConvenio('7', 500)
    expect(interpretarBoleto(linhaDigitavel)).toMatchObject({ valido: true, valor: null })
  })

  it('dígito trocado invalida o convênio', () => {
    const { linhaDigitavel } = montarConvenio('6', 8765)
    const adulterada = linhaDigitavel.slice(0, 20) + (linhaDigitavel[20] === '1' ? '2' : '1') + linhaDigitavel.slice(21)
    const r = interpretarBoleto(adulterada)
    expect(r.valido).toBe(false)
    expect(r.tipo).toBe('convenio')
  })
})

describe('interpretarBoleto entradas inválidas', () => {
  it('vazio, letras e tamanho errado geram erro amigável', () => {
    expect(interpretarBoleto('').erro).toContain('Cole ou digite')
    expect(interpretarBoleto('abc123').erro).toContain('só pode ter números')
    const curto = interpretarBoleto('1234567890')
    expect(curto.valido).toBe(false)
    expect(curto.erro).toContain('10 dígitos')
  })

  it('47 dígitos começando com 8 sugere convênio faltando dígito', () => {
    const r = interpretarBoleto('8' + '1'.repeat(46))
    expect(r.valido).toBe(false)
    expect(r.tipo).toBe('convenio')
    expect(r.erro).toContain('48 dígitos')
  })
})
