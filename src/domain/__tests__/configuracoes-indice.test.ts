import { describe, expect, it } from 'vitest'
import {
  buscarItensConfiguracoes,
  GRUPOS_CONFIGURACOES,
  itensDoGrupo,
  ITENS_CONFIGURACOES,
} from '../configuracoesIndice'

describe('índice das Configurações', () => {
  it('essencial primeiro e aberto: conta, família, banco; avançado por último e recolhido', () => {
    expect(GRUPOS_CONFIGURACOES.map((g) => g.id)).toEqual([
      'conta-seguranca',
      'familia-pessoas',
      'banco-avisos',
      'aparencia-ajuda',
      'dados-backup',
      'avancado-admin',
    ])
    expect(GRUPOS_CONFIGURACOES.slice(0, 3).every((g) => g.abertoPorPadrao)).toBe(true)
    expect(GRUPOS_CONFIGURACOES.slice(3).every((g) => !g.abertoPorPadrao)).toBe(true)
  })

  it('nada some: todo item tem grupo válido, id único e nenhum grupo fica vazio', () => {
    const idsGrupos = new Set(GRUPOS_CONFIGURACOES.map((g) => g.id))
    expect(new Set(ITENS_CONFIGURACOES.map((i) => i.id)).size).toBe(ITENS_CONFIGURACOES.length)
    for (const item of ITENS_CONFIGURACOES) {
      expect(idsGrupos.has(item.grupoId)).toBe(true)
      expect(item.titulo.length).toBeGreaterThan(0)
      expect(item.palavrasChave.length).toBeGreaterThan(0)
    }
    for (const grupo of GRUPOS_CONFIGURACOES) {
      expect(itensDoGrupo(grupo.id).length).toBeGreaterThan(0)
    }
    // Os cartões que já existiam continuam todos no índice.
    expect(ITENS_CONFIGURACOES.map((i) => i.id)).toEqual([
      'seguranca',
      'uso-sem-internet',
      'biometria',
      'familia',
      'titulares',
      'consultor',
      'banco-conectado',
      'notificacoes-banco',
      'avisos-vencimento',
      'demonstracao',
      'widgets',
      'modo-simples',
      'aparencia',
      'apresentacao',
      'suporte-beta',
      'onde-ficam',
      'backup',
      'planilha',
      'revisao-dados',
      'cotacoes',
      'conectar-ia',
      'painel-consultor',
      'operador',
      'backup-automatico',
      'restaurar-backup',
      'meus-dados',
      'comecar-do-zero',
      'zona-de-risco',
    ])
  })

  it('busca acha pelo português do dia a dia, sem acento e sem nome técnico', () => {
    const primeiro = (termo: string) => buscarItensConfiguracoes(termo)[0]?.id
    expect(primeiro('trocar senha')).toBe('seguranca')
    expect(primeiro('convidar esposa')).toBe('familia')
    expect(primeiro('conectar banco')).toBe('banco-conectado')
    expect(primeiro('notificacao')).toBe('notificacoes-banco')
    expect(primeiro('tema escuro')).toBe('aparencia')
    expect(primeiro('excel')).toBe('planilha')
    expect(primeiro('excluir conta')).toBe('meus-dados')
    expect(primeiro('dolar')).toBe('cotacoes')
    expect(primeiro('backup')).toBe('backup')
    expect(primeiro('demonstração')).toBe('demonstracao')
    expect(primeiro('demo')).toBe('demonstracao')
    expect(primeiro('família fictícia')).toBe('demonstracao')
    expect(primeiro('testar o app')).toBe('demonstracao')
    expect(primeiro('suporte')).toBe('suporte-beta')
    expect(primeiro('feedback')).toBe('suporte-beta')
  })

  it('termo vazio devolve tudo na ordem da tela; termo sem match devolve vazio', () => {
    expect(buscarItensConfiguracoes('')).toEqual(ITENS_CONFIGURACOES)
    expect(buscarItensConfiguracoes('   ')).toEqual(ITENS_CONFIGURACOES)
    expect(buscarItensConfiguracoes('xyzzy-inexistente')).toEqual([])
  })

  it('cartão condicional avisa na busca em vez de levar a espaço vazio', () => {
    for (const id of ['biometria', 'cotacoes', 'painel-consultor', 'backup-automatico']) {
      expect(ITENS_CONFIGURACOES.find((i) => i.id === id)?.nota).toBeTruthy()
    }
  })
})
