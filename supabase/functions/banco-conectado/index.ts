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
 * da mesma conta/tipo/valor, data próxima e contraparte parecida (marca
 * conciliado, sem duplicar) e, quando não concilia, cria o lançamento no
 * espaço do dono dos dados da
 * família (PK (user_id,id)), categorizado pelas regras do usuário
 * (regras_categorizacao) com titular = quem conectou. Cada execução
 * vira linha em banco_sincronizacoes, com erro honesto quando falha.
 *
 * Ampliado em 2026-12-27 (migração 20261227_banco_conectado_ampliado.sql):
 * a mesma sincronização também lê, quando o Passport liberar,
 * GET /v2/investments?itemId= (+ /v2/investments/{id}/transactions),
 * GET /bills?accountId= dos cartões, GET /loans?itemId= e
 * GET /consents?itemId=. Investimento/fatura/empréstimo são POSIÇÃO
 * (patrimônio/dívida) — NUNCA viram lançamento de receita/despesa, senão
 * contaria duas vezes (a aplicação já saiu da conta, a compra já é
 * transação do cartão). Endpoint opcional que recusa (empréstimo e
 * consentimento não são prometidos no gratuito) vira aviso registrado,
 * nunca derruba a sincronização principal. Identidade, categorização da
 * Pluggy e Pix ficam fora: não são do Passport gratuito.
 *
 * Limites honestos: o Passport atualiza o banco uma vez por dia — uma
 * transação pode levar até 1 dia para aparecer aqui. "Sincronizar
 * agora" relê o que a Pluggy já tem; não força o banco. Quem usa o app
 * Android pode adiantar esse dia com a leitura opt-in de notificações
 * do banco: a compra/Pix confirmado vira lançamento provisório realizado
 * (tags `notificacao-banco` + `provisorio-aguardando-pluggy`) e esta
 * sincronização concilia com ele em vez de duplicar — saldo e acerto
 * contam uma vez só, antes e depois da conciliação. Dados de clientes
 * da consultoria estão FORA (exige plano pago da Pluggy).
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
  creditData?: {
    level?: string | null
    limit?: number | null
    creditLimit?: number | null
    availableCreditLimit?: number | null
    availableLimit?: number | null
    availableBalance?: number | null
    minimumPayment?: number | null
    balanceDueDate?: string | null
    balanceCloseDate?: string | null
  } | null
}

/** GET /v2/investments?itemId= — posição de investimento/previdência. */
export interface InvestimentoPluggy {
  id: string
  name?: string
  type?: string // MUTUAL_FUND | EQUITY | ETF | FIXED_INCOME | COE | SECURITY | OTHER
  subtype?: string | null
  code?: string | null
  issuer?: string | null
  balance?: number | null // líquido, o que vale hoje
  amount?: number | null // bruto
  amountProfit?: number | null
  quantity?: number | null
  value?: number | null // preço unitário
  taxes?: number | null
  status?: string | null
  currencyCode?: string | null
  date?: string | null
  dueDate?: string | null
  [chave: string]: unknown
}

/** GET /v2/investments/{id}/transactions — movimento da posição. */
export interface MovimentoInvestimentoPluggy {
  id: string
  date?: string
  description?: string | null
  type?: string | null
  amount?: number | null
  quantity?: number | null
  value?: number | null
  currencyCode?: string | null
  [chave: string]: unknown
}

/** GET /bills?accountId= — fatura do cartão. */
export interface FaturaPluggy {
  id?: string
  dueDate?: string | null
  closeDate?: string | null
  totalAmount?: number | null
  total?: number | null
  minimumPaymentAmount?: number | null
  minimumPayment?: number | null
  financeCharges?: unknown
  payments?: unknown
  state?: string | null
  status?: string | null
  currencyCode?: string | null
  [chave: string]: unknown
}

/** GET /loans?itemId= — empréstimo/financiamento (se o plano liberar). */
export interface EmprestimoPluggy {
  id: string
  name?: string | null
  type?: string | null
  subtype?: string | null
  balance?: number | null
  outstandingBalance?: number | null
  amount?: number | null
  contractedAmount?: number | null
  annualCet?: number | null
  cet?: number | null
  interestRate?: number | null
  totalInstallments?: number | null
  paidInstallments?: number | null
  remainingInstallments?: number | null
  installmentAmount?: number | null
  nextDueDate?: string | null
  date?: string | null
  dueDate?: string | null
  status?: string | null
  currencyCode?: string | null
  [chave: string]: unknown
}

/** GET /consents?itemId= — consentimento do Open Finance (se responder). */
export interface ConsentimentoPluggy {
  id?: string
  status?: string | null
  expiresAt?: string | null
  expirationDate?: string | null
  validUntil?: string | null
  createdAt?: string | null
  [chave: string]: unknown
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

export const ultimaAcaoBanco = new Map<string, number>()
const PLUGGY_API = 'https://api.pluggy.ai'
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

/**
 * Limpa o que foi colado do Passport: caractere invisível, aspas em volta
 * e rótulo junto ("Client ID: <código>") não são a credencial. Espelha
 * limparValorPluggy do cliente (src/domain/juridico.ts).
 */
export function limparValorPluggyServidor(
  campo: 'Client ID' | 'Client Secret' | 'itemId',
  valor: unknown,
): string {
  let v = String(valor ?? '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim()
  if (campo !== 'Client Secret') {
    const uuid = v.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
    if (uuid) v = uuid[0]
  }
  return v
}

/** Aceita itemIds colados um por linha, separados por vírgula/espaço. */
export function analisarItemIds(entrada: unknown): string[] {
  const texto = Array.isArray(entrada) ? entrada.map((v) => String(v)).join('\n') : String(entrada ?? '')
  const uuids = texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)
  if (uuids && uuids.length > 0) return [...new Set(uuids)]
  const brutos: string[] =
    Array.isArray(entrada) || typeof entrada === 'string' ? texto.split(/[\s,;]+/) : []
  const limpos = [
    ...new Set(brutos.map((v) => limparValorPluggyServidor('itemId', v)).filter(Boolean)),
  ]
  return limpos
}

export function validarConexao(entrada: {
  clientId?: unknown
  clientSecret?: unknown
  itemIds?: unknown
}): { clientId: string; clientSecret: string; itemIds: string[] } {
  const clientId =
    typeof entrada.clientId === 'string'
      ? limparValorPluggyServidor('Client ID', entrada.clientId)
      : ''
  const clientSecret =
    typeof entrada.clientSecret === 'string'
      ? limparValorPluggyServidor('Client Secret', entrada.clientSecret)
      : ''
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
    if (next.startsWith('http')) {
      // A chave da Pluggy nunca segue para host estranho.
      if (new URL(next).hostname !== 'api.pluggy.ai') throw new Error('A Pluggy devolveu uma página de outro endereço; sincronização interrompida.')
      url = next
    } else {
      url = `${PLUGGY_API}/v2/transactions${next.startsWith('?') ? next : `?${next}`}`
    }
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
 * Categorização automática no servidor — mesmo motor do cliente
 * (src/domain/categorizacao.ts), para a compra que entra sozinha pelo
 * banco já cair na categoria certa:
 * 1) regra da pessoa (a mais específica vence; regra de CNPJ casa
 *    formatado ou corrido);
 * 2) memória da loja: mesmo CNPJ ou mesmo estabelecimento normalizado
 *    que a pessoa já classificou — categoriza igual sozinho;
 * 3) dicionário brasileiro: segmento ("supermercado", "posto",
 *    "farmácia") e rede conhecida pelo nome;
 * 4) categoria que a Pluggy mandou na transação, quando vier (dica,
 *    não promessa do Passport gratuito);
 * 5) reserva "Outras Despesas/Receitas" — que NÃO ensina nada: lançamento
 *    na reserva não vota na memória, senão o erro se reforça. O que cai
 *    na reserva aparece na fila "precisam de você" do app, agrupado por
 *    loja; uma correção ensina a regra para as próximas.
 */

function digitoVerificadorCnpj(base: string, pesos: number[]): number {
  const soma = base.split('').reduce((total, digito, i) => total + Number(digito) * pesos[i], 0)
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

export function extrairCnpj(descricao: string): string | null {
  const candidatos = descricao.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14}/g) ?? []
  for (const candidato of candidatos) {
    const digitos = candidato.replace(/\D/g, '')
    if (/^(\d)\1{13}$/.test(digitos)) continue
    const primeiro = digitoVerificadorCnpj(digitos.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
    const segundo = digitoVerificadorCnpj(digitos.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
    if (primeiro === Number(digitos[12]) && segundo === Number(digitos[13])) return digitos
  }
  return null
}

const PREFIXOS_BANCO = [
  'compra cartao credito', 'compra cartao debito', 'compra cartao', 'cartao credito',
  'cartao debito', 'compra no credito', 'compra no debito', 'compra credito',
  'compra debito', 'debito automatico', 'pix enviado para', 'pix enviado',
  'pix recebido de', 'pix recebido', 'transferencia enviada para', 'transferencia enviada',
  'transferencia recebida de', 'transferencia recebida', 'pagamento boleto', 'compra',
  'pagamento', 'debito', 'credito', 'pix', 'ted', 'doc', 'pag', 'mp',
]
const TOKENS_SOCIETARIOS = new Set(['ltda', 'eireli', 'epp', 'mei', 'filial', 'matriz', 'loja', 'unidade'])
const UFS = new Set([
  'ac', 'al', 'ap', 'am', 'ba', 'ce', 'df', 'es', 'go', 'ma', 'mt', 'ms', 'mg', 'pa', 'pb',
  'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'sp', 'se', 'to',
])
const TOKENS_GENERICOS_LOJA = new Set([
  'supermercado', 'hipermercado', 'minimercado', 'mercado', 'atacadao', 'atacadista',
  'posto', 'farmacia', 'drogaria', 'padaria', 'restaurante', 'lanchonete', 'loja',
  'auto', 'center', 'centro', 'comercio', 'distribuidora', 'servico', 'empresa',
])

export function normalizarEstabelecimento(descricao: string): string {
  let texto = normalizarTexto(descricao)
    .replace(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  for (const prefixo of PREFIXOS_BANCO) {
    if (texto === prefixo) return ''
    if (texto.startsWith(`${prefixo} `)) {
      texto = texto.slice(prefixo.length + 1)
      break
    }
  }
  const tokens = texto
    .split(' ')
    .filter((token) => token && !/^\d+$/.test(token) && !TOKENS_SOCIETARIOS.has(token))
    .map((token) => (token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token))
  while (tokens.length > 1 && UFS.has(tokens[tokens.length - 1])) tokens.pop()
  return tokens.join(' ')
}

export function mesmoEstabelecimento(a: string, b: string): boolean {
  const chaveA = normalizarEstabelecimento(a)
  const chaveB = normalizarEstabelecimento(b)
  if (!chaveA || !chaveB) return false
  if (chaveA === chaveB) return true
  const tokensA = new Set(chaveA.split(' '))
  const tokensB = new Set(chaveB.split(' '))
  const [menor, maior] = tokensA.size <= tokensB.size ? [tokensA, tokensB] : [tokensB, tokensA]
  if (![...menor].every((token) => maior.has(token))) return false
  return [...menor].some((token) => token.length >= 3 && !TOKENS_GENERICOS_LOJA.has(token))
}

interface EntradaDicionario {
  termos: string[]
  categoriaNomes: string[]
  tipo?: 'despesa' | 'receita'
}

const ALIMENTACAO = ['alimentacao', 'mercado', 'supermercado', 'comida']
const TRANSPORTE = ['transporte', 'combustivel', 'veiculo', 'carro']
const SAUDE = ['saude', 'farmacia', 'medico']
const ASSINATURAS = ['assinatura', 'streaming']
const CONTAS = ['contas', 'utilidade', 'moradia']
const EDUCACAO = ['educacao', 'escola', 'faculdade', 'curso']
const LAZER = ['lazer', 'entretenimento', 'viagem']

/** Espelho do DICIONARIO_BR do cliente: só segmento e rede distintiva. */
const DICIONARIO_BR: EntradaDicionario[] = [
  { termos: ['supermercado', 'hipermercado', 'minimercado', 'mercadinho', 'atacadao', 'atacadista'], categoriaNomes: ALIMENTACAO },
  { termos: ['carrefour', 'assai', 'pao de acucar', 'zaffari', 'muffato', 'angeloni', 'savegnago', 'covabra', 'prezunic', 'guanabara', 'sams club', 'makro', 'roldao', 'fort atacadista', 'bompreco', 'gbarbosa', 'mix mateus', 'super nosso', 'verdemar', 'st marche', 'hirota', 'shibata', 'nagumo', 'tauste', 'tenda atacado', 'semar supermercado'], categoriaNomes: ALIMENTACAO },
  { termos: ['mercado'], categoriaNomes: ALIMENTACAO },
  { termos: ['padaria', 'panificadora', 'confeitaria'], categoriaNomes: ALIMENTACAO },
  { termos: ['restaurante', 'lanchonete', 'pizzaria', 'hamburgueria', 'churrascaria', 'marmita', 'ifood', 'rappi'], categoriaNomes: ALIMENTACAO },
  { termos: ['auto posto', 'posto', 'combustivel', 'gasolina', 'etanol', 'diesel'], categoriaNomes: TRANSPORTE },
  { termos: ['ipiranga', 'shell', 'vibra energia', 'petrobras distribuidora'], categoriaNomes: TRANSPORTE },
  { termos: ['uber', '99app', '99 taxi', '99 pop', 'cabify', 'indriver', 'estacionamento', 'pedagio', 'sem parar', 'conectcar', 'veloe'], categoriaNomes: TRANSPORTE },
  { termos: ['farmacia', 'drogaria'], categoriaNomes: SAUDE },
  { termos: ['drogasil', 'droga raia', 'pague menos', 'ultrafarma', 'panvel', 'nissei', 'farmacia catarinense', 'drogaria sao paulo'], categoriaNomes: SAUDE },
  { termos: ['smart fit', 'bluefit', 'gympass', 'wellhub', 'academia'], categoriaNomes: SAUDE },
  { termos: ['netflix', 'spotify', 'globoplay', 'disney plus', 'hbo max', 'amazon prime', 'prime video', 'youtube premium', 'icloud', 'deezer'], categoriaNomes: ASSINATURAS },
  { termos: ['enel', 'cemig', 'copel', 'cpfl', 'equatorial energia', 'neoenergia', 'sabesp', 'sanepar', 'cedae', 'corsan', 'comgas'], categoriaNomes: CONTAS },
  { termos: ['claro', 'vivo', 'tim', 'oi fibra', 'algar telecom'], categoriaNomes: CONTAS },
  { termos: ['escola', 'colegio', 'faculdade', 'universidade', 'udemy', 'alura'], categoriaNomes: EDUCACAO },
  { termos: ['cinemark', 'kinoplex', 'cinema', 'sympla', 'eventim', 'airbnb', 'booking', 'decolar'], categoriaNomes: LAZER },
  { termos: ['salario', 'folha de pagamento', 'proventos'], categoriaNomes: ['salario'], tipo: 'receita' },
]

const EXCECOES_DICIONARIO = ['mercado livre', 'mercado pago', 'mercado financeiro']

/** Categoria da Pluggy (inglês) como dica, só as sem ambiguidade. */
const CATEGORIA_PLUGGY: Record<string, string[]> = {
  groceries: ALIMENTACAO,
  'food and drink': ALIMENTACAO,
  restaurants: ALIMENTACAO,
  transportation: TRANSPORTE,
  'gas stations': TRANSPORTE,
  healthcare: SAUDE,
  pharmacy: SAUDE,
  subscriptions: ASSINATURAS,
  utilities: CONTAS,
  education: EDUCACAO,
  entertainment: LAZER,
  travel: LAZER,
  salary: ['salario'],
}

export interface HistoricoCategorizacao {
  descricao: string
  categoria_id: number | null
  tipo: string
}

function ehCategoriaReserva(nome: string | undefined): boolean {
  if (!nome) return false
  const norm = normalizarTexto(nome)
  return norm === 'outras despesas' || norm === 'outras receitas' || norm === 'a classificar'
}

export function categorizar(
  descricao: string,
  tipo: 'receita' | 'despesa',
  regras: RegraCategorizacaoLinha[],
  categorias: CategoriaLinha[],
  historico: HistoricoCategorizacao[] = [],
  categoriaPluggy: string | null = null,
): number | null {
  const texto = normalizarTexto(descricao)
  const digitosDescricao = descricao.replace(/\D/g, '')
  const tipoDaCategoria = new Map(categorias.map((c) => [Number(c.id), c.tipo]))
  const nomeDaCategoria = new Map(categorias.map((c) => [Number(c.id), c.nome]))
  const compativel = (categoriaId: number) => tipoDaCategoria.get(categoriaId) === tipo
  const categoriaPorNomes = (nomes: string[]): number | null => {
    for (const nome of nomes) {
      const achada = categorias.find(
        (c) => c.tipo === tipo && normalizarTexto(c.nome).includes(nome),
      )
      if (achada) return Number(achada.id)
    }
    return null
  }

  // 1) Regra da pessoa, a mais específica primeiro.
  const regra = regras
    .filter((r) => {
      if (!r.ativa || !r.palavra_chave.trim() || !compativel(Number(r.categoria_id))) return false
      if (texto.includes(normalizarTexto(r.palavra_chave))) return true
      const digitosRegra = r.palavra_chave.replace(/\D/g, '')
      return (
        digitosRegra.length === 14 &&
        r.palavra_chave.replace(/[\d.\-/ ]/g, '') === '' &&
        digitosDescricao.includes(digitosRegra)
      )
    })
    .sort((a, b) => normalizarTexto(b.palavra_chave).length - normalizarTexto(a.palavra_chave).length)[0]
  if (regra) return Number(regra.categoria_id)

  // 2) Memória da loja (CNPJ, depois estabelecimento). Reserva não vota;
  // loja classificada de jeitos diferentes não decide sozinha.
  const historicoUtil = historico.filter(
    (l) =>
      l.categoria_id != null &&
      l.tipo === tipo &&
      compativel(Number(l.categoria_id)) &&
      !ehCategoriaReserva(nomeDaCategoria.get(Number(l.categoria_id))),
  )
  const memoria = (casam: HistoricoCategorizacao[]): number | null => {
    if (casam.length === 0) return null
    const votos = new Map<number, number>()
    for (const l of casam) votos.set(Number(l.categoria_id), (votos.get(Number(l.categoria_id)) ?? 0) + 1)
    const [melhorId, vezes] = [...votos.entries()].sort((a, b) => b[1] - a[1])[0]
    return vezes / casam.length >= 0.65 ? melhorId : null
  }
  const cnpj = extrairCnpj(descricao)
  if (cnpj) {
    const porCnpj = memoria(historicoUtil.filter((l) => extrairCnpj(l.descricao) === cnpj))
    if (porCnpj != null) return porCnpj
  }
  const porLoja = memoria(historicoUtil.filter((l) => mesmoEstabelecimento(descricao, l.descricao)))
  if (porLoja != null) return porLoja

  // 3) Dicionário brasileiro pelo nome.
  const chave = ` ${normalizarEstabelecimento(descricao)} `
  if (chave.trim() !== '') {
    const excecao = EXCECOES_DICIONARIO.some((termo) => chave.includes(` ${termo} `))
    const candidatas = DICIONARIO_BR.flatMap((entrada) =>
      entrada.termos
        .filter((termo) => chave.includes(` ${termo} `))
        .map((termo) => ({ entrada, termo })),
    )
      .filter(({ entrada, termo }) => {
        if (entrada.tipo && entrada.tipo !== tipo) return false
        if (excecao && (termo === 'mercado' || termo === 'supermercado')) return false
        return true
      })
      .sort((a, b) => b.termo.length - a.termo.length)
    for (const { entrada } of candidatas) {
      const categoriaId = categoriaPorNomes(entrada.categoriaNomes)
      if (categoriaId != null) return categoriaId
    }
  }

  // 4) Categoria que veio da Pluggy, quando vier.
  if (categoriaPluggy) {
    const nomes = CATEGORIA_PLUGGY[normalizarTexto(categoriaPluggy)]
    if (nomes) {
      const categoriaId = categoriaPorNomes(nomes)
      if (categoriaId != null) return categoriaId
    }
  }

  // 5) Reserva: a fila do app pede a decisão uma vez por loja.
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
  tags?: string[] | null
  observacao?: string | null
}

/** Tags do provisório de notificação Android (espelho de src/nativo/notificacoesBanco.ts). */
export const TAG_ORIGEM_NOTIFICACAO_BANCO = 'notificacao-banco'
export const TAG_PROVISORIO_AGUARDANDO_PLUGGY = 'provisorio-aguardando-pluggy'
export const TAG_BANCO_CONECTADO = 'banco-conectado'

/**
 * Provisório de notificação aguardando esta conciliação? Vale a tag nova
 * ou, para provisórios antigos sem tag, a observação "Capturado de
 * notificação". Já conciliado (tag banco-conectado) não é mais provisório.
 */
export function ehProvisorioNotificacaoBanco(
  lancamento: Pick<LancamentoExistente, 'tags' | 'observacao'>,
): boolean {
  const tags = lancamento.tags ?? []
  if (tags.includes(TAG_PROVISORIO_AGUARDANDO_PLUGGY)) return true
  if (tags.includes(TAG_BANCO_CONECTADO)) return false
  return (
    tags.includes(TAG_ORIGEM_NOTIFICACAO_BANCO) ||
    /capturado de notifica/i.test(lancamento.observacao ?? '')
  )
}

function diasEntre(a: string, b: string): number {
  const [anoA, mesA, diaA] = a.split('-').map(Number)
  const [anoB, mesB, diaB] = b.split('-').map(Number)
  return Math.round((Date.UTC(anoB, mesB - 1, diaB) - Date.UTC(anoA, mesA - 1, diaA)) / 86_400_000)
}

/**
 * Conciliação sem duplicar saldo nem acerto: a transação do Pluggy casa
 * com lançamento existente de mesma CONTA, mesmo TIPO (receita/despesa —
 * Pix recebido nunca casa com Pix enviado de mesmo valor), mesmo VALOR,
 * DATA a até 3 dias (notificação é no ato; o banco pode postar no dia
 * útil seguinte) e CONTRAPARTE parecida (loja ou quem enviou/recebeu o
 * Pix, via mesmoEstabelecimento). Cada lançamento concilia uma vez só
 * (jaUsados) — duas compras/Pix iguais no mesmo dia casam um a um.
 *
 * Preferência: provisório de notificação primeiro (ele já contou no saldo
 * como realizado; se o Pluggy casasse com um previsto e criasse outro
 * realizado, duplicaria), depois previsto (vira realizado), depois
 * realizado manual. Dentro da classe, contraparte parecida e data mais
 * próxima vencem.
 *
 * Contraparte diferente não casa — duas compras de mesmo valor em lojas
 * diferentes não se fundem. Exceção: candidato ÚNICO a até 1 dia casa
 * mesmo sem contraparte reconhecível (descrição do banco genérica, tipo
 * "PIX RECEBIDO" sem nome, ou loja abreviada irreconhecível): mesma
 * conta/tipo/valor/data sem concorrente é evidência forte o bastante, e
 * não casar duplicaria o saldo.
 *
 * Fora da conta, só um caso casa: provisório de notificação com
 * contraparte parecida, único, a até 2 dias — a pessoa confirmou a
 * notificação numa conta e o Pluggy vinculou outra (ex.: conta "(Pluggy)"
 * criada agora). Conciliar e mover para a conta do banco corrige a conta
 * sem duplicar; lançamento manual/previsto de outra conta nunca é
 * sequestrado assim.
 */
export function encontrarConciliacao(
  tx: TransacaoNormalizada,
  contaLocalId: number,
  lancamentos: LancamentoExistente[],
  jaUsados: Set<number>,
): LancamentoExistente | null {
  const valorAbs = Math.abs(tx.valor)
  const compativel = (l: LancamentoExistente, janelaDias: number) =>
    !jaUsados.has(Number(l.id)) &&
    l.tipo === tx.tipo &&
    Math.abs(Number(l.valor) - valorAbs) < 0.005 &&
    Math.abs(diasEntre(l.data, tx.data)) <= janelaDias

  const naConta = lancamentos.filter(
    (l) => Number(l.conta_id) === contaLocalId && compativel(l, 3),
  )
  if (naConta.length > 0) {
    const classe = (l: LancamentoExistente) =>
      ehProvisorioNotificacaoBanco(l) ? 0 : l.status === 'previsto' ? 1 : 2
    const pontuar = (l: LancamentoExistente) =>
      classe(l) * 100 -
      (mesmoEstabelecimento(tx.descricao, l.descricao) ? 50 : 0) +
      Math.abs(diasEntre(l.data, tx.data)) * 5
    const ordenados = [...naConta].sort((a, b) => pontuar(a) - pontuar(b))
    const melhor = ordenados[0]
    if (mesmoEstabelecimento(tx.descricao, melhor.descricao)) return melhor
    // Sem contraparte reconhecível: só o candidato único e colado na data.
    const unicosPerto = naConta.filter((l) => Math.abs(diasEntre(l.data, tx.data)) <= 1)
    if (naConta.length === 1 && unicosPerto.length === 1) return melhor
    // Há concorrente ou está longe: não funde no escuro. Mas um provisório
    // com contraparte parecida mais abaixo na fila ainda pode casar.
    const provisorioComContraparte = ordenados.find(
      (l) =>
        ehProvisorioNotificacaoBanco(l) && mesmoEstabelecimento(tx.descricao, l.descricao),
    )
    if (provisorioComContraparte) return provisorioComContraparte
    const comContraparte = ordenados.find((l) =>
      mesmoEstabelecimento(tx.descricao, l.descricao),
    )
    if (comContraparte) return comContraparte
    return null
  }

  // Provisório confirmado em outra conta (ver doc acima): único e forte.
  const provisoriosOutraConta = lancamentos.filter(
    (l) =>
      Number(l.conta_id) !== contaLocalId &&
      compativel(l, 2) &&
      ehProvisorioNotificacaoBanco(l) &&
      mesmoEstabelecimento(tx.descricao, l.descricao),
  )
  return provisoriosOutraConta.length === 1 ? provisoriosOutraConta[0] : null
}

/**
 * O que gravar no lançamento quando o Pluggy concilia com ele. Provisório
 * de notificação: sai a tag de provisório, entra `banco-conectado`, a
 * origem (`notificacao-banco`) fica, a observação ganha a referência da
 * transação e a conta é corrigida se o provisório estava em outra. Data,
 * valor, descrição, categoria e titular NÃO mudam — o que a pessoa
 * confirmou (e o acerto do mês já viu) continua igual, só deixa de ser
 * provisório; status fica realizado mesmo se o Pluggy ainda diz PENDING
 * (a notificação do banco já confirmou o movimento). Previsto manual que
 * compensou vira realizado. Realizado manual não é tocado.
 * Devolve null quando não há nada para gravar.
 */
export function montarPatchConciliacao(
  tx: TransacaoNormalizada,
  lancamento: LancamentoExistente,
  contaLocalId: number,
  instituicao: string,
): Record<string, unknown> | null {
  if (ehProvisorioNotificacaoBanco(lancamento)) {
    const tags = [
      ...new Set([
        ...(lancamento.tags ?? []).filter((t) => t !== TAG_PROVISORIO_AGUARDANDO_PLUGGY),
        TAG_ORIGEM_NOTIFICACAO_BANCO,
        TAG_BANCO_CONECTADO,
      ]),
    ]
    const referencia = `Conciliado com o Pluggy · ${instituicao} · transação ${tx.pluggyId}`
    const observacaoAtual = lancamento.observacao?.trim()
    return {
      status: 'realizado',
      conta_id: contaLocalId,
      tags,
      observacao: observacaoAtual?.includes(tx.pluggyId)
        ? observacaoAtual
        : [observacaoAtual, referencia].filter(Boolean).join(' · '),
    }
  }
  if (lancamento.status === 'previsto' && tx.status === 'realizado') {
    return { status: 'realizado' }
  }
  return null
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
// Ampliado: investimentos, faturas, empréstimos, consentimento (2026-12-27)
// Tudo aqui é POSIÇÃO (patrimônio/dívida). Nada vira lançamento de
// receita/despesa — dupla contagem proibida (ver cabeçalho).
// ---------------------------------------------------------------------------

function numeroOuNulo(valor: unknown): number | null {
  if (typeof valor !== 'number' && typeof valor !== 'string') return null
  if (valor === '') return null
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : valor
  return Number.isFinite(n) ? n : null
}

function inteiroOuNulo(valor: unknown): number | null {
  const n = numeroOuNulo(valor)
  return n == null ? null : Math.round(n)
}

/** Data ISO (ou YYYY-MM-DD) → YYYY-MM-DD em São Paulo; inválida vira null. */
export function dataOuNula(valor: string | null | undefined): string | null {
  if (!valor) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor
  const data = new Date(valor)
  if (Number.isNaN(data.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(data)
}

export const TIPOS_INVESTIMENTO_PLUGGY = [
  'MUTUAL_FUND',
  'EQUITY',
  'ETF',
  'FIXED_INCOME',
  'COE',
  'SECURITY',
  'OTHER',
] as const

export interface InvestimentoNormalizado {
  pluggyId: string
  nome: string
  tipoPluggy: string
  subtipoPluggy: string
  codigo: string | null
  emissor: string | null
  saldoLiquido: number | null
  valorBruto: number | null
  lucro: number | null
  quantidade: number | null
  precoUnitario: number | null
  impostos: number | null
  moeda: string
  statusPluggy: string
  dataContratacao: string | null
  dataVencimento: string | null
}

export function normalizarInvestimento(inv: InvestimentoPluggy): InvestimentoNormalizado {
  const tipo = (inv.type ?? '').toUpperCase()
  return {
    pluggyId: inv.id,
    nome: (inv.name || 'Investimento').slice(0, 300),
    tipoPluggy: (TIPOS_INVESTIMENTO_PLUGGY as readonly string[]).includes(tipo) ? tipo : 'OTHER',
    subtipoPluggy: (inv.subtype ?? '').slice(0, 100),
    codigo: inv.code?.trim() ? inv.code.trim().slice(0, 100) : null,
    emissor: inv.issuer?.trim() ? inv.issuer.trim().slice(0, 200) : null,
    saldoLiquido: numeroOuNulo(inv.balance),
    valorBruto: numeroOuNulo(inv.amount),
    lucro: numeroOuNulo(inv.amountProfit),
    quantidade: numeroOuNulo(inv.quantity),
    precoUnitario: numeroOuNulo(inv.value),
    impostos: numeroOuNulo(inv.taxes),
    moeda: inv.currencyCode || 'BRL',
    statusPluggy: (inv.status ?? '').slice(0, 100),
    dataContratacao: dataOuNula(inv.date),
    dataVencimento: dataOuNula(inv.dueDate),
  }
}

export interface MovimentoInvestimentoNormalizado {
  pluggyId: string
  data: string
  descricao: string
  tipoPluggy: string
  valor: number | null
  quantidade: number | null
  precoUnitario: number | null
  moeda: string
}

export function normalizarMovimentoInvestimento(
  mov: MovimentoInvestimentoPluggy,
): MovimentoInvestimentoNormalizado | null {
  const data = dataOuNula(mov.date)
  if (!mov.id || !data) return null
  return {
    pluggyId: mov.id,
    data,
    descricao: (mov.description || mov.type || 'Movimento do investimento').slice(0, 500),
    tipoPluggy: (mov.type ?? '').slice(0, 100),
    valor: numeroOuNulo(mov.amount),
    quantidade: numeroOuNulo(mov.quantity),
    precoUnitario: numeroOuNulo(mov.value),
    moeda: mov.currencyCode || 'BRL',
  }
}

/**
 * Soma um campo da Pluggy que pode vir como número, lista de
 * {amount} ou objeto {totalAmount|amount} (financeCharges/payments
 * variam por banco). Sem nada reconhecível, null — nunca inventa zero.
 */
export function somarCampoPluggy(valor: unknown): number | null {
  const direto = numeroOuNulo(valor)
  if (direto != null) return direto
  if (Array.isArray(valor)) {
    let soma = 0
    let achou = false
    for (const item of valor) {
      const parcial =
        numeroOuNulo((item as { amount?: unknown })?.amount) ??
        numeroOuNulo((item as { totalAmount?: unknown })?.totalAmount) ??
        numeroOuNulo(item)
      if (parcial != null) {
        soma += parcial
        achou = true
      }
    }
    return achou ? Math.round(soma * 100) / 100 : null
  }
  if (valor && typeof valor === 'object') {
    return (
      numeroOuNulo((valor as { totalAmount?: unknown }).totalAmount) ??
      numeroOuNulo((valor as { amount?: unknown }).amount)
    )
  }
  return null
}

export interface FaturaNormalizada {
  pluggyId: string
  vencimento: string | null
  fechamento: string | null
  total: number | null
  minimo: number | null
  encargos: number | null
  pagamentos: number | null
  paga: boolean
  status: 'aberta' | 'vencida' | 'paga'
  statusPluggy: string
  moeda: string
}

/**
 * Fatura normalizada. Paga = pagamentos cobrem o total (com folga de
 * centavo) ou o banco diz PAID/CLOSED... só PAID conta como paga;
 * fechada sem pagamento continua devendo. Sem id da Pluggy, a chave de
 * dedup é conta+vencimento (uma fatura por vencimento).
 */
export function normalizarFatura(
  fatura: FaturaPluggy,
  pluggyAccountId: string,
  hoje: string,
): FaturaNormalizada {
  const vencimento = dataOuNula(fatura.dueDate)
  const total = numeroOuNulo(fatura.totalAmount) ?? numeroOuNulo(fatura.total)
  const pagamentos = somarCampoPluggy(fatura.payments)
  const statusPluggy = (fatura.state || fatura.status || '').slice(0, 100)
  const paga =
    /paid|paga/i.test(statusPluggy) ||
    (total != null && total > 0 && pagamentos != null && pagamentos >= total - 0.005) ||
    (total === 0 && pagamentos != null && pagamentos >= 0)
  const status: FaturaNormalizada['status'] = paga
    ? 'paga'
    : vencimento && vencimento < hoje
      ? 'vencida'
      : 'aberta'
  return {
    pluggyId: fatura.id || `${pluggyAccountId}:${vencimento ?? 'sem-vencimento'}`,
    vencimento,
    fechamento: dataOuNula(fatura.closeDate),
    total,
    minimo: numeroOuNulo(fatura.minimumPaymentAmount) ?? numeroOuNulo(fatura.minimumPayment),
    encargos: somarCampoPluggy(fatura.financeCharges),
    pagamentos,
    paga,
    status,
    statusPluggy,
    moeda: fatura.currencyCode || 'BRL',
  }
}

export interface EmprestimoNormalizado {
  pluggyId: string
  nome: string
  tipoPluggy: string
  subtipoPluggy: string
  saldoDevedor: number | null
  valorContratado: number | null
  cetAnual: number | null
  taxaJuros: number | null
  parcelasTotal: number | null
  parcelasPagas: number | null
  parcelasRestantes: number | null
  valorParcela: number | null
  proximoVencimento: string | null
  dataContratacao: string | null
  dataVencimentoFinal: string | null
  statusPluggy: string
  moeda: string
}

export function normalizarEmprestimo(emp: EmprestimoPluggy): EmprestimoNormalizado {
  const parcelasTotal = inteiroOuNulo(emp.totalInstallments)
  const parcelasPagas = inteiroOuNulo(emp.paidInstallments)
  let parcelasRestantes = inteiroOuNulo(emp.remainingInstallments)
  if (parcelasRestantes == null && parcelasTotal != null && parcelasPagas != null) {
    parcelasRestantes = Math.max(0, parcelasTotal - parcelasPagas)
  }
  return {
    pluggyId: emp.id,
    nome: (emp.name || 'Empréstimo').slice(0, 300),
    tipoPluggy: (emp.type ?? '').slice(0, 100),
    subtipoPluggy: (emp.subtype ?? '').slice(0, 100),
    saldoDevedor: numeroOuNulo(emp.outstandingBalance) ?? numeroOuNulo(emp.balance),
    valorContratado: numeroOuNulo(emp.contractedAmount) ?? numeroOuNulo(emp.amount),
    cetAnual: numeroOuNulo(emp.annualCet) ?? numeroOuNulo(emp.cet),
    taxaJuros: numeroOuNulo(emp.interestRate),
    parcelasTotal,
    parcelasPagas,
    parcelasRestantes,
    valorParcela: numeroOuNulo(emp.installmentAmount),
    proximoVencimento: dataOuNula(emp.nextDueDate),
    dataContratacao: dataOuNula(emp.date),
    dataVencimentoFinal: dataOuNula(emp.dueDate),
    statusPluggy: (emp.status ?? '').slice(0, 100),
    moeda: emp.currencyCode || 'BRL',
  }
}

export interface ConsentimentoNormalizado {
  status: string
  expiraEm: string | null // ISO
  /** Dias até expirar (negativo = já expirou); null sem data. */
  diasParaExpirar: number | null
}

/** Consentimento vigente: o autorizado mais recente; senão o mais recente. */
export function normalizarConsentimento(
  consentimentos: ConsentimentoPluggy[],
  agora: Date = new Date(),
): ConsentimentoNormalizado | null {
  if (consentimentos.length === 0) return null
  const expiracao = (c: ConsentimentoPluggy) => c.expiresAt || c.expirationDate || c.validUntil || null
  const ordenados = [...consentimentos].sort((a, b) =>
    String(b.createdAt ?? expiracao(b) ?? '').localeCompare(String(a.createdAt ?? expiracao(a) ?? '')),
  )
  const escolhido =
    ordenados.find((c) => /authori[sz]ed|active|ativo/i.test(c.status ?? '')) ?? ordenados[0]
  const bruto = expiracao(escolhido)
  const expira = bruto ? new Date(bruto) : null
  const expiraEm = expira && !Number.isNaN(expira.getTime()) ? expira.toISOString() : null
  return {
    status: (escolhido.status ?? '').slice(0, 100),
    expiraEm,
    diasParaExpirar: expiraEm
      ? Math.floor((new Date(expiraEm).getTime() - agora.getTime()) / 86_400_000)
      : null,
  }
}

/** creditData do cartão com os nomes que a Pluggy usa (e apelidos). */
export function extrairCreditData(conta: ContaPluggy): {
  limiteCredito: number | null
  limiteDisponivel: number | null
  pagamentoMinimo: number | null
  fechamentoEm: string | null
  vencimentoEm: string | null
} {
  const cd = conta.creditData ?? {}
  return {
    limiteCredito: numeroOuNulo(cd.limit) ?? numeroOuNulo(cd.creditLimit),
    limiteDisponivel:
      numeroOuNulo(cd.availableCreditLimit) ??
      numeroOuNulo(cd.availableLimit) ??
      numeroOuNulo(cd.availableBalance),
    pagamentoMinimo: numeroOuNulo(cd.minimumPayment),
    fechamentoEm: dataOuNula(cd.balanceCloseDate),
    vencimentoEm: dataOuNula(cd.balanceDueDate),
  }
}

/**
 * GET de lista da Pluggy seguindo `next` (cursor) ou page/totalPages,
 * o que vier. Teto de 20 páginas. Erro vira exceção traduzida — quem
 * chama decide se é fatal (contas/transações) ou aviso (opcionais).
 */
export async function buscarListaPluggy<T>(
  buscar: Buscar,
  apiKey: string,
  caminho: string,
): Promise<T[]> {
  const todos: T[] = []
  let url: string | null = `${PLUGGY_API}${caminho}`
  for (let pagina = 0; url && pagina < 20; pagina++) {
    const resposta = await buscar(url, { headers: { 'X-API-KEY': apiKey } })
    if (!resposta.ok) throw new Error(await lerErroPluggy(resposta))
    const corpo = (await resposta.json()) as {
      results?: T[]
      next?: string | null
      page?: number
      totalPages?: number
    }
    if (Array.isArray(corpo)) {
      todos.push(...(corpo as T[]))
      break
    }
    todos.push(...(corpo.results ?? []))
    if (corpo.next) {
      const separador = caminho.includes('?') ? '&' : '?'
      url = corpo.next.startsWith('http')
        ? corpo.next
        : corpo.next.startsWith('/')
          ? `${PLUGGY_API}${corpo.next}`
          : corpo.next.startsWith('?')
            ? `${PLUGGY_API}${caminho.split('?')[0]}${corpo.next}`
            : `${PLUGGY_API}${caminho}${separador}${corpo.next}`
    } else if (
      typeof corpo.page === 'number' &&
      typeof corpo.totalPages === 'number' &&
      corpo.page < corpo.totalPages
    ) {
      const separador = caminho.includes('?') ? '&' : '?'
      url = `${PLUGGY_API}${caminho}${separador}page=${corpo.page + 1}`
    } else {
      url = null
    }
  }
  return todos
}

export const buscarInvestimentos = (buscar: Buscar, apiKey: string, itemId: string) =>
  buscarListaPluggy<InvestimentoPluggy>(
    buscar,
    apiKey,
    `/v2/investments?itemId=${encodeURIComponent(itemId)}`,
  )

export const buscarMovimentosInvestimento = (
  buscar: Buscar,
  apiKey: string,
  investimentoId: string,
) =>
  buscarListaPluggy<MovimentoInvestimentoPluggy>(
    buscar,
    apiKey,
    `/v2/investments/${encodeURIComponent(investimentoId)}/transactions`,
  )

export const buscarFaturas = (buscar: Buscar, apiKey: string, accountId: string) =>
  buscarListaPluggy<FaturaPluggy>(buscar, apiKey, `/bills?accountId=${encodeURIComponent(accountId)}`)

export const buscarEmprestimos = (buscar: Buscar, apiKey: string, itemId: string) =>
  buscarListaPluggy<EmprestimoPluggy>(buscar, apiKey, `/loans?itemId=${encodeURIComponent(itemId)}`)

export const buscarConsentimentos = (buscar: Buscar, apiKey: string, itemId: string) =>
  buscarListaPluggy<ConsentimentoPluggy>(
    buscar,
    apiKey,
    `/consents?itemId=${encodeURIComponent(itemId)}`,
  )

/**
 * Endpoint opcional: se recusar (plano gratuito não promete empréstimo/
 * consentimento), devolve o aviso e a sincronização segue. Nunca lança.
 */
export async function tentarOpcional<T>(
  rotulo: string,
  operacao: () => Promise<T>,
): Promise<{ ok: true; dados: T } | { ok: false; aviso: string }> {
  try {
    return { ok: true, dados: await operacao() }
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'erro desconhecido'
    return { ok: false, aviso: `${rotulo}: ${mensagem}` }
  }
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
  investimentos: number
  faturas: number
  emprestimos: number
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
      const membros = await rest<{ familia_id: string; nome: string; acesso?: string }[]>(
        `familia_membros?user_id=eq.${userId}&select=familia_id,nome,acesso`,
      )
      let donoDados = userId
      let titular = ''
      let acesso = 'dono'
      if (membros.length > 0) {
        titular = membros[0].nome?.trim() ?? ''
        acesso = membros[0].acesso ?? 'pode_lancar'
        const familias = await rest<{ dono_user_id: string }[]>(
          `familias?id=eq.${membros[0].familia_id}&select=dono_user_id`,
        )
        if (familias.length > 0) donoDados = familias[0].dono_user_id
      }
      if (!titular) titular = (email ?? '').split('@')[0] || 'Titular'
      // Titular principal configurado só é padrão do DONO dos dados.
      // Membro da família (ex.: Nicole) conectando o próprio banco fica
      // no próprio nome — nunca cai no principal (ex.: Vitor).
      // Migração de nome (renomear/excluir titular) é aplicada sempre.
      try {
        const [principais, migracoes] = await Promise.all([
          rest<{ nome: string }[]>(
            `titulares?user_id=eq.${donoDados}&principal=eq.true&select=nome&limit=1`,
          ),
          rest<MigracaoTitularLinha[]>(
            `titular_migracoes?user_id=eq.${donoDados}&select=de_nome,para_nome`,
          ),
        ])
        titular =
          userId === donoDados
            ? resolverTitularBanco(null, migracoes, principais[0]?.nome, titular)
            : resolverTitularBanco(titular, migracoes, null, titular)
      } catch {
        // Tabelas de titulares ainda não liberadas: segue com o nome da família.
      }
      return { donoDados, titular, acesso }
    }

    async function registrarSincronizacao(
      userId: string | null,
      origem: 'conexao' | 'manual' | 'agendado',
      status: 'sucesso' | 'parcial' | 'erro',
      contadores: Contadores,
      erro: string | null,
      iniciadaEm: string,
      avisos: string[] = [],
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
            avisos: avisos.length > 0 ? avisos.join(' · ').slice(0, 1000) : null,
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
    ): Promise<{ contadores: Contadores; erros: string[]; avisos: string[] }> {
      const iniciadaEm = new Date().toISOString()
      const contadores: Contadores = {
        novas: 0,
        conciliadas: 0,
        atualizadas: 0,
        ignoradas: 0,
        investimentos: 0,
        faturas: 0,
        emprestimos: 0,
      }
      const erros: string[] = []
      const avisos: string[] = []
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
        // O histórico recente alimenta a memória da loja (mesmo CNPJ/loja já
        // classificada categoriza igual sozinho).
        const [categorias, regras, historicoCategorizacao, contasApp] = await Promise.all([
          rest<CategoriaLinha[]>(`categorias?user_id=eq.${donoDados}&select=id,nome,tipo&order=id.asc`),
          rest<RegraCategorizacaoLinha[]>(
            `regras_categorizacao?user_id=eq.${donoDados}&select=palavra_chave,categoria_id,ativa&order=id.asc`,
          ),
          rest<HistoricoCategorizacao[]>(
            `lancamentos?user_id=eq.${donoDados}&select=descricao,categoria_id,tipo,privado_de&order=data.desc&limit=2000`,
          ).then((linhas: any[]) => linhas.filter((l) => !l.privado_de || l.privado_de === userId)).catch(() => [] as HistoricoCategorizacao[]),
          rest<ContaAppExistente[]>(
            `contas?user_id=eq.${donoDados}&select=id,nome,tipo,arquivada,privado_de&order=id.asc`,
          ).then((linhas: any[]) => linhas.filter((c) => !c.privado_de || c.privado_de === userId)),
        ])
        let proximoLancamentoId = await proximoId('lancamentos', donoDados)
        let proximaContaId = await proximoId('contas', donoDados)
        let proximaCategoriaId = await proximoId('categorias', donoDados)

        // Categoria reserva, criada uma vez se o plano de contas estiver vazio.
        async function categoriaPara(
          descricao: string,
          tipo: 'receita' | 'despesa',
          categoriaPluggy: string | null = null,
        ): Promise<number> {
          const existente = categorizar(descricao, tipo, regras, categorias, historicoCategorizacao, categoriaPluggy)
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
            // 4 dias a mais para trás: provisório de notificação pode ter
            // data até 3 dias antes da transação que o Pluggy postou.
            const janelaConciliacao = new Date(
              new Date(`${dateFrom}T12:00:00.000Z`).getTime() - 4 * 86_400_000,
            )
              .toISOString()
              .slice(0, 10)
            const lancamentosExistentes = await rest<LancamentoExistente[]>(
              `lancamentos?user_id=eq.${donoDados}&data=gte.${janelaConciliacao}` +
                '&select=id,data,descricao,valor,tipo,conta_id,status,tags,observacao,privado_de&order=data.asc',
            ).then((linhas: any[]) => linhas.filter((l) => !l.privado_de || l.privado_de === userId))
            // Lançamentos já ligados a uma transação do banco não conciliam de novo.
            const jaLigados = await rest<{ lancamento_id: number | null }[]>(
              `banco_transacoes?user_id=eq.${userId}&lancamento_id=not.is.null&select=lancamento_id`,
            )
            const lancamentosUsados = new Set(
              jaLigados.map((l) => Number(l.lancamento_id)).filter((n) => Number.isFinite(n)),
            )
            // Contas sincronizadas neste item, para faturas do cartão depois.
            const contasSincronizadas: { pluggyId: string; bancoContaId: string; tipo: string }[] =
              []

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
                    // creditData do cartão (limite/disponível/mínimo/datas).
                    ...(() => {
                      const cd = extrairCreditData(contaPluggy)
                      return {
                        limite_credito: cd.limiteCredito,
                        limite_disponivel: cd.limiteDisponivel,
                        pagamento_minimo: cd.pagamentoMinimo,
                        fechamento_em: cd.fechamentoEm,
                        vencimento_em: cd.vencimentoEm,
                      }
                    })(),
                    atualizada_em: new Date().toISOString(),
                  }),
                },
              )
              const bancoContaId = contasBanco[0].id
              contasSincronizadas.push({
                pluggyId: contaPluggy.id,
                bancoContaId,
                tipo: contaPluggy.type,
              })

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
                    } else if (existente.lancamento_id != null && tx.status === 'realizado') {
                      // Provisório de notificação conciliado ainda PENDING no
                      // Pluggy: quando compensa, só limpa o estado provisório
                      // (data/valor/descrição confirmados ficam como estão).
                      const ligado = lancamentosExistentes.find(
                        (l) => Number(l.id) === Number(existente.lancamento_id),
                      )
                      if (ligado && ehProvisorioNotificacaoBanco(ligado)) {
                        const patch = montarPatchConciliacao(tx, ligado, contaLocalId, instituicao)
                        if (patch) {
                          await rest(
                            `lancamentos?user_id=eq.${donoDados}&id=eq.${existente.lancamento_id}`,
                            { method: 'PATCH', body: JSON.stringify(patch) },
                          )
                          ligado.tags = patch.tags as string[]
                          ligado.observacao = patch.observacao as string
                          ligado.conta_id = contaLocalId
                          ligado.status = 'realizado'
                        }
                      }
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
                  // Provisório de notificação: limpa o estado provisório sem
                  // mexer em data/valor/categoria (saldo e acerto já contaram
                  // uma vez e continuam contando uma vez). Previsto que
                  // compensou vira realizado. Manual realizado: intocado.
                  const patch = montarPatchConciliacao(tx, conciliacao, contaLocalId, instituicao)
                  if (patch) {
                    await rest(`lancamentos?user_id=eq.${donoDados}&id=eq.${lancamentoId}`, {
                      method: 'PATCH',
                      body: JSON.stringify(patch),
                    })
                    if (patch.status) conciliacao.status = String(patch.status)
                    if (patch.tags) conciliacao.tags = patch.tags as string[]
                    if (patch.observacao) conciliacao.observacao = String(patch.observacao)
                    conciliacao.conta_id = contaLocalId
                  }
                  contadores.conciliadas++
                } else {
                  lancamentoId = proximoLancamentoId++
                  const categoriaId = await categoriaPara(tx.descricao, tx.tipo, tx.categoriaPluggy)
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
                  historicoCategorizacao.unshift({
                    descricao: tx.descricao,
                    categoria_id: categoriaId,
                    tipo: tx.tipo,
                  })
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

            // --- Ampliado: posição (investimentos/faturas/empréstimos/
            // consentimento). Cada parte é opcional e isolada: recusou ou
            // quebrou, vira aviso e a sincronização principal segue.
            // Nada aqui cria lançamento (dupla contagem proibida). ---
            const hoje = dataOuNula(new Date().toISOString()) ?? ''
            const baseAmpliado = {
              conexao_id: conexao.id,
              user_id: userId,
              dono_dados_user_id: donoDados,
            }

            const invResultado = await tentarOpcional(
              `${instituicao} investimentos`,
              async () => {
                const investimentos = await buscarInvestimentos(fetch, apiKey, itemId)
                const vistos: string[] = []
                for (const bruto of investimentos) {
                  if (!bruto.id) continue
                  const inv = normalizarInvestimento(bruto)
                  vistos.push(inv.pluggyId)
                  const linhas = await rest<{ id: string }[]>(
                    'banco_investimentos?on_conflict=user_id,pluggy_investment_id',
                    {
                      method: 'POST',
                      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
                      body: JSON.stringify({
                        ...baseAmpliado,
                        pluggy_investment_id: inv.pluggyId,
                        nome: inv.nome,
                        tipo_pluggy: inv.tipoPluggy,
                        subtipo_pluggy: inv.subtipoPluggy,
                        codigo: inv.codigo,
                        emissor: inv.emissor,
                        saldo_liquido: inv.saldoLiquido,
                        valor_bruto: inv.valorBruto,
                        lucro: inv.lucro,
                        quantidade: inv.quantidade,
                        preco_unitario: inv.precoUnitario,
                        impostos: inv.impostos,
                        moeda: inv.moeda,
                        status_pluggy: inv.statusPluggy,
                        data_contratacao: inv.dataContratacao,
                        data_vencimento: inv.dataVencimento,
                        presente: true,
                        detalhes: {},
                        atualizada_em: new Date().toISOString(),
                      }),
                    },
                  )
                  contadores.investimentos++
                  // Movimentos da posição (também opcionais, um a um).
                  const movResultado = await tentarOpcional(
                    `${instituicao} movimentos de ${inv.nome}`,
                    async () => {
                      const movimentos = await buscarMovimentosInvestimento(
                        fetch,
                        apiKey,
                        inv.pluggyId,
                      )
                      for (const brutoMov of movimentos) {
                        const mov = normalizarMovimentoInvestimento(brutoMov)
                        if (!mov) continue
                        await rest(
                          'banco_investimento_movimentos?on_conflict=user_id,pluggy_transaction_id',
                          {
                            method: 'POST',
                            headers: { Prefer: 'resolution=merge-duplicates' },
                            body: JSON.stringify({
                              ...baseAmpliado,
                              investimento_id: linhas[0].id,
                              pluggy_transaction_id: mov.pluggyId,
                              data: mov.data,
                              descricao: mov.descricao,
                              tipo_pluggy: mov.tipoPluggy,
                              valor: mov.valor,
                              quantidade: mov.quantidade,
                              preco_unitario: mov.precoUnitario,
                              moeda: mov.moeda,
                              detalhes: {},
                              atualizada_em: new Date().toISOString(),
                            }),
                          },
                        )
                      }
                    },
                  )
                  if (!movResultado.ok) avisos.push(movResultado.aviso)
                }
                // Posição que sumiu da resposta: presente=false (histórico fica).
                if (vistos.length > 0) {
                  await rest(
                    `banco_investimentos?conexao_id=eq.${conexao.id}` +
                      `&pluggy_investment_id=not.in.(${vistos.map(encodeURIComponent).join(',')})`,
                    {
                      method: 'PATCH',
                      body: JSON.stringify({
                        presente: false,
                        atualizada_em: new Date().toISOString(),
                      }),
                    },
                  )
                } else {
                  await rest(`banco_investimentos?conexao_id=eq.${conexao.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      presente: false,
                      atualizada_em: new Date().toISOString(),
                    }),
                  })
                }
              },
            )
            if (!invResultado.ok) avisos.push(invResultado.aviso)

            for (const contaCartao of contasSincronizadas.filter((c) => c.tipo === 'CREDIT')) {
              const faturaResultado = await tentarOpcional(
                `${instituicao} faturas do cartão`,
                async () => {
                  const faturas = await buscarFaturas(fetch, apiKey, contaCartao.pluggyId)
                  for (const bruto of faturas) {
                    const fatura = normalizarFatura(bruto, contaCartao.pluggyId, hoje)
                    await rest('banco_faturas?on_conflict=user_id,pluggy_bill_id', {
                      method: 'POST',
                      headers: { Prefer: 'resolution=merge-duplicates' },
                      body: JSON.stringify({
                        ...baseAmpliado,
                        banco_conta_id: contaCartao.bancoContaId,
                        pluggy_bill_id: fatura.pluggyId,
                        vencimento: fatura.vencimento,
                        fechamento: fatura.fechamento,
                        total: fatura.total,
                        minimo: fatura.minimo,
                        encargos: fatura.encargos,
                        pagamentos: fatura.pagamentos,
                        paga: fatura.paga,
                        status: fatura.status,
                        status_pluggy: fatura.statusPluggy,
                        moeda: fatura.moeda,
                        detalhes: {},
                        atualizada_em: new Date().toISOString(),
                      }),
                    })
                    contadores.faturas++
                  }
                },
              )
              if (!faturaResultado.ok) avisos.push(faturaResultado.aviso)
            }

            const empResultado = await tentarOpcional(
              `${instituicao} empréstimos`,
              async () => {
                const emprestimos = await buscarEmprestimos(fetch, apiKey, itemId)
                const vistos: string[] = []
                for (const bruto of emprestimos) {
                  if (!bruto.id) continue
                  const emp = normalizarEmprestimo(bruto)
                  vistos.push(emp.pluggyId)
                  await rest('banco_emprestimos?on_conflict=user_id,pluggy_loan_id', {
                    method: 'POST',
                    headers: { Prefer: 'resolution=merge-duplicates' },
                    body: JSON.stringify({
                      ...baseAmpliado,
                      pluggy_loan_id: emp.pluggyId,
                      nome: emp.nome,
                      tipo_pluggy: emp.tipoPluggy,
                      subtipo_pluggy: emp.subtipoPluggy,
                      saldo_devedor: emp.saldoDevedor,
                      valor_contratado: emp.valorContratado,
                      cet_anual: emp.cetAnual,
                      taxa_juros: emp.taxaJuros,
                      parcelas_total: emp.parcelasTotal,
                      parcelas_pagas: emp.parcelasPagas,
                      parcelas_restantes: emp.parcelasRestantes,
                      valor_parcela: emp.valorParcela,
                      proximo_vencimento: emp.proximoVencimento,
                      data_contratacao: emp.dataContratacao,
                      data_vencimento_final: emp.dataVencimentoFinal,
                      status_pluggy: emp.statusPluggy,
                      moeda: emp.moeda,
                      presente: true,
                      detalhes: {},
                      atualizada_em: new Date().toISOString(),
                    }),
                  })
                  contadores.emprestimos++
                }
                const filtroVistos =
                  vistos.length > 0
                    ? `&pluggy_loan_id=not.in.(${vistos.map(encodeURIComponent).join(',')})`
                    : ''
                await rest(`banco_emprestimos?conexao_id=eq.${conexao.id}${filtroVistos}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    presente: false,
                    atualizada_em: new Date().toISOString(),
                  }),
                })
              },
            )
            if (!empResultado.ok) avisos.push(empResultado.aviso)

            const consentResultado = await tentarOpcional(
              `${instituicao} consentimento`,
              async () => {
                const consentimentos = await buscarConsentimentos(fetch, apiKey, itemId)
                const consentimento = normalizarConsentimento(consentimentos)
                if (!consentimento) return
                await rest(`banco_conexoes?id=eq.${conexao.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    consentimento_status: consentimento.status || null,
                    consentimento_expira_em: consentimento.expiraEm,
                    consentimento_atualizado_em: new Date().toISOString(),
                  }),
                })
                if (consentimento.diasParaExpirar != null && consentimento.diasParaExpirar < 0) {
                  avisos.push(
                    `${instituicao}: o consentimento do Open Finance expirou. Renove no Passport (Carteira).`,
                  )
                } else if (
                  consentimento.diasParaExpirar != null &&
                  consentimento.diasParaExpirar <= 30
                ) {
                  avisos.push(
                    `${instituicao}: o consentimento do Open Finance vence em ${consentimento.diasParaExpirar} dia(s). Renove no Passport (Carteira) para não parar de sincronizar.`,
                  )
                }
              },
            )
            if (!consentResultado.ok) avisos.push(consentResultado.aviso)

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
        avisos,
      )
      return { contadores, erros, avisos }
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
      // service_role fura o RLS: quem é "só ver" na família não escreve aqui.
      // Desconectar a própria credencial continua permitido; apagar
      // importados (lançamentos da família) exige acesso de escrita.
      const contextoAcesso = await contextoDoUsuario(usuario.id, usuario.email)
      const exigeEscrita = acao === 'conectar' || acao === 'sincronizar' || acao === 'vincular-conta' ||
        (acao === 'desconectar' && corpo.apagarImportados === true)
      if (exigeEscrita && contextoAcesso.acesso === 'so_ver') {
        return responder(403, { erro: 'Seu acesso na família é só ver; conectar ou sincronizar banco pede acesso de lançamento.' })
      }
      const agoraMs = Date.now()
      const ultimaAcao = ultimaAcaoBanco.get(`${usuario.id}:${acao}`) ?? 0
      const cooldown = acao === 'sincronizar' ? 60_000 : acao === 'conectar' ? 12_000 : 0
      if (cooldown && agoraMs - ultimaAcao < cooldown) {
        return responder(429, { erro: 'Calma: essa ação acabou de rodar. Espere um pouco e tente de novo.' })
      }
      if (cooldown) ultimaAcaoBanco.set(`${usuario.id}:${acao}`, agoraMs)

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
          avisos: resultado.avisos,
        })
      }

      if (acao === 'sincronizar') {
        const resultado = await sincronizarUsuario(usuario.id, 'manual')
        return responder(200, {
          ok: resultado.erros.length === 0,
          ...resultado.contadores,
          erros: resultado.erros,
          avisos: resultado.avisos,
        })
      }

      if (acao === 'desconectar') {
        // Saída limpa opcional: excluir o item na Pluggy (revoga a conexão
        // lá) e/ou apagar o que foi importado. Sem as flags, comportamento
        // antigo: só apaga a credencial aqui e para de sincronizar.
        const excluirItemPluggy = corpo.excluirItemPluggy === true
        const apagarImportados = corpo.apagarImportados === true
        let itensExcluidos = 0
        const avisosSaida: string[] = []
        if (excluirItemPluggy) {
          try {
            const segredo = await rpc<string | null>('banco_ler_credencial', { p_user_id: usuario.id })
            if (segredo) {
              const credencial = JSON.parse(segredo) as { clientId: string; clientSecret: string; itemIds: string[] }
              const apiKey = await autenticarPluggy(fetch, credencial.clientId, credencial.clientSecret)
              for (const itemId of credencial.itemIds ?? []) {
                const resp = await fetch(`${PLUGGY_API}/items/${encodeURIComponent(itemId)}`, {
                  method: 'DELETE', headers: { 'X-API-KEY': apiKey },
                })
                if (resp.ok || resp.status === 404) itensExcluidos++
                else avisosSaida.push('A Pluggy não confirmou a exclusão de uma conexão; revogue no Passport e no banco.')
              }
            }
          } catch { avisosSaida.push('Não consegui excluir na Pluggy agora; revogue no Passport e no banco.') }
        }
        let lancamentosApagados: number[] = []
        if (apagarImportados) {
          const transacoes = await rest<{ lancamento_id: number | null; conciliado: boolean; dono_dados_user_id: string }[]>(
            `banco_transacoes?user_id=eq.${usuario.id}&lancamento_id=not.is.null&select=lancamento_id,conciliado,dono_dados_user_id`,
          )
          // Conciliado era lançamento manual que casou com o extrato: fica.
          const porDono = new Map<string, number[]>()
          for (const t of transacoes) {
            if (t.conciliado || t.lancamento_id == null) continue
            porDono.set(t.dono_dados_user_id, [...(porDono.get(t.dono_dados_user_id) ?? []), Number(t.lancamento_id)])
          }
          for (const [donoDados, ids] of porDono) {
            for (let i = 0; i < ids.length; i += 100) {
              await rest(`lancamentos?user_id=eq.${donoDados}&id=in.(${ids.slice(i, i + 100).join(',')})`, { method: 'DELETE' })
            }
            lancamentosApagados = [...lancamentosApagados, ...ids]
          }
          for (const tabela of ['banco_transacoes','banco_investimento_movimentos','banco_investimentos','banco_faturas','banco_emprestimos','banco_contas','banco_conexoes']) {
            await rest(`${tabela}?user_id=eq.${usuario.id}`, { method: 'DELETE' })
          }
        }
        await rpc('banco_apagar_credencial', { p_user_id: usuario.id })
        await rest(`banco_credenciais?user_id=eq.${usuario.id}`, { method: 'DELETE' })
        if (!apagarImportados) {
          await rest(`banco_conexoes?user_id=eq.${usuario.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'desconectado', atualizada_em: new Date().toISOString() }),
          })
        }
        return responder(200, { ok: true, itensExcluidos, lancamentosApagados, avisos: avisosSaida })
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
          `contas?user_id=eq.${donoDados}&id=eq.${contaLocalId}&select=id,nome,privado_de`,
        )
        if (contasDestino.length === 0 || ((contasDestino[0] as any).privado_de && (contasDestino[0] as any).privado_de !== usuario.id)) {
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
