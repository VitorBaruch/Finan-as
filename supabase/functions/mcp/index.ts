/**
 * MCP remoto do Finanças da Família (Streamable HTTP, stateless, JSON-RPC 2.0).
 * Autenticação: OAuth 2.1 do Supabase Auth (Gemini/Claude, descoberta
 * RFC 9728 + DCR/PKCE no servidor de autorização) ou, como alternativa,
 * chave pessoal revogável (Bearer ffmcp_...), hash SHA-256 em mcp_chaves.
 * Cada pessoa enxerga só os dados do dono/família dela.
 * Escrita exige confirmar=true e acesso de escrita na família.
 * Nunca apaga, nunca move dinheiro, nunca recomenda investimento.
 * Cálculos vêm de src/domain (mesmo motor do app, sem duplicar).
 */
import { calcularLivrePorDia } from '../../../src/domain/livrePorDia.ts'
import { calcularFolego } from '../../../src/domain/folego.ts'
import { calcularProgressoOrcamentos, resumirOrcamentos } from '../../../src/domain/orcamento.ts'
import { calcularAcerto } from '../../../src/domain/divisaoCasal.ts'
import { listarDividas, alertasDividas } from '../../../src/domain/planejadorDividas.ts'
import { calcularMes, ganhoAcumuladoMes, proximosPagamentos, freelanceLiquido } from '../../../src/domain/ponto.ts'
import { resumirInvestimentos } from '../../../src/domain/avancadoInvestimentos.ts'
import { interpretarTextoLancamento } from '../../../src/domain/parseTexto.ts'
import { saldoConta } from '../../../src/domain/reports.ts'
import { paraLocal, paraRemoto } from '../../../src/cloud/mapping.ts'

type Json = Record<string, unknown>
const PROTOCOLOS_SUPORTADOS = ['2025-11-25', '2025-06-18', '2025-03-26']
const PROTOCOLO = PROTOCOLOS_SUPORTADOS[0]

export const FERRAMENTAS = [
  { name: 'livre_por_dia', description: 'Quanto a família pode gastar por dia até o próximo dinheiro entrar, com a conta aberta. Estimativa de planejamento.', inputSchema: { type: 'object', properties: {} } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'vencimentos', description: 'Contas vencidas e a vencer nos próximos dias, com id para marcar_pago.', inputSchema: { type: 'object', properties: { dias: { type: 'number', description: 'Horizonte em dias (padrão 30, máx 90)' } } } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'orcamento', description: 'Orçamento do mês por categoria: limite, gasto, previsto e folga projetada.', inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'yyyy-MM (padrão mês atual)' } } } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'folego', description: 'Fôlego do mês: quanto guardar para passar 30 dias sem faltar, inclusive com contas +25%. Estimativa.', inputSchema: { type: 'object', properties: {} } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'dividas', description: 'Inventário de dívidas sem dupla contagem, com alertas de atraso. Não recomenda produto financeiro.', inputSchema: { type: 'object', properties: {} } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'casal_acerto', description: 'Acerto do mês entre os dois titulares (50/50) e gasto de cada um.', inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'yyyy-MM (padrão mês atual)' } } } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'meu_trabalho_resumo', description: 'Ponto do mês: já ganhou, fechamento estimado, próximos pagamentos e freelance. Estimativa.', inputSchema: { type: 'object', properties: {} } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'investimentos_resumo', description: 'Posições consolidadas (manual + banco conectado), alocação e vencimentos. Só leitura, sem recomendação de investimento.', inputSchema: { type: 'object', properties: {} } , annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
  { name: 'lancar_texto', description: 'Lança gasto/receita por texto, ex. "Uber 25,90". Sem confirmar=true, devolve só a prévia do que entendeu.', inputSchema: { type: 'object', required: ['texto'], properties: { texto: { type: 'string' }, conta_nome: { type: 'string' }, data: { type: 'string', description: 'yyyy-MM-dd' }, confirmar: { type: 'boolean', description: 'true só depois de a pessoa aprovar a prévia' } } } , annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'marcar_pago', description: 'Marca uma conta prevista como paga/realizada. Sem confirmar=true, devolve só a prévia.', inputSchema: { type: 'object', required: ['lancamento_id'], properties: { lancamento_id: { type: 'number' }, data: { type: 'string', description: 'yyyy-MM-dd do pagamento' }, confirmar: { type: 'boolean' } } } , annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'bater_ponto', description: 'Registra batida de ponto de hoje (entrada, almoco, retorno, saida). Sem confirmar=true, devolve só a prévia.', inputSchema: { type: 'object', required: ['batida'], properties: { batida: { type: 'string', enum: ['entrada', 'almoco', 'retorno', 'saida'] }, hora: { type: 'string', description: 'HH:MM (padrão agora, São Paulo)' }, data: { type: 'string', description: 'yyyy-MM-dd' }, confirmar: { type: 'boolean' } } } , annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
] as const

export async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function hojeSaoPaulo(agora = new Date()): { data: string; hora: string } {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const partes = Object.fromEntries(fmt.formatToParts(agora).map((p) => [p.type, p.value]))
  return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: `${partes.hour === '24' ? '00' : partes.hour}:${partes.minute}` }
}

const urlBase = () => (globalThis as any).Deno?.env.get('SUPABASE_URL') as string
const serviceKey = () => (globalThis as any).Deno?.env.get('SUPABASE_SERVICE_ROLE_KEY') as string

async function rest(caminho: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`${urlBase()}/rest/v1/${caminho}`, {
    ...init,
    headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) },
  })
  const texto = await r.text()
  if (!r.ok) throw new Error(`Banco recusou (${r.status}): ${texto.slice(0, 200)}`)
  return texto ? JSON.parse(texto) : null
}

interface Contexto { userId: string; donoId: string; acesso: string; chaveId: string | null; escopos: string[]; origem: 'oauth' | 'chave' }

export function recursoMcp(): string {
  const base = (urlBase() ?? 'https://exemplo.supabase.co').replace(/\/$/, '')
  return `${base}/functions/v1/mcp`
}
export function urlMetadadosRecurso(): string {
  return `${recursoMcp()}/.well-known/oauth-protected-resource`
}
export function metadadosRecurso(): Json {
  const base = (urlBase() ?? 'https://exemplo.supabase.co').replace(/\/$/, '')
  return {
    resource: recursoMcp(),
    authorization_servers: [`${base}/auth/v1`],
    scopes_supported: ['openid', 'email'],
    bearer_methods_supported: ['header'],
    resource_name: 'Finanças da Família',
    resource_documentation: 'https://financas-da-familia-gules.vercel.app/#/configuracoes',
  }
}
function desafioOAuth(): string {
  return `Bearer resource_metadata="${urlMetadadosRecurso()}", scope="openid email"`
}

async function contextoDoUsuario(userId: string, chaveId: string | null, escopos: string[], origem: Contexto['origem']): Promise<Contexto> {
  let donoId = userId
  let acesso = 'dono'
  const membros = await rest(`familia_membros?user_id=eq.${userId}&select=familia_id,acesso`)
  if (membros?.length) {
    const familias = await rest(`familias?id=eq.${membros[0].familia_id}&select=dono_user_id`)
    if (familias?.length) { donoId = familias[0].dono_user_id; acesso = membros[0].acesso }
  }
  return { userId, donoId, acesso, chaveId, escopos, origem }
}

function decodificarJwt(token: string): Json | null {
  const partes = token.split('.')
  if (partes.length !== 3) return null
  try {
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')))
  } catch { return null }
}

/** Token OAuth do Supabase Auth: valida emissor/papel/expiração e confirma no Auth. */
async function autenticarOAuth(token: string): Promise<Contexto | null> {
  const claims = decodificarJwt(token)
  const base = (urlBase() ?? '').replace(/\/$/, '')
  if (!claims || claims.iss !== `${base}/auth/v1` || claims.role !== 'authenticated') return null
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) return null
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  // Supabase ignora o resource (RFC 8707) e emite aud=authenticated.
  if (!aud.includes('authenticated') && !aud.includes(recursoMcp())) return null
  const r = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: serviceKey(), Authorization: `Bearer ${token}` },
  }).catch(() => null)
  if (!r?.ok) return null
  const usuario = await r.json().catch(() => null)
  if (!usuario?.id || usuario.id !== claims.sub) return null
  return contextoDoUsuario(usuario.id, null, ['leitura', 'escrita_confirmada'], 'oauth')
}

async function autenticar(req: Request): Promise<Contexto | null> {
  const auth = req.headers.get('authorization') ?? ''
  const chave = auth.replace(/^Bearer\s+/i, '').trim()
  if (!chave) return null
  if (!chave.startsWith('ffmcp_')) return autenticarOAuth(chave)
  if (chave.length < 30) return null
  const hash = await sha256Hex(chave)
  const linhas = await rest(`mcp_chaves?chave_hash=eq.${hash}&revogada_em=is.null&select=id,user_id,escopos`)
  if (!linhas?.length) return null
  const k = linhas[0]
  void rest(`mcp_chaves?id=eq.${k.id}`, { method: 'PATCH', body: JSON.stringify({ ultimo_uso_em: new Date().toISOString() }) }).catch(() => {})
  return contextoDoUsuario(k.user_id, k.id, k.escopos ?? ['leitura'], 'chave')
}

async function auditar(ctx: Contexto, ferramenta: string, sucesso: boolean, detalhe?: string) {
  await rest('mcp_auditoria', { method: 'POST', body: JSON.stringify({ user_id: ctx.userId, chave_id: ctx.chaveId, ferramenta, sucesso, detalhe: [ctx.origem, detalhe].filter(Boolean).join(':').slice(0, 200) }) }).catch(() => {})
}

async function carregar(ctx: Contexto) {
  const tabelas = ['contas', 'categorias', 'lancamentos', 'recorrentes', 'orcamentos', 'itens_patrimoniais', 'titulares', 'ponto_registros', 'ajustes_trabalho', 'freelances', 'ponto_pagamentos'] as const
  const dados: Record<string, any[]> = {}
  await Promise.all(tabelas.map(async (t) => {
    const linhas = await rest(`${t}?user_id=eq.${ctx.donoId}&select=*&limit=10000`)
    dados[t] = (linhas ?? []).map((l: Json) => paraLocal(t as any, l))
  }))
  return dados
}

function exigirEscrita(ctx: Contexto, args: Json, previa: unknown): unknown | null {
  if (!ctx.escopos.includes('escrita_confirmada')) throw new Error('Esta chave é só de leitura. Gere uma chave com escrita confirmada nas Configurações.')
  if (ctx.acesso === 'so_ver') throw new Error('Seu acesso na família é só ver; a IA não pode lançar por você.')
  if (args.confirmar !== true) return { precisa_confirmacao: true, previa, instrucao: 'Mostre a prévia para a pessoa e só chame de novo com confirmar=true depois que ela aprovar.' }
  return null
}

async function executar(ctx: Contexto, nome: string, args: Json): Promise<unknown> {
  const { data: hoje, hora } = hojeSaoPaulo()
  const hojeDate = new Date(`${hoje}T12:00:00`)
  const mesAtual = hoje.slice(0, 7)

  if (nome === 'bater_ponto') {
    const batida = String(args.batida ?? '')
    const campo = { entrada: 'entrada', almoco: 'saida_almoco', retorno: 'volta_almoco', saida: 'saida' }[batida]
    if (!campo) throw new Error('batida deve ser entrada, almoco, retorno ou saida.')
    const data = String(args.data ?? hoje)
    const horaBatida = String(args.hora ?? hora)
    if (!/^\d{2}:\d{2}$/.test(horaBatida)) throw new Error('hora deve ser HH:MM.')
    const previa = { data, batida, hora: horaBatida }
    const pendente = exigirEscrita(ctx, args, previa)
    if (pendente) return pendente
    const existentes = await rest(`ponto_registros?user_id=eq.${ctx.donoId}&data=eq.${data}&select=id`)
    if (existentes?.length) {
      await rest(`ponto_registros?user_id=eq.${ctx.donoId}&id=eq.${existentes[0].id}`, { method: 'PATCH', body: JSON.stringify({ [campo]: horaBatida, tipo: 'trabalho' }) })
    } else {
      await rest('ponto_registros', { method: 'POST', body: JSON.stringify({ id: Date.now(), user_id: ctx.donoId, data, tipo: 'trabalho', [campo]: horaBatida, observacao: 'Batida via IA (MCP)' }) })
    }
    return { registrado: true, ...previa }
  }

  const d = await carregar(ctx)
  const contas = d.contas, categorias = d.categorias, lancamentos = d.lancamentos

  switch (nome) {
    case 'livre_por_dia':
      return { estimativa: true, ...calcularLivrePorDia(contas, lancamentos, hojeDate) }
    case 'folego': {
      const f = calcularFolego(contas, categorias, lancamentos, d.recorrentes, d.orcamentos, hojeDate)
      return { estimativa: true, saldo_disponivel: f.saldoDisponivel, custo_mes: f.custoMes, dias_folego: f.diasFolego, necessidade_com_receita: f.necessidadeComReceita, falta_hoje: f.faltaHoje, cenarios: f.cenarios, linhas: f.linhas }
    }
    case 'vencimentos': {
      const dias = Math.min(90, Math.max(1, Number(args.dias ?? 30) || 30))
      const limite = new Date(hojeDate.getTime() + dias * 86400000).toISOString().slice(0, 10)
      const nomeConta = new Map(contas.map((c: any) => [c.id, c.nome]))
      const itens = lancamentos
        .filter((l: any) => l.status === 'previsto' && l.data <= limite)
        .sort((a: any, b: any) => a.data.localeCompare(b.data))
        .map((l: any) => ({ id: l.id, data: l.data, vencida: l.data < hoje, descricao: l.descricao, valor: l.valor, tipo: l.tipo, conta: nomeConta.get(l.contaId) ?? null, titular: l.titular ?? null }))
      return { hoje, dias, vencidas: itens.filter((i: any) => i.vencida && i.tipo === 'despesa'), itens }
    }
    case 'orcamento': {
      const mes = String(args.mes ?? mesAtual)
      const progressos = calcularProgressoOrcamentos(d.orcamentos, categorias, lancamentos, mes)
      return { mes, resumo: resumirOrcamentos(progressos), categorias: progressos.map((p) => ({ categoria: p.categoria?.nome ?? p.orcamento.categoriaId, limite: p.orcamento.valorLimite, gasto: p.gasto, previsto: p.previsto, projetado: p.projetado, percentual_projetado: Math.round(p.percentualProjetado * 10) / 10, status: p.statusProjetado })) }
    }
    case 'dividas': {
      const dividas = listarDividas(contas, lancamentos, d.itens_patrimoniais, [], (c: any, ls: any) => saldoConta(c, ls), d.recorrentes, [], hojeDate)
      return { total: Math.round(dividas.reduce((a, x) => a + x.saldoDevedor, 0) * 100) / 100, dividas, alertas: alertasDividas(dividas), aviso: 'Inventário para planejamento. Não é recomendação de produto financeiro.' }
    }
    case 'casal_acerto': {
      const mes = String(args.mes ?? mesAtual)
      const titulares = d.titulares.map((t: any) => t.nome).filter((n: string) => n && n !== 'Casal').slice(0, 2)
      const contaPorId = new Map(contas.map((c: any) => [c.id, c]))
      const pago = new Map<string, number>()
      let total = 0, gastoCasal = 0
      for (const l of lancamentos) {
        if (l.status !== 'realizado' || l.tipo !== 'despesa' || !l.data.startsWith(mes)) continue
        total += l.valor
        const titular = l.titular || contaPorId.get(l.contaId)?.titular
        if (!titular || titular === 'Casal') gastoCasal += l.valor
        else pago.set(titular, (pago.get(titular) ?? 0) + l.valor)
      }
      return { mes, titulares, pago_por_titular: Object.fromEntries(pago), gasto_compartilhado: Math.round(gastoCasal * 100) / 100, total, acerto_50_50: calcularAcerto(titulares, pago, () => 50, total, gastoCasal) }
    }
    case 'meu_trabalho_resumo': {
      const ajustes = d.ajustes_trabalho[0]
      if (!ajustes) return { configurado: false, instrucao: 'Configure Meu trabalho no app primeiro.' }
      return {
        estimativa: true,
        competencia: mesAtual,
        ja_ganhou: ganhoAcumuladoMes(ajustes, d.ponto_registros, mesAtual, hoje),
        fechamento: calcularMes(ajustes, d.ponto_registros, mesAtual),
        proximos_pagamentos: proximosPagamentos(ajustes, d.ponto_registros, hoje, d.ponto_pagamentos),
        freelance_a_receber: d.freelances.filter((f: any) => !f.pago).reduce((a: number, f: any) => a + freelanceLiquido(f), 0),
      }
    }
    case 'investimentos_resumo': {
      const [estado, banco] = await Promise.all([
        rest(`avancado_estado?user_id=eq.${ctx.donoId}&select=dados`).catch(() => []),
        rest(`banco_investimentos?dono_dados_user_id=eq.${ctx.donoId}&presente=eq.true&select=nome,tipo_pluggy,emissor,saldo_liquido,valor_bruto,lucro,data_vencimento,moeda`).catch(() => []),
      ])
      const manuais = estado?.[0]?.dados?.investimentos ?? []
      const resumo = resumirInvestimentos(manuais, hoje)
      return {
        aviso: 'Só leitura e educação. Não é recomendação de investimento; quem decide é a pessoa.',
        manual: { total_atual: resumo.totalAtual, total_aplicado: resumo.totalAplicado, ganho: resumo.ganho, por_tipo: resumo.porTipo, por_objetivo: resumo.porObjetivo, vencimentos_proximos: resumo.vencimentosProximos.map((v: any) => ({ nome: v.investimento.nome, vencimento: v.investimento.vencimento, dias: v.diasParaVencer })) },
        banco_conectado: banco ?? [],
        total_banco_conectado: (banco ?? []).reduce((a: number, i: any) => a + Number(i.saldo_liquido ?? 0), 0),
      }
    }
    case 'lancar_texto': {
      const texto = String(args.texto ?? '').trim()
      if (!texto) throw new Error('Informe o texto, ex. "Uber 25,90".')
      const titulares = d.titulares.map((t: any) => t.nome)
      const entendido = interpretarTextoLancamento(texto, categorias, titulares)
      if (!entendido.valor || entendido.valor <= 0) throw new Error('Não achei o valor no texto. Ex.: "Uber 25,90".')
      const conta = (args.conta_nome
        ? contas.find((c: any) => c.nome.toLowerCase().includes(String(args.conta_nome).toLowerCase()))
        : contas.find((c: any) => !c.arquivada && c.tipo !== 'cartao' && (c.moeda ?? 'BRL') === 'BRL')) ?? contas[0]
      if (!conta) throw new Error('Nenhuma conta cadastrada para lançar.')
      const categoria = categorias.find((c: any) => c.id === entendido.categoriaSugeridaId)
        ?? categorias.find((c: any) => c.tipo === entendido.tipo && /outr/i.test(c.nome))
        ?? categorias.find((c: any) => c.tipo === entendido.tipo)
      const previa = { descricao: entendido.descricao || texto, valor: entendido.valor, tipo: entendido.tipo, categoria: categoria?.nome ?? null, conta: conta.nome, titular: entendido.titular, data: String(args.data ?? hoje) }
      const pendente = exigirEscrita(ctx, args, previa)
      if (pendente) return pendente
      const local = { id: Date.now(), data: previa.data, descricao: previa.descricao, valor: previa.valor, tipo: previa.tipo, categoriaId: categoria?.id, contaId: conta.id, status: 'realizado', titular: entendido.titular ?? undefined, tags: ['ia-mcp'], observacao: 'Lançado via IA (MCP), confirmado pela pessoa' }
      const inserido = await rest('lancamentos', { method: 'POST', body: JSON.stringify(paraRemoto('lancamentos', local as any, ctx.donoId)) })
      return { lancado: true, id: inserido?.[0]?.id ?? local.id, ...previa }
    }
    case 'marcar_pago': {
      const id = Number(args.lancamento_id)
      const alvo = lancamentos.find((l: any) => l.id === id)
      if (!alvo) throw new Error('Lançamento não encontrado. Use vencimentos para achar o id.')
      const previa = { id, descricao: alvo.descricao, valor: alvo.valor, vencimento: alvo.data, data_pagamento: String(args.data ?? hoje), ja_estava_realizado: alvo.status === 'realizado' }
      const pendente = exigirEscrita(ctx, args, previa)
      if (pendente) return pendente
      await rest(`lancamentos?user_id=eq.${ctx.donoId}&id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'realizado', data: previa.data_pagamento }) })
      return { marcado_pago: true, ...previa }
    }
    default:
      throw new Error(`Ferramenta desconhecida: ${nome}`)
  }
}

function respostaJson(corpo: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version',
      ...headers,
    },
  })
}

function naoAutorizado(id: unknown): Response {
  return respostaJson(
    { jsonrpc: '2.0', id, error: { code: -32001, message: 'Entre com sua conta do Finanças da Família para conectar esta IA.' } },
    401,
    { 'WWW-Authenticate': desafioOAuth() },
  )
}

export async function tratarMcp(req: Request): Promise<Response> {
  const caminho = new URL(req.url).pathname.replace(/\/$/, '')
  // Descoberta RFC 9728: o cliente chega aqui pelo WWW-Authenticate do 401
  // (a raiz /.well-known do domínio Supabase não é nossa para servir).
  if (caminho.endsWith('/.well-known/oauth-protected-resource') ||
      caminho.endsWith('/.well-known/oauth-protected-resource/functions/v1/mcp')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return respostaJson({ erro: 'Use GET.' }, 405)
    return respostaJson(metadadosRecurso())
  }
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
      'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version',
      'Access-Control-Max-Age': '86400',
    } })
  }
  if (req.method === 'GET' || req.method === 'DELETE') {
    // Streamable HTTP stateless: sem stream SSE nem sessão para encerrar.
    const ctx = await autenticar(req).catch(() => null)
    if (!ctx) return naoAutorizado(null)
    return respostaJson({ erro: 'Servidor stateless: use POST com JSON-RPC.' }, 405, { Allow: 'POST, OPTIONS' })
  }
  if (req.method !== 'POST') return respostaJson({ erro: 'Método não suportado.' }, 405)
  let msg: Json
  try { msg = await req.json() } catch { return respostaJson({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, 400) }
  const id = msg.id ?? null
  const metodo = String(msg.method ?? '')

  // Sem token, TODA chamada (inclusive initialize) responde 401 com o
  // ponteiro de descoberta: é assim que Gemini/Claude iniciam o OAuth.
  const ctx = await autenticar(req).catch(() => null)
  if (!ctx) return naoAutorizado(id)
  if (!ctx.escopos.includes('leitura')) {
    return respostaJson({ jsonrpc: '2.0', id, error: { code: -32001, message: 'Chave sem escopo de leitura.' } }, 403,
      { 'WWW-Authenticate': `Bearer error="insufficient_scope", scope="openid email", resource_metadata="${urlMetadadosRecurso()}"` })
  }
  if (metodo.startsWith('notifications/')) return new Response(null, { status: 202, headers: { 'Access-Control-Allow-Origin': '*' } })
  if (metodo === 'initialize') {
    const pedido = String((msg.params as Json | undefined)?.protocolVersion ?? '')
    return respostaJson({ jsonrpc: '2.0', id, result: {
      protocolVersion: PROTOCOLOS_SUPORTADOS.includes(pedido) ? pedido : PROTOCOLO,
      capabilities: { tools: {} },
      serverInfo: { name: 'financas-da-familia', version: '1.1.0' },
      instructions: 'Finanças da família em português simples. Estimativas são planejamento, não promessa. Nunca recomende investimento. Escrita só depois de a pessoa aprovar a prévia (confirmar=true).',
    } }, 200, { 'MCP-Protocol-Version': PROTOCOLOS_SUPORTADOS.includes(pedido) ? pedido : PROTOCOLO })
  }
  if (metodo === 'ping') return respostaJson({ jsonrpc: '2.0', id, result: {} })
  if (metodo === 'tools/list') return respostaJson({ jsonrpc: '2.0', id, result: { tools: FERRAMENTAS } })
  if (metodo === 'tools/call') {
    const params = (msg.params ?? {}) as Json
    const nome = String(params.name ?? '')
    const args = (params.arguments ?? {}) as Json
    try {
      const resultado = await executar(ctx, nome, args)
      await auditar(ctx, nome, true, (resultado as Json)?.precisa_confirmacao ? 'previa' : undefined)
      return respostaJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(resultado, null, 2) }], structuredContent: resultado } })
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Erro inesperado'
      await auditar(ctx, nome, false, mensagem)
      return respostaJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: mensagem }], isError: true } })
    }
  }
  return respostaJson({ jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${metodo}` } })
}

const deno = (globalThis as any).Deno
if (deno?.serve) deno.serve(tratarMcp)
