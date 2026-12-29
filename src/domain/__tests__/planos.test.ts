import { describe, expect, it } from 'vitest'
import {
  BETA_FUNDADOR,
  COBRANCA_ATIVA,
  PLANOS,
  RECURSOS_SEMPRE_GRATIS,
  TESTE_GRATIS,
  economiaAnualPct,
  linkListaDeEspera,
  planoConsultorPara,
  planoMinimoPara,
  planoPorId,
  podeUsar,
  precoConsultorMensalCentavos,
  resolverAcesso,
} from '../planos'

describe('catálogo aprovado', () => {
  it('cobrança desligada: vitrine e lista de espera, sem checkout', () => {
    expect(COBRANCA_ATIVA).toBe(false)
    expect(planoPorId('essencial').situacao).toBe('gratis')
    expect(planoPorId('familia').situacao).toBe('lista-de-espera')
    expect(planoPorId('familia-conectada').situacao).toBe('em-breve')
  })

  it('preços e limites aprovados, em centavos', () => {
    expect(planoPorId('essencial')).toMatchObject({ precoMensalCentavos: null, limitePessoas: 1 })
    expect(planoPorId('familia')).toMatchObject({
      precoMensalCentavos: 2490,
      precoAnualCentavos: 19990,
      limitePessoas: 5,
    })
    expect(planoPorId('familia-conectada')).toMatchObject({
      precoMensalCentavos: 3990,
      precoAnualCentavos: 35990,
    })
    expect(planoPorId('consultor-inicial')).toMatchObject({ precoMensalCentavos: 7990, limiteFamilias: 10 })
    expect(planoPorId('consultor-profissional')).toMatchObject({ precoMensalCentavos: 14990, limiteFamilias: 30 })
    expect(planoPorId('consultor-escritorio')).toMatchObject({ precoMensalCentavos: 29990, limiteFamilias: 100 })
    expect(BETA_FUNDADOR).toMatchObject({ vagas: 100, precoPrimeiroAnoCentavos: 9990 })
    expect(TESTE_GRATIS).toEqual({ dias: 14, pedeCartao: false })
  })

  it('anual do Família economiza contra 12× o mensal', () => {
    expect(economiaAnualPct(planoPorId('familia'))).toBe(33)
    expect(economiaAnualPct(planoPorId('essencial'))).toBeNull()
    expect(economiaAnualPct(planoPorId('consultor-inicial'))).toBeNull()
  })

  it('consultor: degrau mais barato e extra acima de 100', () => {
    expect(precoConsultorMensalCentavos(0)).toBe(7990)
    expect(precoConsultorMensalCentavos(10)).toBe(7990)
    expect(precoConsultorMensalCentavos(11)).toBe(14990)
    expect(precoConsultorMensalCentavos(30)).toBe(14990)
    expect(precoConsultorMensalCentavos(31)).toBe(29990)
    expect(precoConsultorMensalCentavos(100)).toBe(29990)
    expect(precoConsultorMensalCentavos(101)).toBe(29990 + 290)
    expect(precoConsultorMensalCentavos(150)).toBe(29990 + 50 * 290)
    expect(planoConsultorPara(10)).toBe('consultor-inicial')
    expect(planoConsultorPara(30)).toBe('consultor-profissional')
    expect(planoConsultorPara(500)).toBe('consultor-escritorio')
  })

  it('todo plano inclui o sempre-grátis; Família inclui o Essencial', () => {
    for (const plano of PLANOS) {
      for (const recurso of RECURSOS_SEMPRE_GRATIS) {
        expect(plano.recursos, `${plano.id} sem ${recurso}`).toContain(recurso)
      }
    }
    for (const recurso of planoPorId('essencial').recursos) {
      expect(planoPorId('familia').recursos).toContain(recurso)
    }
  })
})

describe('travas preparadas, sem bloquear o uso atual', () => {
  it('com cobrança desligada, tudo que existe hoje fica liberado para qualquer um', () => {
    const acesso = resolverAcesso()
    expect(acesso.origem).toBe('cobranca-desligada')
    expect(podeUsar('familia-compartilhada')).toBe(true)
    expect(podeUsar('painel-consultor')).toBe(true)
    expect(podeUsar('mcp-com-aprovacao')).toBe(true)
    // Nem Vitor/Nicole nem ninguém novo é travado nesta fase.
    expect(podeUsar('pluggy-passport-proprio', { planoAtual: 'essencial' })).toBe(true)
  })

  it('conexão comercial inexistente nunca é liberada nem vendida como existente', () => {
    expect(podeUsar('conexao-bancaria-comercial')).toBe(false)
    expect(podeUsar('conexao-bancaria-comercial', { cobrancaAtiva: true, fundador: true })).toBe(false)
    expect(podeUsar('conexao-bancaria-comercial', { cobrancaAtiva: true, planoAtual: 'familia-conectada' })).toBe(false)
    expect(planoMinimoPara('conexao-bancaria-comercial')).toBeNull()
  })

  it('segurança/exportar/excluir/MFA/privacidade são grátis até no Essencial com cobrança', () => {
    for (const recurso of RECURSOS_SEMPRE_GRATIS) {
      expect(podeUsar(recurso, { cobrancaAtiva: true })).toBe(true)
      expect(planoMinimoPara(recurso)).toBeNull()
    }
  })

  it('com cobrança (futuro): fundador, admin e legado nunca travam', () => {
    expect(resolverAcesso({ cobrancaAtiva: true, fundador: true }).origem).toBe('fundador')
    expect(resolverAcesso({ cobrancaAtiva: true, admin: true }).origem).toBe('admin')
    expect(podeUsar('painel-consultor', { cobrancaAtiva: true, fundador: true })).toBe(true)
    const legado = resolverAcesso({ cobrancaAtiva: true, acessoLegado: true })
    expect(legado).toMatchObject({ planoEfetivo: 'familia', origem: 'legado' })
    expect(podeUsar('familia-compartilhada', { cobrancaAtiva: true, acessoLegado: true })).toBe(true)
  })

  it('com cobrança (futuro): assinatura, teste vigente e consultor pagante', () => {
    expect(podeUsar('widgets', { cobrancaAtiva: true, planoAtual: 'familia' })).toBe(true)
    expect(podeUsar('widgets', { cobrancaAtiva: true, planoAtual: 'essencial' })).toBe(false)
    expect(podeUsar('lancamentos-ilimitados', { cobrancaAtiva: true })).toBe(true)
    expect(podeUsar('academia-completa', { cobrancaAtiva: true })).toBe(false)
    expect(podeUsar('academia-basica', { cobrancaAtiva: true })).toBe(true)

    const agora = new Date('2027-01-15T12:00:00Z')
    expect(podeUsar('widgets', { cobrancaAtiva: true, testeAte: '2027-01-29T12:00:00Z', agora })).toBe(true)
    expect(podeUsar('widgets', { cobrancaAtiva: true, testeAte: '2027-01-01T12:00:00Z', agora })).toBe(false)

    // Família de consultor pagante ganha o Família sem pagar duas vezes.
    const viaConsultor = resolverAcesso({ cobrancaAtiva: true, consultorPaganteVinculado: true })
    expect(viaConsultor).toMatchObject({ planoEfetivo: 'familia', origem: 'consultor' })
    expect(podeUsar('painel-consultor', { cobrancaAtiva: true, consultorPaganteVinculado: true })).toBe(false)
  })

  it('plano mínimo de cada recurso', () => {
    expect(planoMinimoPara('orcamento')).toBe('essencial')
    expect(planoMinimoPara('familia-compartilhada')).toBe('familia')
    expect(planoMinimoPara('painel-consultor')).toBe('consultor-inicial')
  })
})

describe('lista de espera honesta', () => {
  it('é um mailto sem compromisso, sem checkout e sem prometer preço', () => {
    const link = linkListaDeEspera('familia', 'contato@exemplo.com')
    expect(link.startsWith('mailto:contato@exemplo.com?')).toBe(true)
    const texto = decodeURIComponent(link)
    expect(texto).toContain('Lista de espera — plano Família')
    expect(texto).toContain('não é uma contratação')
    expect(texto).toContain('não reserva preço')
    expect(texto).not.toMatch(/checkout|cartão de crédito|pague/i)
  })
})
