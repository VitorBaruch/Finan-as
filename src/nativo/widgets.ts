import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  criarSnapshotWidgets,
  normalizarPrivacidadeWidget,
  validarSnapshotWidgetsSeguro,
  type EntradaWidgetsSnapshot,
  type IdWidget,
  type ModoPrivacidadeWidget,
  type SnapshotWidgets,
} from '../domain/widgetsSnapshot'

/**
 * Ponte Capacitor dos widgets Android.
 *
 * Fluxo seguro: o domínio monta o snapshot JÁ filtrado por privacidade
 * (src/domain/widgetsSnapshot.ts) e só esse JSON mínimo atravessa para o
 * nativo, que grava em SharedPreferences privadas do app e pede
 * atualização aos providers. Na web/PWA tudo é no-op (o snapshot ainda é
 * devolvido para prévia/teste em Configurações).
 *
 * Integração pendente (fora desta frente isolada): chamar
 * `salvarSnapshotWidgets` ao abrir/sincronizar/alterar dados, limpar ao
 * entrar na demonstração/sair da conta e ligar `rotaDeDeepLinkWidget`
 * no tratador de deep links existente.
 */

export interface EstadoWidgetsNativo {
  temSnapshot: boolean
  privacidade: ModoPrivacidadeWidget
  atualizadoEm: string | null
  /** Quantidade instalada por widget (0 = não está na tela inicial). */
  instalados: Partial<Record<IdWidget, number>>
  totalInstalados: number
}

export interface WidgetsPluginInterface {
  atualizarSnapshot(opcoes: { snapshotJson: string; privacidade: ModoPrivacidadeWidget }): Promise<void>
  limparSnapshot(): Promise<void>
  solicitarAtualizacao(): Promise<void>
  obterEstado(): Promise<EstadoWidgetsNativo>
}

const WidgetsNativo = registerPlugin<WidgetsPluginInterface>('FinancasWidgets')

export const CHAVE_PRIVACIDADE_WIDGETS = 'financas-familia:widgets-privacidade'

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function armazenamentoPadrao(): Armazenamento | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** Privacidade escolhida; ausente/inválida = discreto (padrão seguro). */
export function lerPrivacidadeWidgets(
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
): ModoPrivacidadeWidget {
  try {
    return normalizarPrivacidadeWidget(armazenamento?.getItem(CHAVE_PRIVACIDADE_WIDGETS))
  } catch {
    return normalizarPrivacidadeWidget(null)
  }
}

export function salvarPrivacidadeWidgets(
  privacidade: ModoPrivacidadeWidget,
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
): ModoPrivacidadeWidget {
  const normalizada = normalizarPrivacidadeWidget(privacidade)
  try {
    armazenamento?.setItem(CHAVE_PRIVACIDADE_WIDGETS, normalizada)
  } catch {
    // Sem armazenamento (modo privado): vale só para esta sessão.
  }
  return normalizada
}

function ehNativo(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export interface ResultadoSalvarSnapshot {
  snapshot: SnapshotWidgets
  gravado: boolean
  motivo?: 'web' | 'demonstracao-limpo' | 'snapshot-invalido' | 'falha-nativa'
}

/**
 * Monta (com privacidade aplicada) e grava o snapshot no Android.
 * Demonstração nunca grava dado: limpa o que estava na tela inicial.
 */
export async function salvarSnapshotWidgets(
  entrada: EntradaWidgetsSnapshot,
  plugin: WidgetsPluginInterface = WidgetsNativo,
  nativo: boolean = ehNativo(),
): Promise<ResultadoSalvarSnapshot> {
  const snapshot = criarSnapshotWidgets({
    ...entrada,
    privacidade: entrada.privacidade ?? lerPrivacidadeWidgets(),
  })
  if (!validarSnapshotWidgetsSeguro(snapshot)) {
    return { snapshot, gravado: false, motivo: 'snapshot-invalido' }
  }
  if (!nativo) return { snapshot, gravado: false, motivo: 'web' }
  try {
    if (snapshot.origem === 'demonstracao-limpo') {
      await plugin.limparSnapshot()
      return { snapshot, gravado: false, motivo: 'demonstracao-limpo' }
    }
    await plugin.atualizarSnapshot({
      snapshotJson: JSON.stringify(snapshot),
      privacidade: snapshot.privacidade,
    })
    return { snapshot, gravado: true }
  } catch {
    return { snapshot, gravado: false, motivo: 'falha-nativa' }
  }
}

export async function limparSnapshotWidgets(
  plugin: WidgetsPluginInterface = WidgetsNativo,
  nativo: boolean = ehNativo(),
): Promise<boolean> {
  if (!nativo) return false
  try {
    await plugin.limparSnapshot()
    return true
  } catch {
    return false
  }
}

export async function solicitarAtualizacaoWidgets(
  plugin: WidgetsPluginInterface = WidgetsNativo,
  nativo: boolean = ehNativo(),
): Promise<boolean> {
  if (!nativo) return false
  try {
    await plugin.solicitarAtualizacao()
    return true
  } catch {
    return false
  }
}

export async function obterEstadoWidgets(
  plugin: WidgetsPluginInterface = WidgetsNativo,
  nativo: boolean = ehNativo(),
): Promise<EstadoWidgetsNativo> {
  const vazio: EstadoWidgetsNativo = {
    temSnapshot: false,
    privacidade: lerPrivacidadeWidgets(),
    atualizadoEm: null,
    instalados: {},
    totalInstalados: 0,
  }
  if (!nativo) return vazio
  try {
    const estado = await plugin.obterEstado()
    return {
      temSnapshot: estado.temSnapshot === true,
      privacidade: normalizarPrivacidadeWidget(estado.privacidade),
      atualizadoEm: typeof estado.atualizadoEm === 'string' ? estado.atualizadoEm : null,
      instalados: estado.instalados ?? {},
      totalInstalados: Number.isFinite(estado.totalInstalados) ? estado.totalInstalados : 0,
    }
  } catch {
    return vazio
  }
}

/**
 * Deep links dos widgets/atalhos/tile -> rota hash interna.
 * Lista fechada: slug desconhecido devolve null (nunca navega para
 * rota arbitrária vinda de fora). Ações viram query na tela certa;
 * quem integra decide abrir a folha correspondente.
 */
const ROTAS_DEEP_LINK_WIDGET: Record<string, string> = {
  hoje: '#/',
  vencimentos: '#/vencimentos',
  cartoes: '#/cartoes',
  // A tela Assinaturas é de outra frente; até ela existir, o link cai
  // em Recorrências (onde as assinaturas já vivem) em vez de quebrar.
  assinaturas: '#/assinaturas',
  acoes: '#/?acao=acoes-rapidas',
  'acao/voz': '#/?acao=voz',
  'acao/foto': '#/?acao=foto',
  'acao/boleto': '#/vencimentos?acao=boleto',
  'acao/ponto': '#/meu-trabalho?acao=ponto',
  'casal-e-familia': '#/casal-e-familia',
  folego: '#/folego',
  metas: '#/metas',
  'meu-trabalho': '#/meu-trabalho',
  orcamento: '#/orcamento',
  lancamentos: '#/lancamentos',
  'posso-comprar': '#/?acao=posso-comprar',
  'configuracoes-widgets': '#/configuracoes?secao=widgets',
}

export function rotaDeDeepLinkWidget(urlBruta: string): string | null {
  let url: URL
  try {
    url = new URL(urlBruta)
  } catch {
    return null
  }
  if (url.protocol !== 'financasfamilia:' || url.hostname !== 'abrir') return null
  const slug = url.pathname.split('/').filter(Boolean)
    .map((parte) => {
      try { return decodeURIComponent(parte) } catch { return parte }
    })
    .join('/')
  return ROTAS_DEEP_LINK_WIDGET[slug] ?? null
}
