import { supabase } from './supabaseClient'
import { erroFormatoPluggy, limparValorPluggy } from '../domain/juridico'
import { exigirOnlineParaAcaoSensivel } from './offline'

/**
 * Banco conectado (Pluggy Passport, uso pessoal): o app só lê o estado
 * (conexões/contas/última sincronização, via RLS) e chama a Edge
 * Function `banco-conectado` para agir. A credencial do Passport é
 * enviada uma única vez, direto para a função, que grava no cofre do
 * servidor (Vault) — ela nunca fica neste aparelho (Dexie/localStorage)
 * e nunca volta para o navegador. Desenho em
 * docs/banco-conectado-pluggy.md.
 */

export type StatusConexaoBanco = 'pendente' | 'conectado' | 'erro' | 'desconectado'

export interface ConexaoBanco {
  id: string
  userId: string
  instituicao: string
  titular: string
  status: StatusConexaoBanco
  ultimaSincronizacao: string | null
  ultimoErro: string | null
  /** true quando a conexão é de quem está logado (só o dono age). */
  ehMinha: boolean
  /** Consentimento do Open Finance, quando a Pluggy responde (ampliado). */
  consentimentoStatus?: string | null
  consentimentoExpiraEm?: string | null
}

export interface ContaBanco {
  id: string
  conexaoId: string
  nome: string
  tipoPluggy: string
  numeroMascarado: string | null
  saldo: number | null
  moeda: string
  contaLocalId: number | null
  ehMinha: boolean
  /** creditData do cartão, quando houver (ampliado). */
  limiteCredito?: number | null
  limiteDisponivel?: number | null
  pagamentoMinimo?: number | null
  fechamentoEm?: string | null
  vencimentoEm?: string | null
}

export interface UltimaSincronizacaoBanco {
  origem: 'conexao' | 'manual' | 'agendado'
  status: 'sucesso' | 'parcial' | 'erro'
  novas: number
  conciliadas: number
  erro: string | null
  iniciadaEm: string
  /** Ampliado: aviso de endpoint opcional recusado etc. (não é erro). */
  avisos?: string | null
  investimentos?: number
  faturas?: number
  emprestimos?: number
}

export interface EstadoBancoConectado {
  conexoes: ConexaoBanco[]
  contas: ContaBanco[]
  ultimaSincronizacao: UltimaSincronizacaoBanco | null
  /** Há credencial guardada para quem está logado. */
  tenhoCredencial: boolean
}

export const ESTADO_BANCO_VAZIO: EstadoBancoConectado = {
  conexoes: [],
  contas: [],
  ultimaSincronizacao: null,
  tenhoCredencial: false,
}

/** Rótulo curto do status para a tela. */
export function rotuloStatusBanco(status: StatusConexaoBanco): string {
  switch (status) {
    case 'conectado':
      return 'Conectado'
    case 'pendente':
      return 'Aguardando primeira sincronização'
    case 'erro':
      return 'Precisa de atenção'
    case 'desconectado':
      return 'Desconectado'
  }
}

/**
 * Resumo para o card da Hoje: só aparece quando há conexão ativa ou
 * pendente/erro de alguém da família. Sem banco conectado, a Hoje não
 * ganha barulho novo.
 */
export function resumoBancoHoje(estado: EstadoBancoConectado | null): {
  mostrar: boolean
  titulo: string
  texto: string
  tom: 'good' | 'warn' | 'bad'
} {
  const ativas = (estado?.conexoes ?? []).filter((c) => c.status !== 'desconectado')
  if (ativas.length === 0) return { mostrar: false, titulo: '', texto: '', tom: 'good' }
  const comErro = ativas.find((c) => c.status === 'erro')
  if (comErro) {
    return {
      mostrar: true,
      titulo: 'Banco conectado precisa de atenção',
      texto:
        comErro.ultimoErro ??
        `${comErro.instituicao} não sincronizou. Abra Configurações → Banco conectado para ver o que fazer.`,
      tom: 'bad',
    }
  }
  const pendente = ativas.find((c) => c.status === 'pendente')
  if (pendente) {
    return {
      mostrar: true,
      titulo: 'Banco conectado sincronizando',
      texto: `${pendente.instituicao} está na primeira sincronização. Transação nova pode levar até 1 dia para aparecer.`,
      tom: 'warn',
    }
  }
  const ultima = estado?.ultimaSincronizacao
  const quando = ultima
    ? new Date(ultima.iniciadaEm).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const bancos = [...new Set(ativas.map((c) => c.instituicao))].join(', ')
  return {
    mostrar: true,
    titulo: 'Banco conectado',
    texto:
      `${bancos} sincronizando sozinho todo dia` +
      (quando ? ` · última vez ${quando}` : '') +
      (ultima && ultima.novas > 0 ? ` · ${ultima.novas} lançamento(s) novo(s)` : '') +
      '. Transação nova pode levar até 1 dia para aparecer.',
    tom: 'good',
  }
}

/** ItemIds colados: um por linha, separados por vírgula/espaço, sem repetir. */
export function analisarItemIdsTexto(texto: string): string[] {
  // Colagem com rótulo ("itemId: <código>") ou texto em volta: se há
  // UUID(s) no texto, eles são os códigos — o resto é sujeira da cópia.
  const uuids = texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)
  if (uuids && uuids.length > 0) return [...new Set(uuids)]
  return [
    ...new Set(
      texto
        .split(/[\s,;]+/)
        .map((v) => limparValorPluggy('itemId', v))
        .filter(Boolean),
    ),
  ]
}

/**
 * Valor que vale no clique de conectar: o que está NA TELA vence o estado.
 *
 * Preenchimento automático do celular/gerenciador de senhas (e algumas
 * colagens no Android) escrevem direto no campo sem avisar o React: a
 * pessoa vê o Client ID colado, mas o estado continua vazio e a validação
 * acusava "cole o Client ID" com o campo preenchido. Ler o DOM no clique
 * fecha esse buraco; estado só entra quando a tela está vazia.
 */
export function valorCampoBanco(estado: string, naTela: string | null | undefined): string {
  return naTela != null && naTela !== '' ? naTela : estado
}

export interface ErrosFormularioBanco {
  clientId?: string
  clientSecret?: string
  itemIds?: string
}

/** Erro por campo, para a mensagem aparecer embaixo do campo certo. */
export function errosFormularioBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIdsTexto: string
}): ErrosFormularioBanco {
  const erros: ErrosFormularioBanco = {}
  const clientId = limparValorPluggy('Client ID', entrada.clientId)
  const clientSecret = limparValorPluggy('Client Secret', entrada.clientSecret)
  const itemIds = analisarItemIdsTexto(entrada.itemIdsTexto)
  if (!clientId) erros.clientId = 'Cole o Client ID do Acesso via API do Passport.'
  else erros.clientId = erroFormatoPluggy('Client ID', clientId) ?? undefined
  if (!clientSecret) erros.clientSecret = 'Cole o Client Secret do Acesso via API do Passport.'
  else erros.clientSecret = erroFormatoPluggy('Client Secret', clientSecret) ?? undefined
  if (itemIds.length === 0) {
    erros.itemIds =
      'Cole o itemId de cada banco (em Acesso via API → Conexões na API, abaixo do nome do banco).'
  } else if (itemIds.length > 5) {
    erros.itemIds = 'O Passport gratuito aceita até 5 conexões. Cole no máximo 5 itemIds.'
  } else {
    erros.itemIds =
      itemIds.map((id) => erroFormatoPluggy('itemId', id)).find(Boolean) ?? undefined
  }
  return erros
}

export function validarFormularioBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIdsTexto: string
}): string | null {
  const erros = errosFormularioBanco(entrada)
  return erros.clientId ?? erros.clientSecret ?? erros.itemIds ?? null
}

interface LinhaConexao {
  id: string
  user_id: string
  instituicao_nome: string
  titular_nome: string
  status: StatusConexaoBanco
  ultima_sincronizacao: string | null
  ultimo_erro: string | null
  consentimento_status?: string | null
  consentimento_expira_em?: string | null
}

interface LinhaContaBanco {
  id: string
  conexao_id: string
  user_id: string
  nome: string
  tipo_pluggy: string
  numero_mascarado: string | null
  saldo: number | string | null
  moeda: string
  conta_local_id: number | string | null
  limite_credito?: number | string | null
  limite_disponivel?: number | string | null
  pagamento_minimo?: number | string | null
  fechamento_em?: string | null
  vencimento_em?: string | null
}

/** Estado visível para quem está logado (o RLS decide o que aparece). */
export async function buscarEstadoBanco(): Promise<EstadoBancoConectado | null> {
  if (!supabase) return null
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) return null

  const [conexoesResp, contasResp, syncResp, credencialResp] = await Promise.all([
    supabase
      .from('banco_conexoes')
      .select(
        'id,user_id,instituicao_nome,titular_nome,status,ultima_sincronizacao,ultimo_erro,consentimento_status,consentimento_expira_em',
      )
      .order('criada_em', { ascending: true }),
    supabase
      .from('banco_contas')
      .select(
        'id,conexao_id,user_id,nome,tipo_pluggy,numero_mascarado,saldo,moeda,conta_local_id,limite_credito,limite_disponivel,pagamento_minimo,fechamento_em,vencimento_em',
      )
      .order('criada_em', { ascending: true }),
    supabase
      .from('banco_sincronizacoes')
      .select('origem,status,novas,conciliadas,erro,avisos,investimentos,faturas,emprestimos,iniciada_em')
      .order('iniciada_em', { ascending: false })
      .limit(1),
    supabase.from('banco_credenciais').select('user_id').eq('user_id', usuario.id).maybeSingle(),
  ])

  // Servidor ainda sem as colunas ampliadas: relê no formato antigo.
  let conexoesData = conexoesResp.data
  let contasData = contasResp.data
  if (conexoesResp.error || contasResp.error) {
    const [conexoesAntigas, contasAntigas] = await Promise.all([
      supabase
        .from('banco_conexoes')
        .select('id,user_id,instituicao_nome,titular_nome,status,ultima_sincronizacao,ultimo_erro')
        .order('criada_em', { ascending: true }),
      supabase
        .from('banco_contas')
        .select('id,conexao_id,user_id,nome,tipo_pluggy,numero_mascarado,saldo,moeda,conta_local_id')
        .order('criada_em', { ascending: true }),
    ])
    if (conexoesAntigas.error) return ESTADO_BANCO_VAZIO
    conexoesData = (conexoesAntigas.data ?? []).map((c) => ({ ...c, consentimento_status: null, consentimento_expira_em: null }))
    contasData = (contasAntigas.data ?? []).map((c) => ({ ...c, limite_credito: null, limite_disponivel: null, pagamento_minimo: null, fechamento_em: null, vencimento_em: null }))
  }

  const conexoes = ((conexoesData ?? []) as LinhaConexao[]).map((linha) => ({
    id: linha.id,
    userId: linha.user_id,
    instituicao: linha.instituicao_nome || 'Banco',
    titular: linha.titular_nome,
    status: linha.status,
    ultimaSincronizacao: linha.ultima_sincronizacao,
    ultimoErro: linha.ultimo_erro,
    ehMinha: linha.user_id === usuario.id,
    consentimentoStatus: linha.consentimento_status ?? null,
    consentimentoExpiraEm: linha.consentimento_expira_em ?? null,
  }))
  const contas = ((contasData ?? []) as LinhaContaBanco[]).map((linha) => ({
    id: linha.id,
    conexaoId: linha.conexao_id,
    nome: linha.nome,
    tipoPluggy: linha.tipo_pluggy,
    numeroMascarado: linha.numero_mascarado,
    saldo: linha.saldo == null ? null : Number(linha.saldo),
    moeda: linha.moeda,
    contaLocalId: linha.conta_local_id == null ? null : Number(linha.conta_local_id),
    ehMinha: linha.user_id === usuario.id,
    limiteCredito: linha.limite_credito == null ? null : Number(linha.limite_credito),
    limiteDisponivel: linha.limite_disponivel == null ? null : Number(linha.limite_disponivel),
    pagamentoMinimo: linha.pagamento_minimo == null ? null : Number(linha.pagamento_minimo),
    fechamentoEm: linha.fechamento_em ?? null,
    vencimentoEm: linha.vencimento_em ?? null,
  }))
  const ultima = (syncResp.data ?? [])[0] as
    | {
        origem: UltimaSincronizacaoBanco['origem']
        status: UltimaSincronizacaoBanco['status']
        novas: number
        conciliadas: number
        erro: string | null
        avisos?: string | null
        investimentos?: number
        faturas?: number
        emprestimos?: number
        iniciada_em: string
      }
    | undefined

  return {
    conexoes,
    contas,
    ultimaSincronizacao: ultima
      ? {
          origem: ultima.origem,
          status: ultima.status,
          novas: ultima.novas,
          conciliadas: ultima.conciliadas,
          erro: ultima.erro,
          avisos: ultima.avisos ?? null,
          investimentos: ultima.investimentos ?? 0,
          faturas: ultima.faturas ?? 0,
          emprestimos: ultima.emprestimos ?? 0,
          iniciadaEm: ultima.iniciada_em,
        }
      : null,
    tenhoCredencial: Boolean(credencialResp.data),
  }
}

async function chamarFuncao(corpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Nuvem não configurada neste aparelho.')
  const { data, error } = await supabase.functions.invoke('banco-conectado', { body: corpo })
  if (error) {
    let mensagem = 'Não foi possível falar com o servidor do banco conectado.'
    try {
      const contexto = (error as { context?: Response }).context
      if (contexto) {
        const resposta = (await contexto.clone().json()) as { erro?: string }
        if (resposta?.erro) mensagem = resposta.erro
      }
    } catch {
      // mantém a mensagem genérica
    }
    throw new Error(mensagem)
  }
  return (data ?? {}) as Record<string, unknown>
}

export interface ResultadoSyncBanco {
  ok: boolean
  novas: number
  conciliadas: number
  atualizadas: number
  ignoradas: number
  erros: string[]
  /** Ampliado: posições lidas e avisos de endpoint opcional. */
  investimentos: number
  faturas: number
  emprestimos: number
  avisos: string[]
}

function converterResultado(resposta: Record<string, unknown>): ResultadoSyncBanco {
  return {
    ok: Boolean(resposta.ok),
    novas: Number(resposta.novas ?? 0),
    conciliadas: Number(resposta.conciliadas ?? 0),
    atualizadas: Number(resposta.atualizadas ?? 0),
    ignoradas: Number(resposta.ignoradas ?? 0),
    erros: Array.isArray(resposta.erros) ? resposta.erros.map(String) : [],
    investimentos: Number(resposta.investimentos ?? 0),
    faturas: Number(resposta.faturas ?? 0),
    emprestimos: Number(resposta.emprestimos ?? 0),
    avisos: Array.isArray(resposta.avisos) ? resposta.avisos.map(String) : [],
  }
}

/**
 * Envia a credencial direto para a Edge Function (que testa na Pluggy e
 * guarda no cofre do servidor) e já roda a primeira sincronização.
 * Quem chama deve apagar o secret da tela logo em seguida.
 */
export async function conectarBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIds: string[]
  titularNome?: string
}): Promise<ResultadoSyncBanco> {
  exigirOnlineParaAcaoSensivel('conectar o banco')
  return converterResultado(
    await chamarFuncao({
      acao: 'conectar',
      clientId: limparValorPluggy('Client ID', entrada.clientId),
      clientSecret: limparValorPluggy('Client Secret', entrada.clientSecret),
      itemIds: entrada.itemIds.map((id) => limparValorPluggy('itemId', id)).filter(Boolean),
      titularNome: entrada.titularNome?.trim() || undefined,
    }),
  )
}

export async function sincronizarBancoAgora(): Promise<ResultadoSyncBanco> {
  exigirOnlineParaAcaoSensivel('sincronizar o banco conectado')
  return converterResultado(await chamarFuncao({ acao: 'sincronizar' }))
}

/**
 * Aviso para as outras telas relerem o estado do banco: o botão da Hoje
 * sincroniza e o status discreto (mais embaixo) e o card de
 * Configurações atualizam sem recarregar a página.
 */
export const EVENTO_BANCO_SINCRONIZADO = 'financas-familia:banco-sincronizado'

/** Resultado da sincronização em português comum, igual em toda tela. */
export function textoResultadoSyncBanco(resultado: ResultadoSyncBanco): {
  tipo: 'ok' | 'erro'
  texto: string
} {
  if (resultado.erros.length > 0) return { tipo: 'erro', texto: resultado.erros.join(' · ') }
  if (resultado.novas + resultado.conciliadas === 0) {
    return {
      tipo: 'ok',
      texto:
        'Sincronizado: nada novo por enquanto. Lembre que uma transação pode levar até 1 dia para aparecer.',
    }
  }
  return {
    tipo: 'ok',
    texto: `Sincronizado: ${resultado.novas} lançamento(s) novo(s), ${resultado.conciliadas} conciliado(s).`,
  }
}

export interface ResultadoDesconectar { itensExcluidos: number; lancamentosApagados: number[]; avisos: string[] }
/** Saída limpa: credencial apagada; opcional excluir item na Pluggy e apagar importados. */
export async function desconectarBanco(opcoes: { excluirItemPluggy?: boolean; apagarImportados?: boolean } = {}): Promise<ResultadoDesconectar> {
  exigirOnlineParaAcaoSensivel('desconectar o banco')
  const r = await chamarFuncao({ acao: 'desconectar', ...opcoes })
  const ids = Array.isArray(r.lancamentosApagados) ? r.lancamentosApagados.map(Number).filter(Number.isFinite) : []
  if (ids.length) {
    const { db } = await import('../db/db')
    await db.lancamentos.bulkDelete(ids)
  }
  return { itensExcluidos: Number(r.itensExcluidos ?? 0), lancamentosApagados: ids, avisos: Array.isArray(r.avisos) ? r.avisos.map(String) : [] }
}

export async function vincularContaBanco(bancoContaId: string, contaLocalId: number): Promise<number> {
  exigirOnlineParaAcaoSensivel('vincular a conta do banco')
  const resposta = await chamarFuncao({ acao: 'vincular-conta', bancoContaId, contaLocalId })
  return Number(resposta.movidos ?? 0)
}

// ---------------------------------------------------------------------------
// Ampliado (2026-12-27): investimentos, faturas e empréstimos do banco.
// É POSIÇÃO (patrimônio/dívida) lida pela Edge Function — nunca vira
// lançamento de receita/despesa (dupla contagem proibida: a aplicação já
// saiu da conta, a compra já é transação do cartão). A tela só mostra.
// ---------------------------------------------------------------------------

export type TipoInvestimentoBanco =
  | 'MUTUAL_FUND'
  | 'EQUITY'
  | 'ETF'
  | 'FIXED_INCOME'
  | 'COE'
  | 'SECURITY'
  | 'OTHER'

export interface InvestimentoBanco {
  id: string
  conexaoId: string
  nome: string
  tipoPluggy: TipoInvestimentoBanco | string
  subtipoPluggy: string
  codigo: string | null
  emissor: string | null
  /** balance da Pluggy: o que vale hoje, líquido. */
  saldoLiquido: number | null
  valorBruto: number | null
  lucro: number | null
  quantidade: number | null
  precoUnitario: number | null
  impostos: number | null
  moeda: string
  statusPluggy: string
  dataVencimento: string | null
  /** false = sumiu da resposta do banco (resgatado/encerrado). */
  presente: boolean
  atualizadaEm: string
  ehMinha: boolean
}

export interface MovimentoInvestimentoBanco {
  id: string
  investimentoId: string
  data: string
  descricao: string
  tipoPluggy: string
  valor: number | null
  quantidade: number | null
  moeda: string
}

export interface FaturaBanco {
  id: string
  conexaoId: string
  bancoContaId: string
  vencimento: string | null
  fechamento: string | null
  total: number | null
  minimo: number | null
  encargos: number | null
  pagamentos: number | null
  paga: boolean
  status: 'aberta' | 'vencida' | 'paga'
  moeda: string
  ehMinha: boolean
}

export interface EmprestimoBanco {
  id: string
  conexaoId: string
  nome: string
  tipoPluggy: string
  saldoDevedor: number | null
  valorContratado: number | null
  cetAnual: number | null
  taxaJuros: number | null
  parcelasTotal: number | null
  parcelasPagas: number | null
  parcelasRestantes: number | null
  valorParcela: number | null
  proximoVencimento: string | null
  statusPluggy: string
  moeda: string
  presente: boolean
  ehMinha: boolean
}

export interface BancoAmpliado {
  investimentos: InvestimentoBanco[]
  movimentosInvestimento: MovimentoInvestimentoBanco[]
  faturas: FaturaBanco[]
  emprestimos: EmprestimoBanco[]
}

export const BANCO_AMPLIADO_VAZIO: BancoAmpliado = {
  investimentos: [],
  movimentosInvestimento: [],
  faturas: [],
  emprestimos: [],
}

/** Rótulo em português simples do tipo de investimento da Pluggy. */
export function rotuloTipoInvestimento(tipo: string): string {
  switch (tipo) {
    case 'MUTUAL_FUND':
      return 'Fundo'
    case 'EQUITY':
      return 'Ações'
    case 'ETF':
      return 'ETF'
    case 'FIXED_INCOME':
      return 'Renda fixa'
    case 'COE':
      return 'COE'
    case 'SECURITY':
      return 'Previdência'
    default:
      return 'Investimento'
  }
}

/** Total investido hoje (saldo líquido das posições presentes). */
export function totalInvestidoBanco(investimentos: InvestimentoBanco[]): number {
  return investimentos
    .filter((i) => i.presente)
    .reduce((soma, i) => soma + (i.saldoLiquido ?? 0), 0)
}

/** Saldo devedor total dos empréstimos presentes. */
export function totalEmprestimosBanco(emprestimos: EmprestimoBanco[]): number {
  return emprestimos
    .filter((e) => e.presente)
    .reduce((soma, e) => soma + (e.saldoDevedor ?? 0), 0)
}

/** Fatura não paga com vencimento mais próximo (vencida primeiro). */
export function faturaPendenteBanco(faturas: FaturaBanco[]): FaturaBanco | null {
  const pendentes = faturas
    .filter((f) => !f.paga && f.vencimento)
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
  return pendentes[0] ?? null
}

/** Dias até o consentimento expirar (negativo = expirado); null sem data. */
export function diasConsentimentoBanco(
  conexao: Pick<ConexaoBanco, 'consentimentoExpiraEm'>,
  agora: Date = new Date(),
): number | null {
  if (!conexao.consentimentoExpiraEm) return null
  const expira = new Date(conexao.consentimentoExpiraEm).getTime()
  if (Number.isNaN(expira)) return null
  return Math.floor((expira - agora.getTime()) / 86_400_000)
}

function numeroBanco(valor: number | string | null | undefined): number | null {
  return valor == null ? null : Number(valor)
}

/**
 * Posições do banco visíveis para quem está logado (RLS decide).
 * Tabela ainda não liberada no servidor = listas vazias, sem quebrar a tela.
 */
export async function buscarBancoAmpliado(): Promise<BancoAmpliado> {
  if (!supabase) return BANCO_AMPLIADO_VAZIO
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) return BANCO_AMPLIADO_VAZIO

  const [invResp, movResp, fatResp, empResp] = await Promise.all([
    supabase
      .from('banco_investimentos')
      .select(
        'id,conexao_id,user_id,nome,tipo_pluggy,subtipo_pluggy,codigo,emissor,saldo_liquido,valor_bruto,lucro,quantidade,preco_unitario,impostos,moeda,status_pluggy,data_vencimento,presente,atualizada_em',
      )
      .order('saldo_liquido', { ascending: false, nullsFirst: false }),
    supabase
      .from('banco_investimento_movimentos')
      .select('id,investimento_id,data,descricao,tipo_pluggy,valor,quantidade,moeda')
      .order('data', { ascending: false })
      .limit(200),
    supabase
      .from('banco_faturas')
      .select(
        'id,conexao_id,banco_conta_id,user_id,vencimento,fechamento,total,minimo,encargos,pagamentos,paga,status,moeda',
      )
      .order('vencimento', { ascending: false, nullsFirst: false }),
    supabase
      .from('banco_emprestimos')
      .select(
        'id,conexao_id,user_id,nome,tipo_pluggy,saldo_devedor,valor_contratado,cet_anual,taxa_juros,parcelas_total,parcelas_pagas,parcelas_restantes,valor_parcela,proximo_vencimento,status_pluggy,moeda,presente',
      )
      .order('saldo_devedor', { ascending: false, nullsFirst: false }),
  ])

  type Linha = Record<string, unknown>
  const linhas = (resp: { data: unknown; error: unknown }): Linha[] =>
    resp.error ? [] : ((resp.data ?? []) as Linha[])

  return {
    investimentos: linhas(invResp).map((l) => ({
      id: String(l.id),
      conexaoId: String(l.conexao_id),
      nome: String(l.nome ?? 'Investimento'),
      tipoPluggy: String(l.tipo_pluggy ?? 'OTHER'),
      subtipoPluggy: String(l.subtipo_pluggy ?? ''),
      codigo: (l.codigo as string | null) ?? null,
      emissor: (l.emissor as string | null) ?? null,
      saldoLiquido: numeroBanco(l.saldo_liquido as number | string | null),
      valorBruto: numeroBanco(l.valor_bruto as number | string | null),
      lucro: numeroBanco(l.lucro as number | string | null),
      quantidade: numeroBanco(l.quantidade as number | string | null),
      precoUnitario: numeroBanco(l.preco_unitario as number | string | null),
      impostos: numeroBanco(l.impostos as number | string | null),
      moeda: String(l.moeda ?? 'BRL'),
      statusPluggy: String(l.status_pluggy ?? ''),
      dataVencimento: (l.data_vencimento as string | null) ?? null,
      presente: l.presente !== false,
      atualizadaEm: String(l.atualizada_em ?? ''),
      ehMinha: l.user_id === usuario.id,
    })),
    movimentosInvestimento: linhas(movResp).map((l) => ({
      id: String(l.id),
      investimentoId: String(l.investimento_id),
      data: String(l.data),
      descricao: String(l.descricao ?? ''),
      tipoPluggy: String(l.tipo_pluggy ?? ''),
      valor: numeroBanco(l.valor as number | string | null),
      quantidade: numeroBanco(l.quantidade as number | string | null),
      moeda: String(l.moeda ?? 'BRL'),
    })),
    faturas: linhas(fatResp).map((l) => ({
      id: String(l.id),
      conexaoId: String(l.conexao_id),
      bancoContaId: String(l.banco_conta_id),
      vencimento: (l.vencimento as string | null) ?? null,
      fechamento: (l.fechamento as string | null) ?? null,
      total: numeroBanco(l.total as number | string | null),
      minimo: numeroBanco(l.minimo as number | string | null),
      encargos: numeroBanco(l.encargos as number | string | null),
      pagamentos: numeroBanco(l.pagamentos as number | string | null),
      paga: l.paga === true,
      status: (l.status as FaturaBanco['status']) ?? 'aberta',
      moeda: String(l.moeda ?? 'BRL'),
      ehMinha: l.user_id === usuario.id,
    })),
    emprestimos: linhas(empResp).map((l) => ({
      id: String(l.id),
      conexaoId: String(l.conexao_id),
      nome: String(l.nome ?? 'Empréstimo'),
      tipoPluggy: String(l.tipo_pluggy ?? ''),
      saldoDevedor: numeroBanco(l.saldo_devedor as number | string | null),
      valorContratado: numeroBanco(l.valor_contratado as number | string | null),
      cetAnual: numeroBanco(l.cet_anual as number | string | null),
      taxaJuros: numeroBanco(l.taxa_juros as number | string | null),
      parcelasTotal: numeroBanco(l.parcelas_total as number | string | null),
      parcelasPagas: numeroBanco(l.parcelas_pagas as number | string | null),
      parcelasRestantes: numeroBanco(l.parcelas_restantes as number | string | null),
      valorParcela: numeroBanco(l.valor_parcela as number | string | null),
      proximoVencimento: (l.proximo_vencimento as string | null) ?? null,
      statusPluggy: String(l.status_pluggy ?? ''),
      moeda: String(l.moeda ?? 'BRL'),
      presente: l.presente !== false,
      ehMinha: l.user_id === usuario.id,
    })),
  }
}
