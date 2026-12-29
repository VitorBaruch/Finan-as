import { describe, expect, it } from 'vitest'
import {
  ALFABETO_CODIGO,
  codigoValido,
  confirmacaoTransferenciaValida,
  deveLimparCopiaLocal,
  donoDosDados,
  gerarCodigoConvite,
  linhasDivergem,
  membrosElegiveisTransferencia,
  normalizarCodigo,
  podeEscrever,
  rotuloAcesso,
  tempoRelativo,
  type MinhaFamilia,
} from './familia'

const familia = (meuAcesso: MinhaFamilia['meuAcesso']): MinhaFamilia => ({
  familiaId: 'fam-1',
  donoUserId: 'dono-1',
  meuAcesso,
  souDono: meuAcesso === 'dono',
  membros: [],
  conviteAtivo: null,
})

describe('código de convite', () => {
  it('gera 8 caracteres em dois blocos, só do alfabeto sem confundíveis', () => {
    for (let i = 0; i < 200; i++) {
      const codigo = gerarCodigoConvite()
      expect(codigo).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
      expect([...normalizarCodigo(codigo)].every((c) => ALFABETO_CODIGO.includes(c))).toBe(true)
      expect(codigoValido(codigo)).toBe(true)
    }
  })

  it('não usa 0, O, 1, I nem L', () => {
    for (const proibido of ['0', 'O', '1', 'I', 'L']) {
      expect(ALFABETO_CODIGO).not.toContain(proibido)
    }
  })

  it('aceita como a pessoa digitar: minúsculas, sem hífen, com espaços', () => {
    expect(normalizarCodigo(' k7qx-4mnp ')).toBe('K7QX4MNP')
    expect(codigoValido('k7qx4mnp')).toBe(true)
    expect(codigoValido('K7QX 4MNP')).toBe(true)
  })

  it('recusa código curto, longo ou com caractere fora do alfabeto', () => {
    expect(codigoValido('K7QX')).toBe(false)
    expect(codigoValido('K7QX4MNP2')).toBe(false)
    expect(codigoValido('K7QX-4MN0')).toBe(false)
    expect(codigoValido('')).toBe(false)
  })
})

describe('acesso na família', () => {
  it('sem família escreve nos próprios dados, como sempre', () => {
    expect(podeEscrever(null)).toBe(true)
    expect(donoDosDados('eu', null)).toBe('eu')
  })

  it('dono e pode_lancar escrevem; só_ver não', () => {
    expect(podeEscrever(familia('dono'))).toBe(true)
    expect(podeEscrever(familia('pode_lancar'))).toBe(true)
    expect(podeEscrever(familia('so_ver'))).toBe(false)
  })

  it('membro sincroniza os dados do dono da família', () => {
    expect(donoDosDados('nicole', familia('pode_lancar'))).toBe('dono-1')
    expect(donoDosDados('dono-1', familia('dono'))).toBe('dono-1')
  })

  it('rótulos em linguagem simples', () => {
    expect(rotuloAcesso('dono')).toBe('criou a família')
    expect(rotuloAcesso('pode_lancar')).toBe('pode lançar')
    expect(rotuloAcesso('so_ver')).toBe('só vê')
  })
})

describe('indicador de atualização', () => {
  const agora = 1_700_000_000_000
  it('agora há pouco, minutos, horas', () => {
    expect(tempoRelativo(agora - 5_000, agora)).toBe('atualizado agora há pouco')
    expect(tempoRelativo(agora - 5 * 60_000, agora)).toBe('atualizado há 5 min')
    expect(tempoRelativo(agora - 2 * 3_600_000, agora)).toBe('atualizado há 2 h')
    expect(tempoRelativo(null, agora)).toContain('ainda não')
  })
})

describe('colisão de id ao entrar na família', () => {
  const remoto = { id: 7, user_id: 'dono', descricao: 'Mercado', valor: '150.00', categoria_id: 3 }

  it('mesma linha (valor como texto do banco) não diverge', () => {
    expect(
      linhasDivergem({ id: 7, user_id: 'dono', descricao: 'Mercado', valor: 150, categoria_id: 3 }, remoto),
    ).toBe(false)
  })

  it('lançamento próprio com id que na família é outra coisa diverge', () => {
    expect(
      linhasDivergem({ id: 7, user_id: 'dono', descricao: 'Farmácia', valor: 40, categoria_id: 3 }, remoto),
    ).toBe(true)
    expect(
      linhasDivergem({ id: 7, user_id: 'dono', descricao: 'Mercado', valor: 151, categoria_id: 3 }, remoto),
    ).toBe(true)
  })

  it('nulo e ausente contam como iguais', () => {
    expect(linhasDivergem({ id: 7, observacao: null }, { id: 7 })).toBe(false)
    expect(linhasDivergem({ id: 7, observacao: 'oi' }, { id: 7, observacao: null })).toBe(true)
  })
})

describe('troca de espaço de dados no aparelho', () => {
  it('saiu da família: limpa a cópia para não subir como dado próprio', () => {
    expect(deveLimparCopiaLocal({ donoAnterior: 'vitor', usuarioId: 'nicole', donoNovo: 'nicole', familiaConfirmada: true })).toBe(true)
  })
  it('entrou na família vindo dos próprios dados: junta, não limpa', () => {
    expect(deveLimparCopiaLocal({ donoAnterior: 'nicole', usuarioId: 'nicole', donoNovo: 'vitor', familiaConfirmada: true })).toBe(false)
  })
  it('mesmo espaço ou falha ao confirmar a família: não limpa', () => {
    expect(deveLimparCopiaLocal({ donoAnterior: 'vitor', usuarioId: 'nicole', donoNovo: 'vitor', familiaConfirmada: true })).toBe(false)
    expect(deveLimparCopiaLocal({ donoAnterior: 'vitor', usuarioId: 'nicole', donoNovo: 'nicole', familiaConfirmada: false })).toBe(false)
    expect(deveLimparCopiaLocal({ donoAnterior: null, usuarioId: 'nicole', donoNovo: 'nicole', familiaConfirmada: true })).toBe(false)
  })
})

describe('transferência de propriedade da família', () => {
  const comMembros: MinhaFamilia = {
    familiaId: 'fam-1',
    donoUserId: 'vitor',
    meuAcesso: 'dono',
    souDono: true,
    membros: [
      { userId: 'vitor', nome: 'Vitor', relacao: '', acesso: 'dono', ehVoce: true, entrouEm: '' },
      { userId: 'nicole', nome: 'Nicole', relacao: 'esposa', acesso: 'pode_lancar', ehVoce: false, entrouEm: '' },
      { userId: 'mae', nome: 'Mãe', relacao: 'mãe', acesso: 'so_ver', ehVoce: false, entrouEm: '' },
    ],
    conviteAtivo: null,
  }

  it('só membro que pode lançar é elegível, e só o dono transfere', () => {
    expect(membrosElegiveisTransferencia(comMembros).map((m) => m.userId)).toEqual(['nicole'])
    expect(membrosElegiveisTransferencia({ ...comMembros, souDono: false, meuAcesso: 'pode_lancar' })).toEqual([])
    expect(membrosElegiveisTransferencia(null)).toEqual([])
  })

  it('confirmação precisa ser TRANSFERIR digitado', () => {
    expect(confirmacaoTransferenciaValida('TRANSFERIR')).toBe(true)
    expect(confirmacaoTransferenciaValida(' transferir ')).toBe(true)
    expect(confirmacaoTransferenciaValida('transfere')).toBe(false)
    expect(confirmacaoTransferenciaValida('')).toBe(false)
  })

  it('depois da transferência o espaço de dados é de quem recebeu', () => {
    const depois: MinhaFamilia = {
      ...comMembros,
      donoUserId: 'nicole',
      meuAcesso: 'pode_lancar',
      souDono: false,
    }
    expect(donoDosDados('vitor', depois)).toBe('nicole')
    expect(donoDosDados('nicole', depois)).toBe('nicole')
    // Quem era dono não limpa a cópia local (ids preservados no servidor);
    // quem recebe limpa e baixa o espaço novo.
    expect(deveLimparCopiaLocal({ donoAnterior: 'vitor', usuarioId: 'vitor', donoNovo: 'nicole', familiaConfirmada: true })).toBe(false)
    expect(deveLimparCopiaLocal({ donoAnterior: 'vitor', usuarioId: 'nicole', donoNovo: 'nicole', familiaConfirmada: true })).toBe(true)
  })
})
