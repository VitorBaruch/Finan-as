import { describe, expect, it } from 'vitest'
import {
  detectarModoFoto,
  diaFotoParaRegistro,
  extrairHorarios,
  interpretarDataTitulo,
  interpretarFotoLista,
  interpretarFotoPonto,
  interpretarValor,
  type LinhaOcr,
} from '../fotoCaderno'
import type { Categoria } from '../types'

const HOJE = new Date(2026, 11, 26) // 26/12/2026

const linhas = (textos: string[], confianca: number | null = 92): LinhaOcr[] =>
  textos.map((texto) => ({ texto, confianca }))

const categorias: Categoria[] = [
  { id: 1, nome: 'Moradia', tipo: 'despesa', grupo: 'Moradia', cor: '#000', ordem: 1 },
  { id: 2, nome: 'Transporte', tipo: 'despesa', grupo: 'Transporte', cor: '#000', ordem: 2 },
  { id: 3, nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Outros', cor: '#000', ordem: 3 },
  { id: 4, nome: 'Salário', tipo: 'receita', grupo: 'Trabalho', cor: '#000', ordem: 1 },
]

describe('foto do caderno — lista de pagamentos (exemplo do Vitor)', () => {
  const resultado = interpretarFotoLista(
    linhas([
      'Pagamento dia 30/12',
      'Duda R$2.035',
      'Alessandra 100',
      'Aline 30',
      'Célia 180',
      'Suellen 120',
      'Água 180',
      'Luz 100',
      'Internet 150',
      'Carro 500',
      '+R$4.200',
      '+R$600',
    ]),
    { hoje: HOJE, categorias },
  )

  it('título vira vencimento 30/12/2026', () => {
    expect(resultado.titulo).toContain('30/12')
    expect(resultado.dataVencimento).toBe('2026-12-30')
    expect(resultado.itens.every((i) => i.data === '2026-12-30')).toBe(true)
  })

  it('linhas nome+valor viram contas a pagar previstas', () => {
    const despesas = resultado.itens.filter((i) => i.tipo === 'despesa')
    expect(despesas.map((i) => [i.descricao, i.valor])).toEqual([
      ['Duda', 2035],
      ['Alessandra', 100],
      ['Aline', 30],
      ['Célia', 180],
      ['Suellen', 120],
      ['Água', 180],
      ['Luz', 100],
      ['Internet', 150],
      ['Carro', 500],
    ])
    expect(resultado.totalDespesas).toBe(3395)
  })

  it('linhas com + viram receita prevista', () => {
    const receitas = resultado.itens.filter((i) => i.tipo === 'receita')
    expect(receitas.map((i) => i.valor)).toEqual([4200, 600])
    expect(resultado.totalReceitas).toBe(4800)
    // Sem nome na linha: duvidoso para completar a descrição.
    expect(receitas.every((i) => i.duvidoso)).toBe(true)
  })

  it('categoria sugerida: água/luz/internet moradia, carro transporte', () => {
    const porNome = new Map(resultado.itens.map((i) => [i.descricao, i.categoriaSugeridaId]))
    expect(porNome.get('Água')).toBe(1)
    expect(porNome.get('Luz')).toBe(1)
    expect(porNome.get('Internet')).toBe(1)
    expect(porNome.get('Carro')).toBe(2)
  })

  it('valor com milhar é marcado duvidoso para conferir', () => {
    const duda = resultado.itens.find((i) => i.descricao === 'Duda')!
    expect(duda.duvidoso).toBe(true)
    expect(duda.motivos.join(' ')).toMatch(/milhar/)
  })
})

describe('foto do caderno — valores e datas', () => {
  it('formatos brasileiros', () => {
    expect(interpretarValor('2.035')?.valor).toBe(2035)
    expect(interpretarValor('1.234,56')?.valor).toBe(1234.56)
    expect(interpretarValor('100')?.valor).toBe(100)
    expect(interpretarValor('100,00')?.valor).toBe(100)
    expect(interpretarValor('sem numero')).toBeNull()
    // Confusão comum do OCR: O no lugar de 0.
    expect(interpretarValor('1O0')?.valor).toBe(100)
  })

  it('data do título: ano seguinte quando já passou', () => {
    expect(interpretarDataTitulo('Pagamento dia 30/12', HOJE)).toBe('2026-12-30')
    expect(interpretarDataTitulo('dia 05/01', HOJE)).toBe('2027-01-05')
    expect(interpretarDataTitulo('30/12/2026', HOJE)).toBe('2026-12-30')
    expect(interpretarDataTitulo('sem data', HOJE)).toBeNull()
  })

  it('confiança baixa destaca a linha', () => {
    const r = interpretarFotoLista([{ texto: 'Mercado 250', confianca: 41 }], { hoje: HOJE })
    expect(r.itens[0].duvidoso).toBe(true)
    expect(r.itens[0].motivos.join(' ')).toMatch(/leitura fraca/)
  })

  it('linha sem valor é ignorada, não vira lançamento', () => {
    const r = interpretarFotoLista(linhas(['anotação solta', 'Luz 100']), { hoje: HOJE })
    expect(r.itens).toHaveLength(1)
    expect(r.linhasIgnoradas).toEqual(['anotação solta'])
  })
})

describe('foto do cartão de ponto (exemplo do Vitor)', () => {
  const resultado = interpretarFotoPonto(
    linhas([
      '21 9:00 13:17 14:17 18:00',
      '22 07:58 13:11 14:11 17:55',
      '23 07:57 13:06 14:06 17:48',
    ]),
    { hoje: HOJE },
  )

  it('reconhece dia, entrada, intervalo e saída', () => {
    expect(resultado.dias.map((d) => [d.data, d.entrada, d.saidaAlmoco, d.voltaAlmoco, d.saida])).toEqual([
      ['2026-12-21', '09:00', '13:17', '14:17', '18:00'],
      ['2026-12-22', '07:58', '13:11', '14:11', '17:55'],
      ['2026-12-23', '07:57', '13:06', '14:06', '17:48'],
    ])
    expect(resultado.dias.every((d) => !d.duvidoso)).toBe(true)
  })

  it('vira registro de Meu trabalho', () => {
    expect(diaFotoParaRegistro(resultado.dias[0])).toMatchObject({
      data: '2026-12-21',
      tipo: 'trabalho',
      entrada: '09:00',
      saida: '18:00',
    })
  })

  it('horário com h e intervalo com traço também lê', () => {
    expect(extrairHorarios('13h11–14h11')).toEqual(['13:11', '14:11'])
    const r = interpretarFotoPonto(linhas(['22 07:58 13:11–14:11 17:55']), { hoje: HOJE })
    expect(r.dias[0]).toMatchObject({ entrada: '07:58', saidaAlmoco: '13:11', voltaAlmoco: '14:11', saida: '17:55' })
  })

  it('dia incompleto é duvidoso, não some', () => {
    const r = interpretarFotoPonto(linhas(['24 08:00 17:00']), { hoje: HOJE })
    expect(r.dias).toHaveLength(1)
    expect(r.dias[0].duvidoso).toBe(true)
  })

  it('detecta o modo pelo conteúdo', () => {
    expect(detectarModoFoto(linhas(['21 9:00 13:17 14:17 18:00']))).toBe('ponto')
    expect(detectarModoFoto(linhas(['Pagamento dia 30/12', 'Luz 100']))).toBe('lista')
  })
})
