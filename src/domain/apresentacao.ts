/**
 * Apresentação (onboarding) e primeiros passos — lógica pura.
 *
 * O estado mora em preferencias_usuario (chave 'apresentacao'),
 * sincronizado por usuário: ver/pular num aparelho vale nos outros.
 * Modo local guarda no aparelho (Dexie) e sobe no login.
 *
 * Regra: a apresentação automática aparece para todo usuário que
 * nunca viu/concluiu — inclusive quem entra por convite numa família
 * que já tem dados (os dados são da família, a pessoa é nova no app).
 * Só não interrompe quem já concluiu ou pulou antes; esse estado é
 * por usuário e sincroniza, então vale em aparelho novo também.
 * A avaliação espera a sincronização inicial para ler esse estado.
 * Quem quiser rever encontra em Configurações → "Ver apresentação".
 */

import { objetivoValido, type ObjetivoPrimeiraVitoria } from './primeiraVitoria'

export type { ObjetivoPrimeiraVitoria }

export type PerfilUso = 'sozinho' | 'familia' | 'consultor'

export type PassoInicialId =
  | 'titular'
  | 'familia'
  | 'dados'
  | 'avisos'
  | 'conta-pagar'
  | 'meta'
  | 'tour'
  | 'dividas'
  | 'casal-prosperar'
  | 'academia'
  | 'meus-dados'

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
  /** Caminho escolhido: mostra primeiro só o relevante para a pessoa. */
  perfil?: PerfilUso | null
  /** Tour guiado nas telas reais (opcional, retomável). */
  tour?: { situacao: 'novo' | 'em-andamento' | 'feito' | 'pulado'; passoAtual: number }
  /** Ajudas contextuais já dispensadas, por id de tela. */
  ajudasDispensadas?: string[]
  /**
   * Primeira vitória em 2 minutos (objetivo → salário/contas ou extrato
   * → resultado), oferecida antes da apresentação para quem nunca viu.
   * 'adiada' = escolheu conhecer o app ou pular: não interrompe de novo,
   * mas continua acessível pelo checklist da tela Hoje.
   */
  primeiraVitoria?: {
    situacao: 'feita' | 'adiada'
    objetivo?: ObjetivoPrimeiraVitoria | null
    em?: string | null
  } | null
}

export const VERSAO_APRESENTACAO = 2
/** Maior roteiro possível (consultor); os outros perfis veem menos. */
export const TOTAL_TELAS_APRESENTACAO = 10

export type TelaApresentacaoId =
  | 'boas-vindas'
  | 'perfil'
  | 'perguntas'
  | 'dados'
  | 'casal-familia'
  | 'dividas'
  | 'relatorios-trabalho'
  | 'academia'
  | 'consultor'
  | 'configuracao'

/**
 * Roteiro por perfil, agrupado para não virar maratona: quem está
 * sozinho não passa por família nem consultor; família não passa
 * pelo painel do consultor. Sem perfil escolhido, caminho da
 * família (o nome do app) até a pessoa escolher na tela 2.
 */
export function telasParaPerfil(perfil: PerfilUso | null | undefined): TelaApresentacaoId[] {
  const base: TelaApresentacaoId[] = ['boas-vindas', 'perfil', 'perguntas', 'dados']
  if (perfil === 'sozinho') {
    return [...base, 'dividas', 'relatorios-trabalho', 'academia', 'configuracao']
  }
  if (perfil === 'consultor') {
    return [...base, 'casal-familia', 'dividas', 'relatorios-trabalho', 'academia', 'consultor', 'configuracao']
  }
  return [...base, 'casal-familia', 'dividas', 'relatorios-trabalho', 'academia', 'configuracao']
}

export const ESTADO_APRESENTACAO_PADRAO: EstadoApresentacao = {
  versao: VERSAO_APRESENTACAO,
  situacao: 'nova',
  telaAtual: 0,
  vistaEm: null,
  passos: {},
  checklistDispensado: false,
  perfil: null,
  tour: { situacao: 'novo', passoAtual: 0 },
  ajudasDispensadas: [],
  primeiraVitoria: null,
}

const PASSOS_VALIDOS: PassoInicialId[] = [
  'titular',
  'familia',
  'dados',
  'avisos',
  'conta-pagar',
  'meta',
  'tour',
  'dividas',
  'casal-prosperar',
  'academia',
  'meus-dados',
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
  const perfil =
    valor.perfil === 'sozinho' || valor.perfil === 'familia' || valor.perfil === 'consultor'
      ? valor.perfil
      : null
  const tourBruto =
    valor.tour && typeof valor.tour === 'object' ? (valor.tour as Record<string, unknown>) : {}
  const tourSituacao =
    tourBruto.situacao === 'em-andamento' ||
    tourBruto.situacao === 'feito' ||
    tourBruto.situacao === 'pulado'
      ? tourBruto.situacao
      : 'novo'
  const tourPasso = Number(tourBruto.passoAtual)
  return {
    versao: Number(valor.versao) || VERSAO_APRESENTACAO,
    situacao,
    telaAtual,
    vistaEm: typeof valor.vistaEm === 'string' ? valor.vistaEm : null,
    passos,
    checklistDispensado: valor.checklistDispensado === true,
    perfil,
    tour: {
      situacao: tourSituacao,
      passoAtual: Number.isFinite(tourPasso)
        ? Math.min(PASSOS_TOUR.length - 1, Math.max(0, Math.floor(tourPasso)))
        : 0,
    },
    ajudasDispensadas: Array.isArray(valor.ajudasDispensadas)
      ? valor.ajudasDispensadas.filter((a): a is string => typeof a === 'string').slice(0, 60)
      : [],
    primeiraVitoria: normalizarPrimeiraVitoria(valor.primeiraVitoria),
  }
}

function normalizarPrimeiraVitoria(
  valor: unknown,
): EstadoApresentacao['primeiraVitoria'] {
  if (!valor || typeof valor !== 'object') return null
  const bruto = valor as Record<string, unknown>
  if (bruto.situacao !== 'feita' && bruto.situacao !== 'adiada') return null
  return {
    situacao: bruto.situacao,
    objetivo: objetivoValido(bruto.objetivo),
    em: typeof bruto.em === 'string' ? bruto.em : null,
  }
}

/**
 * Oferecer a primeira vitória antes da apresentação? Só para quem nunca
 * viu/concluiu/pulou e ainda não fez nem adiou. Quem já concluiu ou
 * pulou nunca é interrompido de novo — o caminho manual pelo checklist
 * continua existindo para quem quiser.
 */
export function deveOferecerPrimeiraVitoria(
  estado: EstadoApresentacao | undefined,
  prontoParaAvaliar: boolean,
): boolean {
  if (!prontoParaAvaliar || !estado) return false
  if (estado.situacao !== 'nova') return false
  return !estado.primeiraVitoria
}

export function registrarPrimeiraVitoria(
  estado: EstadoApresentacao,
  situacao: 'feita' | 'adiada',
  objetivo: ObjetivoPrimeiraVitoria | null,
  hoje: string,
): EstadoApresentacao {
  // Quem já fez e reabre pelo checklist para importar/conhecer não
  // volta para "adiada": a vitória feita fica registrada.
  if (situacao === 'adiada' && estado.primeiraVitoria?.situacao === 'feita') {
    return estado
  }
  return {
    ...estado,
    primeiraVitoria: { situacao, objetivo, em: hoje },
  }
}

export function escolherPerfil(
  estado: EstadoApresentacao,
  perfil: PerfilUso,
): EstadoApresentacao {
  return { ...estado, perfil }
}

export function dispensarAjuda(
  estado: EstadoApresentacao,
  ajudaId: string,
): EstadoApresentacao {
  const atuais = estado.ajudasDispensadas ?? []
  if (atuais.includes(ajudaId)) return estado
  return { ...estado, ajudasDispensadas: [...atuais, ajudaId] }
}

export function ajudaVisivel(
  estado: EstadoApresentacao | undefined,
  ajudaId: string,
): boolean {
  return pulsoAjudaVisivel(estado, ajudaId)
}

/**
 * Pulso único no botão "?" da tela, na primeira visita de quem está
 * chegando. A ajuda em si mora no botão, sem faixa no topo: o card
 * de destaque de cada aba é a primeira coisa ao abrir. Quem já usa
 * e nunca passou pela apresentação não recebe pulso nenhum.
 */
export function pulsoAjudaVisivel(
  estado: EstadoApresentacao | undefined,
  ajudaId: string,
): boolean {
  if (!estado || estado.situacao === 'nova') return false
  return !(estado.ajudasDispensadas ?? []).includes(ajudaId)
}

/** Marca a ajuda da tela como vista: o pulso não volta. */
export const marcarAjudaVista = dispensarAjuda

export interface FatosApresentacao {
  /** Estado já carregado do aparelho/nuvem (undefined = ainda lendo). */
  estado: EstadoApresentacao | undefined
  /** true quando já dá para confiar no que há no aparelho:
   *  sync inicial concluído (logado) ou modo local. */
  prontoParaAvaliar: boolean
}

/**
 * Mostra a apresentação sozinha? Para quem nunca viu/concluiu
 * (estado 'nova'), com a leitura inicial pronta — mesmo que a conta
 * já enxergue dados, como a de quem acabou de aceitar um convite e
 * entrou numa família com movimento. Quem já viu ou pulou não é
 * interrompido de novo.
 */
export function deveMostrarApresentacao(fatos: FatosApresentacao): boolean {
  if (!fatos.prontoParaAvaliar) return false
  if (!fatos.estado) return false
  return fatos.estado.situacao === 'nova'
}

/**
 * Checklist na tela Hoje: aparece para quem passou pela apresentação
 * (viu ou pulou) e ainda tem passo pendente.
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
    telaAtual: telasParaPerfil(estado.perfil).length - 1,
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
  /** Perfis para quem o passo faz sentido (ausente = todos). */
  perfis?: PerfilUso[]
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
    rota: '/casal-e-familia',
    rotuloAcao: 'Convidar',
    perfis: ['familia', 'consultor'],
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
  {
    id: 'tour',
    titulo: 'Passeio guiado pelas telas',
    texto: 'Dois minutos nas telas de verdade, com destaque em cada parte. Saia quando quiser.',
    rota: '/',
    rotuloAcao: 'Fazer o passeio',
  },
  {
    id: 'dividas',
    titulo: 'Olhar dívidas e quitação',
    texto: 'O planejador mostra a ordem de ataque e o simulador diz se vale quitar antes ou guardar rendendo.',
    rota: '/planejador-dividas',
    rotuloAcao: 'Ver o plano',
  },
  {
    id: 'casal-prosperar',
    titulo: 'O combinado do casal',
    texto: 'Rateio justo, dinheiro livre de cada um e para onde vai o próximo real que sobrar.',
    rota: '/casal-e-familia',
    rotuloAcao: 'Montar o combinado',
    perfis: ['familia', 'consultor'],
  },
  {
    id: 'academia',
    titulo: 'Primeira missão da Academia',
    texto: 'Aprender fazendo: uma aula curta com os seus números e uma missão prática.',
    rota: '/academia',
    rotuloAcao: 'Começar a aula',
  },
  {
    id: 'meus-dados',
    titulo: 'Saber onde ficam seus dados',
    texto: 'Exportar uma cópia e excluir a conta ficam em Configurações, sem letra miúda.',
    rota: '/configuracoes',
    rotuloAcao: 'Ver meus dados',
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
  tourFeito?: boolean
  temPlanoDividas?: boolean
  temCombinadoCasal?: boolean
  academiaComecou?: boolean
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
    case 'tour':
      return fatos.tourFeito === true
    case 'dividas':
      return fatos.temPlanoDividas === true
    case 'casal-prosperar':
      return fatos.temCombinadoCasal === true
    case 'academia':
      return fatos.academiaComecou === true
    case 'meus-dados':
      return false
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
  return PASSOS_INICIAIS.filter(
    (passo) => !passo.perfis || !estado.perfil || passo.perfis.includes(estado.perfil),
  ).map((passo) => {
    const percebido =
      percebidoNosFatos(passo.id, fatos) ||
      (passo.id === 'tour' && estado.tour?.situacao === 'feito')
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

/** Tour guiado opcional nas telas reais, na ordem de uso do dia a dia. */
export interface PassoTour {
  id: string
  rota: string
  /** Elemento destacado na tela (data-tour); sem ele, cartão central. */
  seletor: string
  titulo: string
  texto: string
  perfis?: PerfilUso[]
}

export const PASSOS_TOUR: PassoTour[] = [
  { id: 'hoje', rota: '/', seletor: '[data-tour="livre-por-dia"]', titulo: 'Aqui é o seu dia', texto: 'Quanto dá para gastar por dia sem quebrar o mês. A conta aberta mostra de onde sai.' },
  { id: 'lancar', rota: '/', seletor: '[data-tour="botao-lancar"]', titulo: 'Lançar é um toque', texto: 'Escreva “Mercado 180”, fotografe o caderno ou leia o boleto. Nada entra sem aprovar.' },
  { id: 'vencimentos', rota: '/vencimentos', seletor: '[data-tour="titulo-tela"]', titulo: 'O que vence, na ordem', texto: 'Vencidas primeiro. Pagou, toque em “paguei” e o livre recalcula.' },
  { id: 'orcamento', rota: '/orcamento', seletor: '[data-tour="titulo-tela"]', titulo: 'Quanto cabe em cada área', texto: 'Se o gasto passar da marca do dia do mês, segure aquela área.' },
  { id: 'casal', rota: '/casal-e-familia', seletor: '[data-tour="titulo-tela"]', titulo: 'Casal e família', texto: 'Combinado da casa, contas, acerto e o Casal que prospera.', perfis: ['familia', 'consultor'] },
  { id: 'dividas', rota: '/planejador-dividas', seletor: '[data-tour="titulo-tela"]', titulo: 'Dívida tem plano', texto: 'Ordem de ataque mês a mês. No Simulador, quitar antes ou guardar rendendo.' },
  { id: 'academia', rota: '/academia', seletor: '[data-tour="titulo-tela"]', titulo: 'Aprender fazendo', texto: 'Aulas curtas com seus números e missões práticas.' },
  { id: 'configuracoes', rota: '/configuracoes', seletor: '[data-tour="titulo-tela"]', titulo: 'Ajustes moram aqui', texto: 'Família, banco, avisos, segurança e seus dados.' },
]

export function passosTourParaPerfil(perfil: PerfilUso | null | undefined): PassoTour[] {
  return PASSOS_TOUR.filter((p) => !p.perfis || !perfil || p.perfis.includes(perfil))
}

/** Ajuda contextual discreta: o que é a tela e o que fazer primeiro. */
export interface AjudaTela {
  id: string
  rota: string
  titulo: string
  oQueE: string
  primeiroPasso: string
}

export const AJUDAS_TELA: AjudaTela[] = [
  { id: 'hoje', rota: '/', titulo: 'Tela Hoje', oQueE: 'Responde quanto dá para gastar hoje sem quebrar o mês.', primeiroPasso: 'Olhe o livre por dia antes de comprar; se apertar, simule a compra aqui mesmo.' },
  { id: 'vencimentos', rota: '/vencimentos', titulo: 'Vencimentos', oQueE: 'Todas as contas a pagar e receitas previstas, na ordem do vencimento.', primeiroPasso: 'Resolva as vencidas primeiro e toque em “paguei” quando pagar.' },
  { id: 'orcamento', rota: '/orcamento', titulo: 'Orçamento', oQueE: 'Quanto já foi e quanto ainda cabe em cada área da casa.', primeiroPasso: 'Comece pela área com a barra mais cheia para o dia do mês.' },
  { id: 'casal', rota: '/casal-e-familia', titulo: 'Casal e família', oQueE: 'A gestão da casa junta ou separada: combinado, contas, acerto e prosperar a dois.', primeiroPasso: 'Escolha o modo de gestão e monte o combinado do casal.' },
  { id: 'dividas', rota: '/planejador-dividas', titulo: 'Planejador de Dívidas', oQueE: 'Inventário das dívidas, ordem de ataque e plano mês a mês sem sufocar.', primeiroPasso: 'Confirme as dívidas e veja o veredito no topo: data livre e juros no caminho.' },
  { id: 'simulador', rota: '/simulador', titulo: 'Simulador', oQueE: 'Compara quitar parcelas antes ou guardar o dinheiro rendendo, com o caixa liberado.', primeiroPasso: 'Escolha a compra parcelada e leia o veredito em uma frase.' },
  { id: 'academia', rota: '/academia', titulo: 'Academia CFO', oQueE: 'Aulas com os seus números e trilha do zero, com missões práticas.', primeiroPasso: 'Faça a aula marcada “comece por aqui” e a missão dela.' },
  { id: 'trabalho', rota: '/meu-trabalho', titulo: 'Meu trabalho', oQueE: 'Ponto, extras, holerite e quanto vai cair, ligado ao livre por dia. Na aba Serviços, preço sugerido pelos seus custos, agenda e meta em serviços para quem presta serviço.', primeiroPasso: 'Bata o ponto de hoje, lance o mês pela foto do cartão ou abra a aba Serviços para ver seu preço sugerido.' },
  { id: 'lancamentos', rota: '/lancamentos', titulo: 'Lançamentos', oQueE: 'Tudo que entrou, saiu ou mudou de conta, mês a mês: buscar, filtrar e editar.', primeiroPasso: 'Toque em um lançamento para corrigir valor, data ou categoria — o app aprende a regra.' },
  { id: 'contas', rota: '/contas', titulo: 'Contas', oQueE: 'Onde o dinheiro está: bancos, carteira e cartões, com saldo de cada um. Não confundir com Categorias (plano de contas), que é como o gasto se classifica.', primeiroPasso: 'Confira se o saldo de cada conta bate com o app do banco; o livre por dia nasce daqui.' },
  { id: 'configuracoes', rota: '/configuracoes', titulo: 'Configurações', oQueE: 'Família, banco, avisos, segurança e seus dados: exportar ou excluir.', primeiroPasso: 'Ative os avisos e confira quem está na sua família.' },
]

export function ajudaDaRota(rota: string): AjudaTela | undefined {
  return AJUDAS_TELA.find((a) => a.rota === rota || (a.id === 'casal' && rota === '/casal'))
}

/** Aprender fazendo: missões curtas, cada uma leva à tela e à Academia. */
export interface MissaoAprender {
  id: string
  titulo: string
  texto: string
  rota: string
  minutos: number
}

export const MISSOES_APRENDER: MissaoAprender[] = [
  { id: 'livre', titulo: 'Descubra seu livre por dia', texto: 'Veja a conta aberta e simule uma compra antes de fazer.', rota: '/', minutos: 2 },
  { id: 'foto', titulo: 'Fotografe uma lista', texto: 'Foto do caderno ou comprovante vira lançamento para você aprovar.', rota: '/', minutos: 3 },
  { id: 'categoria', titulo: 'Ensine uma categoria', texto: 'Corrija a categoria de um lançamento do banco: o app aprende a regra na hora.', rota: '/lancamentos', minutos: 2 },
  { id: 'divida', titulo: 'Veja seu plano de dívidas', texto: 'Ordem de ataque e data em que você fica livre.', rota: '/planejador-dividas', minutos: 4 },
  { id: 'quitacao', titulo: 'Quitar ou guardar?', texto: 'O simulador compara os dois lados com o seu caixa liberado.', rota: '/simulador', minutos: 3 },
  { id: 'academia', titulo: 'Uma aula, uma missão', texto: 'Na Academia, a aula do seu momento com missão prática valendo XP.', rota: '/academia', minutos: 5 },
]
