import { describe, expect, it } from 'vitest'
import {
  avisosDadoSensivel,
  buscarFaq,
  CANAL_SUPORTE,
  CHECKLIST_BETA,
  definirConsentimentoMetricas,
  FAQ_SUPORTE,
  interpretarChecklistBeta,
  interpretarMetricasLocais,
  METRICAS_LOCAIS_VAZIAS,
  prepararFeedback,
  progressoChecklistBeta,
  registrarEventoLocal,
  resumoMetricasLocais,
  STATUS_SERVICO,
  textoConviteBeta,
} from '../suporteBeta'
import { CONTATO_DADOS } from '../juridico'
import { VERSAO_APP } from '../confianca'

describe('suporte e beta — status e canal honestos', () => {
  it('canal provisório é o e-mail já existente, sem inventar CNPJ/DPO/SLA', () => {
    expect(CANAL_SUPORTE).toBe(CONTATO_DADOS)
    const tudo = STATUS_SERVICO.map((s) => `${s.titulo} ${s.texto}`).join(' ')
    expect(tudo).toContain('sem empresa nem CNPJ')
    expect(tudo).toContain('encarregado de dados (DPO) formal')
    expect(tudo).toContain('nem prazo garantido de resposta')
    expect(tudo).toContain('cobrança está desligada')
    expect(tudo).not.toMatch(/CNPJ \d|suporte 24|resposta em \d+ ?h|garantimos/i)
  })

  it('FAQ cobre demo, dados, família, banco, exportar, LGPD, planos e feedback', () => {
    const ids = FAQ_SUPORTE.map((f) => f.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'comecar',
        'local-ou-nuvem',
        'convidar-familia',
        'banco-conectado',
        'exportar-excluir',
        'privacidade-direitos',
        'planos-pagos',
        'iphone-loja',
        'whatsapp-oficial',
        'backup-externo',
        'serasa-pj-manual',
        'feedback-privacidade',
        'beta-expectativa',
      ]),
    )
    for (const item of FAQ_SUPORTE) {
      expect(item.pergunta.length, item.id).toBeGreaterThan(10)
      expect(item.resposta.length, item.id).toBeGreaterThan(60)
    }
    expect(buscarFaq('exportar')[0]?.id).toBe('exportar-excluir')
    expect(buscarFaq('demonstracao')[0]?.id).toBe('comecar')
    expect(buscarFaq('')).toHaveLength(FAQ_SUPORTE.length)
    expect(buscarFaq('xyzzy-inexistente')).toEqual([])
    expect(buscarFaq('iphone')[0]?.id).toBe('iphone-loja')
    expect(buscarFaq('whatsapp')[0]?.id).toBe('whatsapp-oficial')
    const tudoFaq = FAQ_SUPORTE.map((f) => `${f.pergunta} ${f.resposta}`).join(' ')
    expect(tudoFaq).not.toMatch(/lista de espera|em breve|app store|google play/i)
  })
})

describe('feedback preparado no aparelho, sem envio automático', () => {
  it('por padrão não leva diagnóstico nem dado financeiro; mailto só preenche', () => {
    const f = prepararFeedback({ tipo: 'erro', tela: 'Hoje', mensagem: 'O botão não respondeu.' })
    expect(f.corpo).toContain('O botão não respondeu.')
    expect(f.corpo).not.toContain('Diagnóstico')
    expect(f.corpo).not.toContain(VERSAO_APP)
    expect(f.linkEmail.startsWith(`mailto:${CONTATO_DADOS}?`)).toBe(true)
    expect(decodeURIComponent(f.linkEmail)).toContain('O botão não respondeu.')
  })

  it('diagnóstico opcional leva só versão/contexto genérico', () => {
    const f = prepararFeedback({
      tipo: 'ideia',
      mensagem: 'Queria um atalho.',
      incluirDiagnostico: true,
      demonstracao: true,
      modoSimples: true,
      online: false,
    })
    expect(f.corpo).toContain(`Versão do app: ${VERSAO_APP}`)
    expect(f.corpo).toContain('demonstração (família fictícia)')
    expect(f.corpo).toContain('offline')
    expect(f.corpo).not.toMatch(/R\$|saldo|conta corrente|@/i)
  })

  it('avisa dado sensível colado, sem bloquear nem alterar o texto', () => {
    expect(avisosDadoSensivel('meu cpf 123.456.789-09')).toHaveLength(1)
    expect(avisosDadoSensivel('senha: abc123')[0]).toContain('Nunca envie a sua senha')
    expect(avisosDadoSensivel('gastei R$ 50 no mercado')[0]).toContain('valor em reais')
    expect(avisosDadoSensivel('a tela travou ao abrir')).toEqual([])
    const f = prepararFeedback({ tipo: 'erro', mensagem: 'cpf 123.456.789-09 travou' })
    expect(f.avisos.length).toBeGreaterThan(0)
    expect(f.corpo).toContain('123.456.789-09') // quem decide apagar é a pessoa
  })

  it('limita o tamanho da mensagem e da tela', () => {
    const f = prepararFeedback({ tipo: 'duvida', tela: 'x'.repeat(200), mensagem: 'y'.repeat(5000) })
    expect(f.corpo.length).toBeLessThan(2300)
  })
})

describe('checklist beta e convite', () => {
  it('checklist começa pela demo isolada e termina no feedback', () => {
    expect(CHECKLIST_BETA[0].id).toBe('demo')
    expect(CHECKLIST_BETA[0].como).toContain('isolada')
    expect(CHECKLIST_BETA.at(-1)?.id).toBe('feedback')
    expect(progressoChecklistBeta({ demo: true, hoje: true })).toEqual({
      feitos: 2,
      total: CHECKLIST_BETA.length,
    })
  })

  it('estado guardado ignora ids desconhecidos e lixo', () => {
    expect(interpretarChecklistBeta('{"demo":true,"hack":true,"hoje":"sim"}')).toEqual({ demo: true })
    expect(interpretarChecklistBeta('não é json')).toEqual({})
    expect(interpretarChecklistBeta(null)).toEqual({})
  })

  it('convite é honesto (beta, gratuito, demo) e não leva dado de quem convida', () => {
    const texto = textoConviteBeta('https://exemplo.app/')
    expect(texto).toContain('beta')
    expect(texto).toContain('gratuito')
    expect(texto).toContain('demonstração')
    expect(texto).toContain('https://exemplo.app/')
    expect(texto).not.toMatch(/R\$|saldo|@/i)
  })
})

describe('métricas apenas locais e consentidas', () => {
  it('desligadas por padrão: sem consentimento, nada conta', () => {
    expect(METRICAS_LOCAIS_VAZIAS.consentido).toBe(false)
    const m = registrarEventoLocal(METRICAS_LOCAIS_VAZIAS, 'abriu-suporte')
    expect(m).toBe(METRICAS_LOCAIS_VAZIAS)
    expect(m.contagens).toEqual({})
  })

  it('com opt-in conta só eventos da lista fechada; desligar apaga', () => {
    let m = definirConsentimentoMetricas(METRICAS_LOCAIS_VAZIAS, true, '2026-12-29')
    m = registrarEventoLocal(m, 'abriu-suporte')
    m = registrarEventoLocal(m, 'abriu-suporte')
    m = registrarEventoLocal(m, 'copiou-feedback')
    expect(m.contagens).toEqual({ 'abriu-suporte': 2, 'copiou-feedback': 1 })
    expect(resumoMetricasLocais(m)).toContain('abriu-suporte: 2')
    expect(resumoMetricasLocais(m)).not.toMatch(/R\$|@/i)
    expect(definirConsentimentoMetricas(m, false, '2026-12-29')).toEqual({
      consentido: false,
      desde: null,
      contagens: {},
    })
  })

  it('leitura do guardado descarta evento desconhecido, valor inválido e lixo', () => {
    const m = interpretarMetricasLocais(
      JSON.stringify({
        consentido: true,
        desde: '2026-12-29',
        contagens: { 'abriu-suporte': 3, 'evento-inventado': 9, 'buscou-faq': -1 },
      }),
    )
    expect(m.contagens).toEqual({ 'abriu-suporte': 3 })
    expect(interpretarMetricasLocais('{quebrado').consentido).toBe(false)
    expect(interpretarMetricasLocais(null)).toEqual({ consentido: false, desde: null, contagens: {} })
  })
})
