import { describe, expect, it } from 'vitest'
import {
  VERSAO_PRIVACIDADE,
  VERSAO_TERMOS,
  erroFormatoPluggy,
  limparValorPluggy,
  precisaAceitarTermos,
  temConsentimentoBanco,
} from '../juridico'

describe('aceite jurídico', () => {
  it('sem aceite pede; versão antiga pede de novo; atual não', () => {
    expect(precisaAceitarTermos([])).toBe(true)
    expect(precisaAceitarTermos([{ tipo: 'termos-privacidade', versao_termos: 'antiga', versao_privacidade: VERSAO_PRIVACIDADE, aceito_em: '', origem: '' }])).toBe(true)
    expect(precisaAceitarTermos([{ tipo: 'termos-privacidade', versao_termos: VERSAO_TERMOS, versao_privacidade: VERSAO_PRIVACIDADE, aceito_em: '', origem: '' }])).toBe(false)
  })
  it('consentimento do banco é separado', () => {
    expect(temConsentimentoBanco([])).toBe(false)
  })
  it('formato Pluggy com erro claro', () => {
    expect(erroFormatoPluggy('Client ID', '')).toMatch(/Cole/)
    expect(erroFormatoPluggy('itemId', 'abc def')).toMatch(/espaços/)
    expect(erroFormatoPluggy('itemId', '123e4567-e89b-12d3-a456-426614174000')).toBeNull()
  })
  it('colagem suja do Passport é limpa, secret só nas pontas', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    expect(limparValorPluggy('Client ID', `\uFEFFClient ID: "${uuid}"\u200B`)).toBe(uuid)
    expect(limparValorPluggy('itemId', ` ${uuid} `)).toBe(uuid)
    expect(limparValorPluggy('Client Secret', ' "segredo-de-teste" ')).toBe('segredo-de-teste')
    expect(erroFormatoPluggy('Client ID', `Client ID: ${uuid}`)).toBeNull()
  })
})
