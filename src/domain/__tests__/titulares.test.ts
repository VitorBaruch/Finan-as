import { describe, expect, it } from 'vitest'
import {
  ehTitularCasal,
  listarTitulares,
  migrarDivisaoPersonalizada,
  migrarPercentuais,
  migrarTitularDaLinha,
  resolverNomeTitular,
  titularPrincipal,
  validarNomeTitular,
} from '../titulares'
import { titularesDisponiveis } from '../reports'
import type { ContaFinanceira, Lancamento, LancamentoRecorrente } from '../types'

const contas: ContaFinanceira[] = [
  { id: 12, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0, cor: '#000', titular: 'Vitor' },
  { id: 29, nome: 'MeuPluggy (Pluggy)', tipo: 'corrente', saldoInicial: 0, cor: '#000', titular: 'Vitor Baruch' },
  { id: 27, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#000' },
]
const lancamentos: Lancamento[] = [
  { id: 1, data: '2026-12-01', descricao: 'Mercado', valor: 100, tipo: 'despesa', contaId: 12, status: 'realizado', titular: 'Nicole' },
  { id: 2, data: '2026-12-02', descricao: 'Luz', valor: 80, tipo: 'despesa', contaId: 27, status: 'realizado', titular: 'Casal' },
  {
    id: 3, data: '2026-12-03', descricao: 'Aluguel', valor: 1000, tipo: 'despesa', contaId: 29,
    status: 'realizado', divisaoPersonalizada: [
      { titular: 'Vitor', percentual: 60 },
      { titular: 'Nicole', percentual: 40 },
    ],
  },
]
const recorrentes: LancamentoRecorrente[] = [
  { id: 1, descricao: 'Internet', valor: 150, tipo: 'despesa', categoriaId: 1, contaId: 12, titular: 'Vitor', diaDoMes: 10, dataInicio: '2026-12-10', ativo: true },
]

describe('titulares — lista e cadastro', () => {
  it('une cadastro e uso, sem o Casal especial, com contagens', () => {
    const lista = listarTitulares(
      [{ id: 1, nome: 'Vitor Baruch', principal: true }, { id: 2, nome: 'Nicole' }],
      contas, lancamentos, recorrentes,
    )
    expect(lista.map((t) => t.nome)).toEqual(['Vitor Baruch', 'Nicole', 'Vitor'])
    const vitor = lista.find((t) => t.nome === 'Vitor')!
    expect(vitor.soEmUso).toBe(true)
    expect(vitor.contas).toBe(1)
    expect(vitor.lancamentos).toBe(1) // divisão personalizada
    expect(vitor.recorrentes).toBe(1)
    expect(lista[0].principal).toBe(true)
  })

  it('titularesDisponiveis não inclui Casal nem duplica grafia', () => {
    expect(titularesDisponiveis(contas, lancamentos, [{ id: 2, nome: 'Nicole' }])).toEqual([
      'Nicole', 'Vitor', 'Vitor Baruch',
    ])
  })

  it('principal configurado é o padrão', () => {
    expect(titularPrincipal([{ nome: 'Nicole' }, { nome: 'Vitor Baruch', principal: true }])).toBe('Vitor Baruch')
    expect(titularPrincipal([])).toBeNull()
  })

  it('validação barra vazio, Casal e duplicado sem caixa/acento', () => {
    expect(validarNomeTitular('  ', [])).toMatch(/Escreva/)
    expect(validarNomeTitular('casal', [])).toMatch(/especial/)
    expect(validarNomeTitular('vitor baruch', ['Vitor Baruch'])).toMatch(/Já existe/)
    expect(validarNomeTitular('Vitor Baruch', ['Vitor Baruch'], 'Vitor Baruch')).toBeNull()
    expect(validarNomeTitular('Mãe', ['Nicole'])).toBeNull()
    expect(ehTitularCasal('CÁSAL')).toBe(true)
  })
})

describe('titulares — migração de nome', () => {
  const migracoes = [{ de: 'Vitor', para: 'Vitor Baruch' }]

  it('renomear resolve em conta, lançamento, recorrente e divisão', () => {
    expect(migrarTitularDaLinha(contas[0], migracoes)?.titular).toBe('Vitor Baruch')
    expect(migrarTitularDaLinha(recorrentes[0], migracoes)?.titular).toBe('Vitor Baruch')
    expect(migrarDivisaoPersonalizada(lancamentos[2].divisaoPersonalizada, migracoes)).toEqual([
      { titular: 'Vitor Baruch', percentual: 60 },
      { titular: 'Nicole', percentual: 40 },
    ])
    // Linha sem o nome antigo não muda.
    expect(migrarTitularDaLinha(contas[1], migracoes)).toBeNull()
    expect(migrarTitularDaLinha(contas[2], migracoes)).toBeNull()
  })

  it('excluir sem destino deixa sem titular; divisão cai em Casal somando 100%', () => {
    const excluir = [{ de: 'Vitor', para: null }]
    expect(migrarTitularDaLinha(contas[0], excluir)?.titular).toBeUndefined()
    expect(
      migrarDivisaoPersonalizada(
        [{ titular: 'Vitor', percentual: 60 }, { titular: 'Casal', percentual: 40 }],
        excluir,
      ),
    ).toEqual([{ titular: 'Casal', percentual: 100 }])
  })

  it('excluir movendo para outro titular funde a divisão sem perder percentual', () => {
    expect(
      migrarDivisaoPersonalizada(lancamentos[2].divisaoPersonalizada, [{ de: 'Vitor', para: 'Nicole' }]),
    ).toEqual([{ titular: 'Nicole', percentual: 100 }])
  })

  it('cadeia de renomeações resolve até o nome final, sem travar em ciclo', () => {
    const cadeia = [
      { de: 'Vitor', para: 'Vitor Baruch' },
      { de: 'Vitor Baruch', para: 'Vitor B.' },
    ]
    expect(resolverNomeTitular('vitor', cadeia)).toBe('Vitor B.')
    expect(resolverNomeTitular('Nicole', cadeia)).toBe('Nicole')
    expect(resolverNomeTitular(null, cadeia)).toBeNull()
    expect(resolverNomeTitular('Casal', cadeia)).toBe('Casal')
    const ciclo = [{ de: 'A', para: 'B' }, { de: 'B', para: 'A' }]
    expect(resolverNomeTitular('A', ciclo)).toBe('A') // ciclo: volta ao nome original, sem travar
  })

  it('percentuais da divisão acompanham o nome novo', () => {
    expect(migrarPercentuais({ Vitor: 60, Nicole: 40 }, migracoes)).toEqual({
      'Vitor Baruch': 60,
      Nicole: 40,
    })
    expect(migrarPercentuais({ Vitor: 60 }, [{ de: 'Vitor', para: null }])).toEqual({})
  })
})
