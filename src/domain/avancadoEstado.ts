import type { FaixaImposto } from './types'

/**
 * Estado único da frente "Usuário avançado" (investimentos, aposentadoria,
 * IRPF, proteção/sucessão, cenários, envelopes e alertas).
 *
 * Persistência: um objeto jsonb só — localStorage como cache local e, quando
 * logado, upsert em `public.avancado_estado` (ver src/cloud/avancado.ts e
 * supabase/migrations/20261227_avancado.sql). Nunca guarda senha nem número
 * completo de conta/apólice: documento é só "onde está" e "quem sabe".
 */

export type TipoInvestimento =
  | 'renda-fixa'
  | 'tesouro'
  | 'fundo'
  | 'acoes-fii'
  | 'previdencia'
  | 'poupanca'
  | 'outro'

export const ROTULO_TIPO_INVESTIMENTO: Record<TipoInvestimento, string> = {
  'renda-fixa': 'Renda fixa (CDB, LCI/LCA…)',
  tesouro: 'Tesouro Direto',
  fundo: 'Fundo',
  'acoes-fii': 'Ações / FII',
  previdencia: 'Previdência (PGBL/VGBL)',
  poupanca: 'Poupança',
  outro: 'Outro',
}

export interface InvestimentoAvancado {
  id: string
  nome: string
  tipo: TipoInvestimento
  instituicao: string
  /** Quanto saiu do bolso (soma dos aportes, sem rendimento). */
  valorAplicado: number
  /** Quanto vale hoje, atualizado à mão de vez em quando. */
  valorAtual: number
  /** Para que é esse dinheiro (reserva, aposentadoria, casa…). */
  objetivo: string
  /** ISO yyyy-MM-dd; vazio = sem vencimento. */
  vencimento: string
  dataAplicacao: string
}

export interface AposentadoriaAvancado {
  idadeAtual: number
  idadeAlvo: number
  /** Anos de renda depois de aposentar (longevidade planejada). */
  anosRenda: number
  rendaDesejadaMensal: number
  /** Salário de contribuição médio estimado (base do INSS estimado). */
  salarioContribuicaoMensal: number
  anosContribuicao: number
  tetoInssMensal: number
  pisoInssMensal: number
  /** Se > 0, usa este benefício em vez da estimativa automática. */
  inssManualMensal: number
  patrimonioAtual: number
  aporteAtualMensal: number
  /** Retorno real (acima da inflação), % ao ano. */
  retornoRealAnualPct: number
  rendaBrutaTributavelAnual: number
  aportePrevidenciaAnual: number
  declaracaoCompleta: boolean
  aliquotaMarginalPct: number
  /** Anos aportando na previdência até o resgate simulado. */
  anosAportePrevidencia: number
  /** Alíquota estimada no resgate (tabela regressiva pode chegar a 10%). */
  aliquotaResgatePct: number
}

export interface IrpfAvancado {
  /** Ano das tabelas/premissas usadas — sempre rotulado na tela. */
  anoReferencia: number
  rendaTributavelAnual: number
  inssAnual: number
  dependentes: number
  deducaoDependenteAnual: number
  saudeAnual: number
  educacaoAnual: number
  /** Teto de educação por pessoa (você + cada dependente). */
  limiteEducacaoPorPessoa: number
  pgblAnual: number
  outrasDeducoes: number
  descontoSimplificadoPct: number
  tetoDescontoSimplificado: number
  irRetidoFonteAnual: number
  /** Faixas anuais parametrizadas (editáveis; confira a tabela do ano). */
  faixasAnuais: FaixaImposto[]
  ganhoCapital: {
    valorVenda: number
    custoAquisicao: number
    aliquotaPct: number
    isento: boolean
  }
  carneLeao: {
    receitaMensalFreelance: number
    despesasLivroCaixaMensal: number
    inssMensal: number
  }
}

export type TipoSeguro = 'vida' | 'invalidez' | 'saude' | 'auto' | 'residencial' | 'outro'

export const ROTULO_TIPO_SEGURO: Record<TipoSeguro, string> = {
  vida: 'Vida',
  invalidez: 'Invalidez',
  saude: 'Saúde',
  auto: 'Auto',
  residencial: 'Residencial',
  outro: 'Outro',
}

export interface SeguroAvancado {
  id: string
  tipo: TipoSeguro
  seguradora: string
  /** Quem está coberto. */
  pessoa: string
  capital: number
  premioMensal: number
  beneficiario: string
  /** ISO yyyy-MM-dd; vazio = sem vencimento conhecido. */
  vencimento: string
}

export interface BemAvancado {
  id: string
  nome: string
  tipo: string
  valor: number
  ondeEsta: string
  beneficiario: string
}

export interface DocumentoAvancado {
  id: string
  nome: string
  /** Onde está (pasta, gaveta, nuvem) — nunca a senha. */
  ondeEsta: string
  quemSabe: string
}

export interface ProtecaoAvancado {
  seguros: SeguroAvancado[]
  bens: BemAvancado[]
  documentos: DocumentoAvancado[]
  /** Quanto a família precisa por mês se a renda principal faltar. */
  necessidadeMensalFamilia: number
  rendaQuemFicaMensal: number
  anosDependencia: number
  dividasAQuitar: number
  custosFinais: number
  recursosDisponiveis: number
}

export interface CenariosAvancado {
  emprego: {
    salarioAtual: number
    beneficiosAtual: number
    salarioNovo: number
    beneficiosNovo: number
    custoExtraMensal: number
    custoUnicoTroca: number
    mesesSemRenda: number
    mesesAvaliacao: number
  }
  imovel: {
    valorImovel: number
    entrada: number
    taxaFinanciamentoAnualPct: number
    anosFinanciamento: number
    aluguelMensal: number
    reajusteAluguelAnualPct: number
    valorizacaoImovelAnualPct: number
    custosCompraPct: number
    retornoInvestimentoAnualPct: number
  }
  filho: {
    custoUnico: number
    custoMensal: number
    anosCusto: number
    quedaRendaMensal: number
    mesesQuedaRenda: number
    beneficioMensal: number
    reservaAtual: number
  }
  empresa: {
    investimentoInicial: number
    receitaMensalEsperada: number
    custosMensais: number
    rendaAtualASubstituir: number
    mesesParaEmplacar: number
    reservaAtual: number
  }
}

export interface EnvelopeAvancado {
  id: string
  nome: string
  limiteMensal: number
  /** Categoria do plano de contas que alimenta o gasto (opcional). */
  categoriaId?: number
}

export interface EstadoAvancado {
  versao: 1
  investimentos: InvestimentoAvancado[]
  aposentadoria: AposentadoriaAvancado
  irpf: IrpfAvancado
  protecao: ProtecaoAvancado
  cenarios: CenariosAvancado
  envelopes: EnvelopeAvancado[]
  alertas: {
    /** Alerta quando o mês passa da média + este percentual. */
    sensibilidadePct: number
    /** Diferença mínima em R$ para valer o alerta. */
    minimoReais: number
    /** Meses anteriores completos usados como base da média. */
    mesesBase: number
  }
  atualizadoEm?: string
}

/**
 * Tabelas de partida (referência 2025, anualizadas a partir da mensal).
 * São premissas editáveis, não fonte oficial: a tela rotula o ano e pede
 * para conferir a tabela vigente antes de decidir.
 */
export const FAIXAS_IRPF_ANUAIS_2025: FaixaImposto[] = [
  { ateValor: 27110.4, aliquota: 0 },
  { ateValor: 33919.8, aliquota: 0.075 },
  { ateValor: 45012.6, aliquota: 0.15 },
  { ateValor: 55976.16, aliquota: 0.225 },
  { ateValor: null, aliquota: 0.275 },
]

export const ESTADO_AVANCADO_PADRAO: EstadoAvancado = {
  versao: 1,
  investimentos: [],
  aposentadoria: {
    idadeAtual: 30,
    idadeAlvo: 60,
    anosRenda: 25,
    rendaDesejadaMensal: 0,
    salarioContribuicaoMensal: 0,
    anosContribuicao: 10,
    tetoInssMensal: 8157.41,
    pisoInssMensal: 1518,
    inssManualMensal: 0,
    patrimonioAtual: 0,
    aporteAtualMensal: 0,
    retornoRealAnualPct: 4,
    rendaBrutaTributavelAnual: 0,
    aportePrevidenciaAnual: 0,
    declaracaoCompleta: false,
    aliquotaMarginalPct: 27.5,
    anosAportePrevidencia: 20,
    aliquotaResgatePct: 10,
  },
  irpf: {
    anoReferencia: 2025,
    rendaTributavelAnual: 0,
    inssAnual: 0,
    dependentes: 0,
    deducaoDependenteAnual: 2275.08,
    saudeAnual: 0,
    educacaoAnual: 0,
    limiteEducacaoPorPessoa: 3561.5,
    pgblAnual: 0,
    outrasDeducoes: 0,
    descontoSimplificadoPct: 20,
    tetoDescontoSimplificado: 16754.34,
    irRetidoFonteAnual: 0,
    faixasAnuais: FAIXAS_IRPF_ANUAIS_2025,
    ganhoCapital: { valorVenda: 0, custoAquisicao: 0, aliquotaPct: 15, isento: false },
    carneLeao: { receitaMensalFreelance: 0, despesasLivroCaixaMensal: 0, inssMensal: 0 },
  },
  protecao: {
    seguros: [],
    bens: [],
    documentos: [],
    necessidadeMensalFamilia: 0,
    rendaQuemFicaMensal: 0,
    anosDependencia: 10,
    dividasAQuitar: 0,
    custosFinais: 0,
    recursosDisponiveis: 0,
  },
  cenarios: {
    emprego: {
      salarioAtual: 0, beneficiosAtual: 0, salarioNovo: 0, beneficiosNovo: 0,
      custoExtraMensal: 0, custoUnicoTroca: 0, mesesSemRenda: 0, mesesAvaliacao: 24,
    },
    imovel: {
      valorImovel: 0, entrada: 0, taxaFinanciamentoAnualPct: 10.5, anosFinanciamento: 30,
      aluguelMensal: 0, reajusteAluguelAnualPct: 5, valorizacaoImovelAnualPct: 4,
      custosCompraPct: 5, retornoInvestimentoAnualPct: 8,
    },
    filho: {
      custoUnico: 0, custoMensal: 0, anosCusto: 18, quedaRendaMensal: 0,
      mesesQuedaRenda: 6, beneficioMensal: 0, reservaAtual: 0,
    },
    empresa: {
      investimentoInicial: 0, receitaMensalEsperada: 0, custosMensais: 0,
      rendaAtualASubstituir: 0, mesesParaEmplacar: 12, reservaAtual: 0,
    },
  },
  envelopes: [],
  alertas: { sensibilidadePct: 50, minimoReais: 100, mesesBase: 6 },
}

/** Completa um estado parcial/antigo com os padrões, seção por seção. */
export function normalizarEstadoAvancado(bruto: unknown): EstadoAvancado {
  const e = (bruto && typeof bruto === 'object' ? bruto : {}) as Partial<EstadoAvancado>
  const p = ESTADO_AVANCADO_PADRAO
  const cen = (e.cenarios ?? {}) as Partial<CenariosAvancado>
  return {
    versao: 1,
    investimentos: Array.isArray(e.investimentos) ? e.investimentos : [],
    aposentadoria: { ...p.aposentadoria, ...(e.aposentadoria ?? {}) },
    irpf: {
      ...p.irpf,
      ...(e.irpf ?? {}),
      ganhoCapital: { ...p.irpf.ganhoCapital, ...(e.irpf?.ganhoCapital ?? {}) },
      carneLeao: { ...p.irpf.carneLeao, ...(e.irpf?.carneLeao ?? {}) },
      faixasAnuais:
        Array.isArray(e.irpf?.faixasAnuais) && e.irpf.faixasAnuais.length > 0
          ? e.irpf.faixasAnuais
          : p.irpf.faixasAnuais,
    },
    protecao: {
      ...p.protecao,
      ...(e.protecao ?? {}),
      seguros: Array.isArray(e.protecao?.seguros) ? e.protecao.seguros : [],
      bens: Array.isArray(e.protecao?.bens) ? e.protecao.bens : [],
      documentos: Array.isArray(e.protecao?.documentos) ? e.protecao.documentos : [],
    },
    cenarios: {
      emprego: { ...p.cenarios.emprego, ...(cen.emprego ?? {}) },
      imovel: { ...p.cenarios.imovel, ...(cen.imovel ?? {}) },
      filho: { ...p.cenarios.filho, ...(cen.filho ?? {}) },
      empresa: { ...p.cenarios.empresa, ...(cen.empresa ?? {}) },
    },
    envelopes: Array.isArray(e.envelopes) ? e.envelopes : [],
    alertas: { ...p.alertas, ...(e.alertas ?? {}) },
    atualizadoEm: e.atualizadoEm,
  }
}

export const AVISO_ESTIMATIVA =
  'Estimativa com as premissas mostradas na tela — não é promessa de rendimento nem recomendação. Confira os números antes de decidir.'
