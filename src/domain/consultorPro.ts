import { arredondarCentavos } from './dinheiro'
import { chaveMes, formatBRL, formatMesAno } from './format'
import type { Lancamento, OrcamentoCategoria } from './types'

/**
 * Regras puras da frente "consultor profissional": perfil/escopo com
 * trava de recomendação, proposta/cobrança recorrente manual, funil de
 * interessados, agenda, evolução realizado × planejado e preparação de
 * reunião. Sem rede e sem aparelho: a nuvem fica em
 * src/cloud/consultorPro.ts e a tela em src/pages/consultor/*.
 *
 * Trava central (honesta, não é parecer jurídico): recomendação
 * individualizada de investimento só para quem se declara consultor
 * CVM com registro informado. Nos outros perfis o campo/ação fica
 * bloqueado com aviso — na tela e de novo no banco (RPC).
 */

export type TipoAtuacao = 'educador' | 'planejador' | 'consultor_cvm' | 'assessor'
export type Periodicidade = 'mensal' | 'trimestral' | 'semestral' | 'anual' | 'unica'
export type StatusProposta = 'rascunho' | 'enviada' | 'aceita' | 'recusada' | 'cancelada'
export type EtapaInteressado =
  | 'novo'
  | 'contatado'
  | 'diagnostico'
  | 'proposta'
  | 'cliente'
  | 'perdido'
export type ConfirmacaoReuniao = 'pendente' | 'confirmada' | 'recusada'

export interface PerfilPro {
  tipoAtuacao: TipoAtuacao
  registroCvm: string
  escopo: string
  remuneracao: string
  conflitos: string
}

export const PERFIL_PRO_PADRAO: PerfilPro = {
  tipoAtuacao: 'planejador',
  registroCvm: '',
  escopo: '',
  remuneracao: '',
  conflitos: '',
}

export const ROTULO_TIPO_ATUACAO: Record<TipoAtuacao, string> = {
  educador: 'Educador financeiro',
  planejador: 'Planejador financeiro',
  consultor_cvm: 'Consultor de valores mobiliários (CVM)',
  assessor: 'Assessor de investimentos',
}

export const DESCRICAO_TIPO_ATUACAO: Record<TipoAtuacao, string> = {
  educador:
    'Ensina e organiza: orçamento, dívidas, hábitos e metas. Não recomenda investimento para uma pessoa específica.',
  planejador:
    'Monta o plano da família (orçamento, reserva, dívidas e metas) e acompanha a execução. Não recomenda investimento individualizado.',
  consultor_cvm:
    'Consultor de valores mobiliários registrado na CVM: pode registrar recomendação individualizada de investimento, com o número do registro visível para a família.',
  assessor:
    'Assessor vinculado a uma instituição: apresenta produtos e executa ordens pela instituição. Não registra recomendação individualizada aqui.',
}

export const ROTULO_PERIODICIDADE: Record<Periodicidade, string> = {
  mensal: 'todo mês',
  trimestral: 'a cada 3 meses',
  semestral: 'a cada 6 meses',
  anual: 'uma vez por ano',
  unica: 'pagamento único',
}

export const ROTULO_STATUS_PROPOSTA: Record<StatusProposta, string> = {
  rascunho: 'Rascunho',
  enviada: 'Esperando a família aceitar',
  aceita: 'Aceita pela família',
  recusada: 'Recusada pela família',
  cancelada: 'Cancelada',
}

export const ETAPAS_INTERESSADO: EtapaInteressado[] = [
  'novo',
  'contatado',
  'diagnostico',
  'proposta',
  'cliente',
  'perdido',
]

export const ROTULO_ETAPA: Record<EtapaInteressado, string> = {
  novo: 'Novo',
  contatado: 'Contatado',
  diagnostico: 'Diagnóstico agendado',
  proposta: 'Proposta / convite enviado',
  cliente: 'Cliente',
  perdido: 'Perdido',
}

export const ORIGENS_INTERESSADO = [
  'Indicação',
  'Instagram',
  'WhatsApp',
  'Evento / palestra',
  'Site',
  'Outro',
] as const

/** Só consultor CVM com registro informado pode recomendar investimento. */
export function podeRecomendarInvestimento(perfil: PerfilPro): boolean {
  return perfil.tipoAtuacao === 'consultor_cvm' && perfil.registroCvm.trim().length >= 3
}

export function avisoBloqueioRecomendacao(perfil: PerfilPro): string {
  if (perfil.tipoAtuacao === 'consultor_cvm') {
    return 'Informe o número do seu registro na CVM no seu perfil (aba Marca) para liberar o registro de recomendação de investimento.'
  }
  return `Recomendação individualizada de investimento é atividade de consultor de valores mobiliários registrado na CVM. No seu perfil (${ROTULO_TIPO_ATUACAO[perfil.tipoAtuacao].toLowerCase()}), esse campo fica bloqueado: você pode orientar sobre orçamento, dívidas, reserva e metas, sem indicar um investimento específico para a família.`
}

/** Erro em linguagem simples, ou null se o perfil pode ser salvo. */
export function validarPerfilPro(perfil: PerfilPro): string | null {
  if (perfil.tipoAtuacao === 'consultor_cvm' && perfil.registroCvm.trim().length < 3) {
    return 'Consultor CVM precisa informar o número do registro — a família vê esse número.'
  }
  if (perfil.tipoAtuacao !== 'consultor_cvm' && perfil.registroCvm.trim()) {
    return 'Registro CVM só faz sentido no perfil de consultor CVM. Troque o tipo de atuação ou apague o registro.'
  }
  if (!perfil.escopo.trim()) {
    return 'Escreva o escopo: o que você faz (e o que não faz) pela família. Ela vê esse texto.'
  }
  if (!perfil.remuneracao.trim()) {
    return 'Escreva como você é remunerado (ex.: honorário mensal pago pela família, sem comissão de produto). A família vê esse texto.'
  }
  return null
}

/** Texto de conflitos quando a pessoa declara não ter nenhum. */
export const SEM_CONFLITOS = 'Não recebo comissão de banco, corretora ou produto financeiro.'

export function linkVideoValido(link: string): boolean {
  const limpo = link.trim()
  if (!limpo) return true
  try {
    const url = new URL(limpo)
    return url.protocol === 'https:' && url.hostname.includes('.')
  } catch {
    return false
  }
}

/* ---------- cobrança recorrente manual a partir da proposta ---------- */

const PASSO_MESES: Record<Periodicidade, number> = {
  mensal: 1,
  trimestral: 3,
  semestral: 6,
  anual: 12,
  unica: 0,
}

function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(ano, mes, 0).getDate()
}

export interface CobrancaPlanejada {
  competencia: string
  vencimento: string
  valor: number
}

/**
 * Próximas cobranças de uma proposta aceita, para gerar com um toque
 * (manual de propósito: nada cobra sozinho). Pula competências que já
 * têm honorário lançado para a família, para não cobrar duas vezes.
 * `aPartirDe` é a data de referência (hoje): se o vencimento deste mês
 * já passou, começa no próximo período.
 */
export function proximasCobrancas(opcoes: {
  periodicidade: Periodicidade
  valor: number
  diaVencimento: number
  aPartirDe: string
  quantidade: number
  competenciasExistentes: Iterable<string>
}): CobrancaPlanejada[] {
  const { periodicidade, valor, aPartirDe } = opcoes
  const dia = Math.min(28, Math.max(1, Math.round(opcoes.diaVencimento) || 10))
  const existentes = new Set(opcoes.competenciasExistentes)
  const limite = periodicidade === 'unica' ? 1 : Math.min(12, Math.max(1, opcoes.quantidade))
  const passo = PASSO_MESES[periodicidade]
  const [ano0, mes0] = aPartirDe.slice(0, 7).split('-').map(Number)

  const cobrancas: CobrancaPlanejada[] = []
  // Varre no máximo 36 períodos para achar os que faltam.
  for (let i = 0; i < 36 && cobrancas.length < limite; i++) {
    const totalMeses = ano0 * 12 + (mes0 - 1) + i * Math.max(1, passo)
    const ano = Math.floor(totalMeses / 12)
    const mes = (totalMeses % 12) + 1
    const competencia = `${ano}-${String(mes).padStart(2, '0')}`
    const diaReal = Math.min(dia, ultimoDiaDoMes(ano, mes))
    const vencimento = `${competencia}-${String(diaReal).padStart(2, '0')}`
    if (i === 0 && vencimento < aPartirDe.slice(0, 10)) continue
    if (existentes.has(competencia)) {
      if (periodicidade === 'unica') break
      continue
    }
    cobrancas.push({ competencia, vencimento, valor: arredondarCentavos(valor) })
    if (periodicidade === 'unica') break
  }
  return cobrancas
}

/* ---------- funil de interessados ---------- */

export interface InteressadoResumo {
  etapa: EtapaInteressado
}

export function resumoFunil(interessados: InteressadoResumo[]): {
  porEtapa: Record<EtapaInteressado, number>
  ativos: number
  conversao: number | null
} {
  const porEtapa = Object.fromEntries(ETAPAS_INTERESSADO.map((e) => [e, 0])) as Record<
    EtapaInteressado,
    number
  >
  for (const item of interessados) porEtapa[item.etapa] = (porEtapa[item.etapa] ?? 0) + 1
  const ativos = interessados.length - porEtapa.cliente - porEtapa.perdido
  const fechados = porEtapa.cliente + porEtapa.perdido
  return {
    porEtapa,
    ativos,
    conversao: fechados > 0 ? porEtapa.cliente / fechados : null,
  }
}

/* ---------- evolução realizado × planejado ---------- */

export interface LinhaEvolucao {
  mes: string
  receitaReal: number
  despesaReal: number
  resultadoReal: number
  receitaPlan: number
  despesaPlan: number
  resultadoPlan: number
  /** Teto somado dos orçamentos por categoria (o plano de gasto do mês). */
  tetoOrcamento: number
  /** Despesa realizada como fração do teto; null sem teto. */
  usoDoTeto: number | null
  /** Resultado real acumulado na janela. */
  acumulado: number
}

function ultimosMeses(hoje: string, n: number): string[] {
  const [ano, mes] = hoje.slice(0, 7).split('-').map(Number)
  const meses: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const total = ano * 12 + (mes - 1) - i
    meses.push(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`)
  }
  return meses
}

/**
 * Comparável mês a mês, com a mesma régua em qualquer janela (3/6/12):
 * realizado = lançamento 'realizado'; planejado = realizado + previsto
 * lançado no app (o que estava no plano); teto = soma dos orçamentos
 * por categoria, que vale para todo mês. Transferência fica fora.
 */
export function evolucaoComparavel(
  lancamentos: Lancamento[],
  orcamentos: OrcamentoCategoria[],
  meses: 3 | 6 | 12,
  hoje: string,
): LinhaEvolucao[] {
  const teto = arredondarCentavos(orcamentos.reduce((s, o) => s + (o.valorLimite || 0), 0))
  let acumulado = 0
  return ultimosMeses(hoje, meses).map((mes) => {
    const doMes = lancamentos.filter((l) => chaveMes(l.data) === mes && l.tipo !== 'transferencia')
    const soma = (tipo: 'receita' | 'despesa', status?: 'realizado' | 'previsto') =>
      arredondarCentavos(
        doMes
          .filter((l) => l.tipo === tipo && (!status || l.status === status))
          .reduce((s, l) => s + l.valor, 0),
      )
    const receitaReal = soma('receita', 'realizado')
    const despesaReal = soma('despesa', 'realizado')
    const receitaPlan = soma('receita')
    const despesaPlan = soma('despesa')
    const resultadoReal = arredondarCentavos(receitaReal - despesaReal)
    acumulado = arredondarCentavos(acumulado + resultadoReal)
    return {
      mes,
      receitaReal,
      despesaReal,
      resultadoReal,
      receitaPlan,
      despesaPlan,
      resultadoPlan: arredondarCentavos(receitaPlan - despesaPlan),
      tetoOrcamento: teto,
      usoDoTeto: teto > 0 ? despesaReal / teto : null,
      acumulado,
    }
  })
}

export function resumoEvolucao(linhas: LinhaEvolucao[]): {
  mesesNoAzul: number
  resultadoTotal: number
  mediaResultado: number
  melhorMes: LinhaEvolucao | null
  piorMes: LinhaEvolucao | null
} {
  const comMovimento = linhas.filter((l) => l.receitaReal > 0 || l.despesaReal > 0)
  const resultadoTotal = arredondarCentavos(linhas.reduce((s, l) => s + l.resultadoReal, 0))
  return {
    mesesNoAzul: linhas.filter((l) => l.resultadoReal > 0).length,
    resultadoTotal,
    mediaResultado: linhas.length ? arredondarCentavos(resultadoTotal / linhas.length) : 0,
    melhorMes: comMovimento.length
      ? comMovimento.reduce((a, b) => (b.resultadoReal > a.resultadoReal ? b : a))
      : null,
    piorMes: comMovimento.length
      ? comMovimento.reduce((a, b) => (b.resultadoReal < a.resultadoReal ? b : a))
      : null,
  }
}

/* ---------- agenda: lembrete dentro do app ---------- */

export interface ReuniaoAgenda {
  quando: string
  status: 'agendada' | 'realizada' | 'cancelada'
  confirmacao: ConfirmacaoReuniao
}

/**
 * O que merece aviso ao abrir o painel. Push de verdade depende da
 * Edge Function de avisos (hoje só vencimentos); até ela cobrir
 * reuniões, o lembrete é este, dentro do app — dito na tela.
 */
export function avisosAgenda<T extends ReuniaoAgenda>(
  reunioes: T[],
  agoraISO: string,
): { proxima: T | null; emBreve: T[]; esperandoConfirmacao: T[] } {
  const futuras = reunioes
    .filter((r) => r.status === 'agendada' && r.quando >= agoraISO)
    .sort((a, b) => a.quando.localeCompare(b.quando))
  const limite = new Date(new Date(agoraISO).getTime() + 24 * 60 * 60 * 1000).toISOString()
  return {
    proxima: futuras[0] ?? null,
    emBreve: futuras.filter((r) => r.quando <= limite),
    esperandoConfirmacao: futuras.filter((r) => r.confirmacao === 'pendente'),
  }
}

/* ---------- preparação automática da reunião (revisável) ---------- */

export interface EntradaPreparacao {
  nomeFamilia: string
  evolucao: LinhaEvolucao[]
  alertas: { titulo: string; descricao: string; urgencia: 'alta' | 'media' | 'baixa' }[]
  plano: { titulo: string; status: 'combinado' | 'cumprido' | 'atrasado' | 'cancelado' }[]
  vencidasQtd: number
  vencidasValor: number
  diasSemLancar: number | null
  honorariosAtrasados: number
}

export interface PreparacaoReuniao {
  mudancas: string[]
  alertas: string[]
  pauta: string
}

function sinal(valor: number): string {
  return valor > 0 ? `+${formatBRL(valor)}` : formatBRL(valor)
}

/**
 * Monta a preparação a partir dos dados remotos da ficha: o que mudou
 * desde o mês passado, os alertas de hoje e uma pauta em texto que o
 * consultor edita antes de salvar. Nada é enviado sozinho.
 */
export function prepararReuniao(entrada: EntradaPreparacao): PreparacaoReuniao {
  const linhas = entrada.evolucao
  const atual = linhas.at(-1)
  const anterior = linhas.at(-2)
  const mudancas: string[] = []

  if (atual && anterior && (anterior.receitaReal > 0 || anterior.despesaReal > 0)) {
    const diffResultado = arredondarCentavos(atual.resultadoReal - anterior.resultadoReal)
    mudancas.push(
      `Resultado: ${formatBRL(atual.resultadoReal)} em ${formatMesAno(atual.mes)} contra ${formatBRL(anterior.resultadoReal)} em ${formatMesAno(anterior.mes)} (${sinal(diffResultado)}).`,
    )
    const diffDespesa = arredondarCentavos(atual.despesaReal - anterior.despesaReal)
    if (Math.abs(diffDespesa) >= 1) {
      mudancas.push(
        `Gasto ${diffDespesa > 0 ? 'subiu' : 'caiu'} ${formatBRL(Math.abs(diffDespesa))} de um mês para o outro (${formatBRL(anterior.despesaReal)} → ${formatBRL(atual.despesaReal)}).`,
      )
    }
    const diffReceita = arredondarCentavos(atual.receitaReal - anterior.receitaReal)
    if (Math.abs(diffReceita) >= 1) {
      mudancas.push(
        `Entrada ${diffReceita > 0 ? 'subiu' : 'caiu'} ${formatBRL(Math.abs(diffReceita))} (${formatBRL(anterior.receitaReal)} → ${formatBRL(atual.receitaReal)}).`,
      )
    }
  } else if (atual) {
    mudancas.push(
      `Mês atual (${formatMesAno(atual.mes)}): entrou ${formatBRL(atual.receitaReal)}, saiu ${formatBRL(atual.despesaReal)}, resultado ${formatBRL(atual.resultadoReal)}. Ainda não há mês anterior comparável.`,
    )
  }
  if (atual && atual.tetoOrcamento > 0) {
    const pct = Math.round((atual.usoDoTeto ?? 0) * 100)
    mudancas.push(
      `Gasto do mês em ${pct}% do teto de orçamento (${formatBRL(atual.despesaReal)} de ${formatBRL(atual.tetoOrcamento)}).`,
    )
  }
  const cumpridos = entrada.plano.filter((p) => p.status === 'cumprido').length
  const atrasados = entrada.plano.filter((p) => p.status === 'atrasado').length
  const abertos = entrada.plano.filter((p) => p.status === 'combinado').length
  if (entrada.plano.length > 0) {
    mudancas.push(
      `Plano de ação: ${cumpridos} cumprido(s), ${abertos} em aberto${atrasados ? `, ${atrasados} atrasado(s)` : ''}.`,
    )
  }

  const alertas: string[] = entrada.alertas
    .filter((a) => a.urgencia !== 'baixa')
    .slice(0, 5)
    .map((a) => `${a.titulo} — ${a.descricao}`)
  if (entrada.vencidasQtd > 0 && !alertas.some((a) => a.toLowerCase().includes('vencid'))) {
    alertas.push(
      `${entrada.vencidasQtd} conta(s) vencida(s) somando ${formatBRL(entrada.vencidasValor)}.`,
    )
  }
  if (entrada.diasSemLancar != null && entrada.diasSemLancar >= 7) {
    alertas.push(`Faz ${entrada.diasSemLancar} dias sem lançar: conferir se os números estão atuais.`)
  }
  if (entrada.honorariosAtrasados > 0) {
    alertas.push(
      `Honorário atrasado de ${formatBRL(entrada.honorariosAtrasados)}: combinar o pagamento sem constranger.`,
    )
  }

  const pautaItens = [
    'Como foi o mês para vocês (o que pesou, o que aliviou)',
    ...mudancas.slice(0, 2).map((m) => `Olhar junto: ${m}`),
    ...alertas.slice(0, 3).map((a) => `Resolver: ${a}`),
    ...entrada.plano
      .filter((p) => p.status === 'combinado' || p.status === 'atrasado')
      .slice(0, 3)
      .map((p) => `Combinado em aberto: ${p.titulo}`),
    'Um próximo passo só, com prazo, até a próxima reunião',
  ]
  const pauta = pautaItens.map((item, i) => `${i + 1}. ${item}`).join('\n')

  return { mudancas, alertas, pauta }
}
