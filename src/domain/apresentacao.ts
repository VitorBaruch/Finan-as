/**
 * Apresentação (onboarding) e primeiros passos — lógica pura.
 *
 * O estado mora em preferencias_usuario (chave 'apresentacao'),
 * sincronizado por usuário: ver/pular num aparelho vale nos outros.
 * Modo local guarda no aparelho (Dexie) e sobe no login.
 *
 * Regra de ouro: quem já usa o app (tem dados reais) NUNCA é
 * interrompido. A apresentação automática só aparece para conta
 * nova/sem dados, depois que a sincronização inicial terminou —
 * antes disso não dá para saber se a conta é nova mesmo.
 * Quem quiser rever encontra em Configurações → "Ver apresentação".
 */

export type PassoInicialId =
  | 'titular'
  | 'familia'
  | 'dados'
  | 'avisos'
  | 'conta-pagar'
  | 'meta'

export type SituacaoPasso = 'pendente' | 'feito' | 'pulado'

export interface EstadoApresentacao {
  /** Versão do roteiro visto; roteiro novo pode reapresentar no futuro. */
  versao: number
  /** 'nova' = nunca viu; 'vista' = concluiu; 'pulada' = fechou no meio. */
  situacao: 'nova' | 'vista' | 'pulada'
  /** Última tela em que parou (para retomar de onde estava). */
  telaAtual: number
  vistaEm?: string | null
  /** Checklist de primeiros passos: marca manual por passo. */
  passos: Partial<Record<PassoInicialId, SituacaoPasso>>
  /** Checklist dispensado na tela Hoje (não volta sozinho). */
  checklistDispensado?: boolean
}

export const VERSAO_APRESENTACAO = 1
export const TOTAL_TELAS_APRESENTACAO = 9

export const ESTADO_APRESENTACAO_PADRAO: EstadoApresentacao = {
  versao: VERSAO_APRESENTACAO,
  situacao: 'nova',
  telaAtual: 0,
  vistaEm: null,
  passos: {},
  checklistDispensado: false,
}

const PASSOS_VALIDOS: PassoInicialId[] = [
  'titular',
  'familia',
  'dados',
  'avisos',
  'conta-pagar',
  'meta',
]

/** Aceita qualquer coisa vinda da nuvem/aparelho e devolve estado são. */
export function normalizarEstadoApresentacao(
  valor: Record<string, unknown> | undefined | null,
): EstadoApresentacao {
  if (!valor || typeof valor !== 'object') return { ...ESTADO_APRESENTACAO_PADRAO, passos: {} }
  const situacao =
    valor.situacao === 'vista' || valor.situacao === 'pulada' ? valor.situacao : 'nova'
  const telaBruta = Number(valor.telaAtual)
  const telaAtual = Number.isFinite(telaBruta)
    ? Math.min(TOTAL_TELAS_APRESENTACAO - 1, Math.max(0, Math.floor(telaBruta)))
    : 0
  const passosBrutos =
    valor.passos && typeof valor.passos === 'object'
      ? (valor.passos as Record<string, unknown>)
      : {}
  const passos: EstadoApresentacao['passos'] = {}
  for (const id of PASSOS_VALIDOS) {
    const situacaoPasso = passosBrutos[id]
    if (situacaoPasso === 'feito' || situacaoPasso === 'pulado') passos[id] = situacaoPasso
  }
  return {
    versao: Number(valor.versao) || VERSAO_APRESENTACAO,
    situacao,
    telaAtual,
    vistaEm: typeof valor.vistaEm === 'string' ? valor.vistaEm : null,
    passos,
    checklistDispensado: valor.checklistDispensado === true,
  }
}

export interface FatosApresentacao {
  /** Estado já carregado do aparelho/nuvem (undefined = ainda lendo). */
  estado: EstadoApresentacao | undefined
  /** true quando já dá para confiar no que há no aparelho:
   *  sync inicial concluído (logado) ou modo local. */
  prontoParaAvaliar: boolean
  /** Tem movimento de verdade (lançamentos, meta, ponto…), não só o seed. */
  temDadosReais: boolean
}

/**
 * Mostra a apresentação sozinha? Só para quem está chegando:
 * estado 'nova', sem dados reais e com a leitura inicial pronta.
 * Quem já usa, quem já viu e quem pulou não é interrompido.
 */
export function deveMostrarApresentacao(fatos: FatosApresentacao): boolean {
  if (!fatos.prontoParaAvaliar) return false
  if (!fatos.estado) return false
  if (fatos.temDadosReais) return false
  return fatos.estado.situacao === 'nova'
}

/**
 * Checklist na tela Hoje: aparece para quem passou pela apresentação
 * (viu ou pulou) e ainda tem passo pendente. Quem já usava o app e
 * nunca abriu a apresentação não vê checklist nenhum.
 */
export function deveMostrarChecklist(
  estado: EstadoApresentacao | undefined,
  passos: PassoResolvido[],
): boolean {
  if (!estado) return false
  if (estado.situacao === 'nova') return false
  if (estado.checklistDispensado) return false
  return passos.some((p) => p.situacao === 'pendente')
}

export function concluirApresentacao(
  estado: EstadoApresentacao,
  hoje: string,
): EstadoApresentacao {
  return {
    ...estado,
    versao: VERSAO_APRESENTACAO,
    situacao: 'vista',
    telaAtual: TOTAL_TELAS_APRESENTACAO - 1,
    vistaEm: hoje,
  }
}

export function pularApresentacao(
  estado: EstadoApresentacao,
  telaAtual: number,
): EstadoApresentacao {
  // Quem já tinha visto e só estava revendo continua 'vista'.
  if (estado.situacao === 'vista') return estado
  return { ...estado, situacao: 'pulada', telaAtual: limitarTela(telaAtual) }
}

export function registrarTela(
  estado: EstadoApresentacao,
  telaAtual: number,
): EstadoApresentacao {
  return { ...estado, telaAtual: limitarTela(telaAtual) }
}

function limitarTela(tela: number): number {
  return Math.min(TOTAL_TELAS_APRESENTACAO - 1, Math.max(0, Math.floor(tela) || 0))
}

export function marcarPasso(
  estado: EstadoApresentacao,
  passo: PassoInicialId,
  situacao: SituacaoPasso,
): EstadoApresentacao {
  const passos = { ...estado.passos }
  if (situacao === 'pendente') delete passos[passo]
  else passos[passo] = situacao
  return { ...estado, passos }
}

export interface PassoInicial {
  id: PassoInicialId
  titulo: string
  texto: string
  /** Rota para resolver o passo fora da apresentação. */
  rota: string
  rotuloAcao: string
}

export const PASSOS_INICIAIS: PassoInicial[] = [
  {
    id: 'titular',
    titulo: 'Seu nome como titular',
    texto: 'É assim que o app sabe de quem é cada conta e cada gasto.',
    rota: '/configuracoes',
    rotuloAcao: 'Colocar meu nome',
  },
  {
    id: 'familia',
    titulo: 'Trazer a família para junto',
    texto: 'Convide quem divide a casa para ver e lançar nos mesmos números, ao mesmo tempo.',
    rota: '/configuracoes',
    rotuloAcao: 'Convidar',
  },
  {
    id: 'dados',
    titulo: 'Trazer seus movimentos',
    texto: 'Conecte o banco (só leitura), importe o extrato ou fotografe o caderno.',
    rota: '/configuracoes',
    rotuloAcao: 'Conectar ou importar',
  },
  {
    id: 'avisos',
    titulo: 'Avisos de vencimento',
    texto: 'Um toque no celular quando uma conta vence, mesmo com o app fechado.',
    rota: '/vencimentos',
    rotuloAcao: 'Ativar avisos',
  },
  {
    id: 'conta-pagar',
    titulo: 'Primeira conta a pagar',
    texto: 'Aluguel, luz, internet… O que vence entra na conta do livre por dia.',
    rota: '/vencimentos',
    rotuloAcao: 'Lançar uma conta',
  },
  {
    id: 'meta',
    titulo: 'Uma meta para guardar',
    texto: 'Reserva, carta de motorista, viagem: um alvo com data puxa o resto.',
    rota: '/metas',
    rotuloAcao: 'Criar meta',
  },
]

/** O que o app consegue enxergar sozinho sobre cada passo. */
export interface FatosPassos {
  temTitularPrincipal: boolean
  familiaJunta: boolean
  temMovimentos: boolean
  avisosAtivos: boolean
  temContaAPagar: boolean
  temMeta: boolean
}

export interface PassoResolvido extends PassoInicial {
  situacao: SituacaoPasso
  /** true quando foi o app que percebeu (não marca manual). */
  percebido: boolean
}

function percebidoNosFatos(id: PassoInicialId, fatos: FatosPassos): boolean {
  switch (id) {
    case 'titular':
      return fatos.temTitularPrincipal
    case 'familia':
      return fatos.familiaJunta
    case 'dados':
      return fatos.temMovimentos
    case 'avisos':
      return fatos.avisosAtivos
    case 'conta-pagar':
      return fatos.temContaAPagar
    case 'meta':
      return fatos.temMeta
  }
}

/**
 * Junta marca manual com o que já existe de verdade: passo feito de
 * verdade aparece feito mesmo sem marca; marca manual vale quando o
 * app não tem como enxergar (ex.: avisos em outro aparelho).
 */
export function resolverPassos(
  estado: EstadoApresentacao,
  fatos: FatosPassos,
): PassoResolvido[] {
  return PASSOS_INICIAIS.map((passo) => {
    const percebido = percebidoNosFatos(passo.id, fatos)
    const manual = estado.passos[passo.id]
    const situacao: SituacaoPasso = percebido ? 'feito' : (manual ?? 'pendente')
    return { ...passo, situacao, percebido }
  })
}

export function progressoPassos(passos: PassoResolvido[]): {
  resolvidos: number
  total: number
  percentual: number
} {
  const resolvidos = passos.filter((p) => p.situacao !== 'pendente').length
  return {
    resolvidos,
    total: passos.length,
    percentual: passos.length ? Math.round((resolvidos / passos.length) * 100) : 100,
  }
}

/** Direção do gesto de arrastar entre telas (celular). */
export function direcaoDoArrasto(dx: number, dy: number): 'avancar' | 'voltar' | null {
  if (Math.abs(dx) < 56) return null
  if (Math.abs(dx) < Math.abs(dy) * 1.4) return null
  return dx < 0 ? 'avancar' : 'voltar'
}
