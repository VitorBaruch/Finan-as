import { describe, expect, it } from 'vitest'
import {
  AJUSTES_TRABALHO_PADRAO,
  empresaAtualDe,
  marcarEmpresaAtual,
  registrosDaEmpresa,
  type EmpresaTrabalho,
  type RegistroPonto,
} from '../ponto'
import { paraLocal, paraRemoto } from '../../cloud/mapping'

const lta: EmpresaTrabalho = {
  id: 1,
  nome: 'LTA Transportes',
  cargo: 'Auxiliar Administrativo de Expedição',
  inicio: '2026-12-21',
  atual: true,
  ajustes: { ...AJUSTES_TRABALHO_PADRAO },
}
const antiga: EmpresaTrabalho = {
  id: 2,
  nome: 'Empresa Antiga',
  cargo: 'Comprador',
  inicio: '2024-07-01',
  fim: '2025-02-28',
  atual: false,
  ajustes: {
    ...AJUSTES_TRABALHO_PADRAO,
    salarioBase: 3500,
    diaAdiantamento: 15,
    diaSalario: 30,
    dataInicio: '2024-07-01',
    primeiroPagamentoExcepcional: null,
  },
}

describe('empresas do Meu trabalho', () => {
  it('empresa atual é a marcada; sem marca, a primeira', () => {
    expect(empresaAtualDe([antiga, lta])?.nome).toBe('LTA Transportes')
    expect(empresaAtualDe([{ ...antiga }, { ...lta, atual: false }])?.id).toBe(2)
    expect(empresaAtualDe([])).toBeUndefined()
  })

  it('trocar a atual não apaga nem mistura os parâmetros da anterior', () => {
    const trocadas = marcarEmpresaAtual([lta, antiga], 2)
    expect(trocadas).toHaveLength(2)
    expect(trocadas.find((e) => e.id === 2)?.atual).toBe(true)
    expect(trocadas.find((e) => e.id === 1)?.atual).toBe(false)
    // Cada uma guarda salário/dias próprios, em qualquer ordem.
    expect(trocadas.find((e) => e.id === 1)?.ajustes.diaAdiantamento).toBe(30)
    expect(trocadas.find((e) => e.id === 1)?.ajustes.diaSalario).toBe(15)
    expect(trocadas.find((e) => e.id === 2)?.ajustes.diaAdiantamento).toBe(15)
    expect(trocadas.find((e) => e.id === 2)?.ajustes.diaSalario).toBe(30)
    expect(trocadas.find((e) => e.id === 2)?.ajustes.salarioBase).toBe(3500)
  })

  it('filtro por empresa separa o ponto; registro antigo sem empresa é da atual', () => {
    const registros: RegistroPonto[] = [
      { id: 1, empresaId: 1, data: '2026-12-21', tipo: 'trabalho', entrada: '09:00', saida: '18:00' },
      { id: 2, empresaId: 2, data: '2025-02-27', tipo: 'trabalho', entrada: '08:00', saida: '17:00' },
      { id: 3, data: '2026-12-22', tipo: 'trabalho', entrada: '07:58', saida: '17:55' },
    ]
    expect(registrosDaEmpresa(registros, 1, 1).map((r) => r.id)).toEqual([1, 3])
    expect(registrosDaEmpresa(registros, 2, 1).map((r) => r.id)).toEqual([2])
    expect(registrosDaEmpresa(registros, 'todas', 1)).toHaveLength(3)
  })

  it('mapeamento nuvem: empresa com ajustes e ponto/pagamento com empresa_id', () => {
    const remoto = paraRemoto('empresas_trabalho', { ...lta } as never, 'user-1')
    expect(remoto).toMatchObject({
      nome: 'LTA Transportes',
      cargo: 'Auxiliar Administrativo de Expedição',
      inicio: '2026-12-21',
      fim: null,
      atual: true,
    })
    expect((remoto.ajustes as typeof lta.ajustes).diaAdiantamento).toBe(30)
    const local = paraLocal('empresas_trabalho', remoto)
    expect(local).toMatchObject({ nome: 'LTA Transportes', atual: true })

    const ponto = paraRemoto(
      'ponto_registros',
      { id: 9, empresaId: 1, data: '2026-12-21', tipo: 'trabalho', entrada: '09:00' } as never,
      'user-1',
    )
    expect(ponto.empresa_id).toBe(1)
    expect(paraLocal('ponto_registros', ponto).empresaId).toBe(1)

    const pagamento = paraRemoto(
      'ponto_pagamentos',
      {
        id: 3, empresaId: 2, dataPagamento: '2027-01-08', competencia: '2026-12',
        tipo: 'excepcional', valorPrevisto: 946.07, valorReal: 946.07,
      } as never,
      'user-1',
    )
    expect(pagamento.empresa_id).toBe(2)
    expect(paraLocal('ponto_pagamentos', pagamento).empresaId).toBe(2)
  })
})
