/**
 * Edge Function `banco-conectado` — sincronização com o Pluggy Passport
 * (uso pessoal, gratuito, até 5 conexões do próprio titular, só leitura).
 * Desenho completo em docs/banco-conectado-pluggy.md.
 *
 * Quem chama:
 * - O app (Configurações → Banco conectado), logado: ações `conectar`
 *   (clientId/clientSecret/itemIds do Passport — o segredo é testado na
 *   Pluggy e gravado no Vault; nunca volta para o navegador, nunca vai
 *   para o Dexie/repo/log), `sincronizar` ("sincronizar agora"),
 *   `desconectar` (apaga a credencial do Vault e para o sync) e
 *   `vincular-conta` (aponta uma conta do banco para uma conta do app).
 *   Só o dono da conexão age: a Nicole conecta com o Passport/CPF dela e
 *   a conexão é dela; a família só vê (RLS).
 * - O agendamento diário (pg_cron + pg_net, 09:00 de São Paulo) com o
 *   cabeçalho `x-banco-secret`: ação `sincronizar-todos`.
 *   verify_jwt fica desligado (o cron não tem JWT); a proteção é o
 *   segredo do cron ou o login conferido aqui dentro — mesmo desenho de
 *   avisos-vencimento e backup-automatico.
 *
 * O que a sincronização faz, por conexão:
 * POST /auth na Pluggy → GET /items/{id} → GET /accounts?itemId= →
 * GET /v2/transactions?accountId=&dateFrom= seguindo o cursor `next`
 * até null. Grava em banco_conexoes/banco_contas/banco_transacoes
 * (dedup por id da transação Pluggy), concilia com lançamento existente
 * da mesma conta/valor/data próxima (marca conciliado, sem duplicar) e,
 * quando não concilia, cria o lançamento no espaço do dono dos dados da
 * família (PK (user_id,id)), categorizado pelas regras do usuário
 * (regras_categorizacao) com titular = quem conectou. Cada execução
 * vira linha em banco_sincronizacoes, com erro honesto quando falha.
 *
 * Limites honestos: o Passport atualiza o banco uma vez por dia — uma
 * transação pode levar até 1 dia para aparecer aqui. "Sincronizar
 * agora" relê o que a Pluggy já tem; não força o banco. Dados de
 * clientes da consultoria estão FORA (exige plano pago da Pluggy).
 *
 * Secrets esperados: BANCO_CRON_SECRET.
 * SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetados pelo Supabase.
 * A credencial Pluggy de cada usuário vive no Vault (ver migração
 * 20261226_banco_conectado_pluggy.sql), lida só aqui dentro.
 */

// ---------------------------------------------------------------------------
// Tipos da API Pluggy (docs.pluggy.ai / guia do Passport, dez/2026)
// ---------------------------------------------------------------------------

export interface ItemPluggy {
  id: string
  status?: string
  executionStatus?: string
  connector?: { id?: number; name?: string }
  lastUpdatedAt?: string | null
}

export interface ContaPluggy {
  id: string
  type: string // BANK | CREDIT
  subtype?: string // CHECKING_ACCOUNT | SAVINGS_ACCOUNT | CREDIT_CARD
  name?: string
  number?: string
  balance?: number
  currencyCode?: string
  owner?: string | null
  creditData?: { balanceDueDate?: string | null; balanceCloseDate?: string | null } | null
}

export interface TransacaoPluggy {
  id: string
  accountId?: string
  date: string // ISO 8601 UTC
  description?: string
  descriptionRaw?: string | null
  amount: number
  type?: string // DEBIT | CREDIT
  status?: string // POSTED | PENDING
  category?: string | null
  currencyCode?: string
}

export const PLUGGY_API = 'https://api.pluggy.ai'
/** Passport gratuito: até 5 conexões ativas do mesmo titular. */
export const MAX_CONEXOES = 5
/** Primeira sincronização: últimos 90 dias (não despeja 12 meses de uma vez). */
export const DIAS_PRIMEIRA_SYNC = 90
/** Janela de sobreposição nas seguintes (dedup segura a repetição). */
export const DIAS_SOBREPOSICAO = 7

type Buscar = (url: string, init?: RequestInit) => Promise<Response>

// ---------------------------------------------------------------------------
// Lógica pura (testada em index.test.ts com fixtures da API)
// ---------------------------------------------------------------------------

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/** Aceita itemIds colados um por linha, separados por vírgula/espaço. */
export function analisarItemIds(entrada: unknown): string[] {
  const brutos: string[] = Array.isArray(entrada)
    ? entrada.map((v) => String(v))
    : typeof entrada === 'string'
      ? entrada.split(/[\s,;]+/)
      : []
  const limpos = [...new Set(brutos.map((v) => v.trim()).filter(Boolean))]
  return limpos
}

export function validarConexao(entrada: {
  clientId?: unknown
  clientSecret?: unknown
  itemIds?: unknown
}): { clientId: string; clientSecret: string; itemIds: string[] } {
  const clientId = typeof entrada.clientId === 'string' ? entrada.clientId.trim() : ''
  const clientSecret = typeof entrada.clientSecret === 'string' ? entrada.clientSecret.trim() : ''
  const itemIds = analisarItemIds(entrada.itemIds)
  if (!clientId) throw new Error('Cole o Client ID do Acesso via API do Passport.')
  if (!clientSecret) throw new Error('Cole o Client Secret do Acesso via API do Passport.')
  if (clientId.length > 200 || clientSecret.length > 500) {
    throw new Error('Client ID ou Client Secret parecem longos demais — confira o que foi colado.')
  }
  if (itemIds.length === 0) {
    throw new Error(
      'Cole o itemId de cada banco (em Acesso via API → Conexões na API, abaixo do nome do banco). ' +
        'No acesso pessoal a Pluggy não lista as conexões pela API, então esse código é necessário.',
    )
  }
  if (itemIds.length > MAX_CONEXOES) {
    throw new Error(`O Passport gratuito aceita até ${MAX_CONEXOES} conexões. Cole no máximo ${MAX_CONEXOES} itemIds.`)
  }
  for (const itemId of itemIds) {
    if (!/^[A-Za-z0-9-]{8,64}$/.test(itemId)) {
      throw new Error('Um dos itemIds não parece um código válido. Confira o que foi colado.')
    }
  }
  return { clientId, clientSecret, itemIds }
}

/** Erro da Pluggy traduzido, sem vazar corpo bruto nem credencial. */
export function traduzirErroPluggy(status: number, codeDescription?: string): string {
  if (codeDescription === 'CLIENT_SECRET_EXPIRED') {
    return 'O Client Secret expirou (ele vale 180 dias). Gere um novo em Acesso via API no Passport e cole aqui de novo.'
  }
  if (status === 401 || codeDescription === 'CLIENT_KEYS_UNAUTHORIZED') {
    return 'A Pluggy recusou o Client ID/Client Secret. Confira se copiou do Acesso via API do seu Passport (o secret só aparece uma vez).'
  }
  if (status === 403) {
    return 'A Pluggy não liberou esse acesso. Confira se a conexão está selecionada em Acesso via API → Conexões na API e aparece como "Disponível na API".'
  }
  if (status === 404) {
    return 'A Pluggy não encontrou essa conexão. Confira o itemId copiado do Passport.'
  }
  if (status === 429) {
    return 'A Pluggy pediu para esperar um pouco (limite de chamadas). Tente de novo em alguns minutos.'
  }
  if (status >= 500) return 'A Pluggy está com problema no momento. Tente de novo mais tarde.'
  return `A Pluggy respondeu com erro (${status}). Tente de novo; se continuar, confira a conexão no Passport.`
}

async function lerErroPluggy(resposta: Response): Promise<string> {
  let codigo: string | undefined
  try {
    const corpo = (await resposta.clone().json()) as { codeDescription?: string }
    codigo = corpo?.codeDescription
  } catch {
    // corpo não-JSON: vale só o status
  }
  return traduzirErroPluggy(resposta.status, codigo)
}

/** POST /auth: troca clientId/clientSecret por apiKey (vale 2h, só no servidor). */
export async function autenticarPluggy(
  buscar: Buscar,
  clientId: string,
  clientSecret: string,
): Promise<string> {
  const resposta = await buscar(`${PLUGGY_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  })
  if (!resposta.ok) throw new Error(await lerErroPluggy(resposta))
  const corpo = (await resposta.json()) as { apiKey?: string }
  if (!corpo.apiKey) throw new Error('A Pluggy não devolveu a chave de acesso. Tente de novo.')
  return corpo.apiKey
}

export async function buscarItem(buscar: Buscar, apiKey: string, itemId: string): Promise<ItemPluggy> {
  const resposta = await buscar(`${PLUGGY_API}/items/${encodeURIComponent(itemId)}`, {
    headers: { 'X-API-KEY': apiKey },
  })
  if (!resposta.ok) throw new Error(await lerErroPluggy(resposta))
  return (await resposta.json()) as ItemPluggy
}

export async function buscarContas(
  buscar: Buscar,
  apiKey: string,
  itemId: string,
): Promise<ContaPluggy[]> {
  const resposta = await buscar(`${PLUGGY_API}/accounts?itemId=${encodeURIComponent(itemId)}`, {
    headers: { 'X-API-KEY': apiKey },
  })
  if (!resposta.ok) throw new Error(await lerErroPluggy(resposta))
  const corpo = (await resposta.json()) as { results?: ContaPluggy[] }
  return corpo.results ?? []
}

/**
 * GET /v2/transactions com paginação por cursor: a resposta traz
 * `results` e `next` (query string pronta da próxima página, ou null).
 * Segue `next` exatamente como veio, até null — nunca monta o cursor.
 */
export async function buscarTodasTransacoes(
  buscar: Buscar,
  apiKey: string,
  accountId: string,
  dateFrom: string,
): Promise<TransacaoPluggy[]> {
  const todas: TransacaoPluggy[] = []
  let url: string | null =
    `${PLUGGY_API}/v2/transactions?accountId=${encodeURIComponent(accountId)}` +
    `&dateFrom=${encodeURIComponent(dateFrom)}`
  // Teto de segurança: 40 páginas de 500 = 20 mil transações por conta.
  for (let pagina = 0; url && pagina < 40; pagina++) {
    const resposta = await buscar(url, { headers: { 'X-API-KEY': apiKey } })
    if (!resposta.ok) throw new Error(await lerErroPluggy(resposta))
    const corpo = (await resposta.json()) as { results?: TransacaoPluggy[]; next?: string | null }
    todas.push(...(corpo.results ?? []))
    const next = corpo.next ?? null
    if (!next) break
    url = next.startsWith('http')
      ? next
      : `${PLUGGY_API}/v2/transactions${next.startsWith('?') ? next : `?${next}`}`
  }
  return todas
}

export interface TransacaoNormalizada {
  pluggyId: string
  data: string // YYYY-MM-DD em America/Sao_Paulo
  descricao: string
  /** Com sinal: positivo entra, negativo sai. */
  valor: number
  tipo: 'receita' | 'despesa'
  status: 'realizado' | 'previsto'
  categoriaPluggy: string | null
}

/**
 * Normaliza a transação da Pluggy para o app.
 * Sinal: quem manda é o `type` (DEBIT sai, CREDIT entra) — no cartão a
 * Pluggy inverte o sinal do amount (compra positiva, pagamento
 * negativo), então amount sozinho engana. Sem type, vale o sinal.
 * Data: ISO em UTC convertido para o dia em São Paulo.
 */
export function normalizarTransacao(tx: TransacaoPluggy): TransacaoNormalizada {
  const tipo: 'receita' | 'despesa' =
    tx.type === 'DEBIT' ? 'despesa' : tx.type === 'CREDIT' ? 'receita' : tx.amount < 0 ? 'despesa' : 'receita'
  const valorAbs = Math.abs(Number(tx.amount) || 0)
  const data = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(tx.date))
  return {
    pluggyId: tx.id,
    data,
    descricao: (tx.description || tx.descriptionRaw || 'Transação do banco').slice(0, 500),
    valor: tipo === 'receita' ? valorAbs : -valorAbs,
    tipo,
    status: tx.status === 'PENDING' ? 'previsto' : 'realizado',
    categoriaPluggy: tx.category ?? null,
  }
}

/** Tipo da conta do app a partir do tipo/subtipo da Pluggy. */
export function mapearTipoConta(conta: ContaPluggy): 'corrente' | 'poupanca' | 'cartao' {
  if (conta.type === 'CREDIT' || conta.subtype === 'CREDIT_CARD') return 'cartao'
  if (conta.subtype === 'SAVINGS_ACCOUNT') return 'poupanca'
  return 'corrente'
}

/** Número mascarado para a tela: só os últimos 4 dígitos, nunca o inteiro. */
export function mascararNumero(numero?: string | null): string | null {
  if (!numero) return null
  const digitos = numero.replace(/\D/g, '')
  if (digitos.length <= 4) return digitos ? `•••• ${digitos}` : null
  return `•••• ${digitos.slice(-4)}`
}

export interface MigracaoTitularLinha {
  de_nome: string
  para_nome: string | null
}

/**
 * Titular da conexão sem criar nome divergente: nome informado ou da
 * credencial passa pela migração de titulares (renomeado/excluído em
 * Configurações → Titulares); sem nome, vale o titular principal
 * configurado; só então o nome da família/e-mail.
 */
export function resolverTitularBanco(
  nome: string | null | undefined,
  migracoes: MigracaoTitularLinha[],
  principal: string | null | undefined,
  reserva: string,
): string {
  const chave = (v: string) => normalizarTexto(v)
  const resolver = (bruto: string): string | null => {
    let atual: string | null = bruto.trim()
    const visitados = new Set<string>()
    while (atual) {
      const migracao = migracoes.find((m) => chave(m.de_nome) === chave(atual!))
      if (!migracao || visitados.has(chave(atual))) break
      visitados.add(chave(atual))
      atual = migracao.para_nome?.trim() || null
    }
    return atual
  }
  const doNome = nome?.trim() ? resolver(nome) : null
  if (doNome) return doNome
  const doPrincipal = principal?.trim() ? resolver(principal) : null
  if (doPrincipal) return doPrincipal
  return reserva
}

/** Conta mesclada em outra resolve para a conta que ficou. */
export function resolverContaMescladaBanco(
  contaId: number,
  mesclas: { de_id: number | string; para_id: number | string }[],
): number {
  let atual = contaId
  const visitados = new Set<number>()
  for (;;) {
    const mescla = mesclas.find((m) => Number(m.de_id) === atual)
    if (!mescla || visitados.has(atual)) return atual
    visitados.add(atual)
    atual = Number(mescla.para_id)
  }
}

export interface ContaAppExistente {
  id: number
  nome: string
  tipo: string
  arquivada?: boolean
}

/**
 * Tenta vincular a conta do banco a uma conta que a pessoa já tem no
 * app (mesmo tipo e nome da instituição dentro do nome da conta, ex.:
 * conta "Nubank" para o item Nubank). Só vincula se houver exatamente
 * uma candidata — na dúvida, cria conta nova marcada "(Pluggy)" e a
 * pessoa revincula em Configurações.
 */
export function escolherContaExistente(
  instituicao: string,
  contaPluggy: ContaPluggy,
  contasApp: ContaAppExistente[],
  jaVinculadas: Set<number>,
): number | null {
  const tipoApp = mapearTipoConta(contaPluggy)
  const nomeInstituicao = normalizarTexto(instituicao)
  if (!nomeInstituicao) return null
  const candidatas = contasApp.filter(
    (c) =>
      !c.arquivada &&
      c.tipo === tipoApp &&
      !jaVinculadas.has(c.id) &&
      normalizarTexto(c.nome).includes(nomeInstituicao),
  )
  return candidatas.length === 1 ? candidatas[0].id : null
}

export interface RegraCategorizacaoLinha {
  palavra_chave: string
  categoria_id: number
  ativa: boolean
}

export interface CategoriaLinha {
  id: number
  nome: string
  tipo: string
}

/**
 * Categoria do lançamento: primeiro as regras que a própria pessoa
 * cadastrou (regras_categorizacao, mesma regra da importação OFX/CSV);
 * sem regra, "Outras Despesas"/"Outras Receitas"; sem elas, a primeira
 * categoria do tipo. Regra apontando para categoria de tipo trocado
 * (receita numa despesa) é ignorada.
 */
export function categorizar(
  descricao: string,
  tipo: 'receita' | 'despesa',
  regras: RegraCategorizacaoLinha[],
  categorias: CategoriaLinha[],
): number | null {
  const texto = normalizarTexto(descricao)
  const tipoDaCategoria = new Map(categorias.map((c) => [Number(c.id), c.tipo]))
  const regra = regras.find(
    (r) =>
      r.ativa &&
      r.palavra_chave.trim() &&
      texto.includes(normalizarTexto(r.palavra_chave)) &&
      tipoDaCategoria.get(Number(r.categoria_id)) === tipo,
  )
  if (regra) return Number(regra.categoria_id)
  const padrao = categorias.find(
    (c) => c.tipo === tipo && normalizarTexto(c.nome) === (tipo === 'despesa' ? 'outras despesas' : 'outras receitas'),
  )
  if (padrao) return Number(padrao.id)
  const primeira = categorias.find((c) => c.tipo === tipo)
  return primeira ? Number(primeira.id) : null
}

export interface LancamentoExistente {
  id: number
  data: string
  descricao: string
  valor: number
  tipo: string
  conta_id: number
  status: string
}

function diasEntre(a: string, b: string): number {
  const [anoA, mesA, diaA] = a.split('-').map(Number)
  const [anoB, mesB, diaB] = b.split('-').map(Number)
  return Math.round((Date.UTC(anoB, mesB - 1, diaB) - Date.UTC(anoA, mesA - 1, diaA)) / 86_400_000)
}

/**
 * Conciliação: lançamento existente na MESMA conta, mesmo tipo e valor,
 * data a até 3 dias — é a mesma transação que a pessoa já lançou na mão
 * (ou previu). Marca conciliado em vez de duplicar. Cada lançamento só
 * concilia uma vez; previsto tem preferência (vira realizado), depois a
 * data mais próxima.
 */
export function encontrarConciliacao(
  tx: TransacaoNormalizada,
  contaLocalId: number,
  lancamentos: LancamentoExistente[],
  jaUsados: Set<number>,
): LancamentoExistente | null {
  const valorAbs = Math.abs(tx.valor)
  const candidatos = lancamentos.filter(
    (l) =>
      !jaUsados.has(Number(l.id)) &&
      Number(l.conta_id) === contaLocalId &&
      l.tipo === tx.tipo &&
      Math.abs(Number(l.valor) - valorAbs) < 0.005 &&
      Math.abs(diasEntre(l.data, tx.data)) <= 3,
  )
  if (candidatos.length === 0) return null
  candidatos.sort((a, b) => {
    const previstoA = a.status === 'previsto' ? 0 : 1
    const previstoB = b.status === 'previsto' ? 0 : 1
    if (previstoA !== previstoB) return previstoA - previstoB
    return Math.abs(diasEntre(a.data, tx.data)) - Math.abs(diasEntre(b.data, tx.data))
  })
  return candidatos[0]
}

/** Data inicial da leitura: 90 dias na primeira vez, sobreposição depois. */
export function dataInicialSync(ultimaSincronizacao: string | null, hoje: Date = new Date()): string {
  const base = ultimaSincronizacao ? new Date(ultimaSincronizacao) : hoje
  const dias = ultimaSincronizacao ? DIAS_SOBREPOSICAO : DIAS_PRIMEIRA_SYNC
  const data = new Date(base.getTime() - dias * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(data)
}

/**
 * Saldo inicial da conta criada pela sincronização, para o saldo do app
 * bater com o do banco depois de importar o histórico: no banco o saldo
 * é o disponível; no cartão é a fatura em aberto (no app, negativo).
 * Só vale para conta NOVA criada aqui — conta que já existia não é mexida.
 */
export function saldoInicialContaNova(
  conta: ContaPluggy,
  somaAssinadaImportada: number,
): number {
  const saldo = Number(conta.balance) || 0
  const alvo = mapearTipoConta(conta) === 'cartao' ? -Math.abs(saldo) : saldo
  return Math.round((alvo - somaAssinadaImportada) * 100) / 100
}

// ---------------------------------------------------------------------------
// Handler (só roda no Deno do Supabase; nos testes este bloco não executa)
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

function segredosIguais(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false
  let diferenca = 0
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diferenca === 0
}

interface Contadores {
  novas: number
  conciliadas: number
  atualizadas: number
  ignoradas: number
}

const deno = (globalThis as { Deno?: AmbienteDeno }).Deno

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-banco-secret',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    }
    const responder = (status: number, corpo: Record<string, unknown>) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
      })

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return responder(405, { erro: 'use POST' })

    const urlSupabase = deno.env.get('SUPABASE_URL') ?? ''
    const chaveServico = deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const segredoCron = deno.env.get('BANCO_CRON_SECRET') ?? ''
    if (!urlSupabase || !chaveServico) {
      return responder(500, { erro: 'configuração incompleta no servidor' })
    }
    const cabecalhosServico = {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
    }

    /** REST do Supabase com service_role. Erro vira exceção sem corpo bruto. */
    async function rest<T>(caminho: string, init: RequestInit = {}): Promise<T> {
      const resposta = await fetch(`${urlSupabase}/rest/v1/${caminho}`, {
        ...init,
        headers: {
          ...cabecalhosServico,
          'Content-Type': 'application/json',
          ...(init.headers as Record<string, string> | undefined),
        },
      })
      if (!resposta.ok) {
        throw new Error(`banco de dados respondeu ${resposta.status} em ${caminho.split('?')[0]}`)
      }
      const texto = await resposta.text()
      return (texto ? JSON.parse(texto) : null) as T
    }

    const rpc = <T,>(nome: string, parametros: Record<string, unknown>) =>
      rest<T>(`rpc/${nome}`, { method: 'POST', body: JSON.stringify(parametros) })

    let corpo: Record<string, unknown> = {}
    try {
      corpo = (await req.json()) as Record<string, unknown>
    } catch {
      corpo = {}
    }
    const acao = typeof corpo.acao === 'string' ? corpo.acao : ''

    // --- Quem está chamando: cron (segredo) ou usuário logado ---
    const viaCron = segredosIguais(req.headers.get('x-banco-secret') ?? '', segredoCron)
    let usuario: { id: string; email?: string } | null = null
    if (!viaCron) {
      const autorizacao = req.headers.get('authorization') ?? ''
      const token = autorizacao.toLowerCase().startsWith('bearer ') ? autorizacao.slice(7) : ''
      if (token) {
        try {
          const respUsuario = await fetch(`${urlSupabase}/auth/v1/user`, {
            headers: { apikey: chaveServico, Authorization: `Bearer ${token}` },
          })
          if (respUsuario.ok) usuario = (await respUsuario.json()) as { id: string; email?: string }
        } catch {
          usuario = null
        }
      }
    }

    /** Dono dos dados (família) e nome do titular de quem conectou. */
    async function contextoDoUsuario(userId: string, email?: string) {
      const membros = await rest<{ familia_id: string; nome: string }[]>(
        `familia_membros?user_id=eq.${userId}&select=familia_id,nome`,
      )
      let donoDados = userId
      let titular = ''
      if (membros.length > 0) {
        titular = membros[0].nome?.trim() ?? ''
        const familias = await rest<{ dono_user_id: string }[]>(
          `familias?id=eq.${membros[0].familia_id}&select=dono_user_id`,
        )
        if (familias.length > 0) donoDados = familias[0].dono_user_id
      }
      if (!titular) titular = (email ?? '').split('@')[0] || 'Titular'
      // Titular principal configurado vence o nome da família/e-mail;
      // migração de nome (renomear/excluir titular) é aplicada sempre.
      try {
        const [principais, migracoes] = await Promise.all([
          rest<{ nome: string }[]>(
            `titulares?user_id=eq.${donoDados}&principal=eq.true&select=nome&limit=1`,
          ),
          rest<MigracaoTitularLinha[]>(
            `titular_migracoes?user_id=eq.${donoDados}&select=de_nome,para_nome`,
          ),
        ])
        titular = resolverTitularBanco(null, migracoes, principais[0]?.nome, titular)
      } catch {
        // Tabelas de titulares ainda não liberadas: segue com o nome da família.
      }
      return { donoDados, titular }
    }

    async function registrarSincronizacao(
      userId: string | null,
      origem: 'conexao' | 'manual' | 'agendado',
      status: 'sucesso' | 'parcial' | 'erro',
      contadores: Contadores,
      erro: string | null,
      iniciadaEm: string,
    ) {
      try {
        await rest('banco_sincronizacoes', {
          method: 'POST',
          body: JSON.stringify({
            user_id: userId,
            origem,
            status,
            ...contadores,
            erro: erro ? erro.slice(0, 500) : null,
            iniciada_em: iniciadaEm,
            finalizada_em: new Date().toISOString(),
          }),
        })
      } catch {
        // Registrar é importante, mas não pode derrubar a resposta.
      }
    }

    /** Próximo id livre no espaço (user_id) da tabela, respeitando a PK (user_id,id). */
    async function proximoId(tabela: string, donoDados: string): Promise<number> {
      const linhas = await rest<{ id: number }[]>(
        `${tabela}?user_id=eq.${donoDados}&select=id&order=id.desc&limit=1`,
      )
      return (linhas.length > 0 ? Number(linhas[0].id) : 0) + 1
    }

    interface CredencialGuardada {
      clientId: string
      clientSecret: string
      itemIds: string[]
    }

    /**
     * Sincroniza todas as conexões de um usuário. Devolve contadores e
     * erros por conexão (uma conexão quebrada não derruba as outras).
     */
    async function sincronizarUsuario(
      userId: string,
      origem: 'conexao' | 'manual' | 'agendado',
    ): Promise<{ contadores: Contadores; erros: string[] }> {
      const iniciadaEm = new Date().toISOString()
      const contadores: Contadores = { novas: 0, conciliadas: 0, atualizadas: 0, ignoradas: 0 }
      const erros: string[] = []
      try {
        const metas = await rest<
          { dono_dados_user_id: string; titular_nome: string; ativa: boolean }[]
        >(`banco_credenciais?user_id=eq.${userId}&select=dono_dados_user_id,titular_nome,ativa`)
        if (metas.length === 0 || !metas[0].ativa) {
          throw new Error('Nenhum banco conectado nesta conta.')
        }
        const donoDados = metas[0].dono_dados_user_id
        let titular = metas[0].titular_nome || 'Titular'
        let mesclasContas: { de_id: number | string; para_id: number | string }[] = []
        try {
          const [principais, migracoes, mesclas] = await Promise.all([
            rest<{ nome: string }[]>(
              `titulares?user_id=eq.${donoDados}&principal=eq.true&select=nome&limit=1`,
            ),
            rest<MigracaoTitularLinha[]>(
              `titular_migracoes?user_id=eq.${donoDados}&select=de_nome,para_nome`,
            ),
            rest<{ de_id: number | string; para_id: number | string }[]>(
              `conta_mesclas?user_id=eq.${donoDados}&select=de_id,para_id`,
            ),
          ])
          titular = resolverTitularBanco(titular, migracoes, principais[0]?.nome, titular)
          mesclasContas = mesclas
        } catch {
          // Sem as tabelas novas, segue com o titular guardado na credencial.
        }
        const segredo = await rpc<string | null>('banco_ler_credencial', { p_user_id: userId })
        if (!segredo) throw new Error('A credencial do Passport não foi encontrada no cofre. Conecte de novo.')
        const credencial = JSON.parse(segredo) as CredencialGuardada

        const apiKey = await autenticarPluggy(fetch, credencial.clientId, credencial.clientSecret)

        // Dados do app no espaço do dono, para categorizar/conciliar/vincular.
        const [categorias, regras, contasApp] = await Promise.all([
          rest<CategoriaLinha[]>(`categorias?user_id=eq.${donoDados}&select=id,nome,tipo&order=id.asc`),
          rest<RegraCategorizacaoLinha[]>(
            `regras_categorizacao?user_id=eq.${donoDados}&select=palavra_chave,categoria_id,ativa&order=id.asc`,
          ),
          rest<ContaAppExistente[]>(
            `contas?user_id=eq.${donoDados}&select=id,nome,tipo,arquivada&order=id.asc`,
          ),
        ])
        let proximoLancamentoId = await proximoId('lancamentos', donoDados)
        let proximaContaId = await proximoId('contas', donoDados)
        let proximaCategoriaId = await proximoId('categorias', donoDados)

        // Categoria reserva, criada uma vez se o plano de contas estiver vazio.
        async function categoriaPara(descricao: string, tipo: 'receita' | 'despesa'): Promise<number> {
          const existente = categorizar(descricao, tipo, regras, categorias)
          if (existente != null) return existente
          const nome = tipo === 'despesa' ? 'Outras Despesas' : 'Outras Receitas'
          const id = proximaCategoriaId++
          await rest('categorias', {
            method: 'POST',
            body: JSON.stringify({
              id,
              user_id: donoDados,
              nome,
              tipo,
              grupo: tipo === 'despesa' ? 'Despesas Variáveis' : 'Receitas Variáveis',
              cor: '#94a3b8',
              ordem: 99,
            }),
          })
          categorias.push({ id, nome, tipo })
          return id
        }

        for (const itemId of credencial.itemIds) {
          try {
            const item = await buscarItem(fetch, apiKey, itemId)
            const instituicao = item.connector?.name?.trim() || 'Banco'
            const contasPluggy = await buscarContas(fetch, apiKey, itemId)

            // Conexão (upsert pela unique user_id+pluggy_item_id).
            const conexoes = await rest<{ id: string; ultima_sincronizacao: string | null }[]>(
              'banco_conexoes?on_conflict=user_id,pluggy_item_id',
              {
                method: 'POST',
                headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
                body: JSON.stringify({
                  user_id: userId,
                  dono_dados_user_id: donoDados,
                  pluggy_item_id: itemId,
                  instituicao_nome: instituicao,
                  titular_nome: titular,
                  status: 'pendente',
                  status_pluggy: item.status ?? null,
                  atualizada_em: new Date().toISOString(),
                }),
              },
            )
            const conexao = conexoes[0]
            const dateFrom = dataInicialSync(conexao.ultima_sincronizacao)

            // Lançamentos existentes na janela, para conciliar sem duplicar.
            const lancamentosExistentes = await rest<LancamentoExistente[]>(
              `lancamentos?user_id=eq.${donoDados}&data=gte.${dateFrom}` +
                '&select=id,data,descricao,valor,tipo,conta_id,status&order=data.asc',
            )
            // Lançamentos já ligados a uma transação do banco não conciliam de novo.
            const jaLigados = await rest<{ lancamento_id: number | null }[]>(
              `banco_transacoes?user_id=eq.${userId}&lancamento_id=not.is.null&select=lancamento_id`,
            )
            const lancamentosUsados = new Set(
              jaLigados.map((l) => Number(l.lancamento_id)).filter((n) => Number.isFinite(n)),
            )

            for (const contaPluggy of contasPluggy) {
              // Conta do banco já conhecida? Mantém o vínculo escolhido.
              const conhecidas = await rest<{ id: string; conta_local_id: number | null }[]>(
                `banco_contas?user_id=eq.${userId}&pluggy_account_id=eq.${encodeURIComponent(contaPluggy.id)}` +
                  '&select=id,conta_local_id',
              )
              let contaLocalId = conhecidas[0]?.conta_local_id ?? null
              if (contaLocalId != null) {
                contaLocalId = resolverContaMescladaBanco(Number(contaLocalId), mesclasContas)
              }
              let contaNovaCriada = false
              if (contaLocalId == null) {
                const vinculadas = await rest<{ conta_local_id: number | null }[]>(
                  `banco_contas?dono_dados_user_id=eq.${donoDados}&conta_local_id=not.is.null&select=conta_local_id`,
                )
                const jaVinculadas = new Set(
                  vinculadas.map((v) => Number(v.conta_local_id)).filter((n) => Number.isFinite(n)),
                )
                contaLocalId = escolherContaExistente(instituicao, contaPluggy, contasApp, jaVinculadas)
              }
              if (contaLocalId == null) {
                contaLocalId = proximaContaId++
                contaNovaCriada = true
                const tipoApp = mapearTipoConta(contaPluggy)
                const nomeConta =
                  `${instituicao}${tipoApp === 'cartao' ? ' cartão' : ''} (Pluggy)`.slice(0, 200)
                await rest('contas', {
                  method: 'POST',
                  body: JSON.stringify({
                    id: contaLocalId,
                    user_id: donoDados,
                    nome: nomeConta,
                    tipo: tipoApp,
                    saldo_inicial: 0,
                    cor: '#0ea5e9',
                    arquivada: false,
                    titular,
                    classificacao_patrimonial: 'circulante',
                    moeda: contaPluggy.currencyCode || 'BRL',
                  }),
                })
                contasApp.push({ id: contaLocalId, nome: nomeConta, tipo: tipoApp })
              }

              const contasBanco = await rest<{ id: string }[]>(
                'banco_contas?on_conflict=user_id,pluggy_account_id',
                {
                  method: 'POST',
                  headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
                  body: JSON.stringify({
                    conexao_id: conexao.id,
                    user_id: userId,
                    dono_dados_user_id: donoDados,
                    pluggy_account_id: contaPluggy.id,
                    nome: (contaPluggy.name || instituicao).slice(0, 200),
                    tipo_pluggy: contaPluggy.type,
                    subtipo_pluggy: contaPluggy.subtype ?? '',
                    numero_mascarado: mascararNumero(contaPluggy.number),
                    saldo: contaPluggy.balance ?? null,
                    moeda: contaPluggy.currencyCode || 'BRL',
                    conta_local_id: contaLocalId,
                    atualizada_em: new Date().toISOString(),
                  }),
                },
              )
              const bancoContaId = contasBanco[0].id

              const transacoes = (await buscarTodasTransacoes(fetch, apiKey, contaPluggy.id, dateFrom))
                .map(normalizarTransacao)
                .filter((tx) => Math.abs(tx.valor) >= 0.005)
                .sort((a, b) => a.data.localeCompare(b.data))

              // Dedup: o que já entrou em sincronizações anteriores.
              const existentes = new Map<
                string,
                { id: string; lancamento_id: number | null; status_pluggy: string; conciliado: boolean }
              >()
              for (let i = 0; i < transacoes.length; i += 100) {
                const lote = transacoes.slice(i, i + 100).map((tx) => tx.pluggyId)
                if (lote.length === 0) continue
                const linhas = await rest<
                  {
                    id: string
                    pluggy_transaction_id: string
                    lancamento_id: number | null
                    status_pluggy: string
                    conciliado: boolean
                  }[]
                >(
                  `banco_transacoes?user_id=eq.${userId}` +
                    `&pluggy_transaction_id=in.(${lote.map(encodeURIComponent).join(',')})` +
                    '&select=id,pluggy_transaction_id,lancamento_id,status_pluggy,conciliado',
                )
                for (const linha of linhas) existentes.set(linha.pluggy_transaction_id, linha)
              }

              let somaImportadaRealizada = 0
              for (const tx of transacoes) {
                const statusPluggy = tx.status === 'previsto' ? 'PENDING' : 'POSTED'
                const existente = existentes.get(tx.pluggyId)
                if (existente) {
                  // Já conhecida: só reflete mudança (ex.: pendente que compensou).
                  if (existente.status_pluggy !== statusPluggy) {
                    await rest(`banco_transacoes?id=eq.${existente.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        status_pluggy: statusPluggy,
                        data: tx.data,
                        descricao: tx.descricao,
                        valor: tx.valor,
                        atualizada_em: new Date().toISOString(),
                      }),
                    })
                    if (existente.lancamento_id != null && !existente.conciliado) {
                      await rest(
                        `lancamentos?user_id=eq.${donoDados}&id=eq.${existente.lancamento_id}`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({
                            status: tx.status,
                            data: tx.data,
                            valor: Math.abs(tx.valor),
                          }),
                        },
                      )
                    }
                    contadores.atualizadas++
                  } else {
                    contadores.ignoradas++
                  }
                  continue
                }

                const conciliacao = encontrarConciliacao(
                  tx,
                  contaLocalId,
                  lancamentosExistentes,
                  lancamentosUsados,
                )
                let lancamentoId: number
                let conciliado = false
                if (conciliacao) {
                  lancamentoId = Number(conciliacao.id)
                  conciliado = true
                  lancamentosUsados.add(lancamentoId)
                  if (conciliacao.status === 'previsto' && tx.status === 'realizado') {
                    await rest(`lancamentos?user_id=eq.${donoDados}&id=eq.${lancamentoId}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ status: 'realizado' }),
                    })
                    conciliacao.status = 'realizado'
                  }
                  contadores.conciliadas++
                } else {
                  lancamentoId = proximoLancamentoId++
                  const categoriaId = await categoriaPara(tx.descricao, tx.tipo)
                  await rest('lancamentos', {
                    method: 'POST',
                    body: JSON.stringify({
                      id: lancamentoId,
                      user_id: donoDados,
                      data: tx.data,
                      descricao: tx.descricao,
                      valor: Math.abs(tx.valor),
                      tipo: tx.tipo,
                      categoria_id: categoriaId,
                      conta_id: contaLocalId,
                      status: tx.status,
                      observacao: `Banco conectado (Pluggy) · ${instituicao} · transação ${tx.pluggyId}`,
                      titular,
                      tags: ['banco-conectado'],
                    }),
                  })
                  lancamentosUsados.add(lancamentoId)
                  if (tx.status === 'realizado') somaImportadaRealizada += tx.valor
                  contadores.novas++
                }

                await rest('banco_transacoes', {
                  method: 'POST',
                  body: JSON.stringify({
                    conexao_id: conexao.id,
                    banco_conta_id: bancoContaId,
                    user_id: userId,
                    dono_dados_user_id: donoDados,
                    pluggy_transaction_id: tx.pluggyId,
                    data: tx.data,
                    descricao: tx.descricao,
                    valor: tx.valor,
                    tipo_pluggy: tx.tipo === 'despesa' ? 'DEBIT' : 'CREDIT',
                    status_pluggy: statusPluggy,
                    categoria_pluggy: tx.categoriaPluggy,
                    lancamento_id: lancamentoId,
                    conciliado,
                  }),
                })
              }

              // Conta criada agora: saldo inicial ajustado para o saldo do
              // app bater com o do banco (conta antiga nunca é mexida).
              if (contaNovaCriada) {
                await rest(`contas?user_id=eq.${donoDados}&id=eq.${contaLocalId}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    saldo_inicial: saldoInicialContaNova(contaPluggy, somaImportadaRealizada),
                  }),
                })
              }
            }

            const statusItem = (item.status ?? '').toUpperCase()
            const itemComErro = statusItem === 'LOGIN_ERROR' || statusItem === 'ERROR'
            await rest(`banco_conexoes?id=eq.${conexao.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                status: itemComErro ? 'erro' : 'conectado',
                status_pluggy: item.status ?? null,
                ultima_sincronizacao: new Date().toISOString(),
                ultimo_erro: itemComErro
                  ? 'O banco pediu uma nova autorização. Reconecte esse banco no Passport (Carteira) e sincronize de novo.'
                  : null,
                atualizada_em: new Date().toISOString(),
              }),
            })
            if (itemComErro) {
              erros.push(
                `${instituicao}: o banco pediu uma nova autorização no Passport.`,
              )
            }
          } catch (erro) {
            const mensagem = erro instanceof Error ? erro.message : 'erro desconhecido'
            erros.push(mensagem)
            try {
              await rest(
                `banco_conexoes?user_id=eq.${userId}&pluggy_item_id=eq.${encodeURIComponent(itemId)}`,
                {
                  method: 'PATCH',
                  body: JSON.stringify({
                    status: 'erro',
                    ultimo_erro: mensagem.slice(0, 500),
                    atualizada_em: new Date().toISOString(),
                  }),
                },
              )
            } catch {
              // conexão pode nem existir ainda; o registro da execução guarda o erro
            }
          }
        }
      } catch (erro) {
        erros.push(erro instanceof Error ? erro.message : 'erro desconhecido')
      }

      const status = erros.length === 0 ? 'sucesso' : contadores.novas + contadores.conciliadas > 0 ? 'parcial' : 'erro'
      await registrarSincronizacao(
        userId,
        origem,
        status,
        contadores,
        erros.length > 0 ? erros.join(' · ') : null,
        iniciadaEm,
      )
      return { contadores, erros }
    }

    try {
      // --- Agendamento diário: sincroniza quem tem banco conectado ---
      if (acao === 'sincronizar-todos') {
        if (!viaCron) return responder(401, { erro: 'não autorizado' })
        const credenciais = await rest<{ user_id: string }[]>(
          'banco_credenciais?ativa=eq.true&select=user_id',
        )
        let usuariosOk = 0
        let usuariosComErro = 0
        for (const credencial of credenciais) {
          const resultado = await sincronizarUsuario(credencial.user_id, 'agendado')
          if (resultado.erros.length === 0) usuariosOk++
          else usuariosComErro++
        }
        return responder(200, { ok: true, usuarios: credenciais.length, usuariosOk, usuariosComErro })
      }

      // Daqui para baixo, só usuário logado agindo na própria conexão.
      if (!usuario) return responder(401, { erro: 'Entre na sua conta para conectar o banco.' })

      if (acao === 'conectar') {
        const { clientId, clientSecret, itemIds } = validarConexao(corpo)
        const titularInformado =
          typeof corpo.titularNome === 'string' ? corpo.titularNome.trim().slice(0, 200) : ''
        // Testa na Pluggy ANTES de guardar: credencial errada não entra no cofre.
        const apiKey = await autenticarPluggy(fetch, clientId, clientSecret)
        for (const itemId of itemIds) {
          await buscarItem(fetch, apiKey, itemId)
          await buscarContas(fetch, apiKey, itemId)
        }
        const contexto = await contextoDoUsuario(usuario.id, usuario.email)
        let titular = titularInformado || contexto.titular
        try {
          const migracoes = await rest<MigracaoTitularLinha[]>(
            `titular_migracoes?user_id=eq.${contexto.donoDados}&select=de_nome,para_nome`,
          )
          titular = resolverTitularBanco(titular, migracoes, null, contexto.titular)
        } catch {
          // Sem a tabela de migrações, vale o nome informado/contexto.
        }
        await rpc('banco_guardar_credencial', {
          p_user_id: usuario.id,
          p_segredo: JSON.stringify({ clientId, clientSecret, itemIds }),
        })
        await rest('banco_credenciais?on_conflict=user_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            user_id: usuario.id,
            dono_dados_user_id: contexto.donoDados,
            titular_nome: titular,
            ativa: true,
            atualizada_em: new Date().toISOString(),
          }),
        })
        // Conexões que saíram da lista são marcadas desconectadas.
        await rest(
          `banco_conexoes?user_id=eq.${usuario.id}` +
            `&pluggy_item_id=not.in.(${itemIds.map(encodeURIComponent).join(',')})`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'desconectado', atualizada_em: new Date().toISOString() }),
          },
        )
        const resultado = await sincronizarUsuario(usuario.id, 'conexao')
        return responder(200, {
          ok: resultado.erros.length === 0,
          ...resultado.contadores,
          erros: resultado.erros,
        })
      }

      if (acao === 'sincronizar') {
        const resultado = await sincronizarUsuario(usuario.id, 'manual')
        return responder(200, {
          ok: resultado.erros.length === 0,
          ...resultado.contadores,
          erros: resultado.erros,
        })
      }

      if (acao === 'desconectar') {
        await rpc('banco_apagar_credencial', { p_user_id: usuario.id })
        await rest(`banco_credenciais?user_id=eq.${usuario.id}`, { method: 'DELETE' })
        await rest(`banco_conexoes?user_id=eq.${usuario.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'desconectado', atualizada_em: new Date().toISOString() }),
        })
        return responder(200, { ok: true })
      }

      if (acao === 'vincular-conta') {
        const bancoContaId = typeof corpo.bancoContaId === 'string' ? corpo.bancoContaId : ''
        const contaLocalId = Number(corpo.contaLocalId)
        if (!bancoContaId || !Number.isFinite(contaLocalId)) {
          return responder(400, { erro: 'Escolha a conta do app para vincular.' })
        }
        const linhas = await rest<
          { id: string; dono_dados_user_id: string; conta_local_id: number | null }[]
        >(
          `banco_contas?id=eq.${encodeURIComponent(bancoContaId)}&user_id=eq.${usuario.id}` +
            '&select=id,dono_dados_user_id,conta_local_id',
        )
        if (linhas.length === 0) return responder(404, { erro: 'Conta do banco não encontrada.' })
        const donoDados = linhas[0].dono_dados_user_id
        const contaAnterior = linhas[0].conta_local_id
        const contasDestino = await rest<{ id: number; nome: string }[]>(
          `contas?user_id=eq.${donoDados}&id=eq.${contaLocalId}&select=id,nome`,
        )
        if (contasDestino.length === 0) {
          return responder(400, { erro: 'Essa conta do app não existe nos dados da família.' })
        }
        await rest(`banco_contas?id=eq.${encodeURIComponent(bancoContaId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ conta_local_id: contaLocalId, atualizada_em: new Date().toISOString() }),
        })
        // Move os lançamentos que vieram dessa conta do banco.
        const transacoes = await rest<{ lancamento_id: number | null; conciliado: boolean }[]>(
          `banco_transacoes?banco_conta_id=eq.${encodeURIComponent(bancoContaId)}` +
            '&lancamento_id=not.is.null&select=lancamento_id,conciliado',
        )
        const idsParaMover = transacoes
          .filter((t) => !t.conciliado && t.lancamento_id != null)
          .map((t) => Number(t.lancamento_id))
        for (let i = 0; i < idsParaMover.length; i += 100) {
          const lote = idsParaMover.slice(i, i + 100)
          await rest(`lancamentos?user_id=eq.${donoDados}&id=in.(${lote.join(',')})`, {
            method: 'PATCH',
            body: JSON.stringify({ conta_id: contaLocalId }),
          })
        }
        // Arquiva a conta automática "(Pluggy)" que ficou para trás.
        if (contaAnterior != null && contaAnterior !== contaLocalId) {
          const anteriores = await rest<{ id: number; nome: string }[]>(
            `contas?user_id=eq.${donoDados}&id=eq.${contaAnterior}&select=id,nome`,
          )
          if (anteriores.length > 0 && anteriores[0].nome.includes('(Pluggy)')) {
            await rest(`contas?user_id=eq.${donoDados}&id=eq.${contaAnterior}`, {
              method: 'PATCH',
              body: JSON.stringify({ arquivada: true }),
            })
          }
        }
        return responder(200, { ok: true, movidos: idsParaMover.length })
      }

      return responder(400, { erro: 'ação desconhecida' })
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'erro desconhecido'
      // Mensagens de validação/Pluggy são seguras de mostrar; o resto, genérico.
      const segura =
        /Passport|Pluggy|itemId|Client|conex|banco|conta|Entre/i.test(mensagem) &&
        !/respondeu \d+ em/.test(mensagem)
      return responder(segura ? 400 : 500, {
        erro: segura ? mensagem : 'Não foi possível concluir. Tente de novo em alguns minutos.',
      })
    }
  })
}
