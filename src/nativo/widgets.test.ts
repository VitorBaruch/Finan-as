import { describe, expect, it, vi } from 'vitest'
import {
  lerPrivacidadeWidgets,
  rotaDeDeepLinkWidget,
  salvarPrivacidadeWidgets,
  salvarSnapshotWidgets,
  type WidgetsPluginInterface,
} from './widgets'

function pluginFalso(): WidgetsPluginInterface & { gravados: string[]; limpezas: number } {
  const gravados: string[] = []
  const plugin = {
    gravados,
    limpezas: 0,
    atualizarSnapshot: vi.fn(async ({ snapshotJson }: { snapshotJson: string }) => {
      gravados.push(snapshotJson)
    }),
    limparSnapshot: vi.fn(async () => { plugin.limpezas += 1 }),
    solicitarAtualizacao: vi.fn(async () => {}),
    obterEstado: vi.fn(async () => ({
      temSnapshot: true,
      privacidade: 'discreto' as const,
      atualizadoEm: null,
      instalados: { livreHoje: 1 },
      totalInstalados: 1,
    })),
  }
  return plugin
}

describe('ponte de widgets', () => {
  it('grava só o snapshot filtrado (discreto por padrão) no plugin nativo', async () => {
    const plugin = pluginFalso()
    const r = await salvarSnapshotWidgets(
      { livreHoje: { valor: 321.1 }, assinaturas: { itens: [{ rotulo: 'Segredo', valor: 10, privado: true }] } },
      plugin,
      true,
    )
    expect(r.gravado).toBe(true)
    expect(plugin.gravados).toHaveLength(1)
    expect(plugin.gravados[0]).not.toContain('Segredo')
    expect(plugin.gravados[0]).not.toMatch(/R\$\s*[0-9]/)
    expect(JSON.parse(plugin.gravados[0]).privacidade).toBe('discreto')
  })

  it('demonstração limpa o widget em vez de gravar dado fictício', async () => {
    const plugin = pluginFalso()
    const r = await salvarSnapshotWidgets(
      { demonstracao: true, livreHoje: { valor: 999 } },
      plugin,
      true,
    )
    expect(r.gravado).toBe(false)
    expect(r.motivo).toBe('demonstracao-limpo')
    expect(plugin.limpezas).toBe(1)
    expect(plugin.gravados).toEqual([])
  })

  it('na web é no-op e devolve o snapshot para prévia', async () => {
    const plugin = pluginFalso()
    const r = await salvarSnapshotWidgets({ livreHoje: { valor: 10 } }, plugin, false)
    expect(r.gravado).toBe(false)
    expect(r.motivo).toBe('web')
    expect(r.snapshot.widgets.livreHoje.id).toBe('livreHoje')
    expect(plugin.gravados).toEqual([])
  })

  it('privacidade persistida tem padrão discreto e valida o valor', () => {
    const memoria = new Map<string, string>()
    const armazenamento = {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => { memoria.set(k, v) },
      removeItem: (k: string) => { memoria.delete(k) },
    }
    expect(lerPrivacidadeWidgets(armazenamento)).toBe('discreto')
    salvarPrivacidadeWidgets('completo', armazenamento)
    expect(lerPrivacidadeWidgets(armazenamento)).toBe('completo')
    memoria.set('financas-familia:widgets-privacidade', 'aberto-geral')
    expect(lerPrivacidadeWidgets(armazenamento)).toBe('discreto')
  })

  it('deep links de widget/ação resolvem para rotas internas da lista fechada', () => {
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/hoje')).toBe('#/')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/vencimentos')).toBe('#/vencimentos')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/acao/voz')).toBe('#/?acao=voz')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/acao/ponto')).toBe('#/meu-trabalho?acao=ponto')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/posso-comprar')).toBe('#/?acao=posso-comprar')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/configuracoes-widgets')).toBe('#/configuracoes?secao=widgets')
    expect(rotaDeDeepLinkWidget('financasfamilia://abrir/rota-qualquer')).toBeNull()
    expect(rotaDeDeepLinkWidget('financasfamilia://convite/ABCD-1234')).toBeNull()
    expect(rotaDeDeepLinkWidget('https://exemplo.com/abrir/hoje')).toBeNull()
  })
})
