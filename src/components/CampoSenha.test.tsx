import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CampoSenha } from './CampoSenha'

describe('CampoSenha', () => {
  it('começa oculto, com olho acessível e autoComplete preservado', () => {
    const html = renderToStaticMarkup(
      <CampoSenha autoComplete="new-password" placeholder="Sua senha" value="segredo" onChange={() => {}} />,
    )
    expect(html).toContain('type="password"')
    expect(html).toContain('autoComplete="new-password"')
    expect(html).toContain('aria-label="Mostrar senha"')
    expect(html).toContain('aria-pressed="false"')
    // type="button": o olho nunca envia o formulário
    expect(html).toContain('type="button"')
  })

  it('rótulo do olho acompanha o campo', () => {
    const html = renderToStaticMarkup(
      <CampoSenha rotuloOlho="nova senha" autoComplete="new-password" value="" onChange={() => {}} />,
    )
    expect(html).toContain('aria-label="Mostrar nova senha"')
  })
})
