import { supabase } from './supabaseClient'
import { exigirOnlineParaAcaoSensivel } from './offline'

export interface ChaveMcp {
  id: string
  nome: string
  prefixo: string
  escopos: string[]
  criada_em: string
  ultimo_uso_em: string | null
  revogada_em: string | null
}

export interface UsoMcp {
  ferramenta: string
  sucesso: boolean
  detalhe: string | null
  criado_em: string
}

export const URL_MCP = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/mcp`

async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Gera chave nova: em claro só aqui, uma vez; no banco fica só o hash. */
export async function gerarChaveMcp(userId: string, nome: string, escrita: boolean): Promise<string> {
  exigirOnlineParaAcaoSensivel('criar chave para IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const segredo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const chave = `ffmcp_${segredo}`
  const { error } = await supabase.from('mcp_chaves').insert({
    user_id: userId,
    nome: nome.trim() || 'Minha IA',
    chave_hash: await sha256Hex(chave),
    prefixo: chave.slice(0, 12),
    escopos: escrita ? ['leitura', 'escrita_confirmada'] : ['leitura'],
  })
  if (error) throw new Error(error.message)
  return chave
}

export async function listarChavesMcp(): Promise<ChaveMcp[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_chaves')
    .select('id,nome,prefixo,escopos,criada_em,ultimo_uso_em,revogada_em')
    .order('criada_em', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as ChaveMcp[]
}

export async function revogarChaveMcp(id: string): Promise<void> {
  exigirOnlineParaAcaoSensivel('revogar chave de IA')
  if (!supabase) return
  const { error } = await supabase.from('mcp_chaves').update({ revogada_em: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

export interface PrivacidadeMcp { modo: 'completo' | 'agregados'; excluirTitulares: string[] }
export async function buscarPrivacidadeMcp(): Promise<PrivacidadeMcp> {
  if (!supabase) return { modo: 'completo', excluirTitulares: [] }
  const { data } = await supabase.from('preferencias_usuario').select('valor').eq('chave', 'mcp_privacidade').maybeSingle()
  const v = (data?.valor ?? {}) as Partial<PrivacidadeMcp>
  return { modo: v.modo === 'agregados' ? 'agregados' : 'completo', excluirTitulares: Array.isArray(v.excluirTitulares) ? v.excluirTitulares.filter((t) => typeof t === 'string') : [] }
}
export async function salvarPrivacidadeMcp(userId: string, priv: PrivacidadeMcp): Promise<void> {
  exigirOnlineParaAcaoSensivel('mudar a privacidade da IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { error } = await supabase.from('preferencias_usuario').upsert({ user_id: userId, chave: 'mcp_privacidade', valor: priv }, { onConflict: 'user_id,chave' })
  if (error) throw new Error(error.message)
}
export async function listarUsoMcp(): Promise<UsoMcp[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_auditoria')
    .select('ferramenta,sucesso,detalhe,criado_em')
    .order('criado_em', { ascending: false })
    .limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []) as UsoMcp[]
}

/* ------------------------------------------------------------------ */
/* Pedidos de escrita aguardando aprovação no app                      */
/* ------------------------------------------------------------------ */

export interface PedidoEscritaMcp {
  id: string
  ferramenta: string
  argumentos: Record<string, unknown>
  previa: Record<string, unknown>
  status: 'pendente' | 'aprovado' | 'recusado' | 'executando' | 'executado' | 'expirado' | 'erro'
  origem: 'oauth' | 'chave'
  client_id: string | null
  criado_em: string
  expira_em: string
}

export const ROTULO_FERRAMENTA_MCP: Record<string, string> = {
  lancar_texto: 'Lançar gasto/receita',
  marcar_pago: 'Marcar conta como paga',
  editar_lancamento: 'Editar lançamento',
  bater_ponto: 'Bater ponto',
}

function reais(valor: unknown): string | null {
  const n = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : null
}
function dataBr(valor: unknown): string | null {
  const s = String(valor ?? '')
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null
}
function texto(valor: unknown): string | null {
  const s = typeof valor === 'string' ? valor.trim() : ''
  return s ? s : null
}

/** Prévia do pedido em linhas legíveis para aprovar/recusar sem JSON. */
export function previaLegivel(pedido: Pick<PedidoEscritaMcp, 'ferramenta' | 'previa'>): string[] {
  const p = pedido.previa ?? {}
  const linhas: string[] = []
  const juntar = (...partes: (string | null | undefined)[]) => {
    const linha = partes.filter(Boolean).join(' · ')
    if (linha) linhas.push(linha)
  }
  if (pedido.ferramenta === 'lancar_texto') {
    juntar(texto(p.descricao), reais(p.valor), p.tipo === 'receita' ? 'receita' : 'despesa')
    juntar(texto(p.categoria), texto(p.conta), texto(p.titular), dataBr(p.data))
    const baixa = p.possivel_baixa_de_previsto as Record<string, unknown> | null
    if (baixa) juntar(`Dá baixa no previsto “${texto(baixa.descricao) ?? ''}” de ${reais(baixa.valor) ?? ''} (vencimento ${dataBr(baixa.vencimento) ?? ''}) em vez de criar outro`)
  } else if (pedido.ferramenta === 'marcar_pago') {
    juntar(texto(p.descricao), reais(p.valor))
    juntar(`Vencimento ${dataBr(p.vencimento) ?? '—'}`, `pagamento em ${dataBr(p.data_pagamento) ?? '—'}`)
    if (p.ja_estava_realizado) linhas.push('Já estava marcado como realizado.')
  } else if (pedido.ferramenta === 'editar_lancamento') {
    const antes = (p.antes ?? {}) as Record<string, unknown>
    const depois = (p.depois ?? {}) as Record<string, unknown>
    const campos: [string, string][] = [
      ['descricao', 'Descrição'], ['valor', 'Valor'], ['data', 'Data'], ['categoria', 'Categoria'],
      ['conta', 'Conta'], ['conta_destino', 'Conta destino'], ['titular', 'Titular'],
      ['status', 'Status'], ['tipo', 'Tipo'], ['natureza', 'Natureza'], ['pessoa', 'Pessoa'],
    ]
    const formatar = (campo: string, v: unknown) =>
      campo === 'valor' ? (reais(v) ?? '—') : campo === 'data' ? (dataBr(v) ?? '—') : (texto(v as string) ?? '—')
    for (const [campo, rotulo] of campos) {
      if (String(antes[campo] ?? '') !== String(depois[campo] ?? '')) {
        linhas.push(`${rotulo}: ${formatar(campo, antes[campo])} → ${formatar(campo, depois[campo])}`)
      }
    }
    if (!linhas.length) linhas.push('Sem mudança visível nos campos.')
    linhas.push('Nada é apagado.')
  } else if (pedido.ferramenta === 'bater_ponto') {
    const batidas: Record<string, string> = { entrada: 'Entrada', almoco: 'Saída para almoço', retorno: 'Volta do almoço', saida: 'Saída' }
    juntar(batidas[String(p.batida)] ?? texto(p.batida), texto(p.hora), dataBr(p.data))
    const existentes = (p.batidas_existentes ?? {}) as Record<string, unknown>
    const jaTem = Object.entries(existentes).filter(([, v]) => v).map(([k, v]) => `${batidas[k] ?? k} ${String(v)}`)
    if (jaTem.length) linhas.push(`Já registrado no dia: ${jaTem.join(', ')}.`)
    for (const aviso of Array.isArray(p.avisos) ? p.avisos : []) if (texto(aviso)) linhas.push(String(aviso))
  } else {
    for (const [k, v] of Object.entries(p).slice(0, 8)) {
      if (v == null || typeof v === 'object') continue
      linhas.push(`${k}: ${String(v)}`)
    }
  }
  return linhas.length ? linhas : ['Prévia sem detalhes.']
}

export async function listarPedidosEscritaMcp(): Promise<PedidoEscritaMcp[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_pedidos_escrita')
    .select('id,ferramenta,argumentos,previa,status,origem,client_id,criado_em,expira_em')
    .in('status', ['pendente', 'aprovado'])
    .gt('expira_em', new Date().toISOString())
    .order('criado_em', { ascending: false })
    .limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []) as PedidoEscritaMcp[]
}

export async function aprovarPedidoMcp(id: string): Promise<string> {
  exigirOnlineParaAcaoSensivel('aprovar pedido da IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { data, error } = await supabase.rpc('mcp_aprovar_pedido', { p_id: id })
  if (error) throw new Error(error.message)
  return String(data)
}

export async function recusarPedidoMcp(id: string): Promise<string> {
  exigirOnlineParaAcaoSensivel('recusar pedido da IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { data, error } = await supabase.rpc('mcp_recusar_pedido', { p_id: id })
  if (error) throw new Error(error.message)
  return String(data)
}

/* ------------------------------------------------------------------ */
/* Concessões OAuth (Gemini/Claude): escopo app-level + grants do Auth */
/* ------------------------------------------------------------------ */

export interface ConcessaoOAuthLocal {
  client_id: string
  nome_declarado: string | null
  host_declarado: string | null
  escopos: string[]
  revogada_em: string | null
  ultimo_uso_em: string | null
  criada_em: string
}

export interface GrantOAuthAuth {
  clientId: string
  nome: string | null
  uri: string | null
  scopes: string[]
  grantedAt: string | null
}

export interface ConcessaoOAuth {
  clientId: string
  /** Nome/host autodeclarados pelo cliente — reconhecimento, não prova. */
  nomeDeclarado: string | null
  hostDeclarado: string | null
  escrita: boolean
  revogada: boolean
  /** Grant no Auth sem preferência registrada: só leitura até reconectar. */
  legada: boolean
  /** Aparece no Auth (null = SDK não expõe a lista de grants). */
  noAuth: boolean | null
  ultimoUsoEm: string | null
  concedidaEm: string | null
}

/**
 * Junta grants do Supabase Auth com a preferência local de escopo.
 * `grants = null` significa que o SDK não expõe listGrants: lista só o
 * que o app registrou, sem inventar estado do Auth.
 */
export function mesclarConcessoesOAuth(
  grants: GrantOAuthAuth[] | null,
  locais: ConcessaoOAuthLocal[],
): ConcessaoOAuth[] {
  const porCliente = new Map<string, ConcessaoOAuth>()
  for (const local of locais) {
    porCliente.set(local.client_id, {
      clientId: local.client_id,
      nomeDeclarado: local.nome_declarado,
      hostDeclarado: local.host_declarado,
      escrita: !local.revogada_em && local.escopos.includes('escrita_confirmada'),
      revogada: Boolean(local.revogada_em),
      legada: false,
      noAuth: grants ? false : null,
      ultimoUsoEm: local.ultimo_uso_em,
      concedidaEm: local.criada_em,
    })
  }
  for (const grant of grants ?? []) {
    const existente = porCliente.get(grant.clientId)
    if (existente) {
      existente.noAuth = true
      existente.nomeDeclarado = existente.nomeDeclarado ?? grant.nome
      existente.concedidaEm = grant.grantedAt ?? existente.concedidaEm
    } else {
      porCliente.set(grant.clientId, {
        clientId: grant.clientId,
        nomeDeclarado: grant.nome,
        hostDeclarado: null,
        escrita: false, // legada: fail-safe só leitura até reconectar
        revogada: false,
        legada: true,
        noAuth: true,
        ultimoUsoEm: null,
        concedidaEm: grant.grantedAt,
      })
    }
  }
  return [...porCliente.values()].sort((a, b) =>
    Number(a.revogada) - Number(b.revogada) || String(b.concedidaEm ?? '').localeCompare(String(a.concedidaEm ?? '')))
}

interface OAuthSdk {
  listGrants?: () => Promise<{ data: unknown; error: { message: string } | null }>
  revokeGrant?: (params: { clientId: string }) => Promise<{ data: unknown; error: { message: string } | null }>
}
function oauthSdk(): OAuthSdk | null {
  return (supabase?.auth as unknown as { oauth?: OAuthSdk } | undefined)?.oauth ?? null
}

/** Grants do Auth; null quando o SDK não expõe listGrants (fallback honesto). */
export async function listarGrantsOAuthAuth(): Promise<GrantOAuthAuth[] | null> {
  const oauth = oauthSdk()
  if (!oauth?.listGrants) return null
  const { data, error } = await oauth.listGrants()
  if (error) throw new Error(error.message)
  const lista = Array.isArray(data) ? data : []
  return lista.flatMap((g) => {
    const grant = g as { client?: { id?: string; name?: string; uri?: string }; scopes?: string[]; granted_at?: string }
    return grant.client?.id
      ? [{ clientId: grant.client.id, nome: grant.client.name ?? null, uri: grant.client.uri ?? null, scopes: grant.scopes ?? [], grantedAt: grant.granted_at ?? null }]
      : []
  })
}

export async function listarConcessoesOAuthLocais(): Promise<ConcessaoOAuthLocal[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('mcp_concessoes_oauth')
    .select('client_id,nome_declarado,host_declarado,escopos,revogada_em,ultimo_uso_em,criada_em')
    .order('criada_em', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as ConcessaoOAuthLocal[]
}

/** Registra a escolha da tela de consentimento (padrão só leitura). */
export async function registrarConcessaoOAuth(
  clientId: string, nomeDeclarado: string | null, hostDeclarado: string | null, escrita: boolean,
): Promise<void> {
  exigirOnlineParaAcaoSensivel('aprovar conexão de IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { error } = await supabase.rpc('mcp_registrar_concessao_oauth', {
    p_client_id: clientId, p_nome_declarado: nomeDeclarado, p_host_declarado: hostDeclarado, p_escrita: escrita,
  })
  if (error) throw new Error(error.message)
}

export async function definirEscopoOAuth(clientId: string, escrita: boolean): Promise<void> {
  exigirOnlineParaAcaoSensivel('mudar o acesso da IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { error } = await supabase.rpc('mcp_definir_escopo_oauth', { p_client_id: clientId, p_escrita: escrita })
  if (error) throw new Error(error.message)
}

/**
 * Revoga nos dois lados: marca a revogação local primeiro (o MCP nega
 * na hora, mesmo com token ainda válido) e depois corta o grant no
 * Auth. Se o Auth falhar, devolve o erro mas o corte local já vale.
 */
export async function revogarConcessaoOAuth(clientId: string): Promise<{ authRevogado: boolean; avisoAuth?: string }> {
  exigirOnlineParaAcaoSensivel('revogar conexão de IA')
  if (!supabase) throw new Error('Nuvem não configurada.')
  const { error } = await supabase.rpc('mcp_revogar_concessao_oauth', { p_client_id: clientId })
  if (error) throw new Error(error.message)
  const oauth = oauthSdk()
  if (!oauth?.revokeGrant) {
    return { authRevogado: false, avisoAuth: 'Este app não consegue cortar a concessão no servidor de login; o acesso ao MCP já foi cortado aqui. Para encerrar também lá, use Segurança → Sair de todos os aparelhos.' }
  }
  const { error: erroAuth } = await oauth.revokeGrant({ clientId })
  if (erroAuth) {
    return { authRevogado: false, avisoAuth: `O acesso ao MCP já foi cortado aqui, mas o servidor de login recusou a revogação (${erroAuth.message}). Use Segurança → Sair de todos os aparelhos para encerrar as sessões.` }
  }
  return { authRevogado: true }
}
