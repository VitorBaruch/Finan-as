import type { Categoria, ContaFinanceira, Lancamento, RegraCategorizacao } from './types'
import { ehCategoriaReserva, montarFilaCategorizacao, type GrupoFilaCategorizacao } from './categorizacao'
import { centavosDe } from './assinaturas'
import { normalizarNome } from './revisaoDados'
import { diasEntre, hojeISO } from './format'

/**
 * Frescor do dado — idade, fonte e pendências, sem fingir tempo real.
 *
 * Pluggy atualiza cerca de uma vez por dia; notificação do banco adianta,
 * mas é provisória até conciliar. As tags abaixo são as MESMAS que
 * `src/nativo/notificacoesBanco.ts` grava (repetidas aqui como constantes
 * para o domínio continuar puro, sem importar Capacitor).
 */

export const TAG_ORIGEM_NOTIFICACAO_BANCO = 'notificacao-banco'
export const TAG_PROVISORIO_AGUARDANDO_PLUGGY = 'provisorio-aguardando-pluggy'
export const TAG_BANCO_CONECTADO = 'banco-conectado'

export type FonteDado = 'pluggy' | 'notificacao' | 'importacao' | 'manual' | 'desconhecida'
export type NivelFrescor = 'fresco' | 'atencao' | 'atrasado' | 'sem_dado'

export interface FonteAtualizacao {
  contaId?: number
  nome?: string
  fonte: FonteDado
  /** ISO datetime da última atualização conhecida; null/ausente = sem dado. */
  atualizadoEm?: string | null
  provisoria?: boolean
}

export interface FrescorFonte {
  contaId?: number
  nome: string
  fonte: FonteDado
  atualizadoEm: string | null
  /** Idade em horas (pode ser fracionária); null sem carimbo. */
  idadeHoras: number | null
  idadeDias: number | null
  nivel: NivelFrescor
  provisoria: boolean
  /** Carimbo no futuro (relógio do aparelho/banco): idade não é confiável. */
  carimboFuturo: boolean
  mensagem: string
}

export interface PendenciasCategorizacao {
  quantidadeLancamentos: number
  quantidadeGrupos: number
  totalCentavos: number
  maisAntigaISO: string | null
  grupos: GrupoFilaCategorizacao[]
}

export interface FrescorDados {
  agoraISO: string
  fontes: FrescorFonte[]
  /** Pior nível entre as fontes com carimbo (sem_dado se nenhuma). */
  nivelGeral: NivelFrescor
  /** Alguma fonte Pluggy passou do limite de atraso. */
  bancoAtrasado: boolean
  atualizadoEmMaisRecente: string | null
  atualizadoEmMaisAntigo: string | null
  /** Lançamentos provisórios de notificação aguardando conciliação. */
  provisorios: { quantidade: number; totalCentavos: number; maisAntigoISO: string | null }
  pendenciasCategorizacao: PendenciasCategorizacao
  mensagem: string
}

export interface EntradaFrescor {
  lancamentos: Lancamento[]
  contas?: ContaFinanceira[]
  categorias?: Categoria[]
  regras?: RegraCategorizacao[]
  /** Carimbos conhecidos por fonte/conta (ex.: última sincronização Pluggy). */
  fontes?: FonteAtualizacao[]
  /** Agora em ISO datetime; padrão: relógio atual. */
  agora?: string
  /** Horas até "atenção" / "atrasado". Padrão 36h / 96h (Pluggy ~1x/dia). */
  limiteAtencaoHoras?: number
  limiteAtrasoHoras?: number
  excluirPrivados?: boolean
}

/** Fonte provável de um lançamento, pelas tags/observação que o app já grava. */
export function fonteDoLancamento(l: Pick<Lancamento, 'tags' | 'observacao'>): {
  fonte: FonteDado
  provisoria: boolean
} {
  const tags = (l.tags ?? []).map((t) => t.trim().toLowerCase().replace(/^#/, ''))
  const obs = normalizarNome(l.observacao ?? '')
  if (tags.includes(TAG_PROVISORIO_AGUARDANDO_PLUGGY)) return { fonte: 'notificacao', provisoria: true }
  if (tags.includes(TAG_BANCO_CONECTADO) || obs.includes('pluggy')) {
    // Conciliado: origem pode ter sido notificação, mas o dado já é do banco.
    return { fonte: 'pluggy', provisoria: false }
  }
  if (tags.includes(TAG_ORIGEM_NOTIFICACAO_BANCO) || /capturado de notifica|notificacao do banco \(provisorio/.test(obs)) {
    return { fonte: 'notificacao', provisoria: true }
  }
  if (obs.includes('importado do extrato') || tags.includes('importado-extrato')) {
    return { fonte: 'importacao', provisoria: false }
  }
  return { fonte: 'manual', provisoria: false }
}

const ROTULO_FONTE: Record<FonteDado, string> = {
  pluggy: 'Banco conectado (Pluggy)',
  notificacao: 'Notificação do banco (provisória)',
  importacao: 'Extrato importado',
  manual: 'Lançamento manual',
  desconhecida: 'Fonte desconhecida',
}

export function rotuloFonte(fonte: FonteDado): string {
  return ROTULO_FONTE[fonte]
}

function nivelPorIdade(idadeHoras: number | null, atencao: number, atraso: number): NivelFrescor {
  if (idadeHoras == null) return 'sem_dado'
  if (idadeHoras <= atencao) return 'fresco'
  if (idadeHoras <= atraso) return 'atencao'
  return 'atrasado'
}

function mensagemFonte(f: Omit<FrescorFonte, 'mensagem'>): string {
  if (f.nivel === 'sem_dado') return `${f.nome}: sem carimbo de atualização conhecido.`
  if (f.carimboFuturo) return `${f.nome}: carimbo no futuro — confira o relógio do aparelho.`
  const idade = f.idadeHoras != null && f.idadeHoras < 48
    ? `${Math.max(0, Math.round(f.idadeHoras))}h`
    : `${f.idadeDias ?? 0} dia(s)`
  const provisoria = f.provisoria ? ' Dado provisório, aguardando conciliação com o banco.' : ''
  if (f.nivel === 'fresco') return `${f.nome}: atualizado há ${idade}.${provisoria}`
  if (f.nivel === 'atencao') return `${f.nome}: última atualização há ${idade}. Pode faltar movimento recente.${provisoria}`
  return `${f.nome}: atrasado há ${idade}. Não trate saldo/total como tempo real.${provisoria}`
}

export function avaliarFrescor(entrada: EntradaFrescor): FrescorDados {
  const agora = entrada.agora ?? new Date().toISOString()
  const agoraMs = new Date(agora).getTime()
  const limiteAtencao = entrada.limiteAtencaoHoras ?? 36
  const limiteAtraso = entrada.limiteAtrasoHoras ?? 96
  const lancamentos = entrada.lancamentos.filter((l) => !(entrada.excluirPrivados && l.privadoDe))
  const contaPorId = new Map((entrada.contas ?? []).map((c) => [c.id, c]))

  // Fontes informadas vencem; sem nenhuma, deriva por conta do lançamento
  // mais recente (precisão de dia — a idade sai em dias, sem inventar hora).
  const fontesBrutas: FonteAtualizacao[] = entrada.fontes?.length
    ? entrada.fontes
    : derivarFontesPorConta(lancamentos, entrada.contas ?? [])

  const fontes: FrescorFonte[] = fontesBrutas.map((f) => {
    const nome = f.nome ?? (f.contaId != null ? contaPorId.get(f.contaId)?.nome : undefined) ?? rotuloFonte(f.fonte)
    const atualizadoEm = f.atualizadoEm && !Number.isNaN(new Date(f.atualizadoEm).getTime())
      ? f.atualizadoEm
      : null
    const idadeHoras = atualizadoEm ? (agoraMs - new Date(atualizadoEm).getTime()) / 3600000 : null
    const carimboFuturo = idadeHoras != null && idadeHoras < -1
    const base: Omit<FrescorFonte, 'mensagem'> = {
      contaId: f.contaId,
      nome,
      fonte: f.fonte,
      atualizadoEm,
      idadeHoras: idadeHoras == null ? null : Math.round(idadeHoras * 10) / 10,
      idadeDias: atualizadoEm ? Math.max(0, diasEntre(atualizadoEm.slice(0, 10), hojeISO(new Date(agoraMs)))) : null,
      nivel: carimboFuturo ? 'atencao' : nivelPorIdade(idadeHoras, limiteAtencao, limiteAtraso),
      provisoria: Boolean(f.provisoria) || f.fonte === 'notificacao',
      carimboFuturo,
    }
    return { ...base, mensagem: mensagemFonte(base) }
  })

  const ordemNivel: Record<NivelFrescor, number> = { fresco: 0, atencao: 1, atrasado: 2, sem_dado: 3 }
  const comCarimbo = fontes.filter((f) => f.atualizadoEm)
  const nivelGeral: NivelFrescor = comCarimbo.length
    ? comCarimbo.reduce((pior, f) => (ordemNivel[f.nivel] > ordemNivel[pior] ? f.nivel : pior), 'fresco' as NivelFrescor)
    : 'sem_dado'
  const carimbos = comCarimbo.map((f) => f.atualizadoEm!).sort()

  const provisoriosLista = lancamentos.filter((l) => fonteDoLancamento(l).provisoria)
  const pendencias = pendenciasCategorizacao(lancamentos, entrada.categorias ?? [], entrada.regras ?? [])

  const bancoAtrasado = fontes.some((f) => f.fonte === 'pluggy' && f.nivel === 'atrasado')
  const mensagem = bancoAtrasado
    ? 'Banco conectado atrasado: os totais podem não incluir movimentos recentes. O Pluggy atualiza cerca de uma vez por dia.'
    : nivelGeral === 'sem_dado'
      ? 'Sem carimbo de atualização conhecido: não dá para afirmar o quão recente é o dado.'
      : provisoriosLista.length > 0
        ? `${provisoriosLista.length} lançamento(s) provisório(s) de notificação aguardando conciliação com o banco.`
        : 'Dados dentro da janela esperada de atualização (não é tempo real).'

  return {
    agoraISO: agora,
    fontes: fontes.sort((a, b) => ordemNivel[b.nivel] - ordemNivel[a.nivel] || a.nome.localeCompare(b.nome, 'pt-BR')),
    nivelGeral,
    bancoAtrasado,
    atualizadoEmMaisRecente: carimbos[carimbos.length - 1] ?? null,
    atualizadoEmMaisAntigo: carimbos[0] ?? null,
    provisorios: {
      quantidade: provisoriosLista.length,
      totalCentavos: provisoriosLista.reduce((s, l) => s + centavosDe(l.valor), 0),
      maisAntigoISO: provisoriosLista.map((l) => l.data).sort()[0] ?? null,
    },
    pendenciasCategorizacao: pendencias,
    mensagem,
  }
}

function derivarFontesPorConta(lancamentos: Lancamento[], contas: ContaFinanceira[]): FonteAtualizacao[] {
  const porConta = new Map<number, Lancamento[]>()
  for (const l of lancamentos) {
    if (l.status !== 'realizado') continue
    porConta.set(l.contaId, [...(porConta.get(l.contaId) ?? []), l])
  }
  const fontes: FonteAtualizacao[] = []
  for (const [contaId, lista] of porConta) {
    const ordenados = [...lista].sort((a, b) => b.data.localeCompare(a.data))
    const recente = ordenados[0]
    const { fonte, provisoria } = fonteDoLancamento(recente)
    fontes.push({
      contaId,
      nome: contas.find((c) => c.id === contaId)?.nome,
      fonte,
      // Só a data do lançamento é conhecida: carimbo ao meio-dia do dia,
      // para a idade em dias não fingir precisão de hora.
      atualizadoEm: `${recente.data}T12:00:00`,
      provisoria,
    })
  }
  return fontes
}

/**
 * Pendências de categorização: reutiliza a fila existente
 * (`montarFilaCategorizacao`) quando há categorias; sem categorias, conta
 * direto o que está sem categoria ou na categoria de reserva.
 */
export function pendenciasCategorizacao(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  regras: RegraCategorizacao[] = [],
): PendenciasCategorizacao {
  if (categorias.length > 0) {
    const grupos = montarFilaCategorizacao({ lancamentos, categorias, regras })
    const ids = new Set(grupos.flatMap((g) => g.lancamentoIds))
    const itens = lancamentos.filter((l) => l.id != null && ids.has(l.id))
    return {
      quantidadeLancamentos: itens.length,
      quantidadeGrupos: grupos.length,
      totalCentavos: itens.reduce((s, l) => s + centavosDe(l.valor), 0),
      maisAntigaISO: itens.map((l) => l.data).sort()[0] ?? null,
      grupos,
    }
  }
  const nomePorId = new Map(categorias.map((c) => [c.id, c.nome]))
  const itens = lancamentos.filter(
    (l) =>
      l.tipo !== 'transferencia' &&
      (l.categoriaId == null || ehCategoriaReserva(nomePorId.get(l.categoriaId))),
  )
  return {
    quantidadeLancamentos: itens.length,
    quantidadeGrupos: 0,
    totalCentavos: itens.reduce((s, l) => s + centavosDe(l.valor), 0),
    maisAntigaISO: itens.map((l) => l.data).sort()[0] ?? null,
    grupos: [],
  }
}
