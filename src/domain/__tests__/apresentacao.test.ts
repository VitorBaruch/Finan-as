import { describe, expect, it } from 'vitest'
import {
  ajudaDaRota,
  ajudaVisivel,
  marcarAjudaVista,
  pulsoAjudaVisivel,
  concluirApresentacao,
  dispensarAjuda,
  escolherPerfil,
  passosTourParaPerfil,
  telasParaPerfil,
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
      }),
    ).toBe(true)
  })

  it('aparece para membro novo que entrou por convite numa família com dados', () => {
    // Regressão: os dados são da família, a pessoa é nova no app.
    // O estado dela é 'nova' mesmo enxergando lançamentos/metas/ponto.
    expect(
      deveMostrarApresentacao({
        estado: ESTADO_APRESENTACAO_PADRAO,
        prontoParaAvaliar: true,
      }),
    ).toBe(true)
  })

  it('espera a sincronização inicial antes de decidir', () => {
    expect(
      deveMostrarApresentacao({
        estado: ESTADO_APRESENTACAO_PADRAO,
        prontoParaAvaliar: false,
      }),
    ).toBe(false)
  })

  it('não repete para usuário antigo que já viu ou pulou (estado sincronizado, aparelho novo)', () => {
    for (const situacao of ['vista', 'pulada'] as const) {
      expect(
        deveMostrarApresentacao({
          estado: { ...ESTADO_APRESENTACAO_PADRAO, situacao },
          prontoParaAvaliar: true,
          }),
      ).toBe(false)
    }
  })

  it('estado ainda carregando não mostra nada', () => {
    expect(
      deveMostrarApresentacao({
        estado: undefined,
        prontoParaAvaliar: true,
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
    expect(estado.telaAtual).toBe(9)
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
    expect(progressoPassos(passos)).toEqual({ resolvidos: 2, total: 11, percentual: 18 })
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
    const tudoFeito = resolverPassos(
      { ...pulada, passos: { 'meus-dados': 'feito' } },
      {
        temTitularPrincipal: true,
        familiaJunta: true,
        temMovimentos: true,
        avisosAtivos: true,
        temContaAPagar: true,
        temMeta: true,
        tourFeito: true,
        temPlanoDividas: true,
        temCombinadoCasal: true,
        academiaComecou: true,
      },
    )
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


describe('caminho por perfil', () => {
  it('sozinho não passa por família nem consultor; família não passa por consultor', () => {
    expect(telasParaPerfil('sozinho')).not.toContain('casal-familia')
    expect(telasParaPerfil('sozinho')).not.toContain('consultor')
    expect(telasParaPerfil('familia')).toContain('casal-familia')
    expect(telasParaPerfil('familia')).not.toContain('consultor')
    expect(telasParaPerfil('consultor')).toContain('consultor')
    // Sem maratona: maior roteiro tem 10 telas, menor tem 8.
    expect(telasParaPerfil('consultor')).toHaveLength(10)
    expect(telasParaPerfil('sozinho')).toHaveLength(8)
    for (const perfil of ['sozinho', 'familia', 'consultor'] as const) {
      expect(telasParaPerfil(perfil)).toContain('dividas')
      expect(telasParaPerfil(perfil).at(-1)).toBe('configuracao')
    }
  })

  it('checklist filtra passos do perfil e tour feito se marca sozinho', () => {
    const sozinho = escolherPerfil(ESTADO_APRESENTACAO_PADRAO, 'sozinho')
    const passos = resolverPassos(sozinho, FATOS_VAZIOS)
    expect(passos.map((p) => p.id)).not.toContain('familia')
    expect(passos.map((p) => p.id)).not.toContain('casal-prosperar')
    expect(passos.map((p) => p.id)).toContain('tour')
    const comTour = resolverPassos(
      { ...sozinho, tour: { situacao: 'feito', passoAtual: 7 } },
      FATOS_VAZIOS,
    )
    expect(comTour.find((p) => p.id === 'tour')?.situacao).toBe('feito')
  })

  it('perfil e tour sobrevivem à normalização; lixo cai no padrão', () => {
    const estado = normalizarEstadoApresentacao({
      perfil: 'consultor',
      tour: { situacao: 'em-andamento', passoAtual: 3 },
      ajudasDispensadas: ['hoje', 42],
    })
    expect(estado.perfil).toBe('consultor')
    expect(estado.tour).toEqual({ situacao: 'em-andamento', passoAtual: 3 })
    expect(estado.ajudasDispensadas).toEqual(['hoje'])
    expect(normalizarEstadoApresentacao({ perfil: 'x', tour: 'y' }).perfil).toBeNull()
  })
})

describe('tour e ajuda contextual', () => {
  it('tour do sozinho pula a tela do casal', () => {
    expect(passosTourParaPerfil('sozinho').map((p) => p.id)).not.toContain('casal')
    expect(passosTourParaPerfil('familia').map((p) => p.id)).toContain('casal')
  })

  it('ajuda só para quem passou pela apresentação e some ao dispensar', () => {
    expect(ajudaVisivel(ESTADO_APRESENTACAO_PADRAO, 'hoje')).toBe(false)
    const pulada = pularApresentacao(ESTADO_APRESENTACAO_PADRAO, 0)
    expect(ajudaVisivel(pulada, 'hoje')).toBe(true)
    expect(ajudaVisivel(dispensarAjuda(pulada, 'hoje'), 'hoje')).toBe(false)
    expect(ajudaDaRota('/casal')?.id).toBe('casal')
    expect(ajudaDaRota('/planejador-dividas')?.primeiroPasso).toContain('veredito')
  })

  it('pulso do botão ? aparece uma única vez por tela', () => {
    const pulada = pularApresentacao(ESTADO_APRESENTACAO_PADRAO, 0)
    expect(pulsoAjudaVisivel(pulada, 'hoje')).toBe(true)
    const vista = marcarAjudaVista(pulada, 'hoje')
    expect(pulsoAjudaVisivel(vista, 'hoje')).toBe(false)
    expect(pulsoAjudaVisivel(vista, 'vencimentos')).toBe(true)
    expect(pulsoAjudaVisivel(ESTADO_APRESENTACAO_PADRAO, 'hoje')).toBe(false)
  })
})
