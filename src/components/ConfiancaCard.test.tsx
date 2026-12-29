import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ConfiancaCard } from './ConfiancaCard'
import Planos from '../pages/Planos'

describe('ConfiancaCard', () => {
  it('mostra confiança sem letra miúda, com links para telas existentes', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ConfiancaCard />
      </MemoryRouter>,
    )
    expect(html).toContain('Confiança, sem letra miúda')
    expect(html).toContain('Seus dados não são vendidos')
    expect(html).toContain('cobrança desligada')
    expect(html).toContain('href="/privacidade"')
    expect(html).toContain('href="/configuracoes"')
    expect(html).toContain('href="/suporte"')
  })

  it('compacto resume e aponta para a página de Planos', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ConfiancaCard compacto />
      </MemoryRouter>,
    )
    expect(html).toContain('href="/planos"')
    expect(html).not.toContain('Suporte pelo e-mail')
  })
})

describe('página de Planos', () => {
  it('vitrine honesta: preços aprovados, sem checkout, Conectada em breve', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Planos />
      </MemoryRouter>,
    )
    expect(html).toContain('Cobrança desligada')
    expect(html).toContain('Essencial')
    expect(html).toContain('Família Conectada')
    expect(html).toContain('Em breve — ainda não existe para contratar')
    expect(html).toContain('Consultor Escritório')
    expect(html).toContain('Beta fundador')
    expect(html).toContain('lista de espera')
    expect(html).toContain('24,90')
    expect(html).toContain('199,90')
    expect(html).toContain('299,90')
    // Nada de botão de compra/checkout enquanto a cobrança não existe.
    expect(html).not.toMatch(/assinar agora|comprar|checkout ativo|pagar agora/i)
  })
})
