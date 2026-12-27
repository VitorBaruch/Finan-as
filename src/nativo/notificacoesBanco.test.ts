import { describe, expect, it } from 'vitest'
import type { Categoria, Lancamento, RegraCategorizacao } from '../domain/types'
import {
  categorizarNotificacaoBanco,
  extrairTransacaoDeNotificacao,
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
