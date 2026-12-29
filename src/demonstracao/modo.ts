/**
 * Modo demonstração: uma família fictícia completa, isolada da conta real.
 *
 * A trava é deliberadamente simples e anterior a todo o resto do app:
 * uma flag persistente no aparelho escolhe, antes de o Dexie abrir e
 * antes de o cliente Supabase nascer, um banco local separado e desliga
 * a nuvem. Entrar/sair recarrega o app para nenhum estado em memória da
 * conta real atravessar a fronteira.
 *
 * As preferências que vivem em localStorage (tema, visão, limites de
 * cartão, estado avançado, prestador etc.) também são isoladas: ao
 * entrar, guardamos uma cópia das chaves não sensíveis e limpamos o
 * caminho para as preferências fictícias; ao sair, restauramos a cópia
 * exatamente como estava. Sessão, autorização offline, biometria, token
 * de push e hash de senha local nunca entram na cópia nem são tocados.
 */

export const CHAVE_DEMONSTRACAO_ATIVA = 'financas-familia:demonstracao:ativa'
export const CHAVE_DEMONSTRACAO_SNAPSHOT = 'financas-familia:demonstracao:estado-anterior:v1'
export const NOME_BANCO_REAL = 'financas-familiares'
export const NOME_BANCO_DEMONSTRACAO = 'financas-familiares-demonstracao'

export interface ArmazenamentoLocal {
  readonly length: number
  key(indice: number): string | null
  getItem(chave: string): string | null
  setItem(chave: string, valor: string): void
  removeItem(chave: string): void
}

interface SnapshotDemonstracao {
  versao: 1
  /** Rota (hash) para onde voltar ao sair; normalmente Configurações. */
  retornoHash: string
  /** Chaves não sensíveis do estado real, para restaurar ao sair. */
  valores: Record<string, string>
}

const CHAVES_PROTEGIDAS = new Set([
  CHAVE_DEMONSTRACAO_ATIVA,
  CHAVE_DEMONSTRACAO_SNAPSHOT,
  // Autorização de acesso offline e dono dos dados reais.
  'financas:autorizacao-offline:v1',
  'financas:dono-dos-dados',
  // Segurança do aparelho e push: a demonstração não pode enfraquecer
  // nem desligar nada disso.
  'financas-familiares:biometria-abertura',
  'financas-familiares:fcm-token',
  'financas-familiares:consultor-senha-hash',
  // Convite/aceite pendentes são da conta real; a demo não os consome.
  'financas-familiares:convite-pendente',
  'financas-familiares:aceite-pendente',
])

const PREFIXOS_PROTEGIDOS = [
  // Sessão do Supabase (web/PWA). No Android ela fica no Keystore, mas a
  // regra vale igual: nunca copiar, nunca apagar, nunca expor.
  'sb-',
  // Marcas anti-ressurreição e última sincronização da conta real.
  'financas-familia:conta-mesclas:',
  'financas-familia:limpeza-aplicada:',
  'financas-familia:titular-migracoes:',
  'financas:ultima-sync:',
]

export function chaveProtegidaDemonstracao(chave: string): boolean {
  return CHAVES_PROTEGIDAS.has(chave) || PREFIXOS_PROTEGIDOS.some((p) => chave.startsWith(p))
}

function armazenamentoPadrao(): ArmazenamentoLocal | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** A demonstração está ativa neste aparelho? Lido antes de abrir banco/nuvem. */
export function demonstracaoAtiva(storage: ArmazenamentoLocal | null = armazenamentoPadrao()): boolean {
  try {
    return storage?.getItem(CHAVE_DEMONSTRACAO_ATIVA) === '1'
  } catch {
    return false
  }
}

/** Nome do Dexie conforme o modo: real e demonstração nunca dividem banco. */
export function nomeBancoAtual(storage: ArmazenamentoLocal | null = armazenamentoPadrao()): string {
  return demonstracaoAtiva(storage) ? NOME_BANCO_DEMONSTRACAO : NOME_BANCO_REAL
}

function chavesNaoProtegidas(storage: ArmazenamentoLocal): string[] {
  const chaves: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const chave = storage.key(i)
    if (chave && !chaveProtegidaDemonstracao(chave)) chaves.push(chave)
  }
  return chaves
}

function lerSnapshot(storage: ArmazenamentoLocal): SnapshotDemonstracao | null {
  try {
    const bruto = storage.getItem(CHAVE_DEMONSTRACAO_SNAPSHOT)
    if (!bruto) return null
    const parsed = JSON.parse(bruto) as Partial<SnapshotDemonstracao>
    if (parsed.versao !== 1 || !parsed.valores || typeof parsed.valores !== 'object') return null
    const valores: Record<string, string> = {}
    for (const [chave, valor] of Object.entries(parsed.valores)) {
      // Defesa em profundidade: mesmo um snapshot adulterado não pode
      // restaurar por cima de sessão/segurança do aparelho.
      if (!chaveProtegidaDemonstracao(chave) && typeof valor === 'string') valores[chave] = valor
    }
    return {
      versao: 1,
      retornoHash: typeof parsed.retornoHash === 'string' ? parsed.retornoHash : '#/configuracoes',
      valores,
    }
  } catch {
    return null
  }
}

/** Preferências fictícias com que a demonstração nasce (restauráveis). */
export function preferenciasDemonstracao(): Record<string, string> {
  return {
    // Visão da família toda, modo simples ligado e operador fictício:
    // a auditoria da demo nunca carrega o nome de quem usa a conta real.
    'financas-familiares:visao': 'casal',
    'financas-familia:modo-simples': '1',
    'financas-familiares:operador': 'Marina (demonstração)',
    'financas-familiares:modo-local': '1',
    'financas-familiares:modo-consultor-ativo': '0',
    'divisao-percentuais': JSON.stringify({ Marina: 55, Rafael: 45, Theo: 0, Luna: 0 }),
    'entrada-rapida-padroes': JSON.stringify({ contaId: 1, categoriaId: 10 }),
    'financas-familiares:primeiros-passos-recolhido': 'recolhido',
    'financas-familia:academia-modo': 'casa',
  }
}

/**
 * Aplica as preferências fictícias por cima do estado limpo. Usado ao
 * entrar e ao restaurar a demonstração (sem tocar no snapshot real).
 * `extras` traz os estados fictícios maiores (avançado, prestador,
 * limites de cartão, diagnóstico), montados pelo seed.
 */
export function aplicarPreferenciasDemonstracao(
  storage: ArmazenamentoLocal,
  extras: Record<string, string> = {},
): void {
  for (const [chave, valor] of Object.entries({ ...preferenciasDemonstracao(), ...extras })) {
    if (!chaveProtegidaDemonstracao(chave)) storage.setItem(chave, valor)
  }
}

/**
 * Entra na demonstração: guarda o estado anterior, limpa as chaves não
 * protegidas, aplica as preferências fictícias e liga a flag. Quem
 * chama recarrega o app em seguida (banco e nuvem nascem no modo novo).
 *
 * Falha segura: se o snapshot não puder ser gravado, nada é limpo e a
 * flag não liga — melhor não entrar do que entrar sem volta exata.
 */
export function prepararEntradaDemonstracao(
  storage: ArmazenamentoLocal,
  retornoHash = '#/configuracoes',
  extras: Record<string, string> = {},
): void {
  if (demonstracaoAtiva(storage)) return
  const valores: Record<string, string> = {}
  for (const chave of chavesNaoProtegidas(storage)) {
    const valor = storage.getItem(chave)
    if (valor != null) valores[chave] = valor
  }
  const snapshot: SnapshotDemonstracao = { versao: 1, retornoHash, valores }
  // Grava e confere antes de limpar qualquer coisa.
  storage.setItem(CHAVE_DEMONSTRACAO_SNAPSHOT, JSON.stringify(snapshot))
  if (!lerSnapshot(storage)) {
    storage.removeItem(CHAVE_DEMONSTRACAO_SNAPSHOT)
    throw new Error('Não foi possível guardar suas preferências atuais, então a demonstração não foi aberta. Seus dados seguem como estavam.')
  }
  try {
    for (const chave of Object.keys(valores)) storage.removeItem(chave)
    aplicarPreferenciasDemonstracao(storage, extras)
    storage.setItem(CHAVE_DEMONSTRACAO_ATIVA, '1')
  } catch (erro) {
    // Volta atrás: restaura o que havia e não liga a flag.
    try {
      for (const chave of chavesNaoProtegidas(storage)) storage.removeItem(chave)
      for (const [chave, valor] of Object.entries(valores)) storage.setItem(chave, valor)
      storage.removeItem(CHAVE_DEMONSTRACAO_SNAPSHOT)
      storage.removeItem(CHAVE_DEMONSTRACAO_ATIVA)
    } catch {
      // Snapshot continua gravado para uma saída posterior restaurar.
    }
    throw erro
  }
}

/**
 * Sai da demonstração: apaga as preferências fictícias, restaura o
 * estado anterior exatamente como estava e desliga a flag. Devolve a
 * rota de retorno. Quem chama recarrega o app em seguida.
 *
 * Se a restauração falhar no meio, flag e snapshot ficam para tentar de
 * novo — nunca recarrega para um estado parcial fingindo que deu certo.
 */
export function prepararSaidaDemonstracao(storage: ArmazenamentoLocal): string {
  const snapshot = lerSnapshot(storage)
  const retornoHash = snapshot?.retornoHash || '#/configuracoes'
  for (const chave of chavesNaoProtegidas(storage)) storage.removeItem(chave)
  if (snapshot) {
    for (const [chave, valor] of Object.entries(snapshot.valores)) {
      storage.setItem(chave, valor)
    }
  }
  storage.removeItem(CHAVE_DEMONSTRACAO_ATIVA)
  storage.removeItem(CHAVE_DEMONSTRACAO_SNAPSHOT)
  return retornoHash
}

/**
 * Restaurar a demonstração mexe só nas preferências fictícias: limpa as
 * chaves não protegidas e reaplica o padrão fictício. O snapshot do
 * estado real não é lido nem alterado aqui.
 */
export function restaurarPreferenciasDemonstracao(
  storage: ArmazenamentoLocal,
  extras: Record<string, string> = {},
): void {
  if (!demonstracaoAtiva(storage)) {
    throw new Error('A demonstração não está ativa neste aparelho.')
  }
  for (const chave of chavesNaoProtegidas(storage)) storage.removeItem(chave)
  aplicarPreferenciasDemonstracao(storage, extras)
}
