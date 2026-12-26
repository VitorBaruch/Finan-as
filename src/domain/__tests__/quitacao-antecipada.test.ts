import { describe, expect, it } from 'vitest'
import { analisarQuitacaoAntecipada, taxaImplicitaMensal } from '../quitacaoAntecipada'
import type { Categoria, ContaFinanceira, Lancamento, LancamentoRecorrente } from '../types'

// Exemplo do Vitor: Carro R$ 500/mês, 3 parcelas restantes, total R$ 1.500.
const hoje = new Date(2026, 11, 26) // 26/12/2026
const conta: ContaFinanceira = { id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 5000, cor: '#000' }
const carro: LancamentoRecorrente = {
  id: 10,
  descricao: 'Carro',
  valor: 500,
  tipo: 'despesa',
  categoriaId: 2,
  contaId: 1,
  diaDoMes: 10,
  dataInicio: '2026-10-10',
  totalParcelas: 6, // out, nov, dez pagas; jan, fev, mar restantes
  ativo: true,
}
const categorias: Categoria[] = [
  { id: 1, nome: 'Moradia', tipo: 'despesa', grupo: 'Casa', cor: '#000', ordem: 1, essencial: true },
  { id: 2, nome: 'Transporte', tipo: 'despesa', grupo: 'Casa', cor: '#000', ordem: 2 },
]
const pagas: Lancamento[] = [1, 2, 3].map((n) => ({
  id: n,
  data: `2026-${String(9 + n).padStart(2, '0')}-10`,
  descricao: `Carro (${n}/6)`,
  valor: 500,
  tipo: 'despesa',
  categoriaId: 2,
  contaId: 1,
  status: 'realizado',
  recorrenteId: 10,
  numeroParcela: n,
}))
const salario: Lancamento = {
  id: 99,
  data: '2027-01-15',
  descricao: 'Salário',
  valor: 3000,
  tipo: 'receita',
  categoriaId: 3,
  contaId: 1,
  status: 'previsto',
}

const aluguel: LancamentoRecorrente = {
  id: 11, descricao: 'Aluguel', valor: 1000, tipo: 'despesa', categoriaId: 1,
  contaId: 1, diaDoMes: 5, dataInicio: '2026-01-05', ativo: true,
}

function analisar(opcoes = {}, lancamentos: Lancamento[] = [...pagas, salario], saldo = 5000) {
  return analisarQuitacaoAntecipada(
    carro,
    [{ ...conta, saldoInicial: saldo }],
    lancamentos,
    categorias,
    [carro, aluguel],
    [],
    opcoes,
    hoje,
  )!
}

describe('quitação antecipada — Carro 500 × 3', () => {
  it('sem desconto: paga 1500 hoje, libera 500/mês por 3 meses', () => {
    const a = analisar()
    expect(a.parcelasRestantes).toBe(3)
    expect(a.valorTotalRestante).toBe(1500)
    expect(a.valorAPagarHoje).toBe(1500)
    expect(a.caixaLiberadoTotal).toBe(1500)
    expect(a.alivioPorDia).toBeCloseTo(16.67, 2)
    const liberados = a.meses.filter((m) => m.caixaLiberado > 0)
    expect(liberados).toHaveLength(3)
    expect(liberados.every((m) => m.caixaLiberado === 500)).toBe(true)
  })

  it('mês a mês usa dados reais: salário entra nos dois cenários e no fim empatam sem desconto', () => {
    const a = analisar()
    const ultimo = a.meses[a.meses.length - 1]
    expect(ultimo.diferenca).toBeCloseTo(0, 2)
    // No começo, quitar deixa o saldo menor (pagou tudo de uma vez).
    expect(a.meses[0].diferenca).toBeLessThan(0)
  })

  it('guardar rendendo ganha de quitar sem desconto; desconto mínimo é pequeno e positivo', () => {
    const a = analisar({ rendimentoMensalPercentual: 0.5 })
    expect(a.sobraSeGuardar).toBeGreaterThan(0)
    expect(a.descontoMinimoPercentual).toBeGreaterThan(0)
    expect(a.descontoMinimoPercentual).toBeLessThan(2)
    expect(a.veredito.tipo).toBe('alivio-sem-ganho')
  })

  it('desconto acima do equilíbrio faz valer pelo desconto', () => {
    const a = analisar({ descontoPercentual: 10 })
    expect(a.descontoValor).toBe(150)
    expect(a.valorAPagarHoje).toBe(1350)
    expect(a.sobraSeGuardar).toBeLessThan(0)
    expect(a.veredito.tipo).toBe('vale-pelo-desconto')
    const ultimo = a.meses[a.meses.length - 1]
    expect(ultimo.diferenca).toBeCloseTo(150, 2)
  })

  it('saldo apertado: alerta de reserva e veredito não vale', () => {
    const a = analisar({}, [...pagas, salario], 3100) // saldo hoje 1600 (3100 − 3 parcelas pagas)
    expect(a.saldoDepois).toBeCloseTo(100, 2)
    expect(a.reservaComprometida).toBe(true)
    expect(a.diasFolegoDepois).toBeLessThan(a.diasFolegoAntes)
    expect(a.veredito.tipo).toBe('nao-vale')
    expect(a.veredito.motivos.join(' ')).toContain('Atenção')
  })

  it('antecipar só a última parcela: paga 500, libera o último mês', () => {
    const a = analisar({ parcelasAntecipar: 1 })
    expect(a.parcelasAntecipadas).toBe(1)
    expect(a.valorAPagarHoje).toBe(500)
    const liberados = a.meses.filter((m) => m.caixaLiberado > 0)
    expect(liberados).toHaveLength(1)
    expect(liberados[0].chave).toBe('2027-03')
    expect(a.opcoesParciais.map((o) => o.parcelas)).toEqual([1, 2])
  })

  it('taxa escondida a partir do preço à vista', () => {
    // 6 × 500 = 3000; à vista 2700 => juros de 300 no parcelamento.
    const a = analisar({ valorAVistaOriginal: 2700 })
    expect(a.jurosTotaisParcelamento).toBe(300)
    expect(a.taxaImplicitaMensalPercentual).toBeGreaterThan(3)
    expect(a.taxaImplicitaMensalPercentual).toBeLessThan(4)
    expect(taxaImplicitaMensal(3000, 500, 6)).toBe(0)
    expect(taxaImplicitaMensal(0, 500, 6)).toBeNull()
  })

  it('sem preço à vista não inventa taxa', () => {
    const a = analisar()
    expect(a.taxaImplicitaMensalPercentual).toBeNull()
  })
})
