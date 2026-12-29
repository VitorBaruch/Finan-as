import { supabase } from './supabaseClient'
import { exigirOnlineParaAcaoSensivel } from './offline'

/**
 * Família: esposa, mãe, filho (ou qualquer pessoa) com login próprio
 * vendo e lançando nos mesmos dados. Desenho completo em docs/familia.md.
 *
 * Resumo: os dados continuam com o user_id de quem criou a família (o
 * "dono"); quem entra pelo código ganha acesso pelas políticas do banco.
 * Aqui ficam a lógica pura (código de convite, acesso, textos) e as
 * chamadas às funções familia_* do Supabase. Sem família, nada muda.
 */

export type AcessoFamilia = 'dono' | 'pode_lancar' | 'so_ver'

export interface MembroFamilia {
  userId: string
  nome: string
  relacao: string
  acesso: AcessoFamilia
  ehVoce: boolean
  entrouEm: string
}

export interface ConviteAtivo {
  nomeConvidado: string
  relacao: string
  acesso: Exclude<AcessoFamilia, 'dono'>
  expiraEm: string
}

export interface MinhaFamilia {
  familiaId: string
  donoUserId: string
  meuAcesso: AcessoFamilia
  souDono: boolean
  membros: MembroFamilia[]
  conviteAtivo: ConviteAtivo | null
}

export const RELACOES_SUGERIDAS = ['esposa', 'marido', 'mãe', 'pai', 'filha', 'filho', 'irmã', 'irmão', 'outro']

export function rotuloAcesso(acesso: AcessoFamilia): string {
  if (acesso === 'dono') return 'criou a família'
  if (acesso === 'pode_lancar') return 'pode lançar'
  return 'só vê'
}

/** Quem pode escrever nos dados da família (o banco barra o resto). */
export function podeEscrever(familia: MinhaFamilia | null): boolean {
  return familia == null || familia.meuAcesso !== 'so_ver'
}

/**
 * De quem são os dados que o sync baixa/envia: do dono da família, ou os
 * seus quando você não tem família (comportamento de sempre).
 */
export function donoDosDados(usuarioId: string, familia: MinhaFamilia | null): string {
  return familia?.donoUserId ?? usuarioId
}

/**
 * Troca de espaço de dados neste aparelho. Se a cópia local era da
 * família de outra pessoa e agora o espaço é outro (saiu/foi removido,
 * entrou em outra família, outro login neste aparelho), a cópia antiga
 * NÃO pode subir como se fosse sua nem continuar visível: limpa antes
 * de baixar. Entrar na família vindo dos próprios dados continua
 * juntando o que já tinha (comportamento combinado). Sem confirmação
 * da família no servidor (falha de rede/servidor antigo), não limpa:
 * pode ser só um tropeço, não uma saída.
 */
export function deveLimparCopiaLocal(opcoes: {
  donoAnterior: string | null
  usuarioId: string
  donoNovo: string
  familiaConfirmada: boolean
}): boolean {
  const { donoAnterior, usuarioId, donoNovo, familiaConfirmada } = opcoes
  if (!familiaConfirmada || !donoAnterior) return false
  return donoAnterior !== donoNovo && donoAnterior !== usuarioId
}

/**
 * Alfabeto sem caracteres confundíveis (sem 0/O, 1/I/L): código de 8
 * caracteres em dois blocos, ex.: "K7QX-4MNP". São 31^8 ≈ 8,5e11
 * combinações, com validade de 7 dias e uso único no banco.
 */
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function gerarCodigoConvite(aleatorio: () => number = aleatorioSeguro): string {
  let codigo = ''
  for (let i = 0; i < 8; i++) {
    codigo += ALFABETO_CODIGO[Math.floor(aleatorio() * ALFABETO_CODIGO.length) % ALFABETO_CODIGO.length]
  }
  return `${codigo.slice(0, 4)}-${codigo.slice(4)}`
}

function aleatorioSeguro(): number {
  const buffer = new Uint32Array(1)
  crypto.getRandomValues(buffer)
  return buffer[0] / 2 ** 32
}

/** Aceita o código como a pessoa digitar: minúsculas, sem hífen, com espaços. */
export function normalizarCodigo(codigo: string): string {
  return codigo.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function codigoValido(codigo: string): boolean {
  const normalizado = normalizarCodigo(codigo)
  return normalizado.length === 8 && [...normalizado].every((c) => ALFABETO_CODIGO.includes(c))
}

/** "atualizado agora há pouco", "há 5 min", "há 2 h" — para o indicador. */
export function tempoRelativo(quando: number | null, agora: number = Date.now()): string {
  if (quando == null) return 'ainda não atualizado nesta sessão'
  const segundos = Math.max(0, Math.floor((agora - quando) / 1000))
  if (segundos < 45) return 'atualizado agora há pouco'
  const minutos = Math.floor(segundos / 60)
  if (minutos < 60) return `atualizado há ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `atualizado há ${horas} h`
  return `atualizado há ${Math.floor(horas / 24)} dia(s)`
}

/**
 * Linha local e linha da nuvem com o mesmo id são "a mesma linha" ou uma
 * colisão (ex.: a convidada já tinha lançamentos próprios com ids que na
 * família são de outra coisa)? Compara os campos que vão para a nuvem;
 * divergiu de verdade => a local ganha id novo antes da mescla, em vez de
 * ser apagada pela da nuvem.
 */
export function linhasDivergem(
  localRemoto: Record<string, unknown>,
  remoto: Record<string, unknown>,
): boolean {
  for (const [campo, valorLocal] of Object.entries(localRemoto)) {
    if (campo === 'id' || campo === 'user_id') continue
    const valorRemoto = remoto[campo]
    if (valorLocal == null && valorRemoto == null) continue
    if (typeof valorLocal === 'number' || typeof valorRemoto === 'number') {
      if (Number(valorLocal) !== Number(valorRemoto)) return true
      continue
    }
    if (JSON.stringify(valorLocal ?? null) !== JSON.stringify(valorRemoto ?? null)) return true
  }
  return false
}

// ---------- Chamadas ao banco (funções familia_*) ----------

interface MembroBruto {
  user_id: string
  nome: string
  relacao: string
  acesso: AcessoFamilia
  eh_voce: boolean
  entrou_em: string
}

interface FamiliaBruta {
  familia_id: string
  dono_user_id: string
  meu_acesso: AcessoFamilia
  sou_dono: boolean
  membros: MembroBruto[]
  convite_ativo: {
    nome_convidado: string
    relacao: string
    acesso: Exclude<AcessoFamilia, 'dono'>
    expira_em: string
  } | null
}

function converter(bruta: FamiliaBruta | null): MinhaFamilia | null {
  if (!bruta) return null
  return {
    familiaId: bruta.familia_id,
    donoUserId: bruta.dono_user_id,
    meuAcesso: bruta.meu_acesso,
    souDono: bruta.sou_dono,
    membros: (bruta.membros ?? []).map((m) => ({
      userId: m.user_id,
      nome: m.nome,
      relacao: m.relacao,
      acesso: m.acesso,
      ehVoce: m.eh_voce,
      entrouEm: m.entrou_em,
    })),
    conviteAtivo: bruta.convite_ativo
      ? {
          nomeConvidado: bruta.convite_ativo.nome_convidado,
          relacao: bruta.convite_ativo.relacao,
          acesso: bruta.convite_ativo.acesso,
          expiraEm: bruta.convite_ativo.expira_em,
        }
      : null,
  }
}

async function rpc<T>(nome: string, parametros?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('A nuvem não está configurada neste aparelho.')
  const { data, error } = await supabase.rpc(nome, parametros)
  if (error) throw new Error(traduzirErroFamilia(error.message))
  return data as T
}

function traduzirErroFamilia(mensagem: string): string {
  if (/could not find the function|schema cache/i.test(mensagem)) {
    return 'A família ainda não está liberada no servidor. Tente de novo mais tarde.'
  }
  return mensagem
}

export async function buscarMinhaFamilia(): Promise<MinhaFamilia | null> {
  return converter(await rpc<FamiliaBruta | null>('familia_minha'))
}

export async function criarConvite(opcoes: {
  codigo: string
  acesso: Exclude<AcessoFamilia, 'dono'>
  nomeConvidado: string
  relacao: string
  nomeDono: string
}): Promise<{ expiraEm: string }> {
  exigirOnlineParaAcaoSensivel('convidar para a família')
  const resultado = await rpc<{ expira_em: string }>('familia_criar_convite', {
    p_codigo: opcoes.codigo,
    p_acesso: opcoes.acesso,
    p_nome_convidado: opcoes.nomeConvidado,
    p_relacao: opcoes.relacao,
    p_nome_dono: opcoes.nomeDono,
  })
  return { expiraEm: resultado.expira_em }
}

export async function entrarNaFamilia(codigo: string, nome: string): Promise<MinhaFamilia | null> {
  exigirOnlineParaAcaoSensivel('entrar na família')
  return converter(
    await rpc<FamiliaBruta | null>('familia_entrar', { p_codigo: normalizarCodigo(codigo), p_nome: nome }),
  )
}

export async function atualizarMembro(
  userId: string,
  mudancas: { acesso?: Exclude<AcessoFamilia, 'dono'>; nome?: string; relacao?: string },
): Promise<MinhaFamilia | null> {
  exigirOnlineParaAcaoSensivel('mudar o acesso na família')
  return converter(
    await rpc<FamiliaBruta | null>('familia_atualizar_membro', {
      p_user_id: userId,
      p_acesso: mudancas.acesso ?? null,
      p_nome: mudancas.nome ?? null,
      p_relacao: mudancas.relacao ?? null,
    }),
  )
}

export async function removerMembro(userId: string): Promise<MinhaFamilia | null> {
  exigirOnlineParaAcaoSensivel('remover alguém da família')
  return converter(await rpc<FamiliaBruta | null>('familia_remover_membro', { p_user_id: userId }))
}

export async function cancelarConvite(): Promise<MinhaFamilia | null> {
  exigirOnlineParaAcaoSensivel('cancelar o convite da família')
  return converter(await rpc<FamiliaBruta | null>('familia_cancelar_convite'))
}

/**
 * Transferência de propriedade: quem criou passa a família (e o espaço
 * de dados, que mora no user_id do dono) para um membro que já pode
 * lançar, e vira 'pode_lancar'. Desenho e bloqueios em
 * supabase/migrations/20261229_familia_transferencia_retencao.sql e
 * docs/retencao-e-auditoria.md. Se quem recebe ainda tem dados próprios
 * sincronizados de antes da família, o servidor recusa com o motivo —
 * a tela mostra a prévia antes de confirmar.
 */
export function membrosElegiveisTransferencia(familia: MinhaFamilia | null): MembroFamilia[] {
  if (!familia?.souDono) return []
  return familia.membros.filter((m) => !m.ehVoce && m.acesso === 'pode_lancar')
}

/** Confirmação digitada da transferência (igual à exclusão de conta). */
export function confirmacaoTransferenciaValida(texto: string): boolean {
  return texto.trim().toUpperCase() === 'TRANSFERIR'
}

export interface PreviaTransferenciaFamilia {
  podeTransferir: boolean
  motivos: string[]
  destinoNome: string
  totalLinhasFamilia: number
  linhasPropriasDestino: number
}

export async function previaTransferenciaFamilia(
  destinoUserId: string,
): Promise<PreviaTransferenciaFamilia> {
  const bruto = await rpc<Record<string, unknown>>('familia_transferencia_previa', {
    p_destino: destinoUserId,
  })
  const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  return {
    podeTransferir: bruto.pode_transferir === true,
    motivos: Array.isArray(bruto.motivos)
      ? bruto.motivos.filter((m): m is string => typeof m === 'string')
      : [],
    destinoNome: typeof bruto.destino_nome === 'string' ? bruto.destino_nome : '',
    totalLinhasFamilia: numero(bruto.total_linhas_familia),
    linhasPropriasDestino: numero(bruto.linhas_proprias_destino),
  }
}

export async function transferirPropriedadeFamilia(
  destinoUserId: string,
  confirmacao: string,
): Promise<MinhaFamilia | null> {
  exigirOnlineParaAcaoSensivel('transferir a propriedade da família')
  return converter(
    await rpc<FamiliaBruta | null>('familia_transferir_propriedade', {
      p_destino: destinoUserId,
      p_confirmacao: confirmacao.trim(),
    }),
  )
}

/** Prévia do convite para quem abre o link ainda sem conta. */
export interface PreviaConviteFamilia {
  estado: 'valido' | 'expirado' | 'usado' | 'inexistente'
  nomeDono: string
  nomeConvidado: string
  relacao: string
  acesso: Exclude<AcessoFamilia, 'dono'> | null
  expiraEm: string | null
}

export async function previaConviteFamilia(codigo: string): Promise<PreviaConviteFamilia> {
  const bruto = await rpc<Record<string, unknown>>('familia_convite_previa', {
    p_codigo: normalizarCodigo(codigo),
  })
  const texto = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    estado: (texto(bruto.estado) || 'inexistente') as PreviaConviteFamilia['estado'],
    nomeDono: texto(bruto.nome_dono),
    nomeConvidado: texto(bruto.nome_convidado),
    relacao: texto(bruto.relacao),
    acesso:
      bruto.acesso === 'pode_lancar' || bruto.acesso === 'so_ver' ? bruto.acesso : null,
    expiraEm: texto(bruto.expira_em) || null,
  }
}
