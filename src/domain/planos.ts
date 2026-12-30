/**
 * Planos e travas de acesso — catálogo INTERNO, sem promessa pública.
 *
 * Decisão do dono (29/12/2026): cobrança, CNPJ/nota e loja ficam para
 * depois, sem previsão; conexão bancária comercial está fora do
 * produto (o banco conectado de hoje é o Pluggy Passport pessoal de
 * cada um). Por isso não há plano disso no catálogo, não há fila de
 * aviso e a página de Planos não mostra preço nem botão de aviso —
 * ela só conta o uso atual: gratuito, tudo que existe liberado.
 *
 * Regra de ouro: **a cobrança está desligada**
 * (`COBRANCA_ATIVA = false`). Não existe checkout, não se pede cartão e
 * ninguém perde acesso ao que já usa hoje. Os preços abaixo são só
 * referência interna guardada para uma decisão futura; não são oferta,
 * não reservam preço e nenhuma tela deve exibi-los como promessa.
 * Nenhuma tela deve bloquear recurso com base nisto enquanto
 * `COBRANCA_ATIVA` for `false` — `resolverAcesso` devolve tudo liberado
 * nesse estado, de propósito.
 *
 * Antes de qualquer cobrança um dia existir faltam, fora do código:
 * CNPJ, emissão de nota, política de reembolso/cancelamento publicada
 * e revisão jurídica — e uma decisão nova do dono. Ver
 * `docs/planos-e-confianca.md`.
 */

/** Interruptor mestre. Só vira `true` com cobrança real publicada. */
export const COBRANCA_ATIVA = false

export type PlanoId =
  | 'essencial'
  | 'familia'
  | 'consultor-inicial'
  | 'consultor-profissional'
  | 'consultor-escritorio'

export type RecursoId =
  // Sempre grátis, em qualquer plano (inclusive sem plano).
  | 'seguranca'
  | 'mfa'
  | 'exportar-dados'
  | 'excluir-conta'
  | 'privacidade'
  // Essencial (grátis).
  | 'lancamentos-ilimitados'
  | 'lancamento-manual'
  | 'orcamento'
  | 'vencimentos'
  | 'metas'
  | 'importar-ofx-csv'
  | 'demonstracao'
  | 'academia-basica'
  // Família.
  | 'familia-compartilhada'
  | 'casal'
  | 'conta-privada'
  | 'permissoes'
  | 'pluggy-passport-proprio'
  | 'notificacoes-android'
  | 'lancamento-voz'
  | 'lancamento-foto'
  | 'widgets'
  | 'assinaturas'
  | 'contas-esperadas'
  | 'cartoes'
  | 'pareamento-contas'
  | 'caca-vazamentos'
  | 'ponto'
  | 'freelance'
  | 'prestador'
  | 'investimentos'
  | 'dividas'
  | 'relatorios'
  | 'folego'
  | 'academia-completa'
  | 'mcp-com-aprovacao'
  | 'backup'
  | 'alertas'
  // Fora do produto por decisão do dono (29/12/2026): conexão bancária
  // comercial não é plano, não tem preço e não está à venda. O id fica
  // só como trava — `podeUsar` devolve sempre `false` para ele.
  | 'conexao-bancaria-comercial'
  // Consultor.
  | 'painel-consultor'

/** Segurança, exportar, excluir, MFA e privacidade nunca são pagos. */
export const RECURSOS_SEMPRE_GRATIS: readonly RecursoId[] = [
  'seguranca',
  'mfa',
  'exportar-dados',
  'excluir-conta',
  'privacidade',
]

const RECURSOS_ESSENCIAL: readonly RecursoId[] = [
  ...RECURSOS_SEMPRE_GRATIS,
  'lancamentos-ilimitados',
  'lancamento-manual',
  'orcamento',
  'vencimentos',
  'metas',
  'importar-ofx-csv',
  'demonstracao',
  'academia-basica',
]

const RECURSOS_FAMILIA: readonly RecursoId[] = [
  ...RECURSOS_ESSENCIAL,
  'familia-compartilhada',
  'casal',
  'conta-privada',
  'permissoes',
  'pluggy-passport-proprio',
  'notificacoes-android',
  'lancamento-voz',
  'lancamento-foto',
  'widgets',
  'assinaturas',
  'contas-esperadas',
  'cartoes',
  'pareamento-contas',
  'caca-vazamentos',
  'ponto',
  'freelance',
  'prestador',
  'investimentos',
  'dividas',
  'relatorios',
  'folego',
  'academia-completa',
  'mcp-com-aprovacao',
  'backup',
  'alertas',
]

const RECURSOS_CONSULTOR: readonly RecursoId[] = [...RECURSOS_FAMILIA, 'painel-consultor']

/**
 * Recursos fora do produto. Mesmo com cobrança ligada, fundador ou
 * admin, `podeUsar` devolve `false`: conexão bancária comercial não
 * existe aqui e não é prometida. O Pluggy de hoje é o Passport
 * pessoal de cada um, somente leitura, das próprias contas.
 */
export const RECURSOS_INDISPONIVEIS: readonly RecursoId[] = ['conexao-bancaria-comercial']

/** 'nao-contratavel': referência interna, sem oferta, preço público nem previsão. */
export type SituacaoPlano = 'gratis' | 'nao-contratavel'

export interface Plano {
  id: PlanoId
  nome: string
  /** Para quem é, em uma frase. */
  resumo: string
  situacao: SituacaoPlano
  /** Centavos; `null` no grátis. */
  precoMensalCentavos: number | null
  precoAnualCentavos: number | null
  /** Pessoas na mesma família (planos de família). */
  limitePessoas: number | null
  /** Famílias vinculadas (planos de consultor). */
  limiteFamilias: number | null
  destaque: boolean
  /** Itens de referência interna, em linguagem simples. */
  itens: readonly string[]
  recursos: readonly RecursoId[]
}

export const PLANOS: readonly Plano[] = [
  {
    id: 'essencial',
    nome: 'Essencial',
    resumo: 'Para uma pessoa organizar o próprio dinheiro, sem pagar nada.',
    situacao: 'gratis',
    precoMensalCentavos: null,
    precoAnualCentavos: null,
    limitePessoas: 1,
    limiteFamilias: null,
    destaque: false,
    itens: [
      '1 pessoa, lançamentos ilimitados',
      'Lançamento manual, orçamento, vencimentos e metas',
      'Importar extrato OFX/CSV',
      'Demonstração com família fictícia, isolada dos seus dados',
      'Academia básica para aprender o essencial',
      'Segurança, MFA, exportar, excluir e privacidade sempre grátis',
    ],
    recursos: RECURSOS_ESSENCIAL,
  },
  {
    id: 'familia',
    nome: 'Família',
    resumo: 'O plano principal da casa: todo mundo junto, cada um com seu login.',
    situacao: 'nao-contratavel',
    precoMensalCentavos: 2490,
    precoAnualCentavos: 19990,
    limitePessoas: 5,
    limiteFamilias: null,
    destaque: true,
    itens: [
      'Até 5 pessoas: família e casal, conta privada e permissões (só vê ou vê e lança)',
      'Banco conectado pelo seu próprio Pluggy Passport, somente leitura',
      'Notificações no Android, lançamento por voz e por foto, widgets',
      'Assinaturas, contas esperadas, cartões, pareamento de contas e caça-vazamentos',
      'Ponto, freelance e prestador de serviço',
      'Investimentos, dívidas, relatórios, fôlego do mês e Academia completa',
      'IA conectada (MCP) só com a sua aprovação em cada escrita',
      'Backup e alertas',
      'Tudo do Essencial, incluindo segurança/exportar/excluir sempre grátis',
    ],
    recursos: RECURSOS_FAMILIA,
  },
  {
    id: 'consultor-inicial',
    nome: 'Consultor Inicial',
    resumo: 'Para quem acompanha as primeiras famílias.',
    situacao: 'nao-contratavel',
    precoMensalCentavos: 7990,
    precoAnualCentavos: null,
    limitePessoas: null,
    limiteFamilias: 10,
    destaque: false,
    itens: [
      'Até 10 famílias vinculadas, sempre com consentimento revogável de cada uma',
      'Painel do Consultor completo',
      'Família vinculada a consultor pagante ganha o plano Família, sem pagar duas vezes',
    ],
    recursos: RECURSOS_CONSULTOR,
  },
  {
    id: 'consultor-profissional',
    nome: 'Consultor Profissional',
    resumo: 'Para consultor com carteira em crescimento.',
    situacao: 'nao-contratavel',
    precoMensalCentavos: 14990,
    precoAnualCentavos: null,
    limitePessoas: null,
    limiteFamilias: 30,
    destaque: false,
    itens: [
      'Até 30 famílias vinculadas, sempre com consentimento revogável de cada uma',
      'Painel do Consultor completo',
      'Família vinculada a consultor pagante ganha o plano Família, sem pagar duas vezes',
    ],
    recursos: RECURSOS_CONSULTOR,
  },
  {
    id: 'consultor-escritorio',
    nome: 'Consultor Escritório',
    resumo: 'Para escritório ou equipe de consultoria.',
    situacao: 'nao-contratavel',
    precoMensalCentavos: 29990,
    precoAnualCentavos: null,
    limitePessoas: null,
    limiteFamilias: 100,
    destaque: false,
    itens: [
      'Até 100 famílias vinculadas, sempre com consentimento revogável de cada uma',
      'Acima de 100: R$ 2,90 por família ativa a mais, por mês',
      'Painel do Consultor completo',
      'Família vinculada a consultor pagante ganha o plano Família, sem pagar duas vezes',
    ],
    recursos: RECURSOS_CONSULTOR,
  },
]

export function planoPorId(id: PlanoId): Plano {
  const plano = PLANOS.find((p) => p.id === id)
  if (!plano) throw new Error(`Plano desconhecido: ${id}`)
  return plano
}

/** Referência interna antiga de preço de lançamento — não é oferta nem promessa pública. */
export const BETA_FUNDADOR = {
  vagas: 100,
  precoPrimeiroAnoCentavos: 9990,
  /** Preço do primeiro ano travado enquanto a assinatura for mantida. */
  precoTravadoEnquantoMantiver: true,
} as const

/** Referência interna de teste sem cartão — não é promessa pública. */
export const TESTE_GRATIS = { dias: 14, pedeCartao: false } as const

/** Acima do limite do Escritório, por família ativa a mais no mês. */
export const CONSULTOR_FAMILIA_EXTRA_CENTAVOS = 290

export function formatarPrecoCentavos(centavos: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100)
}

/** Economia do anual contra 12× o mensal, em % arredondado; `null` sem os dois preços. */
export function economiaAnualPct(plano: Plano): number | null {
  if (plano.precoMensalCentavos == null || plano.precoAnualCentavos == null) return null
  const dozeMeses = plano.precoMensalCentavos * 12
  if (dozeMeses <= 0) return null
  return Math.round((1 - plano.precoAnualCentavos / dozeMeses) * 100)
}

/**
 * Preço mensal do consultor para N famílias ativas, no degrau mais
 * barato que cobre N; acima de 100, Escritório + R$ 2,90 por família
 * ativa a mais. Só vale quando a cobrança existir.
 */
export function precoConsultorMensalCentavos(familiasAtivas: number): number {
  const n = Math.max(0, Math.floor(familiasAtivas))
  const degraus = PLANOS.filter((p) => p.limiteFamilias != null && p.precoMensalCentavos != null)
  for (const degrau of degraus) {
    if (n <= (degrau.limiteFamilias as number)) return degrau.precoMensalCentavos as number
  }
  const escritorio = planoPorId('consultor-escritorio')
  const extras = n - (escritorio.limiteFamilias as number)
  return (escritorio.precoMensalCentavos as number) + extras * CONSULTOR_FAMILIA_EXTRA_CENTAVOS
}

/** Degrau de consultor que cobre N famílias (`null` acima do Escritório = Escritório + extras). */
export function planoConsultorPara(familiasAtivas: number): PlanoId {
  const n = Math.max(0, Math.floor(familiasAtivas))
  if (n <= 10) return 'consultor-inicial'
  if (n <= 30) return 'consultor-profissional'
  return 'consultor-escritorio'
}

export interface ContextoAcesso {
  /** Plano assinado, quando a cobrança existir. */
  planoAtual?: PlanoId | null
  /** Conta fundadora/dona do projeto: nunca é travada. */
  fundador?: boolean
  /** Administração do app: nunca é travada. */
  admin?: boolean
  /**
   * Acesso atual preservado (quem já usa antes da cobrança, ex.:
   * Vitor e Nicole): mantém o Família sem pagar. Quem liga a cobrança
   * marca isto nas contas existentes antes de qualquer trava.
   */
  acessoLegado?: boolean
  /** Fim do teste grátis (ISO), quando houver. */
  testeAte?: string | null
  /** Família vinculada a um consultor pagante ganha o Família. */
  consultorPaganteVinculado?: boolean
  /** Só para testes/futuro; o padrão é o interruptor do módulo. */
  cobrancaAtiva?: boolean
  /** Só para testes; o padrão é agora. */
  agora?: Date
}

export type OrigemAcesso =
  | 'cobranca-desligada'
  | 'fundador'
  | 'admin'
  | 'legado'
  | 'assinatura'
  | 'teste'
  | 'consultor'
  | 'essencial'

export interface AcessoResolvido {
  planoEfetivo: PlanoId
  origem: OrigemAcesso
  /** Recursos liberados (nunca inclui os indisponíveis). */
  recursos: ReadonlySet<RecursoId>
}

function recursosDe(plano: PlanoId): ReadonlySet<RecursoId> {
  return new Set(planoPorId(plano).recursos.filter((r) => !RECURSOS_INDISPONIVEIS.includes(r)))
}

function tudoLiberado(): ReadonlySet<RecursoId> {
  return recursosDe('consultor-escritorio')
}

/**
 * Decide o acesso sem bloquear o uso atual.
 *
 * Ordem: cobrança desligada (tudo liberado, como hoje) → fundador →
 * admin → acesso legado → assinatura → teste vigente → consultor
 * pagante vinculado → Essencial. Segurança/exportar/excluir/MFA/
 * privacidade estão em todos os degraus, inclusive no Essencial.
 */
export function resolverAcesso(ctx: ContextoAcesso = {}): AcessoResolvido {
  const cobrancaAtiva = ctx.cobrancaAtiva ?? COBRANCA_ATIVA
  if (!cobrancaAtiva) {
    return { planoEfetivo: 'familia', origem: 'cobranca-desligada', recursos: tudoLiberado() }
  }
  if (ctx.fundador) return { planoEfetivo: 'familia', origem: 'fundador', recursos: tudoLiberado() }
  if (ctx.admin) return { planoEfetivo: 'familia', origem: 'admin', recursos: tudoLiberado() }
  if (ctx.acessoLegado) return { planoEfetivo: 'familia', origem: 'legado', recursos: recursosDe('familia') }
  if (ctx.planoAtual && ctx.planoAtual !== 'essencial') {
    return { planoEfetivo: ctx.planoAtual, origem: 'assinatura', recursos: recursosDe(ctx.planoAtual) }
  }
  const agora = ctx.agora ?? new Date()
  if (ctx.testeAte && new Date(ctx.testeAte).getTime() > agora.getTime()) {
    return { planoEfetivo: 'familia', origem: 'teste', recursos: recursosDe('familia') }
  }
  if (ctx.consultorPaganteVinculado) {
    return { planoEfetivo: 'familia', origem: 'consultor', recursos: recursosDe('familia') }
  }
  return { planoEfetivo: 'essencial', origem: 'essencial', recursos: recursosDe('essencial') }
}

export function podeUsar(recurso: RecursoId, ctx: ContextoAcesso = {}): boolean {
  if (RECURSOS_INDISPONIVEIS.includes(recurso)) return false
  if (RECURSOS_SEMPRE_GRATIS.includes(recurso)) return true
  return resolverAcesso(ctx).recursos.has(recurso)
}

/** Plano mais barato que libera o recurso; `null` se sempre grátis ou indisponível. */
export function planoMinimoPara(recurso: RecursoId): PlanoId | null {
  if (RECURSOS_SEMPRE_GRATIS.includes(recurso)) return null
  if (RECURSOS_INDISPONIVEIS.includes(recurso)) return null
  const ordem: PlanoId[] = ['essencial', 'familia', 'consultor-inicial']
  return ordem.find((id) => planoPorId(id).recursos.includes(recurso)) ?? null
}
