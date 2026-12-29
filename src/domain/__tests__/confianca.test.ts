import { describe, expect, it } from 'vitest'
import { ITENS_CONFIANCA, VERSAO_APP } from '../confianca'
import { CONTATO_DADOS, VERSAO_PRIVACIDADE, VERSAO_TERMOS } from '../juridico'

/** Rotas que já existem no App.tsx — confiança não inventa rota nova. */
const ROTAS_EXISTENTES = new Set(['/configuracoes', '/termos', '/privacidade', '/planos', '/suporte'])

describe('confiança visível', () => {
  it('cobre segurança, status, suporte, versões, exportar/excluir, não-venda e Pluggy', () => {
    const ids = ITENS_CONFIANCA.map((i) => i.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'dados-nao-vendidos',
        'seguranca',
        'exportar-excluir',
        'pluggy',
        'status',
        'suporte',
        'versoes',
        'demonstracao',
      ]),
    )
  })

  it('só aponta para rotas existentes ou mailto do responsável', () => {
    for (const item of ITENS_CONFIANCA) {
      if (item.rota) expect(ROTAS_EXISTENTES.has(item.rota), item.id).toBe(true)
      if (item.href) expect(item.href.startsWith(`mailto:${CONTATO_DADOS}`), item.id).toBe(true)
      expect(item.texto.length, item.id).toBeGreaterThan(40)
    }
  })

  it('não promete o que não existe: sem 100% seguro, sem SLA, cobrança desligada dita', () => {
    const tudo = ITENS_CONFIANCA.map((i) => `${i.titulo} ${i.texto}`).join(' ')
    expect(tudo).toContain('Não vendemos seus dados')
    expect(tudo).toContain('Nenhum sistema é 100% seguro')
    expect(tudo).toContain('Cobrança desligada')
    expect(tudo).toContain('sem empresa ou CNPJ')
    expect(tudo).toContain('somente leitura')
    expect(tudo).not.toMatch(/garantimos|resposta em \d+ ?h|suporte 24/i)
  })

  it('versões à vista batem com o jurídico', () => {
    expect(VERSAO_APP).toMatch(/^\d+\.\d+\.\d+$/)
    const versoes = ITENS_CONFIANCA.find((i) => i.id === 'versoes')
    expect(versoes?.texto).toContain(VERSAO_APP)
    expect(versoes?.texto).toContain(VERSAO_TERMOS)
    expect(versoes?.texto).toContain(VERSAO_PRIVACIDADE)
  })
})
