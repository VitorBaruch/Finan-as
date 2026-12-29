import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CardRecolhivel, ProvedorCardsRecolhiveis } from './CardRecolhivel'
import {
  abrirCardRecolhivel,
  alternarCardRecolhivel,
  chaveCardRecolhivel,
  estadoInicialCards,
  interpretarEstadoCard,
  valorEstadoCard,
} from '../domain/cardsRecolhiveis'
import { ITENS_CONFIGURACOES } from '../domain/configuracoesIndice'

describe('CardRecolhivel', () => {
  it('nasce fechado: título, resumo e ícone visíveis, conteúdo escondido mas montado', () => {
    const html = renderToStaticMarkup(
      <CardRecolhivel id="seguranca">
        <p>Formulário de trocar senha</p>
      </CardRecolhivel>,
    )
    expect(html).toContain('Segurança e senha')
    expect(html).toContain('Senha, authenticator, checklist de proteção e aparelhos conectados.')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-controls="config-seguranca-conteudo"')
    expect(html).toContain('hidden=""')
    // Conteúdo continua no DOM: fechar/abrir não perde formulário.
    expect(html).toContain('Formulário de trocar senha')
    // Toque grande no celular.
    expect(html).toContain('min-h-16')
    expect(html).toContain('Toque para abrir.')
  })

  it('aberto mostra o conteúdo completo e anuncia o estado', () => {
    const html = renderToStaticMarkup(
      <CardRecolhivel id="seguranca" abertoInicial>
        <p>Formulário de trocar senha</p>
      </CardRecolhivel>,
    )
    expect(html).toContain('aria-expanded="true"')
    expect(html).not.toContain('hidden=""')
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-labelledby="config-seguranca-botao"')
    expect(html).toContain('Toque para fechar.')
  })

  it('busca abre o card encontrado pelo provedor, sem abrir os outros', () => {
    const estado = abrirCardRecolhivel({ seguranca: false, familia: false }, 'seguranca')
    expect(estado).toEqual({ seguranca: true, familia: false })
    const html = renderToStaticMarkup(
      <ProvedorCardsRecolhiveis
        valor={{ abertos: estado, alternar: () => {}, abrir: () => {} }}
      >
        <CardRecolhivel id="seguranca">
          <p>Senha</p>
        </CardRecolhivel>
        <CardRecolhivel id="familia">
          <p>Convite</p>
        </CardRecolhivel>
      </ProvedorCardsRecolhiveis>,
    )
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('aria-expanded="false"')
  })
})

describe('estado dos cards recolhíveis neste aparelho', () => {
  it('sem escolha salva nasce fechado; só "aberto" abre', () => {
    expect(interpretarEstadoCard(null)).toBe(false)
    expect(interpretarEstadoCard('fechado')).toBe(false)
    expect(interpretarEstadoCard('aberto')).toBe(true)
    expect(valorEstadoCard(true)).toBe('aberto')
    expect(valorEstadoCard(false)).toBe('fechado')
  })

  it('lê a escolha salva por card e aguenta aparelho sem armazenamento', () => {
    const salvo = new Map([[chaveCardRecolhivel('familia'), 'aberto']])
    expect(estadoInicialCards(['seguranca', 'familia'], (c) => salvo.get(c) ?? null)).toEqual({
      seguranca: false,
      familia: true,
    })
    expect(
      estadoInicialCards(['seguranca'], () => {
        throw new Error('sem localStorage')
      }),
    ).toEqual({ seguranca: false })
  })

  it('alternar inverte só o card tocado', () => {
    expect(alternarCardRecolhivel({ seguranca: false, familia: true }, 'seguranca')).toEqual({
      seguranca: true,
      familia: true,
    })
  })

  it('recolhe o extenso e ocasional; ação do dia a dia continua visível', () => {
    const recolhiveis = ITENS_CONFIGURACOES.filter((i) => i.recolhivel)
    expect(recolhiveis.map((i) => i.id)).toEqual([
      'seguranca',
      'uso-sem-internet',
      'familia',
      'titulares',
      'consultor',
      'notificacoes-banco',
      'widgets',
      'apresentacao',
      'suporte-beta',
      'onde-ficam',
      'revisao-dados',
      'cotacoes',
    ])
    for (const item of recolhiveis) {
      expect(item.resumo?.length).toBeGreaterThan(10)
    }
    for (const id of ['banco-conectado', 'avisos-vencimento', 'backup', 'planilha', 'biometria']) {
      expect(ITENS_CONFIGURACOES.find((i) => i.id === id)?.recolhivel).toBeFalsy()
    }
  })
})
