import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import {
  mesmoEstabelecimento,
  sugerirCategoriaComConfianca,
  type SugestaoCategoria,
} from '../domain/categorizacao'
import { diasEntre, hojeISO } from '../domain/format'
import { normalizarTexto } from '../domain/importacao'
import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  RegraCategorizacao,
} from '../domain/types'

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
 *
 * Coexistência com o Pluggy (complemento, não alternativa): o Pluggy
 * atualiza uma vez por dia e uma transação pode levar até 1 dia para
 * aparecer. A notificação adianta esse lançamento: ao confirmar, nasce um
 * lançamento PROVISÓRIO já realizado (o dinheiro já se moveu, então saldo
 * e acerto contam uma vez, na hora), marcado com as tags de origem abaixo.
 * Quando a sincronização do Pluggy trouxer a mesma transação, ela concilia
 * com o provisório (valor/data/contraparte/conta/tipo — ver
 * `encontrarConciliacao` na Edge Function `banco-conectado`) em vez de criar
 * outro: a tag de provisório sai, entra `banco-conectado` e nada é contado
 * duas vezes. Sem Pluggy, o provisório confirmado continua valendo como
 * lançamento normal — a tag só registra a origem.
 *
 * Limites de plataforma: só o app Android instalado lê notificação de
 * outro app (NotificationListenerService, com permissão explícita do
 * Android). Na web/PWA o navegador não permite essa leitura — o card
 * explica em vez de sumir — e no iOS também não existe esse acesso.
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
  /** Contraparte: loja (despesa) ou quem enviou (Pix/transferência recebida). */
  estabelecimento: string
  tipo: 'despesa' | 'receita'
  /** Como o dinheiro se moveu, quando a notificação diz — guia a conta sugerida. */
  meio: 'pix' | 'credito' | 'debito' | null
  recebidoEm: number
}

/** Tag de origem: nasceu de notificação bancária confirmada pela pessoa. Fica para sempre (histórico da origem). */
export const TAG_ORIGEM_NOTIFICACAO_BANCO = 'notificacao-banco'
/** Tag de estado: aguardando a transação equivalente chegar pelo Pluggy. Sai na conciliação. */
export const TAG_PROVISORIO_AGUARDANDO_PLUGGY = 'provisorio-aguardando-pluggy'
/** Tag que a sincronização do Pluggy já usa nos lançamentos que ela cria/concilia. */
export const TAG_BANCO_CONECTADO = 'banco-conectado'

/** Este lançamento é um provisório de notificação ainda não conciliado com o Pluggy? */
export function ehProvisorioNotificacao(
  lancamento: Pick<Lancamento, 'tags' | 'observacao'>,
): boolean {
  const tags = lancamento.tags ?? []
  if (tags.includes(TAG_PROVISORIO_AGUARDANDO_PLUGGY)) return true
  // Conciliado com o Pluggy: a origem fica, o estado provisório não.
  if (tags.includes(TAG_BANCO_CONECTADO)) return false
  // Provisórios antigos (antes das tags) só tinham a observação.
  return (
    tags.includes(TAG_ORIGEM_NOTIFICACAO_BANCO) ||
    /capturado de notifica/i.test(lancamento.observacao ?? '')
  )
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
  /\b(recebeu|recebido|recebida|creditado|creditada|deposito|depósito|transfer[êe]ncia recebida|pix recebido|estorno|cashback|caiu na (sua )?conta|entrou na (sua )?conta)\b/i

/**
 * Notificação que NÃO é dinheiro se movendo agora: saldo/limite (informação),
 * fatura fechada/vencendo (a compra já foi notificada quando aconteceu) e
 * Pix/pagamento agendado (ainda não saiu — lançar como realizado adiantaria
 * um gasto que pode nem acontecer). Só o título manda: um texto de compra
 * que menciona o saldo depois continua valendo.
 */
const REGEX_TITULO_NAO_E_MOVIMENTO =
  /\b(saldo|limite|fatura|agendad[oa]|programad[oa]|vencimento|extrato)\b/i

function extrairMeio(combinado: string): TransacaoNotificacaoExtraida['meio'] {
  if (/\b(cr[ée]dito)\b/i.test(combinado)) return 'credito'
  if (/\bpix\b/i.test(combinado)) return 'pix'
  if (/\b(d[ée]bito)\b/i.test(combinado)) return 'debito'
  return null
}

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

  if (REGEX_TITULO_NAO_E_MOVIMENTO.test(bruta.titulo ?? '')) return null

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
    meio: extrairMeio(combinado),
    recebidoEm: bruta.recebidoEm,
  }
}

function limparNomeEstabelecimento(bruto: string): string {
  return bruto
    .replace(/\b(no valor( de)?|no cart[ãa]o|cart[ãa]o final \d+|final \d{4}|aprovada|aprovado|com sucesso|via pix|pelo pix|cr[ée]dito|d[ée]bito)\b.*$/i, '')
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
    // Pix/transferência recebida: a contraparte é quem enviou.
    /(?:pix|transfer[êe]ncia|dep[óo]sito)\s+(?:recebid[oa]\s+)?(?:de|do|da)\s+(?:R\$\s*[0-9.,]+\s+(?:de|do|da)\s+)?(.+)/i,
    /recebeu\s+(?:um\s+)?(?:pix|transfer[êe]ncia)\s+de\s+R\$\s*[0-9.,]+\s+(?:de|do|da)\s+(.+)/i,
    /(?:aprovada?|realizada?|feita?|efetuada?)\s+(?:em|no|na)\s+(.+)/i,
    /R\$\s*[0-9.,]+\s+(?:em|no|na|para|de|do|da)\s+(.+)/i,
    /via pix\s+(?:de|do|da|para)\s+(.+)/i,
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


/**
 * Monta o lançamento provisório que nasce quando a pessoa confirma a
 * notificação. Já entra `realizado` — o banco avisou porque o dinheiro se
 * moveu, então saldo, orçamento e acerto do casal contam na hora, uma vez
 * só. As tags registram origem (`notificacao-banco`, permanente) e estado
 * (`provisorio-aguardando-pluggy`, sai quando o Pluggy conciliar). O id da
 * notificação vai na observação: confirmar duas vezes a mesma notificação
 * não cria dois lançamentos (ver `encontrarJaLancadoNotificacao`).
 * Titular não é gravado: herda da conta escolhida, igual lançamento manual.
 */
export function montarLancamentoProvisorio(
  transacao: TransacaoNotificacaoExtraida,
  contaId: number,
  categoriaId?: number,
): Omit<Lancamento, 'id'> {
  return {
    data: hojeISO(new Date(transacao.recebidoEm)),
    descricao: transacao.estabelecimento,
    valor: transacao.valor,
    tipo: transacao.tipo,
    status: 'realizado',
    contaId,
    categoriaId,
    observacao:
      `Notificação do banco (provisório, aguardando conciliação com o Pluggy) · ` +
      `${transacao.banco} · notificação ${transacao.id}`,
    tags: [TAG_ORIGEM_NOTIFICACAO_BANCO, TAG_PROVISORIO_AGUARDANDO_PLUGGY],
  }
}

/**
 * Conta sugerida para a notificação: conta ativa com o nome do banco e tipo
 * compatível com o meio (crédito → cartão; Pix/débito → corrente/poupança/
 * carteira). Só sugere quando há exatamente uma candidata — na dúvida,
 * devolve null e a pessoa escolhe na tela. Acertar a conta importa: é nela
 * que o Pluggy vai procurar o provisório para conciliar sem duplicar.
 */
export function sugerirContaNotificacao(
  transacao: Pick<TransacaoNotificacaoExtraida, 'banco' | 'meio'>,
  contas: ContaFinanceira[],
): number | null {
  const nomeBanco = normalizarTexto(transacao.banco)
  if (!nomeBanco || nomeBanco === 'banco') return null
  const tiposAceitos: ContaFinanceira['tipo'][] =
    transacao.meio === 'credito'
      ? ['cartao']
      : transacao.meio === 'pix' || transacao.meio === 'debito'
        ? ['corrente', 'poupanca', 'carteira']
        : ['corrente', 'poupanca', 'carteira', 'cartao']
  const candidatas = contas.filter(
    (c) =>
      c.id != null &&
      !c.arquivada &&
      tiposAceitos.includes(c.tipo) &&
      normalizarTexto(c.nome).includes(nomeBanco),
  )
  return candidatas.length === 1 ? candidatas[0].id! : null
}

/**
 * Dedupe no sentido inverso: a notificação só foi confirmada DEPOIS que o
 * Pluggy já sincronizou (ou a pessoa já lançou na mão, ou confirmou esta
 * mesma notificação antes)? Então não nasce provisório nenhum — devolve o
 * lançamento que já existe para a tela explicar. Mesmo critério da
 * conciliação do servidor: mesma conta/tipo/valor, data a até 3 dias e
 * contraparte parecida; sem contraparte reconhecível, só casa se for o
 * único candidato a até 1 dia. Transferência nunca casa (notificação é
 * receita/despesa).
 */
export function encontrarJaLancadoNotificacao(
  transacao: TransacaoNotificacaoExtraida,
  lancamentos: Lancamento[],
  contaId: number,
): Lancamento | null {
  const mesmaNotificacao = lancamentos.find((l) =>
    l.observacao?.includes(`notificação ${transacao.id}`),
  )
  if (mesmaNotificacao) return mesmaNotificacao

  const dataNotificacao = hojeISO(new Date(transacao.recebidoEm))
  const candidatos = lancamentos.filter(
    (l) =>
      l.contaId === contaId &&
      l.tipo === transacao.tipo &&
      Math.abs(l.valor - transacao.valor) < 0.005 &&
      Math.abs(diasEntre(l.data, dataNotificacao)) <= 3,
  )
  if (candidatos.length === 0) return null

  const comContraparte = candidatos
    .filter((l) => mesmoEstabelecimento(transacao.estabelecimento, l.descricao))
    .sort(
      (a, b) =>
        Math.abs(diasEntre(a.data, dataNotificacao)) -
        Math.abs(diasEntre(b.data, dataNotificacao)),
    )
  if (comContraparte.length > 0) return comContraparte[0]

  if (
    candidatos.length === 1 &&
    Math.abs(diasEntre(candidatos[0].data, dataNotificacao)) <= 1
  ) {
    return candidatos[0]
  }
  return null
}

/** Só o app Android instalado tem o serviço de leitura; web/PWA/iOS, não. */
export function leituraNotificacoesBancoDisponivel(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function obterConfigNotificacoesBanco(): Promise<ConfigNotificacoesBanco> {
  if (!leituraNotificacoesBancoDisponivel()) {
    return { enabled: false, allowedPackages: [], permissionGranted: false }
  }
  return BankNotificationListener.getConfig()
}

export async function salvarConfigNotificacoesBanco(
  enabled: boolean,
  allowedPackages: string[],
): Promise<void> {
  if (!leituraNotificacoesBancoDisponivel()) return
  const seguros = allowedPackages.filter((pkg) => !PACOTES_CONVERSA_BLOQUEADOS.has(pkg))
  await BankNotificationListener.setConfig({ enabled, allowedPackages: seguros })
}

export async function abrirConfiguracaoAcessoNotificacoes(): Promise<void> {
  if (!leituraNotificacoesBancoDisponivel()) return
  await BankNotificationListener.openPermissionSettings()
}

export async function listarNotificacoesBancoPendentes(): Promise<TransacaoNotificacaoExtraida[]> {
  if (!leituraNotificacoesBancoDisponivel()) return []
  const { items } = await BankNotificationListener.getPending()
  return (items ?? [])
    .map(extrairTransacaoDeNotificacao)
    .filter((t): t is TransacaoNotificacaoExtraida => t !== null)
}

export async function removerNotificacaoBancoPendente(id: string): Promise<void> {
  if (!leituraNotificacoesBancoDisponivel()) return
  await BankNotificationListener.removePending({ id })
}

export async function limparNotificacoesBancoPendentes(): Promise<void> {
  if (!leituraNotificacoesBancoDisponivel()) return
  await BankNotificationListener.clearPending()
}

export async function escutarNotificacoesBanco(
  aoReceber: (transacao: TransacaoNotificacaoExtraida) => void,
): Promise<() => void> {
  if (!leituraNotificacoesBancoDisponivel()) return () => {}
  const handle = await BankNotificationListener.addListener('bankNotificationReceived', (bruta) => {
    const extraida = extrairTransacaoDeNotificacao(bruta)
    if (extraida) aoReceber(extraida)
  })
  return () => {
    void handle.remove()
  }
}
