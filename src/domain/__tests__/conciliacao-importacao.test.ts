import { describe, expect, it } from 'vitest'
import { encontrarLancamentoPrevisto } from '../conciliacao'
import { linhasParaTransacoes, parseCSVLinhas, parseOFX } from '../importacao'
import type { Lancamento } from '../types'

const previsto = (parcial: Partial<Lancamento>): Lancamento => ({
  id: 1, data: '2026-12-10', descricao: 'Aluguel', valor: 1200, tipo: 'despesa',
  categoriaId: 1, contaId: 1, status: 'previsto', ...parcial,
})

describe('encontrarLancamentoPrevisto (conciliação)', () => {
  it('casa despesa importada com previsto de mesmo valor dentro da janela de dias', () => {
    const achado = encontrarLancamentoPrevisto(
      { data: '2026-12-12', descricao: 'PAG ALUGUEL', valor: -1200 },
      [previsto({})], new Set(),
    )
    expect(achado?.id).toBe(1)
  })

  it('não casa valor diferente nem sinal trocado', () => {
    expect(encontrarLancamentoPrevisto({ data: '2026-12-10', descricao: 'x', valor: -1199 }, [previsto({})], new Set())).toBeNull()
    expect(encontrarLancamentoPrevisto({ data: '2026-12-10', descricao: 'x', valor: 1200 }, [previsto({})], new Set())).toBeNull()
  })

  it('não casa fora da janela de 6 dias', () => {
    expect(encontrarLancamentoPrevisto({ data: '2026-12-20', descricao: 'x', valor: -1200 }, [previsto({})], new Set())).toBeNull()
  })

  it('previsto já usado não casa de novo e empate prefere a data mais próxima', () => {
    const lista = [previsto({ id: 1, data: '2026-12-08' }), previsto({ id: 2, data: '2026-12-11' })]
    const tx = { data: '2026-12-12', descricao: 'x', valor: -1200 }
    expect(encontrarLancamentoPrevisto(tx, lista, new Set())?.id).toBe(2)
    expect(encontrarLancamentoPrevisto(tx, lista, new Set([2]))?.id).toBe(1)
    expect(encontrarLancamentoPrevisto(tx, lista, new Set([1, 2]))).toBeNull()
  })
})

describe('parseOFX (importação)', () => {
  it('lê transações com sinal, data e descrição', () => {
    const ofx = `<OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000<TRNAMT>-150.75<MEMO>Mercado</STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>3500.00<NAME>Salario</STMTTRN>
      <STMTTRN><DTPOSTED>20261201<TRNAMT>0<MEMO>Zerada</STMTTRN>
    </BANKTRANLIST></OFX>`
    expect(parseOFX(ofx)).toEqual([
      { data: '2026-12-10', descricao: 'Mercado', valor: -150.75 },
      { data: '2026-12-05', descricao: 'Salario', valor: 3500 },
    ])
  })
})

describe('CSV (importação)', () => {
  it('detecta ponto-e-vírgula, data brasileira e valor com vírgula decimal', () => {
    const linhas = parseCSVLinhas('Data;Descricao;Valor\n10/12/2026;Mercado;-1.234,56\n05/12/2026;Salário;3.500,00')
    const txs = linhasParaTransacoes(linhas, { colData: 0, colDescricao: 1, colValor: 2, temCabecalho: true })
    expect(txs).toEqual([
      { data: '2026-12-10', descricao: 'Mercado', valor: -1234.56 },
      { data: '2026-12-05', descricao: 'Salário', valor: 3500 },
    ])
  })

  it('ignora linhas inválidas ou zeradas', () => {
    const linhas = parseCSVLinhas('2026-12-10,Ok,-10\nlixo,Sem data,-5\n2026-12-11,Zero,0')
    const txs = linhasParaTransacoes(linhas, { colData: 0, colDescricao: 1, colValor: 2, temCabecalho: false })
    expect(txs).toEqual([{ data: '2026-12-10', descricao: 'Ok', valor: -10 }])
  })
})
