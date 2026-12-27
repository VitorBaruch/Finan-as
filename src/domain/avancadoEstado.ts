import type { FaixaImposto } from './types'
import {
  FAIXAS_IRRF_MENSAL_2026,
  REDUTOR_ANUAL_2026,
  REDUTOR_MENSAL_2026,
  type PremissasRedutor,
} from './clt'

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
  /**
   * Dedução por dependente no carnê-leão mensal (2026: R$ 189,59).
   * Opcional no tipo para estado antigo salvo sem o campo;
   * `normalizarEstadoAvancado` sempre preenche.
   */
  deducaoDependenteMensal?: number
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
  /** Tabela mensal real do IR (carnê-leão) — não é a anual dividida por 12. */
  faixasMensais?: FaixaImposto[]
  /** Redutor mensal da Lei 15.270/2025 (carnê-leão), premissas editáveis. */
  redutorMensal?: PremissasRedutor
  /** Redutor anual da Lei 15.270/2025 (declaração), premissas editáveis. */
  redutorAnual?: PremissasRedutor
  ganhoCapital: {
    valorVenda: number
    custoAquisicao: number
    /**
     * Legado: alíquota única antiga. Não é mais usada — o imposto é
     * progressivo por faixa (Lei 8.981/1995, art. 21), ver `faixas`.
     */
    aliquotaPct: number
    isento: boolean
    /** Faixas progressivas do ganho de capital (editáveis). */
    faixas?: FaixaImposto[]
  }
  carneLeao: {
    receitaMensalFreelance: number
    despesasLivroCaixaMensal: number
    inssMensal: number
    dependentes?: number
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
  /**
   * Anotações sobre as posições lidas do banco conectado (Pluggy):
   * objetivo por id da posição e pares manual×banco que a pessoa marcou
   * como investimentos diferentes (não são duplicidade). A posição em si
   * mora nas tabelas banco_*; aqui só a anotação da família.
   */
  investimentosBanco?: {
    objetivos: Record<string, string>
    paresDistintos: string[]
  }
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
 * Tabelas de partida. As de 2026 foram conferidas em 27/12/2026 (Receita
 * Federal, Tributação 2026; Lei 15.270/2025; Lei 8.981/1995, art. 21).
 * São premissas editáveis: a tela rotula o ano e pede para conferir a
 * tabela vigente antes de decidir. A de 2025 fica só para reconhecer e
 * migrar estado antigo que nunca foi editado.
 */
export const FAIXAS_IRPF_ANUAIS_2025: FaixaImposto[] = [
  { ateValor: 27110.4, aliquota: 0 },
  { ateValor: 33919.8, aliquota: 0.075 },
  { ateValor: 45012.6, aliquota: 0.15 },
  { ateValor: 55976.16, aliquota: 0.225 },
  { ateValor: null, aliquota: 0.275 },
]

/** IRPF ano-calendário 2026: base isenta até R$ 29.145,60. */
export const FAIXAS_IRPF_ANUAIS_2026: FaixaImposto[] = [
  { ateValor: 29145.6, aliquota: 0 },
  { ateValor: 33919.8, aliquota: 0.075 },
  { ateValor: 45012.6, aliquota: 0.15 },
  { ateValor: 55976.16, aliquota: 0.225 },
  { ateValor: null, aliquota: 0.275 },
]

/** Tabela mensal real de 2026 (carnê-leão/IRRF), base isenta R$ 2.428,80. */
export const FAIXAS_IR_MENSAIS_2026: FaixaImposto[] = FAIXAS_IRRF_MENSAL_2026

/** Ganho de capital (Lei 8.981/1995, art. 21): progressivo por faixa do lucro. */
export const FAIXAS_GANHO_CAPITAL: FaixaImposto[] = [
  { ateValor: 5000000, aliquota: 0.15 },
  { ateValor: 10000000, aliquota: 0.175 },
  { ateValor: 30000000, aliquota: 0.2 },
  { ateValor: null, aliquota: 0.225 },
]

/** Teto do desconto simplificado anual antigo (2025), só para migração. */
const TETO_DESCONTO_SIMPLIFICADO_2025 = 16754.34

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
    tetoInssMensal: 8475.55,
    pisoInssMensal: 1621,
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
    anoReferencia: 2026,
    rendaTributavelAnual: 0,
    inssAnual: 0,
    dependentes: 0,
    deducaoDependenteAnual: 2275.08,
    deducaoDependenteMensal: 189.59,
    saudeAnual: 0,
    educacaoAnual: 0,
    limiteEducacaoPorPessoa: 3561.5,
    pgblAnual: 0,
    outrasDeducoes: 0,
    descontoSimplificadoPct: 20,
    tetoDescontoSimplificado: 17640,
    irRetidoFonteAnual: 0,
    faixasAnuais: FAIXAS_IRPF_ANUAIS_2026,
    faixasMensais: FAIXAS_IR_MENSAIS_2026,
    redutorMensal: REDUTOR_MENSAL_2026,
    redutorAnual: REDUTOR_ANUAL_2026,
    ganhoCapital: {
      valorVenda: 0,
      custoAquisicao: 0,
      aliquotaPct: 15,
      isento: false,
      faixas: FAIXAS_GANHO_CAPITAL,
    },
    carneLeao: {
      receitaMensalFreelance: 0,
      despesasLivroCaixaMensal: 0,
      inssMensal: 0,
      dependentes: 0,
    },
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

function faixasIguais(a: FaixaImposto[] | undefined, b: FaixaImposto[]): boolean {
  return (
    Array.isArray(a) &&
    a.length === b.length &&
    a.every(
      (f, i) =>
        (f.ateValor == null && b[i].ateValor == null
          ? true
          : Math.abs((f.ateValor ?? NaN) - (b[i].ateValor ?? NaN)) < 0.005) &&
        Math.abs(f.aliquota - b[i].aliquota) < 1e-9,
    )
  )
}

/**
 * Completa um estado parcial/antigo com os padrões, seção por seção.
 *
 * Migração tributária 2025 → 2026: se o IRPF salvo ainda é o padrão 2025
 * (ano de referência 2025 e faixas anuais exatamente as do padrão antigo,
 * ou seja, o usuário nunca editou as tabelas), atualiza ano, faixas anuais
 * e o teto do desconto simplificado para 2026 — sem tocar em nenhuma
 * entrada do usuário (renda, deduções, ganho de capital, carnê-leão etc.).
 * Tabelas editadas à mão são preservadas como estão. O mesmo vale para
 * teto/piso do INSS da aposentadoria quando são os padrões de 2025.
 */
export function normalizarEstadoAvancado(bruto: unknown): EstadoAvancado {
  const e = (bruto && typeof bruto === 'object' ? bruto : {}) as Partial<EstadoAvancado>
  const p = ESTADO_AVANCADO_PADRAO
  const cen = (e.cenarios ?? {}) as Partial<CenariosAvancado>

  const aposentadoria = { ...p.aposentadoria, ...(e.aposentadoria ?? {}) }
  if (Math.abs(aposentadoria.tetoInssMensal - 8157.41) < 0.005) {
    aposentadoria.tetoInssMensal = p.aposentadoria.tetoInssMensal
  }
  if (Math.abs(aposentadoria.pisoInssMensal - 1518) < 0.005) {
    aposentadoria.pisoInssMensal = p.aposentadoria.pisoInssMensal
  }

  const irpfBruto = (e.irpf ?? {}) as Partial<IrpfAvancado>
  const eraPadrao2025 =
    irpfBruto.anoReferencia === 2025 &&
    faixasIguais(irpfBruto.faixasAnuais, FAIXAS_IRPF_ANUAIS_2025)
  const irpf: IrpfAvancado = {
    ...p.irpf,
    ...irpfBruto,
    ganhoCapital: {
      ...p.irpf.ganhoCapital,
      ...(irpfBruto.ganhoCapital ?? {}),
      faixas:
        Array.isArray(irpfBruto.ganhoCapital?.faixas) &&
        irpfBruto.ganhoCapital.faixas.length > 0
          ? irpfBruto.ganhoCapital.faixas
          : p.irpf.ganhoCapital.faixas,
    },
    carneLeao: { ...p.irpf.carneLeao, ...(irpfBruto.carneLeao ?? {}) },
    faixasAnuais:
      Array.isArray(irpfBruto.faixasAnuais) && irpfBruto.faixasAnuais.length > 0
        ? irpfBruto.faixasAnuais
        : p.irpf.faixasAnuais,
    // Estado antigo não tinha tabela mensal: em 2026 vale a tabela mensal
    // real; num ano anterior editado à mão, mantém a derivação antiga
    // (anual ÷ 12) para não trocar a premissa do usuário em silêncio.
    faixasMensais:
      Array.isArray(irpfBruto.faixasMensais) && irpfBruto.faixasMensais.length > 0
        ? irpfBruto.faixasMensais
        : irpfBruto.anoReferencia != null && irpfBruto.anoReferencia < 2026 && !eraPadrao2025
          ? (irpfBruto.faixasAnuais ?? p.irpf.faixasAnuais).map((f) => ({
              ateValor: f.ateValor == null ? null : Math.round((f.ateValor / 12) * 100) / 100,
              aliquota: f.aliquota,
            }))
          : p.irpf.faixasMensais,
    redutorMensal: { ...REDUTOR_MENSAL_2026, ...(irpfBruto.redutorMensal ?? {}) },
    redutorAnual: { ...REDUTOR_ANUAL_2026, ...(irpfBruto.redutorAnual ?? {}) },
  }
  if (eraPadrao2025) {
    irpf.anoReferencia = 2026
    irpf.faixasAnuais = FAIXAS_IRPF_ANUAIS_2026
    irpf.faixasMensais = FAIXAS_IR_MENSAIS_2026
    if (
      irpfBruto.tetoDescontoSimplificado == null ||
      Math.abs(irpfBruto.tetoDescontoSimplificado - TETO_DESCONTO_SIMPLIFICADO_2025) < 0.005
    ) {
      irpf.tetoDescontoSimplificado = p.irpf.tetoDescontoSimplificado
    }
  }

  const invBancoBruto = (e.investimentosBanco ?? {}) as {
    objetivos?: unknown
    paresDistintos?: unknown
  }
  const objetivosBanco: Record<string, string> = {}
  if (invBancoBruto.objetivos && typeof invBancoBruto.objetivos === 'object') {
    for (const [chave, valor] of Object.entries(
      invBancoBruto.objetivos as Record<string, unknown>,
    )) {
      if (typeof valor === 'string' && valor.trim()) objetivosBanco[chave] = valor
    }
  }

  return {
    versao: 1,
    investimentos: Array.isArray(e.investimentos) ? e.investimentos : [],
    investimentosBanco: {
      objetivos: objetivosBanco,
      paresDistintos: Array.isArray(invBancoBruto.paresDistintos)
        ? invBancoBruto.paresDistintos.filter(
            (v): v is string => typeof v === 'string' && v.includes('::'),
          )
        : [],
    },
    aposentadoria,
    irpf,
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
