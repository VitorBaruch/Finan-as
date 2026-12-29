/**
 * Planos e travas de acesso (frente A — planos + confiança visível).
 *
 * Regra de ouro desta fase: **a cobrança está desligada**
 * (`COBRANCA_ATIVA = false`). Não existe checkout, não se pede cartão e
 * ninguém perde acesso ao que já usa hoje. Este módulo é o domínio
 * preparado para o futuro: catálogo aprovado, preços em centavos e a
 * função pura que decide o que cada plano libera *quando* a cobrança
 * existir. Nenhuma tela deve bloquear recurso com base nisto enquanto
 * `COBRANCA_ATIVA` for `false` — `resolverAcesso` devolve tudo liberado
 * nesse estado, de propósito.
 *
 * Antes de ligar a cobrança faltam, fora do código: CNPJ, emissão de
 * nota, política de reembolso/cancelamento publicada e revisão
 * jurídica. Ver `docs/planos-e-confianca.md`.
 */

/** Interruptor mestre. Só vira `true` com cobrança real publicada. */
export const COBRANCA_ATIVA = false

export type PlanoId =
  | 'essencial'
  | 'familia'
  | 'familia-conectada'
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
  // Família Conectada (futura — ainda não existe para vender).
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
 * Recursos que ainda não existem como produto. Mesmo com cobrança
 * ligada, fundador ou admin, `podeUsar` devolve `false`: não se vende
 * (nem se libera como se existisse) conexão bancária comercial que o
 * app não tem. O Pluggy de hoje é o Passport pessoal de cada um.
 */
export const RECURSOS_INDISPONIVEIS: readonly RecursoId[] = ['conexao-bancaria-comercial']

export type SituacaoPlano = 'gratis' | 'lista-de-espera' | 'em-breve'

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
  /** Itens de vitrine, em linguagem simples. */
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
    situacao: 'lista-de-espera',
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
    id: 'familia-conectada',
    nome: 'Família Conectada',
    resumo: 'Futuro: conexão bancária comercial, sem cada um precisar do próprio Passport.',
    situacao: 'em-breve',
    precoMensalCentavos: 3990,
    precoAnualCentavos: 35990,
    limitePessoas: 5,
    limiteFamilias: null,
    destaque: false,
    itens: [
      'Em breve — ainda não existe para contratar, e não vendemos o que não existe',
      'Previsto: tudo do Família',
      'Previsto: conexão bancária comercial integrada ao plano',
      'Hoje, conectar o banco continua pelo Pluggy Passport pessoal de cada um, no plano Família',
    ],
    recursos: [...RECURSOS_FAMILIA, 'conexao-bancaria-comercial'],
  },
  {
    id: 'consultor-inicial',
    nome: 'Consultor Inicial',
    resumo: 'Para quem acompanha as primeiras famílias.',
    situacao: 'lista-de-espera',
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
    situacao: 'lista-de-espera',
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
    situacao: 'lista-de-espera',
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

/** Beta fundador: primeiros 100, primeiro ano mais barato e preço travado. */
export const BETA_FUNDADOR = {
  vagas: 100,
  precoPrimeiroAnoCentavos: 9990,
  /** Preço do primeiro ano travado enquanto a assinatura for mantida. */
  precoTravadoEnquantoMantiver: true,
} as const

/** Teste do plano Família quando a cobrança existir: sem cartão. */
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
  // 'familia-conectada' entra aqui também: `recursosDe` filtra o recurso
  // ainda indisponível, então uma assinatura futura dela libera ao
  // menos tudo do Família — nunca menos do que a pessoa pagou.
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

/**
 * Lista de espera honesta: um e-mail que a própria pessoa manda.
 * Sem checkout, sem cartão, sem compromisso e sem prometer data ou
 * preço travado — o texto diz isso antes de a pessoa enviar.
 */
export function linkListaDeEspera(planoId: PlanoId, contato: string): string {
  const plano = planoPorId(planoId)
  const assunto = `Lista de espera — plano ${plano.nome} (Finanças da Família)`
  const corpo = [
    `Oi! Quero ser avisado(a) quando o plano ${plano.nome} puder ser contratado.`,
    '',
    'Sei que hoje a cobrança está desligada, que isto não é uma contratação,',
    'não reserva preço e não pede nenhum pagamento agora.',
  ].join('\n')
  return `mailto:${contato}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
}
