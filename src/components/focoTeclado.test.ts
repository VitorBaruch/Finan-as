import { describe, expect, it } from 'vitest'
import entradaRapida from './EntradaRapida.tsx?raw'
import layout from './Layout.tsx?raw'
import telaLogin from './TelaLogin.tsx?raw'
import hoje from '../pages/nova/Hoje.tsx?raw'
import dashboard from '../pages/Dashboard.tsx?raw'

/**
 * Regressão do teclado abrindo sozinho ao entrar numa aba no celular.
 *
 * A causa era o `autoFocus` incondicional da entrada rápida, que mora
 * também na tela Hoje (e no Dashboard): abrir a aba montava o campo já
 * focado e o Android subia o teclado. A regra agora é: foco automático
 * só depois de toque explícito da pessoa (tocar no + e em "Escrevendo",
 * Ctrl+K para buscar, tocar em renomear um titular).
 */
describe('foco automático não abre o teclado ao entrar na tela', () => {
  it('entrada rápida só foca quando focarAoAbrir é pedido explicitamente', () => {
    expect(entradaRapida).toContain('focarAoAbrir = false')
    expect(entradaRapida).toContain('autoFocus={focarAoAbrir}')
    // Nenhum autoFocus incondicional sobrando no componente.
    expect(entradaRapida).not.toMatch(/^\s+autoFocus\s*$/m)
  })

  it('só o modal do botão + pede foco; Hoje e Dashboard não', () => {
    expect(layout).toContain('focarAoAbrir />')
    expect(hoje).not.toContain('focarAoAbrir')
    expect(dashboard).not.toContain('focarAoAbrir')
  })

  it('tela de login não foca o e-mail sozinha', () => {
    expect(telaLogin).not.toContain('autoFocus')
  })

  it('trocar de aba fecha o teclado e fechar janela não refoca campo de texto', () => {
    expect(layout).toContain('ehCampoDeDigitacao(ativo)) ativo.blur()')
    expect(layout).toContain('!ehCampoDeDigitacao(el)) el.focus()')
  })
})
