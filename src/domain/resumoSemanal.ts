import { lancamentoVisivelPara, privadoDeLancamento } from './casalFamilia'
import { adicionarDias, chaveMes, formatBRL, formatDataCurta } from './format'
import { calcularProgressoOrcamentos, resumirOrcamentos } from './orcamento'
import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
  OrcamentoCategoria,
} from './types'

/**
 * Resumo da semana, no app: o que entrou, o que saiu, contas vencidas e
 * a vencer, assinaturas, orçamento do mês e UMA ação sugerida.
 *
 * Janela: últimos 7 dias (hoje inclusive) para entrou/saiu; próximos
 * 7 dias para contas a vencer. Transferência não é entrada nem saída.
 *
 * Privacidade: lançamento privado de outra pessoa nunca entra. O
 * privado da própria pessoa só entra quando `incluirPrivadoProprio`
 * (tela do app, para o dono); a versão de e-mail/compartilhar usa
 * `false` e não carrega nenhum privado — nem o do dono.
 *
 * O e-mail é só PREPARADO para o Brevo (payload pronto, sem chave e
 * sem enviar): quem envia um dia é o servidor, com o SMTP configurado
 * (docs/email-e-smtp.md e docs/resumo-semanal-brevo.md).
 */

export interface ContaDoResumo {
  descricao: string
  valor: number
  data: string
}

export interface ResumoSemanal {
  /** Janela do entrou/saiu (yyyy-MM-dd). */
  de: string
  ate: string
  entrou: number
  saiu: number
  saldoSemana: number
  lancamentosNaSemana: number
  vencidas: ContaDoResumo[]
  totalVencidas: number
  aVencer: ContaDoResumo[]
  totalAVencer: number
  assinaturas: {
    quantidade: number
    custoMensal: number
    proximas: ContaDoResumo[]
  }
  orcamento: {
    temOrcamento: boolean
    limiteTotal: number
    gastoTotal: number
    projetadoTotal: number
    categoriasEstouradas: string[]
    categoriasEmAtencao: string[]
  }
  /** Uma ação concreta, em português simples. */
  acaoSugerida: string
}

export interface EntradaResumoSemanal {
  lancamentos: Lancamento[]
  contas: ContaFinanceira[]
  categorias: Categoria[]
  orcamentos: OrcamentoCategoria[]
  recorrentes: LancamentoRecorrente[]
  hoje: string // yyyy-MM-dd
  usuarioId?: string | null
  incluirPrivadoProprio?: boolean
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100
}

export function montarResumoSemanal(entrada: EntradaResumoSemanal): ResumoSemanal {
  const { contas, categorias, hoje } = entrada
  const usuarioId = entrada.usuarioId ?? null
  const visiveis = entrada.lancamentos.filter((l) => {
    if (!lancamentoVisivelPara(contas, l, usuarioId)) return false
    if (!entrada.incluirPrivadoProprio && privadoDeLancamento(contas, l)) return false
    return true
  })

  const de = adicionarDias(hoje, -6)
  const ate = hoje
  const naSemana = visiveis.filter(
    (l) => l.status === 'realizado' && l.data >= de && l.data <= ate && l.tipo !== 'transferencia',
  )
  const entrou = arredondar(naSemana.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0))
  const saiu = arredondar(naSemana.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0))

  const limiteAVencer = adicionarDias(hoje, 7)
  const previstasDespesa = visiveis
    .filter((l) => l.status === 'previsto' && l.tipo === 'despesa')
    .sort((a, b) => a.data.localeCompare(b.data))
  const vencidas = previstasDespesa
    .filter((l) => l.data < hoje)
    .map((l) => ({ descricao: l.descricao, valor: l.valor, data: l.data }))
  const aVencer = previstasDespesa
    .filter((l) => l.data >= hoje && l.data <= limiteAVencer)
    .map((l) => ({ descricao: l.descricao, valor: l.valor, data: l.data }))

  // Assinatura = recorrente de despesa sem total de parcelas (indefinida).
  const assinaturasAtivas = entrada.recorrentes.filter(
    (r) => r.ativo && r.tipo === 'despesa' && r.totalParcelas == null,
  )
  const idsAssinatura = new Set(assinaturasAtivas.map((r) => r.id).filter((id) => id != null))
  const proximasAssinaturas = previstasDespesa
    .filter((l) => l.data >= hoje && l.data <= limiteAVencer && l.recorrenteId != null && idsAssinatura.has(l.recorrenteId))
    .map((l) => ({ descricao: l.descricao, valor: l.valor, data: l.data }))

  const progressos = calcularProgressoOrcamentos(entrada.orcamentos, categorias, visiveis, chaveMes(hoje))
  const resumoOrc = resumirOrcamentos(progressos)
  const nomeCategoria = (p: (typeof progressos)[number]) => p.categoria?.nome ?? 'Categoria'
  const categoriasEstouradas = progressos.filter((p) => p.status === 'estourado').map(nomeCategoria)
  const categoriasEmAtencao = progressos
    .filter((p) => p.status === 'atencao' || (p.status !== 'estourado' && p.statusProjetado === 'estourado'))
    .map(nomeCategoria)

  const totalVencidas = arredondar(vencidas.reduce((a, c) => a + c.valor, 0))
  const totalAVencer = arredondar(aVencer.reduce((a, c) => a + c.valor, 0))

  let acaoSugerida: string
  if (vencidas.length > 0) {
    acaoSugerida = `Resolva a conta vencida mais antiga: ${vencidas[0].descricao} (${formatBRL(vencidas[0].valor)}, venceu em ${formatDataCurta(vencidas[0].data)}). Pague no banco e marque como paga aqui, ou renegocie a data.`
  } else if (categoriasEstouradas.length > 0) {
    acaoSugerida = `Segure ${categoriasEstouradas[0]} até o fim do mês: essa categoria já passou do orçamento.`
  } else if (naSemana.length === 0) {
    acaoSugerida = 'Nenhum lançamento nesta semana: importe o extrato ou lance os gastos de hoje para o resumo voltar a enxergar sua semana.'
  } else if (aVencer.length > 0 && totalAVencer > Math.max(entrou - saiu, 0)) {
    acaoSugerida = `Separe ${formatBRL(totalAVencer)} para as contas dos próximos 7 dias (${aVencer.map((c) => c.descricao).slice(0, 3).join(', ')}).`
  } else if (entrou > saiu) {
    acaoSugerida = `A semana fechou positiva em ${formatBRL(entrou - saiu)}: considere guardar esse valor numa meta antes de ele virar gasto.`
  } else {
    acaoSugerida = 'Semana sob controle: confira os vencimentos dos próximos dias e siga lançando no dia.'
  }

  return {
    de,
    ate,
    entrou,
    saiu,
    saldoSemana: arredondar(entrou - saiu),
    lancamentosNaSemana: naSemana.length,
    vencidas,
    totalVencidas,
    aVencer,
    totalAVencer,
    assinaturas: {
      quantidade: assinaturasAtivas.length,
      custoMensal: arredondar(assinaturasAtivas.reduce((a, r) => a + r.valor, 0)),
      proximas: proximasAssinaturas,
    },
    orcamento: {
      temOrcamento: entrada.orcamentos.length > 0,
      limiteTotal: arredondar(resumoOrc.limiteTotal),
      gastoTotal: arredondar(resumoOrc.gastoTotal),
      projetadoTotal: arredondar(resumoOrc.projetadoTotal),
      categoriasEstouradas,
      categoriasEmAtencao,
    },
    acaoSugerida,
  }
}

/** Texto simples do resumo (copiar/compartilhar e corpo do e-mail). */
export function textoResumoSemanal(resumo: ResumoSemanal): string {
  const linhas = [
    `Resumo da semana (${formatDataCurta(resumo.de)} a ${formatDataCurta(resumo.ate)})`,
    `Entrou: ${formatBRL(resumo.entrou)} · Saiu: ${formatBRL(resumo.saiu)} · Saldo da semana: ${formatBRL(resumo.saldoSemana)}`,
  ]
  if (resumo.vencidas.length > 0) {
    linhas.push(`Contas vencidas: ${resumo.vencidas.length} (${formatBRL(resumo.totalVencidas)})`)
  }
  if (resumo.aVencer.length > 0) {
    linhas.push(
      `A vencer em 7 dias: ${resumo.aVencer.map((c) => `${c.descricao} ${formatBRL(c.valor)} (${formatDataCurta(c.data)})`).join('; ')}`,
    )
  } else {
    linhas.push('Nenhuma conta a vencer nos próximos 7 dias.')
  }
  if (resumo.assinaturas.quantidade > 0) {
    linhas.push(
      `Assinaturas ativas: ${resumo.assinaturas.quantidade} (${formatBRL(resumo.assinaturas.custoMensal)}/mês)`,
    )
  }
  if (resumo.orcamento.temOrcamento) {
    linhas.push(
      `Orçamento do mês: gasto ${formatBRL(resumo.orcamento.gastoTotal)} de ${formatBRL(resumo.orcamento.limiteTotal)}` +
        (resumo.orcamento.categoriasEstouradas.length > 0
          ? ` · estourado: ${resumo.orcamento.categoriasEstouradas.join(', ')}`
          : ''),
    )
  }
  linhas.push(`Ação sugerida: ${resumo.acaoSugerida}`)
  return linhas.join('\n')
}

export interface EmailResumoSemanalBrevo {
  /** Payload no formato da API transacional do Brevo. NÃO é enviado daqui. */
  payload: {
    sender: { name: string; email: string }
    to: { email: string; name?: string }[]
    subject: string
    textContent: string
    htmlContent: string
    tags: string[]
  }
  /** O que falta para um dia enviar de verdade (servidor, nunca o app). */
  pendencias: string[]
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Prepara o e-mail do resumo para o Brevo, sem enviar e sem chave.
 * Remetente/destinatário vêm de quem chamar (servidor); aqui são só
 * marcadores. A versão de e-mail deve ser montada com
 * `incluirPrivadoProprio: false`.
 */
export function prepararEmailResumoSemanalBrevo(
  resumo: ResumoSemanal,
  opcoes: { remetenteEmail?: string; destinatarioEmail?: string; nome?: string } = {},
): EmailResumoSemanalBrevo {
  const texto = textoResumoSemanal(resumo)
  const assunto = `Seu resumo da semana: entrou ${formatBRL(resumo.entrou)}, saiu ${formatBRL(resumo.saiu)}`
  const html = [
    '<div style="font-family:system-ui,sans-serif;color:#1c1c28;max-width:560px">',
    `<h2 style="margin:0 0 12px">Resumo da semana</h2>`,
    ...texto
      .split('\n')
      .slice(1)
      .map((linha) => `<p style="margin:0 0 8px">${escaparHtml(linha)}</p>`),
    '<p style="color:#6b6b7b;font-size:13px">Finanças da Família — resumo automático. Nada aqui move dinheiro.</p>',
    '</div>',
  ].join('')
  return {
    payload: {
      sender: { name: 'Finanças da Família', email: opcoes.remetenteEmail ?? 'REMETENTE_VERIFICADO_NO_BREVO' },
      to: [{ email: opcoes.destinatarioEmail ?? 'EMAIL_DA_PESSOA', ...(opcoes.nome ? { name: opcoes.nome } : {}) }],
      subject: assunto,
      textContent: texto,
      htmlContent: html,
      tags: ['resumo-semanal'],
    },
    pendencias: [
      'Configurar o remetente verificado e a chave do Brevo no servidor (nunca no app).',
      'Enviar pelo servidor (Edge Function agendada), com opt-in da pessoa e link de descadastro.',
      'Montar o resumo no servidor a partir dos dados da conta, sem nenhum lançamento privado.',
    ],
  }
}
