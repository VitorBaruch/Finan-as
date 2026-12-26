import { describe, expect, it } from 'vitest'
import {
  concluirApresentacao,
  deveMostrarApresentacao,
  deveMostrarChecklist,
  direcaoDoArrasto,
  ESTADO_APRESENTACAO_PADRAO,
  marcarPasso,
  normalizarEstadoApresentacao,
  progressoPassos,
  pularApresentacao,
  resolverPassos,
  type FatosPassos,
} from '../apresentacao'

const FATOS_VAZIOS: FatosPassos = {
  temTitularPrincipal: false,
  familiaJunta: false,
  temMovimentos: false,
  avisosAtivos: false,
  temContaAPagar: false,
  temMeta: false,
}

describe('apresentação automática', () => {
  it('aparece para conta nova sem dados, depois da leitura inicial', () => {
    expect(
      deveMostrarApresentacao({
        estado: ESTADO_APRESENTACAO_PADRAO,
        prontoParaAvaliar: true,
        temDadosReais: false,
      }),
    ).toBe(true)
  })

  it('não interrompe quem já usa (dados reais), mesmo sem ter visto', () => {
    expect(
      deveMostrarApresentacao({
        estado: ESTADO_APRESENTACAO_PADRAO,
        prontoParaAvaliar: true,
        temDadosReais: true,
      }),
    ).toBe(false)
  })

  it('espera a sincronização inicial antes de decidir', () => {
    expect(
      deveMostrarApresentacao({
        estado: ESTADO_APRESENTACAO_PADRAO,
        prontoParaAvaliar: false,
        temDadosReais: false,
      }),
    ).toBe(false)
  })

  it('não repete para quem viu ou pulou (estado sincronizado)', () => {
    for (const situacao of ['vista', 'pulada'] as const) {
      expect(
        deveMostrarApresentacao({
          estado: { ...ESTADO_APRESENTACAO_PADRAO, situacao },
          prontoParaAvaliar: true,
          temDadosReais: false,
        }),
      ).toBe(false)
    }
  })

  it('estado ainda carregando não mostra nada', () => {
    expect(
      deveMostrarApresentacao({
        estado: undefined,
        prontoParaAvaliar: true,
        temDadosReais: false,
      }),
    ).toBe(false)
  })
})

describe('estado da apresentação', () => {
  it('normaliza lixo vindo da nuvem sem quebrar', () => {
    const estado = normalizarEstadoApresentacao({
      situacao: 'qualquer',
      telaAtual: 999,
      passos: { titular: 'feito', meta: 'inventado', outro: 'feito' },
      checklistDispensado: 'sim',
    })
    expect(estado.situacao).toBe('nova')
    expect(estado.telaAtual).toBe(8)
    expect(estado.passos).toEqual({ titular: 'feito' })
    expect(estado.checklistDispensado).toBe(false)
  })

  it('concluir marca vista com data; pular guarda a tela para retomar', () => {
    const concluida = concluirApresentacao(ESTADO_APRESENTACAO_PADRAO, '2026-12-26')
    expect(concluida.situacao).toBe('vista')
    expect(concluida.vistaEm).toBe('2026-12-26')

    const pulada = pularApresentacao(ESTADO_APRESENTACAO_PADRAO, 3)
    expect(pulada.situacao).toBe('pulada')
    expect(pulada.telaAtual).toBe(3)
  })

  it('fechar ao rever não apaga o "vista"', () => {
    const vista = concluirApresentacao(ESTADO_APRESENTACAO_PADRAO, '2026-12-26')
    expect(pularApresentacao(vista, 0).situacao).toBe('vista')
  })
})

describe('primeiros passos', () => {
  it('passo feito de verdade aparece feito sem marca manual', () => {
    const passos = resolverPassos(ESTADO_APRESENTACAO_PADRAO, {
      ...FATOS_VAZIOS,
      temTitularPrincipal: true,
      temMeta: true,
    })
    expect(passos.find((p) => p.id === 'titular')).toMatchObject({
      situacao: 'feito',
      percebido: true,
    })
    expect(passos.find((p) => p.id === 'meta')?.situacao).toBe('feito')
    expect(passos.find((p) => p.id === 'familia')?.situacao).toBe('pendente')
  })

  it('marca manual vale e pular conta como resolvido no progresso', () => {
    let estado = marcarPasso(ESTADO_APRESENTACAO_PADRAO, 'avisos', 'feito')
    estado = marcarPasso(estado, 'familia', 'pulado')
    const passos = resolverPassos(estado, FATOS_VAZIOS)
    expect(progressoPassos(passos)).toEqual({ resolvidos: 2, total: 6, percentual: 33 })
  })

  it('desmarcar volta para pendente', () => {
    let estado = marcarPasso(ESTADO_APRESENTACAO_PADRAO, 'meta', 'pulado')
    estado = marcarPasso(estado, 'meta', 'pendente')
    expect(estado.passos.meta).toBeUndefined()
  })

  it('checklist só para quem passou pela apresentação e tem pendência', () => {
    const pendentes = resolverPassos(ESTADO_APRESENTACAO_PADRAO, FATOS_VAZIOS)
    // Quem já usava e nunca abriu: sem checklist.
    expect(deveMostrarChecklist(ESTADO_APRESENTACAO_PADRAO, pendentes)).toBe(false)
    const pulada = pularApresentacao(ESTADO_APRESENTACAO_PADRAO, 0)
    expect(deveMostrarChecklist(pulada, pendentes)).toBe(true)
    expect(
      deveMostrarChecklist({ ...pulada, checklistDispensado: true }, pendentes),
    ).toBe(false)
    const tudoFeito = resolverPassos(pulada, {
      temTitularPrincipal: true,
      familiaJunta: true,
      temMovimentos: true,
      avisosAtivos: true,
      temContaAPagar: true,
      temMeta: true,
    })
    expect(deveMostrarChecklist(pulada, tudoFeito)).toBe(false)
  })
})

describe('gesto entre telas', () => {
  it('arrastar para a esquerda avança, para a direita volta', () => {
    expect(direcaoDoArrasto(-90, 8)).toBe('avancar')
    expect(direcaoDoArrasto(90, -8)).toBe('voltar')
  })

  it('toque curto ou rolagem vertical não troca de tela', () => {
    expect(direcaoDoArrasto(-30, 0)).toBeNull()
    expect(direcaoDoArrasto(-70, 90)).toBeNull()
  })
})
