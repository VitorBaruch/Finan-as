import { describe, expect, it } from 'vitest'
import type { Lancamento } from '../domain/types'
import { avisosDeVencimento } from './notificacoes'

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  data: '2026-12-25',
  descricao: 'x',
  valor: 100,
  tipo: 'despesa',
  contaId: 1,
  status: 'previsto',
  ...p,
})

describe('avisosDeVencimento', () => {
  const hoje = new Date(2026, 11, 25)

  it('agrupa vencidas, hoje e amanhã em no máximo 3 avisos', () => {
    const avisos = avisosDeVencimento(
      [
        lanc({ descricao: 'Aluguel', valor: 1000, data: '2026-12-20' }),
        lanc({ descricao: 'Luz', valor: 150, data: '2026-12-25' }),
        lanc({ descricao: 'Internet', valor: 120, data: '2026-12-26' }),
        lanc({ descricao: 'Faculdade', valor: 400, data: '2026-12-30' }),
        lanc({ descricao: 'Salário', valor: 3000, tipo: 'receita', data: '2026-12-25' }),
        lanc({ descricao: 'Mercado', valor: 300, status: 'realizado', data: '2026-12-24' }),
      ],
      hoje,
    )
    expect(avisos.map((a) => a.tag)).toEqual([
      'vencimento-vencidas',
      'vencimento-hoje',
      'vencimento-amanha',
    ])
    expect(avisos[0].corpo).toContain('Aluguel')
    expect(avisos[0].corpo).toContain('1.000')
    expect(avisos[1].titulo).toContain('hoje')
    expect(avisos[2].titulo).toContain('amanhã')
  })

  it('sem contas nos grupos, nenhum aviso', () => {
    expect(avisosDeVencimento([lanc({ data: '2027-01-20' })], hoje)).toEqual([])
    expect(avisosDeVencimento([], hoje)).toEqual([])
  })

  it('resume grupo grande sem listar tudo', () => {
    const muitas = Array.from({ length: 5 }, (_, i) =>
      lanc({ descricao: `Conta ${i + 1}`, valor: 10, data: '2026-12-25' }),
    )
    const [aviso] = avisosDeVencimento(muitas, hoje)
    expect(aviso.corpo).toContain('5 contas')
    expect(aviso.corpo).toContain('e mais 2')
  })
})
