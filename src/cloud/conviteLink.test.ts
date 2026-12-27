import { describe, expect, it } from 'vitest'
import {
  CHAVE_CONVITE_PENDENTE,
  erroTerminalConvite,
  formatarCodigo,
  guardarConvitePendente,
  lerConvitePendente,
  limparConvitePendente,
  linkConvite,
  linkWhatsApp,
  mensagemEstadoConvite,
  rotaConvitePendente,
  textoConviteConsultor,
  textoConviteFamilia,
} from './conviteLink'

function armazenamentoFalso() {
  const dados = new Map<string, string>()
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
    removeItem: (chave: string) => void dados.delete(chave),
    dados,
  }
}

describe('link do convite', () => {
  it('monta o link na origem atual, com o código formatado', () => {
    expect(linkConvite('familia', 'k7qx4mnp', 'https://financas-da-familia-gules.vercel.app')).toBe(
      'https://financas-da-familia-gules.vercel.app/#/convite/K7QX-4MNP',
    )
    expect(linkConvite('consultor', 'K7QX-4MNP', 'https://exemplo.com/')).toBe(
      'https://exemplo.com/#/convite-consultor/K7QX-4MNP',
    )
    expect(formatarCodigo('k7qx4mnp')).toBe('K7QX-4MNP')
  })

  it('texto pronto da família diz quem convidou, o acesso e o link', () => {
    const link = 'https://app.exemplo/#/convite/K7QX-4MNP'
    const texto = textoConviteFamilia({
      nomeConvidado: 'Nicole',
      nomeDono: 'Vitor',
      acesso: 'pode_lancar',
      link,
    })
    expect(texto).toContain('Oi, Nicole!')
    expect(texto).toContain('Vitor te convidou')
    expect(texto).toContain('ver e lançar')
    expect(texto).toContain(link)
    expect(texto).toContain('7 dias')

    const soVer = textoConviteFamilia({ acesso: 'so_ver', link })
    expect(soVer).not.toContain('ver e lançar')
  })

  it('texto do consultor deixa a escolha de acesso com a família', () => {
    const texto = textoConviteConsultor({
      nomeConsultor: 'Vitor',
      nomeEmpresa: 'VB Consultoria',
      link: 'https://app.exemplo/#/convite-consultor/K7QX-4MNP',
    })
    expect(texto).toContain('Vitor · VB Consultoria')
    expect(texto).toContain('você escolhe se eu só vejo')
    expect(texto).toContain('revogar quando quiser')
  })

  it('link do WhatsApp codifica o texto', () => {
    expect(linkWhatsApp('oi mundo & cia')).toBe(
      'https://api.whatsapp.com/send?text=oi%20mundo%20%26%20cia',
    )
  })
})

describe('estados do convite', () => {
  it('mensagem honesta para expirado, usado, revogado e inexistente', () => {
    expect(mensagemEstadoConvite('valido', 'familia')).toBe('')
    expect(mensagemEstadoConvite('expirado', 'familia')).toContain('expirou')
    expect(mensagemEstadoConvite('usado', 'familia')).toContain('já foi usado')
    expect(mensagemEstadoConvite('revogado', 'consultor')).toContain('cancelado')
    expect(mensagemEstadoConvite('inexistente', 'familia')).toContain('não existe mais')
  })

  it('erro terminal limpa o pendente; erro de rede não', () => {
    expect(erroTerminalConvite('Esse convite já foi usado.')).toBe(true)
    expect(erroTerminalConvite('Esse convite expirou (vale por 7 dias).')).toBe(true)
    expect(erroTerminalConvite('Você já faz parte de uma família.')).toBe(true)
    expect(erroTerminalConvite('Failed to fetch')).toBe(false)
  })
})

describe('convite guardado no aparelho', () => {
  it('guarda, lê e limpa (sobrevive à confirmação de e-mail)', () => {
    const armazenamento = armazenamentoFalso()
    guardarConvitePendente(
      { tipo: 'familia', codigo: 'k7qx-4mnp', nome: 'Nicole', guardadoEm: 1000 },
      armazenamento,
    )
    const lido = lerConvitePendente(armazenamento, 2000)
    expect(lido).toMatchObject({ tipo: 'familia', codigo: 'K7QX4MNP', nome: 'Nicole' })
    expect(rotaConvitePendente(lido!)).toBe('/convite/K7QX-4MNP')
    limparConvitePendente(armazenamento)
    expect(lerConvitePendente(armazenamento, 2000)).toBeNull()
  })

  it('guarda as escolhas do convite do consultor', () => {
    const armazenamento = armazenamentoFalso()
    guardarConvitePendente(
      {
        tipo: 'consultor',
        codigo: 'K7QX4MNP',
        acessoConsultor: 'pode_lancar',
        nomeFamilia: 'Família Baruch',
        guardadoEm: 1000,
      },
      armazenamento,
    )
    const lido = lerConvitePendente(armazenamento, 2000)
    expect(lido).toMatchObject({ acessoConsultor: 'pode_lancar', nomeFamilia: 'Família Baruch' })
    expect(rotaConvitePendente(lido!)).toBe('/convite-consultor/K7QX-4MNP')
  })

  it('descarta convite vencido, código inválido e lixo guardado', () => {
    const armazenamento = armazenamentoFalso()
    guardarConvitePendente({ tipo: 'familia', codigo: 'K7QX4MNP', guardadoEm: 0 }, armazenamento)
    expect(lerConvitePendente(armazenamento, 8 * 24 * 60 * 60 * 1000)).toBeNull()

    guardarConvitePendente({ tipo: 'familia', codigo: 'curto' }, armazenamento)
    expect(armazenamento.dados.has(CHAVE_CONVITE_PENDENTE)).toBe(false)

    armazenamento.setItem(CHAVE_CONVITE_PENDENTE, 'não é json')
    expect(lerConvitePendente(armazenamento)).toBeNull()
  })
})
