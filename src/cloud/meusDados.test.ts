import { describe, expect, it } from 'vitest'
import { ErroMeusDados, confirmacaoExclusaoValida, nomeArquivoExportacao } from './meusDados'

describe('meusDados (cliente)', () => {
  it('nome do arquivo da exportação com a data', () => {
    expect(nomeArquivoExportacao('2026-12-29T20:00:00.000Z')).toBe(
      'meus-dados-financas-da-familia-2026-12-29.json',
    )
    expect(nomeArquivoExportacao('lixo')).toMatch(/^meus-dados-financas-da-familia-\d{4}-\d{2}-\d{2}\.json$/)
  })

  it('confirmação exige EXCLUIR digitado e checkbox marcado', () => {
    expect(confirmacaoExclusaoValida('EXCLUIR', true)).toBe(true)
    expect(confirmacaoExclusaoValida(' excluir ', true)).toBe(true)
    expect(confirmacaoExclusaoValida('EXCLUIR', false)).toBe(false)
    expect(confirmacaoExclusaoValida('exclui', true)).toBe(false)
    expect(confirmacaoExclusaoValida('', true)).toBe(false)
  })

  it('erro de Pluggy pendente é reconhecido para a tela oferecer retry', () => {
    const pendente = new ErroMeusDados('não confirmou', 'pluggy_pendente', 'pluggy', 1)
    expect(pendente.pluggyPendente).toBe(true)
    expect(pendente.itensPendentes).toBe(1)
    const senha = new ErroMeusDados('senha', 'reautenticacao_necessaria', null)
    expect(senha.pluggyPendente).toBe(false)
  })
})
