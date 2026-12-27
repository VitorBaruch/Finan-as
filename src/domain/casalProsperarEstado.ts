/**
 * Estado persistido do "Casal que prospera" (linha única, jsonb na nuvem,
 * RLS dono+família). Guarda o acordo e as decisões — nunca senhas, nunca
 * o detalhe do dinheiro livre (só o total), nunca recomendação de ativo.
 */

export type ArranjoCasal = 'junto' | 'hibrido' | 'separado'
export type CriterioRateio = 'proporcional' | 'meio-a-meio' | 'sobra-igual'

export interface VersaoConstituicao {
  versao: number
  criadaEm: string
  arranjo: ArranjoCasal
  criterioRateio: CriterioRateio
  dinheiroLivreCadaUm: number
  limiarDuasChaves: number
  despesasComuns: string
  revisaoEmEvento: string
  /** Nomes de quem aceitou esta versão. Vale quando os dois aceitaram. */
  aceites: string[]
}

export interface ItemMapaTransparencia {
  id: string
  pessoa: string
  tipo: 'conta' | 'investimento' | 'divida' | 'seguro' | 'previdencia' | 'documento' | 'outro'
  descricao: string
  instituicao: string
  /** 'total' = parceiro vê que existe e o total; 'detalhe' = vê a descrição completa. */
  visibilidade: 'total' | 'detalhe'
  beneficiario?: string
  ondeEsta?: string
}

export interface CompraDuasChaves {
  id: string
  descricao: string
  valor: number
  custoMensalExtra: number
  pedidaPor: string
  pedidaEm: string
  esperaAte: string
  aprovacoes: string[]
  status: 'aguardando' | 'aprovada' | 'recusada'
}

export interface AtaReuniao {
  id: string
  data: string
  apresentou: string
  decisoes: string[]
  tarefas: { texto: string; dono: string; prazo: string; feita: boolean }[]
}

export interface EstadoCasalProsperar {
  constituicoes: VersaoConstituicao[]
  /** Dinheiro livre: só total por pessoa no mês (detalhe nunca entra). */
  dinheiroLivreMes: string
  dinheiroLivreUsado: Record<string, number>
  dinheiroLivreAcumulado: Record<string, number>
  mapa: ItemMapaTransparencia[]
  compras: CompraDuasChaves[]
  reunioes: AtaReuniao[]
  /** Parâmetros editáveis (taxas mudam; nada fixo no código). */
  retornoSeguroLiquidoAnualPct: number
  margemDividaPct: number
  mesesReservaAlvo: number
  reservaAtual: number
  matchEmpregadorMensal: number
  protecao: { gastoReporMensal: number; anos: number; custosPontuais: number; segurosExistentes: number }
  aposentadoria: {
    rendaDesejadaMensal: number
    inssEstimadoA: number
    inssEstimadoB: number
    patrimonioAtual: number
    anosAteAposentar: number
    retornoRealAnualPct: number
    anosRenda: number
    rendaBrutaTributavelA: number
    rendaBrutaTributavelB: number
    aliquotaMarginalPct: number
    declaracaoCompletaA: boolean
    declaracaoCompletaB: boolean
  }
  eventoVida: { quedaRendaMensal: number; meses: number; custoUnico: number; custoRecorrenteMensal: number; beneficiosMensais: number }
  preCompromisso: { pctFuturo: number; ultimoAumento: number }
  cuidado: { pessoa: string; rendaPerdidaMensal: number; meses: number; pctCompensacao: number }
  revisaoFeita: Record<string, string>
  /** Sugestão de aula dispensada até esta data (não invasiva). */
  sugestaoDispensadaAte?: string
  atualizadoEm?: string
}

export const ESTADO_CASAL_PADRAO: EstadoCasalProsperar = {
  constituicoes: [],
  dinheiroLivreMes: '',
  dinheiroLivreUsado: {},
  dinheiroLivreAcumulado: {},
  mapa: [],
  compras: [],
  reunioes: [],
  retornoSeguroLiquidoAnualPct: 11.3,
  margemDividaPct: 2.5,
  mesesReservaAlvo: 6,
  reservaAtual: 0,
  matchEmpregadorMensal: 0,
  protecao: { gastoReporMensal: 0, anos: 3, custosPontuais: 0, segurosExistentes: 0 },
  aposentadoria: {
    rendaDesejadaMensal: 0, inssEstimadoA: 0, inssEstimadoB: 0, patrimonioAtual: 0,
    anosAteAposentar: 25, retornoRealAnualPct: 4, anosRenda: 25,
    rendaBrutaTributavelA: 0, rendaBrutaTributavelB: 0, aliquotaMarginalPct: 27.5,
    declaracaoCompletaA: false, declaracaoCompletaB: false,
  },
  eventoVida: { quedaRendaMensal: 0, meses: 6, custoUnico: 0, custoRecorrenteMensal: 0, beneficiosMensais: 0 },
  preCompromisso: { pctFuturo: 50, ultimoAumento: 0 },
  cuidado: { pessoa: '', rendaPerdidaMensal: 0, meses: 12, pctCompensacao: 20 },
  revisaoFeita: {},
}

export function constituicaoVigente(e: EstadoCasalProsperar): VersaoConstituicao | undefined {
  return [...e.constituicoes].reverse().find((v) => v.aceites.length >= 2)
}
export function constituicaoPendente(e: EstadoCasalProsperar): VersaoConstituicao | undefined {
  const ultima = e.constituicoes[e.constituicoes.length - 1]
  return ultima && ultima.aceites.length < 2 ? ultima : undefined
}
