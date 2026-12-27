import { describe, expect, it } from 'vitest'
import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  RegraCategorizacao,
} from '../domain/types'
import {
  categorizarNotificacaoBanco,
  ehProvisorioNotificacao,
  encontrarJaLancadoNotificacao,
  extrairTransacaoDeNotificacao,
  montarLancamentoProvisorio,
  sugerirContaNotificacao,
  TAG_ORIGEM_NOTIFICACAO_BANCO,
  TAG_PROVISORIO_AGUARDANDO_PLUGGY,
  type TransacaoNotificacaoExtraida,
} from './notificacoesBanco'

describe('extrairTransacaoDeNotificacao', () => {
  it('extrai compra do Nubank com valor em reais e estabelecimento limpo', () => {
    const r = extrairTransacaoDeNotificacao({
      id: '1',
      pacote: 'com.nu.production',
      titulo: 'Compra no crédito aprovada',
      texto: 'Compra de R$ 84,50 aprovada em SUPERMERCADO EXTRA no cartão final 1234',
      recebidoEm: 1700000000000,
    })

    expect(r).not.toBeNull()
    expect(r?.banco).toBe('Nubank')
    expect(r?.valor).toBe(84.5)
    expect(r?.tipo).toBe('despesa')
    expect(r?.estabelecimento).toBe('SUPERMERCADO EXTRA')
  })

  it('extrai Pix recebido como receita com milhar', () => {
    const r = extrairTransacaoDeNotificacao({
      id: '2',
      pacote: 'com.itau',
      titulo: 'Pix recebido',
      texto: 'Você recebeu um Pix de R$ 1.250,00 de MARIA OLIVEIRA',
      recebidoEm: 1700000000000,
    })

    expect(r).not.toBeNull()
    expect(r?.banco).toBe('Itaú')
    expect(r?.valor).toBe(1250)
    expect(r?.tipo).toBe('receita')
    expect(r?.estabelecimento).toBe('MARIA OLIVEIRA')
  })

  it('bloqueia absolutamente apps de conversa pessoal (WhatsApp, Telegram, SMS)', () => {
    for (const pacote of ['com.whatsapp', 'org.telegram.messenger', 'com.google.android.apps.messaging']) {
      const r = extrairTransacaoDeNotificacao({
        id: '3',
        pacote,
        titulo: 'João',
        texto: 'Te mandei R$ 50,00 no almoço',
        recebidoEm: 1700000000000,
      })
      expect(r).toBeNull()
    }
  })

  it('ignora notificação promocional do banco sem valor monetário', () => {
    const r = extrairTransacaoDeNotificacao({
      id: '4',
      pacote: 'com.nu.production',
      titulo: 'Novidade no app',
      texto: 'Confira as dicas para organizar seu cartão',
      recebidoEm: 1700000000000,
    })
    expect(r).toBeNull()
  })
})

describe('categorizarNotificacaoBanco', () => {
  it('entrega a transação ao motor existente de categorização', () => {
    const categorias: Categoria[] = [
      { id: 10, nome: 'Mercado', tipo: 'despesa', cor: '#16a34a', grupo: 'essencial', ordem: 1 },
      { id: 11, nome: 'Transporte', tipo: 'despesa', cor: '#2563eb', grupo: 'essencial', ordem: 2 },
    ]
    const regras: RegraCategorizacao[] = [
      { id: 1, palavraChave: 'uber', categoriaId: 11, ativa: true },
    ]
    const historico: Lancamento[] = []

    const transacao = extrairTransacaoDeNotificacao({
      id: '5',
      pacote: 'br.com.intermedium',
      titulo: 'Compra no débito',
      texto: 'Compra de R$ 27,90 aprovada em UBER TRIP',
      recebidoEm: 1700000000000,
    })!

    const res = categorizarNotificacaoBanco(transacao, { categorias, regras, historico })
    expect(res.sugestaoCategoria.categoriaId).toBe(11)
    expect(res.sugestaoCategoria.nivel).toBe('certa')
  })
})

describe('extração: Pix recebido, meio e não-movimento', () => {
  const base = { pacote: 'com.nu.production', recebidoEm: new Date('2026-12-20T12:00:00').getTime() }

  it('Pix recebido com contraparte depois do valor vira receita pix', () => {
    const r = extrairTransacaoDeNotificacao({
      ...base,
      id: 'pix1',
      titulo: 'Pix recebido',
      texto: 'Pix recebido de R$ 300,00 de JOAO SANTOS',
    })
    expect(r).toMatchObject({ valor: 300, tipo: 'receita', meio: 'pix', estabelecimento: 'JOAO SANTOS' })
  })

  it('transferência recebida com contraparte antes do valor', () => {
    const r = extrairTransacaoDeNotificacao({
      ...base,
      id: 'pix2',
      titulo: 'Transferência recebida',
      texto: 'Transferência recebida de MARIA OLIVEIRA no valor de R$ 1.000,00',
    })
    expect(r).toMatchObject({ valor: 1000, tipo: 'receita', estabelecimento: 'MARIA OLIVEIRA' })
  })

  it('Pix enviado é despesa com destinatário; compra no crédito é meio credito', () => {
    const enviado = extrairTransacaoDeNotificacao({
      ...base,
      id: 'pix3',
      titulo: 'Pix enviado',
      texto: 'Você enviou um Pix de R$ 120,00 para MARIA SILVA',
    })
    expect(enviado).toMatchObject({ valor: 120, tipo: 'despesa', meio: 'pix', estabelecimento: 'MARIA SILVA' })

    const credito = extrairTransacaoDeNotificacao({
      ...base,
      id: 'c1',
      titulo: 'Compra no crédito aprovada',
      texto: 'Compra de R$ 84,50 aprovada em SUPERMERCADO EXTRA',
    })
    expect(credito?.meio).toBe('credito')
  })

  it('saldo, limite, fatura e Pix agendado não são movimento', () => {
    for (const [titulo, texto] of [
      ['Seu saldo', 'Saldo atual de R$ 2.500,00'],
      ['Limite disponível', 'Você tem R$ 900,00 de limite'],
      ['Fatura fechada', 'Sua fatura de R$ 1.200,00 vence dia 10'],
      ['Pix agendado', 'Pix agendado de R$ 200,00 para MARIA SILVA'],
    ]) {
      expect(extrairTransacaoDeNotificacao({ ...base, id: titulo, titulo, texto })).toBeNull()
    }
  })
})

describe('coexistência com o Pluggy (provisório confirmado)', () => {
  const recebidoEm = new Date('2026-12-20T12:00:00').getTime()
  const pixRecebido: TransacaoNotificacaoExtraida = {
    id: 'notif-1',
    pacote: 'com.nu.production',
    banco: 'Nubank',
    valor: 300,
    estabelecimento: 'JOAO SANTOS',
    tipo: 'receita',
    meio: 'pix',
    recebidoEm,
  }
  const contas: ContaFinanceira[] = [
    { id: 1, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#000' },
    { id: 2, nome: 'Nubank', tipo: 'corrente', saldoInicial: 0, cor: '#000', titular: 'Vitor' },
    { id: 3, nome: 'Nubank cartão', tipo: 'cartao', saldoInicial: 0, cor: '#000', titular: 'Vitor' },
  ]

  it('provisório entra realizado, com tags de origem/estado e id da notificação', () => {
    const lancamento = montarLancamentoProvisorio(pixRecebido, 2, 10)
    expect(lancamento).toMatchObject({
      data: '2026-12-20',
      descricao: 'JOAO SANTOS',
      valor: 300,
      tipo: 'receita',
      status: 'realizado',
      contaId: 2,
      categoriaId: 10,
    })
    expect(lancamento.tags).toEqual([TAG_ORIGEM_NOTIFICACAO_BANCO, TAG_PROVISORIO_AGUARDANDO_PLUGGY])
    expect(lancamento.observacao).toContain('notificação notif-1')
    expect(ehProvisorioNotificacao(lancamento)).toBe(true)
    // Depois da conciliação o Pluggy troca a tag de estado: origem fica.
    expect(
      ehProvisorioNotificacao({ tags: [TAG_ORIGEM_NOTIFICACAO_BANCO, 'banco-conectado'] }),
    ).toBe(false)
  })

  it('sugere a conta pelo banco e pelo meio; ambiguidade não sugere', () => {
    expect(sugerirContaNotificacao(pixRecebido, contas)).toBe(2)
    expect(sugerirContaNotificacao({ banco: 'Nubank', meio: 'credito' }, contas)).toBe(3)
    expect(sugerirContaNotificacao({ banco: 'Itaú', meio: 'pix' }, contas)).toBeNull()
    const duasCorrentes = [
      ...contas,
      { id: 4, nome: 'Nubank PJ', tipo: 'corrente' as const, saldoInicial: 0, cor: '#000' },
    ]
    expect(sugerirContaNotificacao(pixRecebido, duasCorrentes)).toBeNull()
  })

  it('dedupe reverso: Pluggy já lançou o Pix recebido, não nasce provisório', () => {
    const doPluggy: Lancamento = {
      id: 50,
      data: '2026-12-21',
      descricao: 'PIX RECEBIDO DE JOAO SANTOS',
      valor: 300,
      tipo: 'receita',
      contaId: 2,
      status: 'realizado',
      tags: ['banco-conectado'],
    }
    expect(encontrarJaLancadoNotificacao(pixRecebido, [doPluggy], 2)?.id).toBe(50)
    // Outra conta, outro tipo ou outra contraparte com concorrente: não casa.
    expect(encontrarJaLancadoNotificacao(pixRecebido, [doPluggy], 1)).toBeNull()
    expect(
      encontrarJaLancadoNotificacao(pixRecebido, [{ ...doPluggy, tipo: 'despesa' }], 2),
    ).toBeNull()
    const outraPessoa = { ...doPluggy, id: 51, descricao: 'PIX RECEBIDO DE PEDRO LIMA' }
    expect(encontrarJaLancadoNotificacao(pixRecebido, [outraPessoa, { ...outraPessoa, id: 52 }], 2)).toBeNull()
  })

  it('confirmar a mesma notificação duas vezes não duplica', () => {
    const provisorio: Lancamento = { id: 60, ...montarLancamentoProvisorio(pixRecebido, 2) }
    expect(encontrarJaLancadoNotificacao(pixRecebido, [provisorio], 2)?.id).toBe(60)
  })
})
