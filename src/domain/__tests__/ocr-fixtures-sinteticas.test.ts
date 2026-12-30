import { describe, expect, it } from 'vitest'
import {
  detectarModoFoto,
  extrairHorarios,
  interpretarDataTitulo,
  interpretarFotoLista,
  interpretarFotoPonto,
  interpretarValor,
  type LinhaOcr,
} from '../fotoCaderno'

/**
 * Fixtures SINTÉTICAS de OCR (nenhum dado real): texto como o motor
 * costuma devolver de foto de caderno/cartão impresso, com as
 * confusões comuns — O por 0, S por 5, "RS" por "R$", confiança
 * baixa. O parser só monta prévia editável; nada aqui vira
 * lançamento sem a pessoa aprovar na tela.
 */

const HOJE = new Date(2026, 11, 26) // 26/12/2026
const linhas = (textos: string[], confianca: number | null = 88): LinhaOcr[] =>
  textos.map((texto) => ({ texto, confianca }))

describe('fixtures sintéticas — lista do caderno com ruído de OCR', () => {
  const resultado = interpretarFotoLista(
    linhas([
      'Pagamento dia 3O/12',
      'Aluguel RS 1.25O,OO',
      'Luz 18O',
      'Internet 149,9O',
      'Mercado 1.2S0',
      'Sol 100',
      '+ RS 600',
    ]),
    { hoje: HOJE },
  )

  it('título com O no lugar de zero vira vencimento', () => {
    expect(resultado.dataVencimento).toBe('2026-12-30')
    expect(interpretarDataTitulo('dia 05/O1', HOJE)).toBe('2027-01-05')
  })

  it('valores com O, S e RS são lidos sem comer letra do nome', () => {
    const porNome = new Map(resultado.itens.map((i) => [i.descricao, i.valor]))
    expect(porNome.get('Aluguel')).toBe(1250)
    expect(porNome.get('Luz')).toBe(180)
    expect(porNome.get('Internet')).toBe(149.9)
    expect(porNome.get('Mercado')).toBe(1250)
    // "Sol 100" não pode virar 1100: confusão só dentro do número.
    expect(porNome.get('Sol')).toBe(100)
    expect(resultado.itens.find((i) => i.tipo === 'receita')?.valor).toBe(600)
  })

  it('interpretarValor isolado aguenta as confusões', () => {
    expect(interpretarValor('1.2S0')?.valor).toBe(1250)
    expect(interpretarValor('18O')?.valor).toBe(180)
    expect(interpretarValor('Sol 100')?.valor).toBe(100)
    expect(interpretarValor('sem numero nenhum')).toBeNull()
  })
})

describe('fixtures sintéticas — cartão de ponto impresso com ruído', () => {
  it('horário com O no lugar de zero é lido', () => {
    expect(extrairHorarios('9hOO 13h17 14h17 18hOO')).toEqual(['09:00', '13:17', '14:17', '18:00'])
    const r = interpretarFotoPonto(linhas(['21 9hOO 13:17 14:17 18hOO']), { hoje: HOJE })
    expect(r.dias[0]).toMatchObject({
      data: '2026-12-21',
      entrada: '09:00',
      saidaAlmoco: '13:17',
      voltaAlmoco: '14:17',
      saida: '18:00',
    })
    expect(detectarModoFoto(linhas(['21 9hOO 13:17 14:17 18hOO']))).toBe('ponto')
  })

  it('confiança baixa continua marcando duvidoso (prévia, nunca lançamento direto)', () => {
    const r = interpretarFotoLista([{ texto: 'Farmácia 87,50', confianca: 52 }], { hoje: HOJE })
    expect(r.itens[0]).toMatchObject({ descricao: 'Farmácia', valor: 87.5, duvidoso: true })
  })
})
