import type { MinhaFamilia } from './familia'
import { storageSessaoSegura, type StorageCompativelSupabase } from '../nativo/sessaoSegura'

/**
 * Autorização de uso offline (app instalado e PWA).
 *
 * Depois de entrar online, concluir o MFA quando houver e sincronizar,
 * guardamos no armazenamento seguro do aparelho (Android Keystore no
 * nativo) só a identidade mínima necessária para abrir a cópia local:
 * quem é a pessoa, de quem são os dados, o acesso na família, o nível
 * de MFA já concluído e até quando essa autorização vale. Nenhuma senha
 * é guardada. O token de acesso pode expirar sem internet: quem libera
 * a tela é esta autorização, por no máximo 30 dias desde a última
 * autenticação/sincronização online bem-sucedida.
 *
 * Ela NÃO é uma sessão nova e não vale no servidor: ação sensível e
 * qualquer chamada de nuvem continuam exigindo rede e sessão real.
 * Logout, troca de usuário, MFA pendente, revogação detectada ao
 * reconectar ou expiração apagam a autorização e a cópia financeira
 * local, para o modo local genérico não expor dado sincronizado.
 */

export const VALIDADE_OFFLINE_MS = 30 * 24 * 60 * 60 * 1000
export const CHAVE_AUTORIZACAO_OFFLINE = 'financas:autorizacao-offline:v1'
export const CHAVE_DONO_DOS_DADOS = 'financas:dono-dos-dados'

/** 'sem-mfa' = conta sem authenticator; 'aal2' = código já confirmado. */
export type NivelMfaOffline = 'sem-mfa' | 'aal2'

export interface AutorizacaoOffline {
  versao: 1
  usuarioId: string
  email: string | null
  /** Dono dos dados locais (a própria pessoa ou o dono da família). */
  donoId: string
  familia: MinhaFamilia | null
  nivelMfa: NivelMfaOffline
  ultimaAutenticacaoOnlineEm: number
  ultimaSincronizacaoEm: number | null
  expiraEm: number
}

export function criarAutorizacaoOffline(opcoes: {
  usuarioId: string
  email?: string | null
  donoId: string
  familia: MinhaFamilia | null
  nivelMfa: NivelMfaOffline
  agora?: number
  ultimaSincronizacaoEm?: number | null
}): AutorizacaoOffline {
  const agora = opcoes.agora ?? Date.now()
  return {
    versao: 1,
    usuarioId: opcoes.usuarioId,
    email: opcoes.email ?? null,
    donoId: opcoes.donoId,
    familia: opcoes.familia,
    nivelMfa: opcoes.nivelMfa,
    ultimaAutenticacaoOnlineEm: agora,
    ultimaSincronizacaoEm: opcoes.ultimaSincronizacaoEm ?? null,
    expiraEm: agora + VALIDADE_OFFLINE_MS,
  }
}

function numeroValido(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

/** Lê e valida o registro; qualquer formato estranho vira null (fail closed). */
export function interpretarAutorizacaoOffline(bruto: string | null): AutorizacaoOffline | null {
  if (!bruto) return null
  try {
    const r = JSON.parse(bruto) as Partial<AutorizacaoOffline>
    if (
      r.versao !== 1 ||
      typeof r.usuarioId !== 'string' || !r.usuarioId ||
      typeof r.donoId !== 'string' || !r.donoId ||
      (r.nivelMfa !== 'sem-mfa' && r.nivelMfa !== 'aal2') ||
      !numeroValido(r.ultimaAutenticacaoOnlineEm) ||
      !numeroValido(r.expiraEm)
    ) return null
    // Validade adulterada para muito além do teto não é aceita.
    if (r.expiraEm > r.ultimaAutenticacaoOnlineEm + VALIDADE_OFFLINE_MS + 60_000) return null
    const familia = r.familia && typeof r.familia === 'object' ? r.familia : null
    if (familia && (familia.donoUserId !== r.donoId || !['dono', 'pode_lancar', 'so_ver'].includes(familia.meuAcesso))) {
      return null
    }
    if (!familia && r.donoId !== r.usuarioId) return null
    return {
      versao: 1,
      usuarioId: r.usuarioId,
      email: typeof r.email === 'string' ? r.email : null,
      donoId: r.donoId,
      familia,
      nivelMfa: r.nivelMfa,
      ultimaAutenticacaoOnlineEm: r.ultimaAutenticacaoOnlineEm,
      ultimaSincronizacaoEm: numeroValido(r.ultimaSincronizacaoEm) ? r.ultimaSincronizacaoEm : null,
      expiraEm: r.expiraEm,
    }
  } catch {
    return null
  }
}

export type SituacaoAutorizacaoOffline = 'valida' | 'ausente' | 'expirada' | 'outro-usuario' | 'mfa-pendente'

export function situacaoAutorizacaoOffline(
  autorizacao: AutorizacaoOffline | null,
  opcoes: { agora?: number; usuarioEsperadoId?: string | null; mfaPendente?: boolean } = {},
): SituacaoAutorizacaoOffline {
  if (opcoes.mfaPendente) return 'mfa-pendente'
  if (!autorizacao) return 'ausente'
  if (opcoes.usuarioEsperadoId && autorizacao.usuarioId !== opcoes.usuarioEsperadoId) return 'outro-usuario'
  if ((opcoes.agora ?? Date.now()) >= autorizacao.expiraEm) return 'expirada'
  return 'valida'
}

/**
 * Decisão pura de abertura, para teste: sessão real sempre manda; sem
 * ela, só a autorização válida abre os dados locais. MFA pendente
 * nunca é contornado pelo offline.
 */
export function decidirAbertura(opcoes: {
  sessaoRealValida: boolean
  autorizacao: AutorizacaoOffline | null
  mfaPendente?: boolean
  agora?: number
}): 'sessao-real' | 'offline' | 'login' {
  if (opcoes.mfaPendente) return 'login'
  if (opcoes.sessaoRealValida) return 'sessao-real'
  return situacaoAutorizacaoOffline(opcoes.autorizacao, { agora: opcoes.agora }) === 'valida'
    ? 'offline'
    : 'login'
}

export function lerAutorizacaoOffline(
  storage: StorageCompativelSupabase = storageSessaoSegura,
): AutorizacaoOffline | null {
  try {
    return interpretarAutorizacaoOffline(storage.getItem(CHAVE_AUTORIZACAO_OFFLINE))
  } catch {
    return null
  }
}

export function gravarAutorizacaoOffline(
  autorizacao: AutorizacaoOffline,
  storage: StorageCompativelSupabase = storageSessaoSegura,
): void {
  try {
    storage.setItem(CHAVE_AUTORIZACAO_OFFLINE, JSON.stringify(autorizacao))
  } catch {
    // Sem armazenamento seguro, o app segue online; offline não libera.
  }
}

export function apagarAutorizacaoOffline(
  storage: StorageCompativelSupabase = storageSessaoSegura,
): void {
  try {
    storage.removeItem(CHAVE_AUTORIZACAO_OFFLINE)
  } catch {
    // Logout continua limpando sessão e dados locais mesmo assim.
  }
}

export function estaOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

/** Erro de rede (fetch) x erro de servidor/autenticação. */
export function ehErroDeRede(erro: unknown): boolean {
  if (!estaOnline()) return true
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? '')
  return /failed to fetch|network|fetch failed|load failed|offline|timeout|timed out|aborted/i.test(mensagem)
}

/**
 * Trava das ações sensíveis: senha/e-mail/MFA, banco conectado,
 * convite/acesso de família ou consultor, exportar/excluir conta e
 * chaves de IA exigem internet e sessão real (não o acesso offline).
 */
let acessoOfflineAtual = false
/** AuthContext avisa aqui para as funções de nuvem também travarem. */
export function registrarAcessoOfflineAtual(ativo: boolean): void {
  acessoOfflineAtual = ativo
}
export function emAcessoOffline(): boolean {
  return acessoOfflineAtual
}

export function exigirOnlineParaAcaoSensivel(
  acao: string,
  opcoes: { online?: boolean; acessoOffline?: boolean } = {},
): void {
  const online = opcoes.online ?? estaOnline()
  if (!online || (opcoes.acessoOffline ?? acessoOfflineAtual)) {
    throw new Error(
      `Para ${acao}, conecte-se à internet e entre na sua conta. Sem internet o app só usa os dados já guardados neste aparelho.`,
    )
  }
}

export function mensagemOffline(acao: string): string {
  return `Sem internet agora: não dá para ${acao}. Os dados já guardados neste aparelho continuam disponíveis.`
}

/** Logout: com pendência não sincronizada, só sai após confirmação. */
export function decidirSaida(pendencias: number, confirmado: boolean): { saiu: boolean; pendencias: number } {
  if (pendencias > 0 && !confirmado) return { saiu: false, pendencias }
  return { saiu: true, pendencias }
}
