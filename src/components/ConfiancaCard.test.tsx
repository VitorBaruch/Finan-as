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
  it('uso atual gratuito, sem preço, sem fila de aviso e sem promessa comercial', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Planos />
      </MemoryRouter>,
    )
    expect(html).toContain('Cobrança desligada, sem previsão de ligar')
    expect(html).toContain('O que está incluído hoje, sem pagar')
    expect(html).toContain('não há aplicativo para iPhone')
    expect(html).toContain('não há canal oficial de WhatsApp')
    expect(html).toContain('Não oferecemos conexão bancária comercial')
    // Nada de preço, beta, fila ou botão de compra/aviso.
    expect(html).not.toMatch(/24,90|39,90|199,90|299,90|beta fundador|lista de espera|ser avisado|em breve/i)
    expect(html).not.toMatch(/assinar agora|comprar|checkout ativo|pagar agora|mailto:/i)
  })
})
