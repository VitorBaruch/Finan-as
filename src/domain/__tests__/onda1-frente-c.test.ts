import { describe, expect, it } from 'vitest'
import {
  atalhosVisiveis,
  moverAtalho,
  normalizarAtalhos,
  textoDoAtalho,
  type AtalhoPersonalizado,
} from '../atalhosLancamento'
import {
  analisarLinhasApp,
  impressaoDigitalLinha,
  sugerirCategoriaParaNome,
  sugerirContaParaNome,
  tipoContaProvavel,
} from '../importacaoApps'
import {
  montarResumoSemanal,
  prepararEmailResumoSemanalBrevo,
  textoResumoSemanal,
} from '../resumoSemanal'
import { classificarCompartilhado } from '../compartilhamento'
import type { ContaFinanceira, Lancamento } from '../types'

const contas: ContaFinanceira[] = [
  { id: 1, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0, cor: '#000' },
  { id: 2, nome: 'Cartão Nubank', tipo: 'cartao', saldoInicial: 0, cor: '#000' },
  { id: 3, nome: 'Conta secreta', tipo: 'corrente', saldoInicial: 0, cor: '#000', privadoDe: 'outra-pessoa' },
]

describe('atalhos personalizáveis', () => {
  const atalhos: AtalhoPersonalizado[] = [
    { id: 'a', nome: 'Mercado', descricao: 'Mercado', valor: 180, tipo: 'despesa', contaId: 1, categoriaId: 10, escopo: 'familia', ordem: 0 },
    { id: 'b', nome: 'Uber da Nicole', descricao: 'Uber', tipo: 'despesa', contaId: 1, categoriaId: 11, escopo: 'pessoa', pessoa: 'Nicole', ordem: 1 },
    { id: 'c', nome: 'Secreto', descricao: 'Secreto', tipo: 'despesa', contaId: 3, categoriaId: 10, escopo: 'familia', ordem: 2 },
  ]

  it('escopo pessoa só aparece para a pessoa; conta privada de outro some', () => {
    expect(atalhosVisiveis(atalhos, contas, { titularAtual: 'Vitor', usuarioId: 'eu' }).map((a) => a.id)).toEqual(['a'])
    expect(atalhosVisiveis(atalhos, contas, { titularAtual: 'Nicole', usuarioId: 'eu' }).map((a) => a.id)).toEqual(['a', 'b'])
    expect(atalhosVisiveis(atalhos, contas, { usuarioId: 'outra-pessoa', gerenciando: true }).map((a) => a.id)).toEqual(['a', 'b', 'c'])
  })

  it('normaliza lixo sem inventar atalho e move de posição', () => {
    expect(normalizarAtalhos({ atalhos: [{ id: 'x' }, null, atalhos[0]] })).toHaveLength(1)
    expect(moverAtalho(atalhos, 'b', -1).map((a) => a.id)).toEqual(['b', 'a', 'c'])
    expect(textoDoAtalho(atalhos[0])).toBe('Mercado 180,00')
  })
})

describe('importar Mobills/Organizze/planilha', () => {
  it('lê exportação estilo Mobills com tipo, conta e categoria', () => {
    const analise = analisarLinhasApp(
      [
        ['Data', 'Descrição', 'Valor', 'Tipo', 'Conta', 'Categoria'],
        ['02/12/2026', 'Mercado', '180,50', 'Despesa', 'Nubank', 'Alimentação'],
        ['05/12/2026', 'Salário', '3.260,00', 'Receita', 'Nubank', 'Salário'],
        ['linha ruim', 'X', '10', 'Despesa', 'Nubank', 'Outros'],
      ],
      'mobills.csv',
      '2026-12-29',
    )
    expect(analise?.origem).toBe('mobills')
    expect(analise?.linhas).toHaveLength(2)
    expect(analise?.linhas[0].valor).toBe(-180.5)
    expect(analise?.linhas[1].valor).toBe(3260)
    expect(analise?.ignoradas).toHaveLength(1)
    expect(analise?.ignoradas[0].motivo).toContain('data')
  })

  it('lê Organizze com cartão e situação pendente virando previsto', () => {
    const analise = analisarLinhasApp(
      [
        ['Data', 'Descrição', 'Categoria', 'Conta', 'Cartão', 'Valor', 'Situação'],
        ['10/01/2027', 'Streaming', 'Lazer', '', 'Cartão Nubank', '39,90', 'Pendente'],
        ['01/12/2026', 'Padaria', 'Alimentação', 'Nubank', '', '25,00', 'Pago'],
      ],
      'organizze.csv',
      '2026-12-29',
    )
    expect(analise?.origem).toBe('organizze')
    expect(analise?.linhas[0]).toMatchObject({ status: 'previsto', cartaoNome: 'Cartão Nubank', valor: -39.9 })
    expect(analise?.linhas[1].status).toBe('realizado')
  })

  it('sugere conta/cartão e categoria por nome, sem cruzar tipo', () => {
    expect(sugerirContaParaNome('nubank', false, contas)).toBe(1)
    expect(sugerirContaParaNome('Cartão Nubank', true, contas)).toBe(2)
    expect(sugerirContaParaNome('Itaú', false, contas)).toBeNull()
    expect(
      sugerirCategoriaParaNome('Alimentação · Mercado', 'despesa', [
        { id: 7, nome: 'Mercado', tipo: 'despesa', grupo: 'Casa', cor: '#000', ordem: 1 },
      ]),
    ).toBe(7)
    expect(tipoContaProvavel('Cartão Visa', false)).toBe('cartao')
  })

  it('impressão digital pega linha repetida no arquivo', () => {
    const analise = analisarLinhasApp(
      [
        ['Data', 'Descrição', 'Valor', 'Conta', 'Categoria'],
        ['02/12/2026', 'Mercado', '-10,00', 'Nubank', 'Alimentação'],
        ['02/12/2026', 'Mercado', '-10,00', 'Nubank', 'Alimentação'],
      ],
      'planilha.csv',
      '2026-12-29',
    )
    expect(impressaoDigitalLinha(analise!.linhas[0])).toBe(impressaoDigitalLinha(analise!.linhas[1]))
  })
})

describe('resumo semanal', () => {
  const lancamentos: Lancamento[] = [
    { id: 1, data: '2026-12-28', descricao: 'Salário', valor: 3000, tipo: 'receita', categoriaId: 1, contaId: 1, status: 'realizado' },
    { id: 2, data: '2026-12-28', descricao: 'Mercado', valor: 400, tipo: 'despesa', categoriaId: 2, contaId: 1, status: 'realizado' },
    { id: 3, data: '2026-12-20', descricao: 'Luz', valor: 150, tipo: 'despesa', categoriaId: 2, contaId: 1, status: 'previsto' },
    { id: 4, data: '2027-01-02', descricao: 'Aluguel', valor: 1000, tipo: 'despesa', categoriaId: 2, contaId: 1, status: 'previsto' },
    { id: 5, data: '2026-12-28', descricao: 'Privado meu', valor: 999, tipo: 'despesa', categoriaId: 2, contaId: 1, status: 'realizado', privadoDe: 'eu' },
    { id: 6, data: '2026-12-28', descricao: 'Privado dela', valor: 888, tipo: 'despesa', categoriaId: 2, contaId: 3, status: 'realizado' },
    { id: 7, data: '2026-12-28', descricao: 'Transferência', valor: 500, tipo: 'transferencia', contaId: 1, contaDestinoId: 2, status: 'realizado' },
  ]
  const base = {
    lancamentos,
    contas,
    categorias: [
      { id: 1, nome: 'Salário', tipo: 'receita' as const, grupo: 'Renda', cor: '#000', ordem: 1 },
      { id: 2, nome: 'Casa', tipo: 'despesa' as const, grupo: 'Casa', cor: '#000', ordem: 2 },
    ],
    orcamentos: [{ id: 1, categoriaId: 2, valorLimite: 300 }],
    recorrentes: [
      { id: 9, descricao: 'Streaming', valor: 39.9, tipo: 'despesa' as const, categoriaId: 2, contaId: 2, diaDoMes: 10, dataInicio: '2026-01-10', ativo: true },
    ],
    hoje: '2026-12-29',
    usuarioId: 'eu',
  }

  it('entrou/saiu sem transferência e sem privado de outra pessoa', () => {
    const resumo = montarResumoSemanal({ ...base, incluirPrivadoProprio: true })
    expect(resumo.entrou).toBe(3000)
    expect(resumo.saiu).toBe(1399) // mercado + privado meu; privado dela fora
    expect(resumo.vencidas).toHaveLength(1)
    expect(resumo.aVencer.map((c) => c.descricao)).toEqual(['Aluguel'])
    expect(resumo.assinaturas.custoMensal).toBe(39.9)
    expect(resumo.orcamento.categoriasEstouradas).toEqual(['Casa'])
    expect(resumo.acaoSugerida).toContain('Luz')
  })

  it('versão de e-mail não carrega nenhum privado e Brevo é só payload', () => {
    const resumo = montarResumoSemanal({ ...base, incluirPrivadoProprio: false })
    expect(resumo.saiu).toBe(400)
    const email = prepararEmailResumoSemanalBrevo(resumo)
    expect(email.payload.tags).toContain('resumo-semanal')
    expect(email.payload.textContent).toBe(textoResumoSemanal(resumo))
    expect(email.payload.htmlContent).not.toContain('Privado')
    expect(email.pendencias.length).toBeGreaterThan(0)
  })
})

describe('classificar compartilhado', () => {
  const base = { titulo: '', texto: '', url: '', arquivos: [], recebidoEm: '2026-12-29T00:00:00Z' }
  it('planilha vai para importação, imagem para comprovante, texto para lançamento', () => {
    expect(
      classificarCompartilhado({ ...base, arquivos: [{ nome: 'mobills.xlsx', tipoMime: '', tamanho: 100 }] }).destino,
    ).toBe('importacao')
    expect(
      classificarCompartilhado({ ...base, arquivos: [{ nome: 'recibo.jpg', tipoMime: 'image/jpeg', tamanho: 100 }] }).destino,
    ).toBe('comprovante')
    expect(classificarCompartilhado({ ...base, texto: 'Uber 25,90' }).destino).toBe('texto')
    expect(classificarCompartilhado(base).destino).toBe('vazio')
  })

  it('arquivo grande demais é avisado e não entra', () => {
    const resultado = classificarCompartilhado({
      ...base,
      arquivos: [{ nome: 'video.mp4', tipoMime: 'video/mp4', tamanho: 50 * 1024 * 1024 }],
    })
    expect(resultado.destino).toBe('vazio')
    expect(resultado.avisos[0]).toContain('10 MB')
  })
})
