import { describe, expect, it } from 'vitest'
import {
  ALTERNATIVAS_SEM_CONECTAR,
  avaliarColagemBanco,
  normalizarPassoGuiaBanco,
  PASSOS_GUIA_BANCO,
  SEGURANCA_GUIA_BANCO,
  URL_PLUGGY_PASSPORT,
} from '../guiaBanco'

const CLIENT_ID = '123e4567-e89b-12d3-a456-426614174000'
const ITEM_ID = '223e4567-e89b-12d3-a456-426614174000'
const SECRET = 'segredo-de-teste-123456'

describe('guia visual do Pluggy Passport', () => {
  it('quatro passos, um de cada vez, com o que a pessoa vai ver', () => {
    expect(PASSOS_GUIA_BANCO.map((p) => p.numero)).toEqual([1, 2, 3, 4])
    expect(PASSOS_GUIA_BANCO[1].abaPassport).toBe('Carteira')
    expect(PASSOS_GUIA_BANCO[2].abaPassport).toBe('Acesso via API')
    expect(URL_PLUGGY_PASSPORT).toBe('https://passport.pluggy.ai')
    for (const passo of PASSOS_GUIA_BANCO) {
      expect(passo.oQueFazer.length).toBeGreaterThan(20)
      expect(passo.oQueVoceVe.length).toBeGreaterThan(10)
      expect(passo.seguranca.length).toBeGreaterThan(20)
    }
  })

  it('segurança sempre visível: senha do banco nunca entra no app', () => {
    const texto = SEGURANCA_GUIA_BANCO.join(' ')
    expect(texto).toMatch(/senha do seu banco nunca entra/)
    expect(texto).toMatch(/só leitura/)
    expect(texto).toMatch(/revoga/)
    expect(texto).toMatch(/privada continua privada/)
  })

  it('não promete Open Finance comercial nem banco de outra pessoa', () => {
    const texto = [
      ...PASSOS_GUIA_BANCO.flatMap((p) => [p.titulo, p.oQueFazer, p.seguranca]),
      ...SEGURANCA_GUIA_BANCO,
    ].join(' ')
    expect(texto).toMatch(/próprio banco|próprio titular|suas próprias contas/)
    expect(texto).not.toMatch(/cliente da consultoria.*conect|conecte o banco do cliente/i)
  })

  it('retomar onde parou: passo guardado sempre entre 1 e 4', () => {
    expect(normalizarPassoGuiaBanco('3')).toBe(3)
    expect(normalizarPassoGuiaBanco(0)).toBe(1)
    expect(normalizarPassoGuiaBanco(99)).toBe(4)
    expect(normalizarPassoGuiaBanco('lixo')).toBe(1)
    expect(normalizarPassoGuiaBanco(null)).toBe(1)
  })

  it('alternativas sem conectar: notificações, extrato e mão', () => {
    expect(ALTERNATIVAS_SEM_CONECTAR.map((a) => a.id)).toEqual([
      'notificacoes',
      'importar-extrato',
      'lancar-na-mao',
    ])
    expect(ALTERNATIVAS_SEM_CONECTAR[0].destino).toBe('#notificacoes-banco')
    expect(ALTERNATIVAS_SEM_CONECTAR[1].destino).toBe('/importar')
  })
})

describe('validação da colagem (sem expor segredo)', () => {
  it('colagem certa fica pronta, com feedback por campo', () => {
    const avaliacao = avaliarColagemBanco({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
      itemIdsTexto: ITEM_ID,
    })
    expect(avaliacao.prontoParaConectar).toBe(true)
    expect(avaliacao.clientId.mensagem).toMatch(/Client ID reconhecido/)
    expect(avaliacao.clientSecret.mensagem).toMatch(/caracteres/)
    expect(avaliacao.itemIds).toMatchObject({ situacao: 'ok', quantidade: 1 })
    expect(avaliacao.avisos).toEqual([])
  })

  it('nenhuma mensagem contém o valor colado', () => {
    const avaliacao = avaliarColagemBanco({
      clientId: `Client ID: "${CLIENT_ID}"`,
      clientSecret: SECRET,
      itemIdsTexto: `itemId: ${ITEM_ID}`,
    })
    const mensagens = [
      avaliacao.clientId.mensagem,
      avaliacao.clientSecret.mensagem,
      avaliacao.itemIds.mensagem,
      ...avaliacao.avisos,
    ].join(' ')
    expect(mensagens).not.toContain(SECRET)
    expect(mensagens).not.toContain(CLIENT_ID)
    expect(mensagens).not.toContain(ITEM_ID)
    // Rótulo/aspas da colagem são limpos e avisados.
    expect(avaliacao.clientId.mensagem).toMatch(/tiramos o rótulo/)
    expect(avaliacao.prontoParaConectar).toBe(true)
  })

  it('CPF no lugar do código é recusado com explicação', () => {
    const avaliacao = avaliarColagemBanco({
      clientId: '123.456.789-09',
      clientSecret: SECRET,
      itemIdsTexto: ITEM_ID,
    })
    expect(avaliacao.clientId.situacao).toBe('conferir')
    expect(avaliacao.clientId.mensagem).toMatch(/parece um CPF/)
    expect(avaliacao.prontoParaConectar).toBe(false)
  })

  it('mesmo código em dois campos é troca provável', () => {
    const igualSecret = avaliarColagemBanco({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_ID,
      itemIdsTexto: ITEM_ID,
    })
    expect(igualSecret.avisos.join(' ')).toMatch(/estão iguais/)
    expect(igualSecret.prontoParaConectar).toBe(false)

    const igualItem = avaliarColagemBanco({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
      itemIdsTexto: CLIENT_ID,
    })
    expect(igualItem.avisos.join(' ')).toMatch(/itemId está igual ao Client ID/)
    expect(igualItem.prontoParaConectar).toBe(false)
  })

  it('itemId repetido conta uma vez e avisa; mais de 5 não passa', () => {
    const repetido = avaliarColagemBanco({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
      itemIdsTexto: `${ITEM_ID}\n${ITEM_ID}`,
    })
    expect(repetido.itemIds.quantidade).toBe(1)
    expect(repetido.avisos.join(' ')).toMatch(/repetido/)

    const seis = Array.from(
      { length: 6 },
      (_, i) => `323e4567-e89b-12d3-a456-42661417400${i}`,
    ).join('\n')
    const muitos = avaliarColagemBanco({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
      itemIdsTexto: seis,
    })
    expect(muitos.itemIds.situacao).toBe('conferir')
    expect(muitos.itemIds.mensagem).toMatch(/até 5/)
    expect(muitos.prontoParaConectar).toBe(false)
  })

  it('campo vazio não grita erro antes da pessoa colar', () => {
    const avaliacao = avaliarColagemBanco({
      clientId: '',
      clientSecret: '',
      itemIdsTexto: '',
    })
    expect(avaliacao.clientId).toEqual({ situacao: 'vazio', mensagem: null })
    expect(avaliacao.clientSecret.situacao).toBe('vazio')
    expect(avaliacao.itemIds.situacao).toBe('vazio')
    expect(avaliacao.prontoParaConectar).toBe(false)
  })
})
