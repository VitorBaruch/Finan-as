/**
 * Edge Function `meus-dados` — exportação completa gerada no servidor e
 * exclusão de conta orquestrada (LGPD). Desenho em
 * docs/privacidade-exportacao-exclusao.md.
 *
 * Ações (POST, JWT do usuário; config.toml: verify_jwt = true e o handler
 * valida de novo em /auth/v1/user — nunca confia só no gateway):
 *   { acao: 'exportar' }
 *   { acao: 'excluir-conta', confirmacao: 'EXCLUIR', entendi: true,
 *     tokenReautenticacao: '<JWT fresco de signInWithPassword>',
 *     seguirSemPluggy?: true }
 *
 * Regras que não negociam:
 * - MFA: havendo authenticator verificado, a sessão precisa estar aal2
 *   (exportar e excluir). Sem fator, aal1 basta.
 * - Excluir exige reautenticação recente: token emitido há <= 5 min, do
 *   mesmo usuário, com método 'password' no amr. A senha nunca chega aqui
 *   nem é logada; quem a confere é o Supabase Auth, no cliente isolado
 *   (src/cloud/meusDados.ts). O token fresco é revogado (logout local)
 *   depois do uso, para não virar uma segunda sessão viva.
 * - Exportação: só dados do próprio usuário + espaço familiar que ele pode
 *   ver (user_id = dono da família), com privado de outra pessoa fora
 *   (contas/lançamentos e o que aponta para conta privada alheia).
 *   banco_* só os próprios (user_id = quem pede). Nunca saem chave_hash,
 *   codigo_hash, prefixo de chave MCP, endpoint/auth de push, segredo do
 *   Vault, token, senha ou ids do Stripe — lista de colunas permitidas por
 *   tabela + sanitização recursiva por nome de chave.
 * - Exclusão: Pluggy primeiro (DELETE /items/{id} de cada conexão do
 *   usuário, credencial lida do Vault via RPC service_role). Se a Pluggy
 *   não confirmar, a conta NÃO é apagada: devolve etapa pendente para
 *   tentar de novo, salvo confirmação explícita adicional
 *   (seguirSemPluggy) de que a pessoa revoga no Passport/banco. Depois:
 *   revoga chaves MCP e só então a RPC excluir_minha_conta (cascata
 *   Postgres + Vault + aceites anonimizados + auth.users, o que derruba
 *   sessões e concessões OAuth do Auth). Retry é idempotente: item já
 *   excluído na Pluggy responde 404 e conta como feito.
 * - Auditoria sem conteúdo em meus_dados_auditoria (migração
 *   20261229_meus_dados_exportacao_exclusao.sql): ação, resultado e
 *   contagens — nunca dado financeiro, e-mail, itemId ou segredo.
 *   Sem a tabela (migração não aplicada) a função falha fechada (503)
 *   antes de exportar ou apagar qualquer coisa.
 */

// ---------------------------------------------------------------------------
// Constantes e tipos puros (testáveis sem Deno nem rede)
// ---------------------------------------------------------------------------

export const FORMATO_EXPORTACAO = 'financas-da-familia/meus-dados'
export const VERSAO_EXPORTACAO = 1
export const PAGINA_EXPORTACAO = 1000
/** Teto de linhas por exportação; acima disso marca truncado, não finge completo. */
export const TETO_LINHAS_EXPORTACAO = 500_000
export const COOLDOWN_EXPORTACAO_MS = 60_000
export const MAX_EXPORTACOES_POR_HORA = 10
export const MAX_EXCLUSOES_POR_HORA = 10
/** Janela da reautenticação por senha para excluir a conta. */
export const REAUTENTICACAO_MAX_SEG = 300

export type Linha = Record<string, unknown>

/** Chaves que nunca saem na exportação, em nenhum nível do JSON. */
const CHAVES_PROIBIDAS = new Set([
  'chave_hash',
  'codigo_hash',
  'prefixo',
  'endpoint',
  'p256dh',
  'auth',
  'client_secret',
  'clientsecret',
  'secret',
  'segredo',
  'senha',
  'password',
  'encrypted_password',
  'token',
  'access_token',
  'refresh_token',
  'api_key',
  'apikey',
  'stripe_customer_id',
  'stripe_subscription_id',
  'vault_secret_id',
  'decrypted_secret',
])

function chaveProibida(chave: string): boolean {
  const normalizada = chave.toLowerCase()
  if (CHAVES_PROIBIDAS.has(normalizada)) return true
  // Qualquer *_hash, *secret*, *token*, *senha*, *password* em jsonb livre
  // (preferências, detalhes) é tratado como credencial e fica fora.
  return (
    normalizada.endsWith('_hash') ||
    normalizada.startsWith('hash_') ||
    normalizada.includes('secret') ||
    normalizada.includes('token') ||
    normalizada.includes('senha') ||
    normalizada.includes('password')
  )
}

/** Remove recursivamente chaves proibidas de qualquer valor JSON. */
export function sanitizarValor(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(sanitizarValor)
  if (valor && typeof valor === 'object') {
    const saida: Linha = {}
    for (const [chave, item] of Object.entries(valor as Linha)) {
      if (chaveProibida(chave)) continue
      saida[chave] = sanitizarValor(item)
    }
    return saida
  }
  return valor
}

/**
 * Linha exportável: só as colunas permitidas da tabela (na ordem dada) e
 * sanitizada. Coluna fora da lista não sai nem se existir no banco.
 */
export function sanitizarLinha(linha: Linha, colunasPermitidas: readonly string[]): Linha {
  const saida: Linha = {}
  for (const coluna of colunasPermitidas) {
    if (coluna in linha && !chaveProibida(coluna)) {
      saida[coluna] = sanitizarValor(linha[coluna])
    }
  }
  return saida
}

// ---------------------------------------------------------------------------
// Tabelas exportáveis (colunas permitidas explícitas)
// ---------------------------------------------------------------------------

export interface EspecTabela {
  tabela: string
  colunas: readonly string[]
  ordem: string
}

/** Espaço familiar (user_id = dono da família; sem família, o próprio). */
export const TABELAS_ESPACO: readonly EspecTabela[] = [
  { tabela: 'categorias', ordem: 'id', colunas: ['id', 'user_id', 'nome', 'tipo', 'grupo', 'cor', 'ordem', 'financeira', 'essencial', 'created_at'] },
  { tabela: 'contas', ordem: 'id', colunas: ['id', 'user_id', 'nome', 'tipo', 'saldo_inicial', 'cor', 'arquivada', 'titular', 'categorias_permitidas_ids', 'classificacao_patrimonial', 'dia_fechamento_fatura', 'dia_vencimento_fatura', 'moeda', 'privado_de', 'created_at'] },
  { tabela: 'recorrentes', ordem: 'id', colunas: ['id', 'user_id', 'descricao', 'valor', 'tipo', 'categoria_id', 'conta_id', 'titular', 'dia_do_mes', 'data_inicio', 'total_parcelas', 'ativo', 'created_at'] },
  { tabela: 'lancamentos', ordem: 'id', colunas: ['id', 'user_id', 'data', 'descricao', 'valor', 'tipo', 'categoria_id', 'conta_id', 'conta_destino_id', 'status', 'observacao', 'titular', 'recorrente_id', 'numero_parcela', 'tags', 'divisao_personalizada', 'privado_de', 'created_at'] },
  { tabela: 'orcamentos', ordem: 'id', colunas: ['id', 'user_id', 'categoria_id', 'valor_limite', 'created_at'] },
  { tabela: 'metas', ordem: 'id', colunas: ['id', 'user_id', 'nome', 'conta_id', 'valor_alvo', 'data_alvo', 'cor', 'tipo', 'prioridade', 'created_at'] },
  { tabela: 'regras_categorizacao', ordem: 'id', colunas: ['id', 'user_id', 'palavra_chave', 'categoria_id', 'ativa', 'created_at'] },
  { tabela: 'itens_patrimoniais', ordem: 'id', colunas: ['id', 'user_id', 'nome', 'tipo', 'categoria', 'classificacao', 'valor', 'observacao', 'taxa_juros_mensal', 'valor_original', 'created_at'] },
  { tabela: 'titulares', ordem: 'id', colunas: ['id', 'user_id', 'nome', 'principal'] },
  { tabela: 'titular_migracoes', ordem: 'aplicada_em', colunas: ['user_id', 'de_nome', 'para_nome', 'aplicada_em'] },
  { tabela: 'conta_mesclas', ordem: 'mesclada_em', colunas: ['user_id', 'de_id', 'para_id', 'mesclada_em'] },
  { tabela: 'casal_prosperar', ordem: 'id', colunas: ['user_id', 'id', 'dados'] },
  { tabela: 'plano_dividas', ordem: 'id', colunas: ['user_id', 'id', 'dados'] },
  { tabela: 'avancado_estado', ordem: 'atualizado_em', colunas: ['user_id', 'dados', 'atualizado_em'] },
  { tabela: 'conta_limpezas', ordem: 'limpeza_em', colunas: ['user_id', 'limpeza_em', 'motivo'] },
  { tabela: 'empresas_trabalho', ordem: 'id', colunas: ['user_id', 'id', 'nome', 'cargo', 'inicio', 'fim', 'atual', 'ajustes'] },
]

/** Dados pessoais de quem pede (user_id = quem pede, sempre). */
export const TABELAS_PESSOAIS: readonly EspecTabela[] = [
  { tabela: 'preferencias_usuario', ordem: 'id', colunas: ['user_id', 'id', 'chave', 'valor'] },
  { tabela: 'ponto_registros', ordem: 'id', colunas: ['user_id', 'id', 'data', 'tipo', 'entrada', 'saida_almoco', 'volta_almoco', 'saida', 'observacao', 'empresa_id', 'created_at'] },
  { tabela: 'freelances', ordem: 'id', colunas: ['user_id', 'id', 'data', 'cliente', 'descricao', 'horas', 'inicio', 'fim', 'valor', 'recebido', 'transporte', 'alimentacao', 'pago', 'created_at'] },
  { tabela: 'ajustes_trabalho', ordem: 'id', colunas: ['user_id', 'id', 'salario_base', 'salario_novo', 'data_salario_novo', 'data_inicio', 'divisor', 'hora_entrada', 'hora_saida', 'almoco_min', 'extra_dia_util_pct', 'extra_fim_semana_pct', 'dia_adiantamento', 'pct_adiantamento', 'dia_salario', 'corte_adiantamento', 'corte_salario', 'vt_pct', 'dependentes_irrf', 'feriados', 'folgas', 'primeiro_pagamento_excepcional', 'meta_mes', 'created_at'] },
  { tabela: 'ponto_pagamentos', ordem: 'id', colunas: ['user_id', 'id', 'data_pagamento', 'competencia', 'tipo', 'valor_previsto', 'valor_real', 'empresa_id', 'created_at'] },
  { tabela: 'aceites', ordem: 'id', colunas: ['id', 'user_id', 'tipo', 'versao_termos', 'versao_privacidade', 'origem', 'aceito_em'] },
  // Assinatura própria sem ids do Stripe (identificador de pagamento fora).
  { tabela: 'assinaturas', ordem: 'created_at', colunas: ['user_id', 'status', 'periodo_atual_fim', 'plano', 'created_at', 'updated_at'] },
  // Push: só metadados do aparelho; endpoint e chaves nunca saem.
  { tabela: 'push_subscriptions', ordem: 'criada_em', colunas: ['id', 'user_id', 'aparelho', 'criada_em', 'atualizada_em'] },
  // MCP: metadados da chave, sem hash e sem prefixo.
  { tabela: 'mcp_chaves', ordem: 'criada_em', colunas: ['id', 'user_id', 'nome', 'escopos', 'criada_em', 'ultimo_uso_em', 'revogada_em', 'expira_em'] },
  { tabela: 'mcp_auditoria', ordem: 'id', colunas: ['id', 'user_id', 'chave_id', 'ferramenta', 'sucesso', 'detalhe', 'criado_em'] },
  // Concessões OAuth e pedidos de escrita da IA (migração MCP 29/12):
  // metadados próprios, sem hash dos argumentos.
  { tabela: 'mcp_concessoes_oauth', ordem: 'criada_em', colunas: ['id', 'user_id', 'client_id', 'nome_declarado', 'host_declarado', 'escopos', 'revogada_em', 'ultimo_uso_em', 'criada_em', 'atualizada_em'] },
  { tabela: 'mcp_pedidos_escrita', ordem: 'criado_em', colunas: ['id', 'user_id', 'dono_user_id', 'chave_id', 'origem', 'client_id', 'ferramenta', 'argumentos', 'previa', 'status', 'criado_em', 'expira_em', 'decidido_em', 'executado_em', 'erro_codigo'] },
  { tabela: 'meus_dados_auditoria', ordem: 'criado_em', colunas: ['id', 'user_id', 'acao', 'resultado', 'detalhe', 'criado_em'] },
]

/** Banco conectado: somente as conexões de quem pede (user_id próprio). */
export const TABELAS_BANCO: readonly EspecTabela[] = [
  { tabela: 'banco_credenciais', ordem: 'criada_em', colunas: ['user_id', 'dono_dados_user_id', 'titular_nome', 'ativa', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_conexoes', ordem: 'criada_em', colunas: ['id', 'user_id', 'dono_dados_user_id', 'pluggy_item_id', 'instituicao_nome', 'titular_nome', 'status', 'status_pluggy', 'ultima_sincronizacao', 'ultimo_erro', 'consentimento_status', 'consentimento_expira_em', 'consentimento_atualizado_em', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_contas', ordem: 'criada_em', colunas: ['id', 'conexao_id', 'user_id', 'dono_dados_user_id', 'pluggy_account_id', 'nome', 'tipo_pluggy', 'subtipo_pluggy', 'numero_mascarado', 'saldo', 'moeda', 'conta_local_id', 'limite_credito', 'limite_disponivel', 'pagamento_minimo', 'fechamento_em', 'vencimento_em', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_transacoes', ordem: 'data', colunas: ['id', 'conexao_id', 'banco_conta_id', 'user_id', 'dono_dados_user_id', 'pluggy_transaction_id', 'data', 'descricao', 'valor', 'tipo_pluggy', 'status_pluggy', 'categoria_pluggy', 'lancamento_id', 'conciliado', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_investimentos', ordem: 'criada_em', colunas: ['id', 'conexao_id', 'user_id', 'dono_dados_user_id', 'pluggy_investment_id', 'nome', 'tipo_pluggy', 'subtipo_pluggy', 'codigo', 'emissor', 'saldo_liquido', 'valor_bruto', 'lucro', 'quantidade', 'preco_unitario', 'impostos', 'moeda', 'status_pluggy', 'data_contratacao', 'data_vencimento', 'presente', 'detalhes', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_investimento_movimentos', ordem: 'data', colunas: ['id', 'investimento_id', 'conexao_id', 'user_id', 'dono_dados_user_id', 'pluggy_transaction_id', 'data', 'descricao', 'tipo_pluggy', 'valor', 'quantidade', 'preco_unitario', 'moeda', 'detalhes', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_faturas', ordem: 'criada_em', colunas: ['id', 'conexao_id', 'banco_conta_id', 'user_id', 'dono_dados_user_id', 'pluggy_bill_id', 'vencimento', 'fechamento', 'total', 'minimo', 'encargos', 'pagamentos', 'paga', 'status', 'status_pluggy', 'moeda', 'detalhes', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_emprestimos', ordem: 'criada_em', colunas: ['id', 'conexao_id', 'user_id', 'dono_dados_user_id', 'pluggy_loan_id', 'nome', 'tipo_pluggy', 'subtipo_pluggy', 'saldo_devedor', 'valor_contratado', 'cet_anual', 'taxa_juros', 'parcelas_total', 'parcelas_pagas', 'parcelas_restantes', 'valor_parcela', 'proximo_vencimento', 'data_contratacao', 'data_vencimento_final', 'status_pluggy', 'moeda', 'presente', 'detalhes', 'criada_em', 'atualizada_em'] },
  { tabela: 'banco_sincronizacoes', ordem: 'iniciada_em', colunas: ['id', 'user_id', 'origem', 'status', 'novas', 'conciliadas', 'atualizadas', 'ignoradas', 'investimentos', 'faturas', 'emprestimos', 'erro', 'avisos', 'iniciada_em', 'finalizada_em'] },
]

/** Academia do espaço (dono_user_id = dono da família; família pode ver). */
export const TABELAS_ACADEMIA: readonly EspecTabela[] = [
  { tabela: 'academia_progresso', ordem: 'criado_em', colunas: ['id', 'user_id', 'dono_user_id', 'familia_id', 'modo', 'aula_slug', 'status', 'xp', 'quiz_pontos', 'missao_status', 'membro_nome', 'concluida_em', 'criado_em', 'atualizado_em'] },
  { tabela: 'academia_diagnosticos', ordem: 'criado_em', colunas: ['id', 'user_id', 'dono_user_id', 'familia_id', 'nota', 'faixa', 'motivos', 'proximo_passo', 'criado_em'] },
]

/**
 * Histórico em que a pessoa é parte (auditoria 29/12/2026): transferências
 * de propriedade da família (de/para ela) e auditoria do consultor (como
 * consultor ou como dono dos dados). `detalhe`/`linhas_migradas` são jsonb
 * de metadados e passam pela sanitização recursiva (hash/token/segredo
 * fora). Linha de terceiros, em que ela não é parte, nunca sai.
 */
export interface EspecHistorico extends EspecTabela {
  filtro: (userId: string) => string
}

export const TABELAS_HISTORICO: readonly EspecHistorico[] = [
  {
    tabela: 'familia_transferencias',
    ordem: 'criado_em',
    colunas: ['id', 'familia_id', 'de_user_id', 'para_user_id', 'linhas_migradas', 'criado_em'],
    filtro: (userId) => `or=(de_user_id.eq.${userId},para_user_id.eq.${userId})`,
  },
  {
    tabela: 'consultor_auditoria',
    ordem: 'criado_em',
    colunas: ['id', 'consultor_user_id', 'dono_user_id', 'entidade', 'entidade_id', 'acao', 'detalhe', 'criado_em'],
    filtro: (userId) => `or=(consultor_user_id.eq.${userId},dono_user_id.eq.${userId})`,
  },
]

/** Vínculos de consultor (sem codigo_hash) e registros do próprio consultor. */
export const COLUNAS_CONSULTOR_VINCULO = [
  'id', 'consultor_user_id', 'dono_user_id', 'familia_id', 'nome_familia',
  'status', 'acesso', 'expira_em', 'consentido_em', 'revogado_em',
  'honorario_mensal', 'proposta_id', 'criado_em',
] as const

export const TABELAS_CONSULTOR_PROPRIO: readonly EspecTabela[] = [
  { tabela: 'consultor_perfis', ordem: 'atualizado_em', colunas: ['user_id', 'nome_empresa', 'nome_consultor', 'logo_url', 'cor_primaria', 'telefone', 'tipo_atuacao', 'registro_cvm', 'escopo', 'remuneracao', 'conflitos', 'atualizado_em'] },
  { tabela: 'consultor_tarefas', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'titulo', 'descricao', 'prazo', 'status', 'origem', 'alerta_chave', 'criado_em', 'concluido_em'] },
  { tabela: 'consultor_plano_acao', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'titulo', 'descricao', 'categoria_nome', 'teto_valor', 'prazo', 'status', 'criado_em'] },
  { tabela: 'consultor_reunioes', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'quando', 'pauta', 'decisoes', 'proxima_data', 'status', 'link_video', 'confirmacao', 'confirmada_em', 'preparacao', 'preparacao_em', 'criado_em'] },
  { tabela: 'consultor_honorarios', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'competencia', 'valor', 'vencimento', 'pago_em', 'criado_em'] },
  { tabela: 'consultor_notas', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'texto', 'visivel_familia', 'criado_em'] },
  { tabela: 'consultor_propostas', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'escopo', 'valor', 'periodicidade', 'dia_vencimento', 'versao', 'status', 'aceito_em', 'aceito_por', 'criado_em', 'atualizado_em'] },
  { tabela: 'consultor_interessados', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'nome', 'contato', 'origem', 'etapa', 'diagnostico_em', 'observacao', 'vinculo_id', 'criado_em', 'atualizado_em'] },
  { tabela: 'consultor_recomendacoes', ordem: 'criado_em', colunas: ['id', 'consultor_user_id', 'vinculo_id', 'texto', 'registro_cvm', 'criado_em'] },
]

// ---------------------------------------------------------------------------
// Privacidade do espaço familiar
// ---------------------------------------------------------------------------

/** privado_de de outra pessoa nunca sai; o próprio privado sai. */
export function filtrarPrivado(linhas: readonly Linha[], userId: string): Linha[] {
  return linhas.filter((l) => !l.privado_de || l.privado_de === userId)
}

/** Ids das contas privadas de outra pessoa (para cortar o que aponta p/ elas). */
export function idsContasPrivadasDeOutros(contas: readonly Linha[], userId: string): Set<string> {
  const ids = new Set<string>()
  for (const conta of contas) {
    if (conta.privado_de && conta.privado_de !== userId) ids.add(String(conta.id))
  }
  return ids
}

/**
 * Lançamentos visíveis: privado alheio fora e, mesmo com privado_de nulo
 * (legado), lançamento em conta privada de outra pessoa fora — mesma regra
 * da policy de 20261227_privacidade_lancamento_conta_privada.sql.
 */
export function filtrarLancamentosVisiveis(
  lancamentos: readonly Linha[],
  userId: string,
  contasPrivadasDeOutros: ReadonlySet<string>,
): Linha[] {
  return filtrarPrivado(lancamentos, userId).filter((l) => {
    if (l.privado_de === userId) return true
    if (contasPrivadasDeOutros.has(String(l.conta_id))) return false
    if (l.conta_destino_id != null && contasPrivadasDeOutros.has(String(l.conta_destino_id))) return false
    return true
  })
}

/** Recorrentes/metas que apontam para conta privada alheia ficam fora. */
export function filtrarPorContaPrivadaAlheia(
  linhas: readonly Linha[],
  contasPrivadasDeOutros: ReadonlySet<string>,
): Linha[] {
  return linhas.filter((l) => !contasPrivadasDeOutros.has(String(l.conta_id)))
}

// ---------------------------------------------------------------------------
// JWT / MFA / reautenticação (claims só depois de validar o token no Auth)
// ---------------------------------------------------------------------------

export interface ClaimsJwt {
  sub?: string
  aal?: string
  iat?: number
  exp?: number
  amr?: Array<{ method?: string; timestamp?: number }>
  session_id?: string
}

/** Decodifica o payload SEM verificar assinatura (quem verifica é o Auth). */
export function decodificarClaims(token: string): ClaimsJwt | null {
  const partes = token.split('.')
  if (partes.length !== 3) return null
  try {
    const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
    const preenchido = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const texto = atob(preenchido)
    const bytes = Uint8Array.from(texto, (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes)) as ClaimsJwt
  } catch {
    return null
  }
}

export interface FatorMfa {
  id?: string
  factor_type?: string
  status?: string
}

export function temAuthenticatorVerificado(fatores: readonly FatorMfa[] | undefined | null): boolean {
  return (fatores ?? []).some((f) => f.status === 'verified')
}

/** Com authenticator verificado, só sessão aal2 exporta/exclui. */
export function avaliarMfa(
  fatores: readonly FatorMfa[] | undefined | null,
  aal: string | undefined,
): { ok: true } | { ok: false; codigo: 'mfa_necessario'; erro: string } {
  if (temAuthenticatorVerificado(fatores) && aal !== 'aal2') {
    return {
      ok: false,
      codigo: 'mfa_necessario',
      erro: 'Sua conta tem verificação em duas etapas: confirme o código do aplicativo autenticador e tente de novo.',
    }
  }
  return { ok: true }
}

/**
 * Reautenticação válida = token do mesmo usuário, emitido há pouco e com
 * senha no amr. Token de refresh antigo ou de outra pessoa não serve.
 */
export function avaliarReautenticacao(
  claims: ClaimsJwt | null,
  userId: string,
  agoraSeg: number,
): { ok: true } | { ok: false; codigo: 'reautenticacao_necessaria'; erro: string } {
  const erro = 'Confirme sua senha atual para excluir a conta.'
  if (!claims || claims.sub !== userId) return { ok: false, codigo: 'reautenticacao_necessaria', erro }
  const metodos = (claims.amr ?? []).map((m) => m.method)
  if (!metodos.includes('password')) return { ok: false, codigo: 'reautenticacao_necessaria', erro }
  const emitidoEm = claims.iat ?? 0
  if (!emitidoEm || agoraSeg - emitidoEm > REAUTENTICACAO_MAX_SEG || emitidoEm - agoraSeg > 60) {
    return { ok: false, codigo: 'reautenticacao_necessaria', erro: 'A confirmação da senha venceu. Digite a senha de novo para excluir.' }
  }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Rate limit / cooldown (sobre a auditoria, sem conteúdo)
// ---------------------------------------------------------------------------

export function avaliarLimite(
  eventosMs: readonly number[],
  agoraMs: number,
  opcoes: { cooldownMs: number; maxPorHora: number },
): { ok: true } | { ok: false; esperarSeg: number } {
  const recentes = eventosMs.filter((t) => agoraMs - t < 3_600_000)
  const ultimo = recentes.length > 0 ? Math.max(...recentes) : null
  if (ultimo !== null && agoraMs - ultimo < opcoes.cooldownMs) {
    return { ok: false, esperarSeg: Math.ceil((opcoes.cooldownMs - (agoraMs - ultimo)) / 1000) }
  }
  if (recentes.length >= opcoes.maxPorHora) {
    const maisAntigo = Math.min(...recentes)
    return { ok: false, esperarSeg: Math.ceil((3_600_000 - (agoraMs - maisAntigo)) / 1000) }
  }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Montagem da exportação
// ---------------------------------------------------------------------------

export interface PartesExportacao {
  exportadoEm: string
  usuario: Linha
  familia: Linha | null
  consultor: Linha
  espaco: Record<string, Linha[]>
  pessoal: Record<string, Linha[]>
  banco: Record<string, Linha[]>
  academia: Record<string, Linha[]>
  truncadoEm: string[]
  avisos: string[]
}

export function montarExportacao(partes: PartesExportacao): Linha {
  const contagens: Record<string, number> = {}
  let total = 0
  for (const grupo of [partes.espaco, partes.pessoal, partes.banco, partes.academia]) {
    for (const [tabela, linhas] of Object.entries(grupo)) {
      contagens[tabela] = linhas.length
      total += linhas.length
    }
  }
  const consultor = partes.consultor as Record<string, unknown>
  for (const [chave, valor] of Object.entries(consultor)) {
    if (Array.isArray(valor)) {
      contagens[`consultor_${chave}`] = valor.length
      total += valor.length
    }
  }
  return sanitizarValor({
    formato: FORMATO_EXPORTACAO,
    versao: VERSAO_EXPORTACAO,
    exportado_em: partes.exportadoEm,
    escopo:
      'Dados da sua conta e do espaço familiar que você pode ver. ' +
      'Dados privados de outra pessoa, segredos, hashes, tokens e a ' +
      'credencial do banco conectado ficam fora por segurança.',
    completo: partes.truncadoEm.length === 0,
    truncado_em: partes.truncadoEm,
    avisos: partes.avisos,
    contagens,
    total_linhas: total,
    usuario: partes.usuario,
    familia: partes.familia,
    consultor: partes.consultor,
    dados_familia: partes.espaco,
    dados_pessoais: partes.pessoal,
    banco_conectado: partes.banco,
    academia: partes.academia,
  }) as Linha
}

// ---------------------------------------------------------------------------
// Orquestração da exclusão (ordem e falha segura, testável com dublês)
// ---------------------------------------------------------------------------

export interface DependenciasExclusao {
  /** ItemIds Pluggy do usuário (conexões + credencial do Vault). */
  listarItensPluggy: () => Promise<string[]>
  /** DELETE /items/{id}; resolve true se excluiu ou já não existia (404). */
  excluirItemPluggy: (itemId: string) => Promise<boolean>
  revogarChavesMcp: () => Promise<number>
  /** RPC excluir_minha_conta (cascata + Vault + aceites anonimizados). */
  apagarConta: () => Promise<void>
  registrarAuditoria: (resultado: string, detalhe: Linha) => Promise<void>
}

export type ResultadoExclusao =
  | { ok: true; itensPluggyExcluidos: number; chavesMcpRevogadas: number; semPluggyConfirmado: boolean }
  | { ok: false; etapa: 'pluggy' | 'cascata'; erro: string; itensPendentes: number }

/**
 * Ordem fixa: Pluggy -> revogar MCP -> cascata. Falha na Pluggy para tudo
 * (conta intacta) salvo confirmação explícita adicional; falha na cascata
 * depois da Pluggy é retry seguro (404 conta como excluído).
 */
export async function orquestrarExclusao(
  deps: DependenciasExclusao,
  opcoes: { seguirSemPluggy: boolean },
): Promise<ResultadoExclusao> {
  let itens: string[] = []
  try {
    itens = [...new Set(await deps.listarItensPluggy())]
  } catch {
    await deps.registrarAuditoria('pluggy_erro', { etapa: 'listar' }).catch(() => undefined)
    if (!opcoes.seguirSemPluggy) {
      return {
        ok: false,
        etapa: 'pluggy',
        itensPendentes: 0,
        erro: 'Não consegui conferir suas conexões do banco conectado agora. Sua conta não foi apagada. Tente de novo em alguns minutos.',
      }
    }
  }

  let excluidos = 0
  let pendentes = 0
  for (const itemId of itens) {
    let feito = false
    try {
      feito = await deps.excluirItemPluggy(itemId)
    } catch {
      feito = false
    }
    if (feito) excluidos++
    else pendentes++
  }

  if (pendentes > 0 && !opcoes.seguirSemPluggy) {
    await deps
      .registrarAuditoria('pluggy_pendente', { itens_excluidos: excluidos, itens_pendentes: pendentes })
      .catch(() => undefined)
    return {
      ok: false,
      etapa: 'pluggy',
      itensPendentes: pendentes,
      erro:
        'A Pluggy não confirmou a revogação de uma conexão do banco. ' +
        'Sua conta não foi apagada. Tente de novo; se continuar, revogue no Passport e no banco e confirme seguir mesmo assim.',
    }
  }

  const semPluggyConfirmado = pendentes > 0 || (itens.length === 0 && opcoes.seguirSemPluggy)
  await deps
    .registrarAuditoria('pluggy_ok', {
      itens_excluidos: excluidos,
      itens_pendentes: pendentes,
      seguir_sem_pluggy: opcoes.seguirSemPluggy,
    })
    .catch(() => undefined)

  let chavesRevogadas = 0
  try {
    chavesRevogadas = await deps.revogarChavesMcp()
  } catch {
    // A cascata apaga as chaves de qualquer forma; revogar antes é defesa
    // em profundidade para a janela entre a Pluggy e a cascata.
    chavesRevogadas = 0
  }

  try {
    await deps.apagarConta()
  } catch {
    await deps
      .registrarAuditoria('cascata_erro', { itens_excluidos: excluidos })
      .catch(() => undefined)
    return {
      ok: false,
      etapa: 'cascata',
      itensPendentes: 0,
      erro: 'As conexões do banco foram revogadas, mas apagar a conta falhou agora. Tente excluir de novo: é seguro repetir.',
    }
  }

  // Auditoria final anonimizada (user_id já não existe; FK vira null).
  await deps
    .registrarAuditoria('excluida', {
      itens_pluggy_excluidos: excluidos,
      itens_pluggy_pendentes: pendentes,
      chaves_mcp_revogadas: chavesRevogadas,
      seguir_sem_pluggy: opcoes.seguirSemPluggy,
    })
    .catch(() => undefined)

  return {
    ok: true,
    itensPluggyExcluidos: excluidos,
    chavesMcpRevogadas: chavesRevogadas,
    semPluggyConfirmado,
  }
}

// ---------------------------------------------------------------------------
// Handler (só roda no Deno do Supabase; nos testes este bloco não executa)
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

const PLUGGY_API = 'https://api.pluggy.ai'
const deno = (globalThis as { Deno?: AmbienteDeno }).Deno

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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
    const chaveAnon = deno.env.get('SUPABASE_ANON_KEY') ?? ''
    if (!urlSupabase || !chaveServico) {
      return responder(500, { erro: 'configuração incompleta no servidor' })
    }
    const cabecalhosServico = {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
    }

    /** REST com service_role (fura RLS: todo filtro é responsabilidade daqui). */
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

    const rpcServico = <T,>(nome: string, parametros: Record<string, unknown>) =>
      rest<T>(`rpc/${nome}`, { method: 'POST', body: JSON.stringify(parametros) })

    let corpo: Record<string, unknown> = {}
    try {
      corpo = (await req.json()) as Record<string, unknown>
    } catch {
      corpo = {}
    }
    const acao = typeof corpo.acao === 'string' ? corpo.acao : ''
    if (acao !== 'exportar' && acao !== 'excluir-conta') {
      return responder(400, { erro: 'ação desconhecida' })
    }

    // --- Quem está chamando: JWT validado no Auth, nunca só decodificado ---
    const autorizacao = req.headers.get('authorization') ?? ''
    const token = autorizacao.toLowerCase().startsWith('bearer ') ? autorizacao.slice(7) : ''
    if (!token) return responder(401, { erro: 'Entre na sua conta primeiro.', codigo: 'sem_sessao' })

    interface UsuarioAuth {
      id: string
      email?: string
      created_at?: string
      last_sign_in_at?: string
      email_confirmed_at?: string
      user_metadata?: Linha
      identities?: Array<{ provider?: string }>
      factors?: FatorMfa[]
    }
    async function usuarioDoToken(jwt: string): Promise<UsuarioAuth | null> {
      try {
        const resp = await fetch(`${urlSupabase}/auth/v1/user`, {
          headers: { apikey: chaveServico, Authorization: `Bearer ${jwt}` },
        })
        if (!resp.ok) return null
        return (await resp.json()) as UsuarioAuth
      } catch {
        return null
      }
    }

    const usuario = await usuarioDoToken(token)
    if (!usuario?.id) return responder(401, { erro: 'Sua sessão venceu. Entre de novo.', codigo: 'sem_sessao' })
    const userId = usuario.id
    const claims = decodificarClaims(token)

    // Fatores pelo admin API (confiável mesmo se /user não trouxer factors).
    let fatores: FatorMfa[] = usuario.factors ?? []
    try {
      const respAdmin = await fetch(`${urlSupabase}/auth/v1/admin/users/${userId}`, {
        headers: cabecalhosServico,
      })
      if (respAdmin.ok) {
        const admin = (await respAdmin.json()) as UsuarioAuth
        if (Array.isArray(admin.factors)) fatores = admin.factors
      }
    } catch {
      // Sem admin API, vale o que /user trouxe; aal continua conferido.
    }
    const mfa = avaliarMfa(fatores, claims?.aal)
    if (!mfa.ok) return responder(403, { erro: mfa.erro, codigo: mfa.codigo })

    // --- Auditoria + rate limit (falha fechada sem a tabela) ---
    async function registrarAuditoria(
      acaoAuditoria: string,
      resultado: string,
      detalhe: Linha,
      comUsuario = true,
    ): Promise<void> {
      await rest('meus_dados_auditoria', {
        method: 'POST',
        body: JSON.stringify({
          user_id: comUsuario ? userId : null,
          acao: acaoAuditoria,
          resultado,
          detalhe: sanitizarValor(detalhe),
        }),
      })
    }

    async function checarLimite(
      acaoAuditoria: string,
      opcoes: { cooldownMs: number; maxPorHora: number },
    ): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
      let eventos: { criado_em: string }[]
      try {
        const desde = new Date(Date.now() - 3_600_000).toISOString()
        eventos = await rest<{ criado_em: string }[]>(
          `meus_dados_auditoria?user_id=eq.${userId}&acao=eq.${acaoAuditoria}` +
            `&criado_em=gte.${encodeURIComponent(desde)}&select=criado_em&order=criado_em.desc&limit=50`,
        )
      } catch {
        return {
          ok: false,
          status: 503,
          erro: 'Este serviço está em manutenção agora. Tente de novo em alguns minutos.',
        }
      }
      const limite = avaliarLimite(
        eventos.map((e) => Date.parse(e.criado_em)).filter(Number.isFinite),
        Date.now(),
        opcoes,
      )
      if (!limite.ok) {
        return {
          ok: false,
          status: 429,
          erro: `Calma: espere ${limite.esperarSeg} segundo(s) e tente de novo.`,
        }
      }
      return { ok: true }
    }

    /** Lê uma tabela paginada (1000/página) até o teto; marca truncado. */
    async function buscarTabela(
      espec: EspecTabela,
      filtro: string,
      orcamento: { restantes: number },
      truncadoEm: string[],
      avisos: string[],
    ): Promise<Linha[]> {
      const linhas: Linha[] = []
      let deslocamento = 0
      // select explícito; se alguma coluna não existir neste banco, cai para
      // select=* e a lista de colunas permitidas filtra do mesmo jeito.
      let seletor = espec.colunas.join(',')
      for (;;) {
        if (orcamento.restantes <= 0) {
          truncadoEm.push(espec.tabela)
          break
        }
        const tamanho = Math.min(PAGINA_EXPORTACAO, orcamento.restantes)
        let pagina: Linha[]
        try {
          pagina = await rest<Linha[]>(
            `${espec.tabela}?${filtro}&select=${seletor}` +
              `&order=${espec.ordem}.asc&limit=${tamanho}&offset=${deslocamento}`,
          )
        } catch {
          if (seletor !== '*') {
            seletor = '*'
            continue
          }
          avisos.push(`Não consegui ler ${espec.tabela} agora; ela ficou fora desta cópia.`)
          break
        }
        for (const linha of pagina) linhas.push(sanitizarLinha(linha, espec.colunas))
        orcamento.restantes -= pagina.length
        deslocamento += pagina.length
        if (pagina.length < tamanho) break
        if (orcamento.restantes <= 0) {
          // Pode haver mais: confirma com uma linha além do teto.
          try {
            const extra = await rest<Linha[]>(
              `${espec.tabela}?${filtro}&select=${espec.colunas[0]}&limit=1&offset=${deslocamento}`,
            )
            if (extra.length > 0) truncadoEm.push(espec.tabela)
          } catch {
            truncadoEm.push(espec.tabela)
          }
          break
        }
      }
      return linhas
    }

    try {
      // =====================================================================
      if (acao === 'exportar') {
        const limite = await checarLimite('exportacao', {
          cooldownMs: COOLDOWN_EXPORTACAO_MS,
          maxPorHora: MAX_EXPORTACOES_POR_HORA,
        })
        if (!limite.ok) return responder(limite.status, { erro: limite.erro, codigo: 'limite' })
        // Marca a tentativa antes de ler (cooldown vale também em paralelo
        // e sem auditoria não há exportação: falha fechada).
        try {
          await registrarAuditoria('exportacao', 'iniciada', {})
        } catch {
          return responder(503, {
            erro: 'Este serviço está em manutenção agora. Tente de novo em alguns minutos.',
            codigo: 'manutencao',
          })
        }

        // Família: dono do espaço que esta pessoa pode ver.
        const membros = await rest<{ familia_id: string; nome: string; relacao: string; acesso: string; entrou_em: string }[]>(
          `familia_membros?user_id=eq.${userId}&select=familia_id,nome,relacao,acesso,entrou_em`,
        ).catch(() => [])
        let donoEspaco = userId
        let familia: Linha | null = null
        if (membros.length > 0) {
          const familias = await rest<{ id: string; dono_user_id: string; criada_em: string }[]>(
            `familias?id=eq.${membros[0].familia_id}&select=id,dono_user_id,criada_em`,
          ).catch(() => [])
          if (familias.length > 0) {
            donoEspaco = familias[0].dono_user_id
            const todosMembros = await rest<Linha[]>(
              `familia_membros?familia_id=eq.${familias[0].id}` +
                '&select=user_id,nome,relacao,acesso,entrou_em&order=entrou_em.asc',
            ).catch(() => [])
            familia = {
              familia_id: familias[0].id,
              dono_user_id: familias[0].dono_user_id,
              criada_em: familias[0].criada_em,
              meu_acesso: membros[0].acesso,
              sou_dono: donoEspaco === userId,
              // Sem e-mail dos outros membros: nome/relação/acesso é o que
              // a tela da família já mostra.
              membros: todosMembros,
            }
          }
        }

        const orcamento = { restantes: TETO_LINHAS_EXPORTACAO }
        const truncadoEm: string[] = []
        const avisos: string[] = []

        const espaco: Record<string, Linha[]> = {}
        for (const espec of TABELAS_ESPACO) {
          espaco[espec.tabela] = await buscarTabela(
            espec, `user_id=eq.${donoEspaco}`, orcamento, truncadoEm, avisos,
          )
        }
        // Privado de outra pessoa fora (conta própria privada entra).
        const contasBrutas = espaco.contas ?? []
        const privadasAlheias = idsContasPrivadasDeOutros(contasBrutas, userId)
        espaco.contas = filtrarPrivado(contasBrutas, userId)
        espaco.lancamentos = filtrarLancamentosVisiveis(espaco.lancamentos ?? [], userId, privadasAlheias)
        espaco.recorrentes = filtrarPorContaPrivadaAlheia(espaco.recorrentes ?? [], privadasAlheias)
        espaco.metas = filtrarPorContaPrivadaAlheia(espaco.metas ?? [], privadasAlheias)

        const pessoal: Record<string, Linha[]> = {}
        for (const espec of TABELAS_PESSOAIS) {
          pessoal[espec.tabela] = await buscarTabela(
            espec, `user_id=eq.${userId}`, orcamento, truncadoEm, avisos,
          )
        }

        // Histórico em que a pessoa é parte (transferências da família e
        // auditoria do consultor): filtro or= dos dois lados, allowlist
        // de colunas e sanitização valem igual às demais tabelas.
        for (const espec of TABELAS_HISTORICO) {
          pessoal[espec.tabela] = await buscarTabela(
            espec, espec.filtro(userId), orcamento, truncadoEm, avisos,
          )
        }

        const banco: Record<string, Linha[]> = {}
        for (const espec of TABELAS_BANCO) {
          banco[espec.tabela] = await buscarTabela(
            espec, `user_id=eq.${userId}`, orcamento, truncadoEm, avisos,
          )
        }

        const academia: Record<string, Linha[]> = {}
        for (const espec of TABELAS_ACADEMIA) {
          academia[espec.tabela] = await buscarTabela(
            espec, `dono_user_id=eq.${donoEspaco}`, orcamento, truncadoEm, avisos,
          )
        }

        // Consultor: vínculos dos dois lados (sem codigo_hash) e registros
        // do próprio consultor. Dados de cliente atendido NÃO entram: não
        // são dados de quem pede.
        const vinculosComoDono = await buscarTabela(
          { tabela: 'consultor_vinculos', ordem: 'criado_em', colunas: COLUNAS_CONSULTOR_VINCULO },
          `dono_user_id=eq.${userId}`, orcamento, truncadoEm, avisos,
        )
        const vinculosComoConsultor = await buscarTabela(
          { tabela: 'consultor_vinculos', ordem: 'criado_em', colunas: COLUNAS_CONSULTOR_VINCULO },
          `consultor_user_id=eq.${userId}`, orcamento, truncadoEm, avisos,
        )
        const consultor: Linha = {
          vinculos_como_dono: vinculosComoDono,
          vinculos_como_consultor: vinculosComoConsultor,
        }
        for (const espec of TABELAS_CONSULTOR_PROPRIO) {
          const filtro = espec.tabela === 'consultor_perfis'
            ? `user_id=eq.${userId}`
            : `consultor_user_id=eq.${userId}`
          consultor[espec.tabela.replace('consultor_', '')] = await buscarTabela(
            espec, filtro, orcamento, truncadoEm, avisos,
          )
        }

        const exportacao = montarExportacao({
          exportadoEm: new Date().toISOString(),
          usuario: {
            id: userId,
            email: usuario.email ?? null,
            criado_em: usuario.created_at ?? null,
            ultimo_login_em: usuario.last_sign_in_at ?? null,
            email_confirmado_em: usuario.email_confirmed_at ?? null,
            provedores: (usuario.identities ?? []).map((i) => i.provider).filter(Boolean),
            mfa_configurado: temAuthenticatorVerificado(fatores),
            nome: typeof usuario.user_metadata?.nome === 'string'
              ? usuario.user_metadata.nome
              : typeof usuario.user_metadata?.name === 'string'
                ? usuario.user_metadata.name
                : null,
          },
          familia,
          consultor,
          espaco,
          pessoal,
          banco,
          academia,
          truncadoEm,
          avisos,
        })

        await registrarAuditoria('exportacao', truncadoEm.length > 0 ? 'truncada' : 'concluida', {
          total_linhas: exportacao.total_linhas,
          truncado_em: truncadoEm,
        })
        return responder(200, { ok: true, exportacao })
      }

      // =====================================================================
      // excluir-conta
      if (String(corpo.confirmacao ?? '').trim().toUpperCase() !== 'EXCLUIR' || corpo.entendi !== true) {
        return responder(400, {
          erro: 'Para confirmar, digite EXCLUIR e marque que entendeu.',
          codigo: 'confirmacao',
        })
      }
      const tokenReautenticacao =
        typeof corpo.tokenReautenticacao === 'string' ? corpo.tokenReautenticacao : ''
      if (!tokenReautenticacao || tokenReautenticacao === token) {
        return responder(403, {
          erro: 'Confirme sua senha atual para excluir a conta.',
          codigo: 'reautenticacao_necessaria',
        })
      }
      const usuarioReauth = await usuarioDoToken(tokenReautenticacao)
      if (!usuarioReauth || usuarioReauth.id !== userId) {
        return responder(403, {
          erro: 'Confirme sua senha atual para excluir a conta.',
          codigo: 'reautenticacao_necessaria',
        })
      }
      const reauth = avaliarReautenticacao(
        decodificarClaims(tokenReautenticacao),
        userId,
        Math.floor(Date.now() / 1000),
      )
      // Revoga a sessão fresca da reautenticação (só ela: scope=local),
      // tenha passado ou não — ela não pode virar sessão viva paralela.
      await fetch(`${urlSupabase}/auth/v1/logout?scope=local`, {
        method: 'POST',
        headers: {
          apikey: chaveAnon || chaveServico,
          Authorization: `Bearer ${tokenReautenticacao}`,
        },
      }).catch(() => undefined)
      if (!reauth.ok) return responder(403, { erro: reauth.erro, codigo: reauth.codigo })

      const limite = await checarLimite('exclusao', {
        cooldownMs: 0,
        maxPorHora: MAX_EXCLUSOES_POR_HORA,
      })
      if (!limite.ok) return responder(limite.status, { erro: limite.erro, codigo: 'limite' })
      // Marca a tentativa (rate limit + trilha) antes de qualquer destruição.
      try {
        await registrarAuditoria('exclusao', 'iniciada', {
          seguir_sem_pluggy: corpo.seguirSemPluggy === true,
        })
      } catch {
        return responder(503, {
          erro: 'Este serviço está em manutenção agora. Sua conta não foi apagada.',
          codigo: 'manutencao',
        })
      }

      interface CredencialPluggy {
        clientId: string
        clientSecret: string
        itemIds: string[]
      }
      let credencial: CredencialPluggy | null = null
      let apiKeyPluggy: string | null = null

      async function lerCredencial(): Promise<CredencialPluggy | null> {
        if (credencial) return credencial
        const segredo = await rpcServico<string | null>('banco_ler_credencial', {
          p_user_id: userId,
        })
        if (!segredo) return null
        credencial = JSON.parse(segredo) as CredencialPluggy
        return credencial
      }

      const resultado = await orquestrarExclusao(
        {
          listarItensPluggy: async () => {
            const conexoes = await rest<{ pluggy_item_id: string }[]>(
              `banco_conexoes?user_id=eq.${userId}&select=pluggy_item_id`,
            )
            const itens = new Set(conexoes.map((c) => c.pluggy_item_id).filter(Boolean))
            const cred = await lerCredencial()
            for (const itemId of cred?.itemIds ?? []) if (itemId) itens.add(itemId)
            // Há conexão registrada mas a credencial sumiu do Vault: sem
            // credencial não dá para revogar na Pluggy -> etapa pendente
            // (a menos que a pessoa confirme seguir mesmo assim).
            if (itens.size > 0 && !cred) {
              throw new Error('credencial Pluggy ausente')
            }
            return [...itens]
          },
          excluirItemPluggy: async (itemId) => {
            const cred = await lerCredencial()
            if (!cred) return false
            if (!apiKeyPluggy) {
              const respAuth = await fetch(`${PLUGGY_API}/auth`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ clientId: cred.clientId, clientSecret: cred.clientSecret }),
              })
              if (!respAuth.ok) return false
              const corpoAuth = (await respAuth.json()) as { apiKey?: string }
              if (!corpoAuth.apiKey) return false
              apiKeyPluggy = corpoAuth.apiKey
            }
            const resp = await fetch(`${PLUGGY_API}/items/${encodeURIComponent(itemId)}`, {
              method: 'DELETE',
              headers: { 'X-API-KEY': apiKeyPluggy },
            })
            // 404 = já excluído (retry idempotente).
            return resp.ok || resp.status === 404
          },
          revogarChavesMcp: async () => {
            const agora = new Date().toISOString()
            const revogadas = await rest<Linha[]>(
              `mcp_chaves?user_id=eq.${userId}&revogada_em=is.null`,
              {
                method: 'PATCH',
                headers: { Prefer: 'return=representation' },
                body: JSON.stringify({ revogada_em: agora }),
              },
            )
            let total = Array.isArray(revogadas) ? revogadas.length : 0
            // Concessões OAuth locais e pedidos pendentes (se as tabelas
            // da migração MCP já existirem; a cascata apaga de qualquer
            // forma, isto fecha a janela até ela).
            try {
              const concessoes = await rest<Linha[]>(
                `mcp_concessoes_oauth?user_id=eq.${userId}&revogada_em=is.null`,
                {
                  method: 'PATCH',
                  headers: { Prefer: 'return=representation' },
                  body: JSON.stringify({ revogada_em: agora, atualizada_em: agora }),
                },
              )
              if (Array.isArray(concessoes)) total += concessoes.length
            } catch {
              // tabela ainda não aplicada neste banco
            }
            try {
              await rest(
                `mcp_pedidos_escrita?user_id=eq.${userId}&status=eq.pendente`,
                {
                  method: 'PATCH',
                  body: JSON.stringify({ status: 'recusado', decidido_em: agora }),
                },
              )
            } catch {
              // idem
            }
            return total
          },
          apagarConta: async () => {
            // RPC com o JWT do usuário: auth.uid() dentro dela é quem pede,
            // nunca um id vindo do corpo. Apaga privado/Vault/cascata,
            // preserva aceites anonimizados e remove auth.users (sessões
            // e concessões OAuth do Auth caem junto).
            const resp = await fetch(`${urlSupabase}/rest/v1/rpc/excluir_minha_conta`, {
              method: 'POST',
              headers: {
                apikey: chaveServico,
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ p_confirmacao: 'EXCLUIR' }),
            })
            if (!resp.ok) throw new Error(`excluir_minha_conta respondeu ${resp.status}`)
          },
          registrarAuditoria: async (resultadoAuditoria, detalhe) => {
            // Depois da cascata o usuário não existe: a linha final nasce
            // anonimizada (user_id null), como os aceites.
            await registrarAuditoria(
              'exclusao',
              resultadoAuditoria,
              detalhe,
              resultadoAuditoria !== 'excluida',
            )
          },
        },
        { seguirSemPluggy: corpo.seguirSemPluggy === true },
      )

      if (!resultado.ok) {
        return responder(resultado.etapa === 'pluggy' ? 409 : 500, {
          erro: resultado.erro,
          codigo: resultado.etapa === 'pluggy' ? 'pluggy_pendente' : 'cascata_erro',
          etapa: resultado.etapa,
          itensPendentes: resultado.itensPendentes,
        })
      }
      return responder(200, {
        ok: true,
        itensPluggyExcluidos: resultado.itensPluggyExcluidos,
        chavesMcpRevogadas: resultado.chavesMcpRevogadas,
      })
    } catch {
      // Nunca devolve corpo bruto nem detalhe interno.
      return responder(500, { erro: 'Não foi possível concluir agora. Tente de novo em alguns minutos.' })
    }
  })
}
