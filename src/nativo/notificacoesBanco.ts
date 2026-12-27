import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import {
  sugerirCategoriaComConfianca,
  type SugestaoCategoria,
} from '../domain/categorizacao'
import type { Categoria, Lancamento, RegraCategorizacao } from '../domain/types'

/**
 * Leitura opcional (opt-in) de notificações de apps bancários no Android.
 *
 * Privacidade:
 * - Desligada por padrão e exige permissão explícita no Android.
 * - Só escuta os pacotes de bancos que o usuário marcar explicitamente.
 * - Apps de conversa pessoal (WhatsApp, Telegram, SMS, Instagram, e-mail etc.)
 *   são bloqueados no serviço nativo antes de qualquer leitura.
 * - O texto não vai para servidor: extrai valor + estabelecimento no aparelho
 *   e entrega ao motor de categorização existente (`sugerirCategoriaComConfianca`).
 */

export interface BancoSuportado {
  pacote: string
  nome: string
}

export const BANCOS_SUPORTADOS: readonly BancoSuportado[] = [
  { pacote: 'com.nu.production', nome: 'Nubank' },
  { pacote: 'com.itau', nome: 'Itaú' },
  { pacote: 'com.itau.pers', nome: 'Itaú Personnalité' },
  { pacote: 'com.bradesco', nome: 'Bradesco' },
  { pacote: 'com.santander.app', nome: 'Santander' },
  { pacote: 'br.com.bb.android', nome: 'Banco do Brasil' },
  { pacote: 'br.com.intermedium', nome: 'Banco Inter' },
  { pacote: 'com.c6bank.app', nome: 'C6 Bank' },
  { pacote: 'br.com.gabba.Caixa', nome: 'Caixa' },
  { pacote: 'com.mercadopago.wallet', nome: 'Mercado Pago' },
  { pacote: 'com.picpay', nome: 'PicPay' },
  { pacote: 'com.btg.pactual.digital.mobile', nome: 'BTG Pactual' },
  { pacote: 'br.com.xp.carteira', nome: 'XP' },
  { pacote: 'br.com.sicredi.app', nome: 'Sicredi' },
  { pacote: 'br.com.sicoobnet', nome: 'Sicoob' },
  { pacote: 'br.com.neon', nome: 'Neon' },
  { pacote: 'br.com.uol.ps.myaccount', nome: 'PagBank' },
] as const

export const PACOTES_CONVERSA_BLOQUEADOS = new Set<string>([
  'com.whatsapp',
  'com.whatsapp.w4b',
  'org.telegram.messenger',
  'org.telegram.messenger.web',
  'org.thoughtcrime.securesms',
  'com.instagram.android',
  'com.facebook.orca',
  'com.facebook.mlite',
  'com.discord',
  'com.google.android.apps.messaging',
  'com.samsung.android.messaging',
  'com.android.mms',
  'com.google.android.gm',
  'com.microsoft.office.outlook',
  'com.Slack',
  'com.microsoft.teams',
  'com.snapchat.android',
  'com.zhiliaoapp.musically',
  'com.twitter.android',
  'com.viber.voip',
  'jp.naver.line.android',
])

export interface NotificacaoBancariaBruta {
  id: string
  pacote: string
  titulo: string
  texto: string
  recebidoEm: number
}

export interface TransacaoNotificacaoExtraida {
  id: string
  pacote: string
  banco: string
  valor: number
  estabelecimento: string
  tipo: 'despesa' | 'receita'
  recebidoEm: number
}

export interface ConfigNotificacoesBanco {
  enabled: boolean
  allowedPackages: string[]
  permissionGranted: boolean
}

export interface BankNotificationPluginInterface {
  isPermissionGranted(): Promise<{ granted: boolean }>
  openPermissionSettings(): Promise<void>
  getConfig(): Promise<ConfigNotificacoesBanco>
  setConfig(options: { enabled: boolean; allowedPackages: string[] }): Promise<void>
  getPending(): Promise<{ items: NotificacaoBancariaBruta[] }>
  removePending(options: { id: string }): Promise<void>
  clearPending(): Promise<void>
  addListener(
    eventName: 'bankNotificationReceived',
    listenerFunc: (item: NotificacaoBancariaBruta) => void,
  ): Promise<PluginListenerHandle>
}

const BankNotificationListener = registerPlugin<BankNotificationPluginInterface>(
  'BankNotificationListener',
)

export function nomeBancoPorPacote(pacote: string): string {
  return BANCOS_SUPORTADOS.find((b) => b.pacote === pacote)?.nome ?? 'Banco'
}

const REGEX_VALOR_BRL = /R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})/

const REGEX_RECEITA =
  /\b(recebeu|recebido|recebida|creditado|deposito|depósito|transfer[êe]ncia recebida|pix recebido|estorno|cashback)\b/i

/**
 * Extrai valor em reais, tipo (despesa/receita) e nome do estabelecimento
 * a partir do título e texto de uma notificação bancária brasileira.
 * Função pura — testada com formatos de Nubank, Itaú, Inter, C6, Bradesco,
 * Santander, BB, Mercado Pago e PicPay.
 */
export function extrairTransacaoDeNotificacao(
  bruta: NotificacaoBancariaBruta,
): TransacaoNotificacaoExtraida | null {
  if (!bruta.pacote || PACOTES_CONVERSA_BLOQUEADOS.has(bruta.pacote)) return null

  const combinado = `${bruta.titulo ?? ''} ${bruta.texto ?? ''}`.replace(/\s+/g, ' ').trim()
  const matchValor = combinado.match(REGEX_VALOR_BRL)
  if (!matchValor) return null

  const valor = Number(matchValor[1].replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(valor) || valor <= 0) return null

  const tipo: 'despesa' | 'receita' = REGEX_RECEITA.test(combinado) ? 'receita' : 'despesa'
  const estabelecimento = extrairEstabelecimento(bruta.titulo ?? '', bruta.texto ?? '')

  return {
    id: bruta.id,
    pacote: bruta.pacote,
    banco: nomeBancoPorPacote(bruta.pacote),
    valor,
    estabelecimento: estabelecimento || `Movimentação ${nomeBancoPorPacote(bruta.pacote)}`,
    tipo,
    recebidoEm: bruta.recebidoEm,
  }
}

function limparNomeEstabelecimento(bruto: string): string {
  return bruto
    .replace(/\b(no cart[ãa]o|cart[ãa]o final \d+|final \d{4}|aprovada|aprovado|com sucesso|via pix|pelo pix|cr[ée]dito|d[ée]bito)\b.*$/i, '')
    .replace(/^[\s\-–—:|.,]+|[\s\-–—:|.,!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

function extrairEstabelecimento(titulo: string, texto: string): string {
  const candidatos = [texto, titulo]
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  // Padrões comuns dos bancos brasileiros:
  // "Compra de R$ 45,90 aprovada em PADARIA PAO QUENTE"
  // "Você enviou um Pix de R$ 120,00 para MARIA SILVA"
  // "Pix recebido de R$ 300,00 de JOAO SANTOS"
  // "Compra no débito R$ 32,00 - UBER TRIP"
  const padroes = [
    /(?:aprovada?|realizada?|feita?|efetuada?)\s+(?:em|no|na)\s+(.+)/i,
    /R\$\s*[0-9.,]+\s+(?:em|no|na|para|de)\s+(.+)/i,
    /(?:para|de|em)\s+([A-ZÀ-Ú0-9][^\n.!?]{2,})/i,
    /R\$\s*[0-9.,]+\s*[-–—|]\s*(.+)/i,
  ]

  for (const fonte of candidatos) {
    for (const padrao of padroes) {
      const m = fonte.match(padrao)
      if (m?.[1]) {
        const limpo = limparNomeEstabelecimento(m[1])
        if (limpo.length >= 2 && !/^R\$/.test(limpo)) return limpo
      }
    }
  }

  // Fallback: remove o valor e palavras genéricas do texto
  const semValor = texto
    .replace(REGEX_VALOR_BRL, '')
    .replace(/\b(compra|pagamento|pix|enviado|recebido|aprovada|aprovado|você|voce|no valor de|de)\b/gi, ' ')
  return limparNomeEstabelecimento(semValor)
}

export interface SugestaoNotificacaoBanco {
  transacao: TransacaoNotificacaoExtraida
  sugestaoCategoria: SugestaoCategoria
}

/**
 * Entrega a transação extraída diretamente ao motor de categorização
 * existente (`sugerirCategoriaComConfianca`), sem duplicar nem alterar regras.
 */
export function categorizarNotificacaoBanco(
  transacao: TransacaoNotificacaoExtraida,
  contexto: {
    categorias: Categoria[]
    regras: RegraCategorizacao[]
    historico: Lancamento[]
  },
): SugestaoNotificacaoBanco {
  const valorComSinal =
    transacao.tipo === 'despesa' ? -Math.abs(transacao.valor) : Math.abs(transacao.valor)
  const sugestaoCategoria = sugerirCategoriaComConfianca({
    descricao: transacao.estabelecimento,
    valor: valorComSinal,
    categorias: contexto.categorias,
    regras: contexto.regras,
    historico: contexto.historico,
  })
  return { transacao, sugestaoCategoria }
}

export async function obterConfigNotificacoesBanco(): Promise<ConfigNotificacoesBanco> {
  if (!Capacitor.isNativePlatform()) {
    return { enabled: false, allowedPackages: [], permissionGranted: false }
  }
  return BankNotificationListener.getConfig()
}

export async function salvarConfigNotificacoesBanco(
  enabled: boolean,
  allowedPackages: string[],
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const seguros = allowedPackages.filter((pkg) => !PACOTES_CONVERSA_BLOQUEADOS.has(pkg))
  await BankNotificationListener.setConfig({ enabled, allowedPackages: seguros })
}

export async function abrirConfiguracaoAcessoNotificacoes(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await BankNotificationListener.openPermissionSettings()
}

export async function listarNotificacoesBancoPendentes(): Promise<TransacaoNotificacaoExtraida[]> {
  if (!Capacitor.isNativePlatform()) return []
  const { items } = await BankNotificationListener.getPending()
  return (items ?? [])
    .map(extrairTransacaoDeNotificacao)
    .filter((t): t is TransacaoNotificacaoExtraida => t !== null)
}

export async function removerNotificacaoBancoPendente(id: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await BankNotificationListener.removePending({ id })
}

export async function limparNotificacoesBancoPendentes(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await BankNotificationListener.clearPending()
}

export async function escutarNotificacoesBanco(
  aoReceber: (transacao: TransacaoNotificacaoExtraida) => void,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {}
  const handle = await BankNotificationListener.addListener('bankNotificationReceived', (bruta) => {
    const extraida = extrairTransacaoDeNotificacao(bruta)
    if (extraida) aoReceber(extraida)
  })
  return () => {
    void handle.remove()
  }
}
