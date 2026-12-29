import { arredondarCentavos } from './dinheiro'
import { formatBRL } from './format'

/**
 * PJ / MEI manual — fechamento mensal da empresa sem Open Finance comercial
 * e sem misturar com a casa.
 *
 * O que já existia (prestadorServico) precifica e planeja serviços a partir
 * dos freelances. A lacuna era o fechamento do mês da empresa: quanto
 * entrou, quanto custou, quanto foi imposto/DAS, quanto a pessoa retirou
 * (pró-labore) e quanto sobrou na empresa — separado do dinheiro da casa.
 *
 * Regra anti-dupla-contagem: cada linha pode ser marcada "já contada na
 * casa" (ex.: o serviço já está como freelance/lançamento, ou o pró-labore
 * já entrou como receita da casa). Linha marcada entra no resultado da
 * empresa, mas NÃO entra de novo no "extra para a casa". Nada aqui cria
 * lançamento: é fechamento/posição, como o retrato de crédito.
 */

export type RegimePj = 'mei' | 'simples' | 'autonomo' | 'outro'
export type TipoLinhaPj = 'receita' | 'custo' | 'imposto' | 'das' | 'prolabore'

export interface PerfilPj {
  nomeEmpresa: string
  regime: RegimePj
  atividade: string
  /** DAS mensal padrão (editável; o app não afirma valor oficial). */
  dasMensalPadrao: number
  diaVencimentoDas: number
  /** Limite anual informado pela pessoa (0 = não informado). */
  limiteAnualInformado: number
  proLaborePadrao: number
}

export interface LinhaPj {
  id: string
  tipo: TipoLinhaPj
  descricao: string
  valor: number
  data?: string // ISO yyyy-MM-dd
  /** Já existe como freelance/lançamento da casa: não contar de novo. */
  jaContadaNaCasa: boolean
}

export interface FechamentoPjMes {
  competencia: string // yyyy-MM
  linhas: LinhaPj[]
  observacao?: string
}

export interface EstadoPjMei {
  versao: 1
  perfil: PerfilPj
  meses: FechamentoPjMes[]
  atualizadoEm?: string
}

export const PERFIL_PJ_PADRAO: PerfilPj = {
  nomeEmpresa: '',
  regime: 'mei',
  atividade: '',
  dasMensalPadrao: 0,
  diaVencimentoDas: 20,
  limiteAnualInformado: 0,
  proLaborePadrao: 0,
}

export const ESTADO_PJ_PADRAO: EstadoPjMei = {
  versao: 1,
  perfil: { ...PERFIL_PJ_PADRAO },
  meses: [],
}

export const ROTULO_TIPO_LINHA_PJ: Record<TipoLinhaPj, string> = {
  receita: 'Receita da empresa',
  custo: 'Custo da empresa',
  imposto: 'Imposto (fora o DAS)',
  das: 'DAS do MEI',
  prolabore: 'Retirada / pró-labore',
}

export const ROTULO_REGIME_PJ: Record<RegimePj, string> = {
  mei: 'MEI',
  simples: 'Simples Nacional',
  autonomo: 'Autônomo (CPF)',
  outro: 'Outro',
}

const MAX_MESES = 72
const MAX_LINHAS_MES = 300

function textoCurto(valor: unknown, max = 90): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function numeroNaoNegativo(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(n) && n > 0 ? arredondarCentavos(n) : 0
}

export function normalizarEstadoPj(bruto: unknown): EstadoPjMei {
  if (!bruto || typeof bruto !== 'object') {
    return { versao: 1, perfil: { ...PERFIL_PJ_PADRAO }, meses: [] }
  }
  const dados = bruto as Partial<EstadoPjMei>
  const perfilBruto = (dados.perfil ?? {}) as Partial<PerfilPj>
  const perfil: PerfilPj = {
    nomeEmpresa: textoCurto(perfilBruto.nomeEmpresa, 80),
    regime: (['mei', 'simples', 'autonomo', 'outro'] as const).includes(perfilBruto.regime as RegimePj)
      ? (perfilBruto.regime as RegimePj)
      : 'mei',
    atividade: textoCurto(perfilBruto.atividade, 80),
    dasMensalPadrao: numeroNaoNegativo(perfilBruto.dasMensalPadrao),
    diaVencimentoDas: Math.max(1, Math.min(31, Math.round(Number(perfilBruto.diaVencimentoDas) || 20))),
    limiteAnualInformado: numeroNaoNegativo(perfilBruto.limiteAnualInformado),
    proLaborePadrao: numeroNaoNegativo(perfilBruto.proLaborePadrao),
  }
  const meses: FechamentoPjMes[] = []
  for (const mes of (Array.isArray(dados.meses) ? dados.meses : []).slice(-MAX_MESES)) {
    if (!mes || !/^\d{4}-\d{2}$/.test(mes.competencia ?? '')) continue
    const linhas: LinhaPj[] = []
    for (const linha of (Array.isArray(mes.linhas) ? mes.linhas : []).slice(0, MAX_LINHAS_MES)) {
      const descricao = textoCurto(linha?.descricao)
      const valor = numeroNaoNegativo(linha?.valor)
      if (!descricao || valor <= 0) continue
      linhas.push({
        id: textoCurto(linha.id, 80) || `linha-${mes.competencia}-${linhas.length}`,
        tipo: (['receita', 'custo', 'imposto', 'das', 'prolabore'] as const).includes(linha.tipo)
          ? linha.tipo
          : 'custo',
        descricao,
        valor,
        data:
          typeof linha.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(linha.data)
            ? linha.data
            : undefined,
        jaContadaNaCasa: !!linha.jaContadaNaCasa,
      })
    }
    meses.push({
      competencia: mes.competencia,
      linhas,
      observacao: textoCurto(mes.observacao, 200) || undefined,
    })
  }
  meses.sort((a, b) => a.competencia.localeCompare(b.competencia))
  return {
    versao: 1,
    perfil,
    meses,
    atualizadoEm: textoCurto(dados.atualizadoEm, 40) || undefined,
  }
}

export function mesPj(estado: EstadoPjMei, competencia: string): FechamentoPjMes {
  return (
    estado.meses.find((m) => m.competencia === competencia) ?? { competencia, linhas: [] }
  )
}

/** Insere/atualiza uma linha (mesmo id não duplica) e devolve o novo estado. */
export function upsertLinhaPj(
  estado: EstadoPjMei,
  competencia: string,
  linha: LinhaPj,
): EstadoPjMei {
  const atual = mesPj(estado, competencia)
  const linhas = atual.linhas.some((l) => l.id === linha.id)
    ? atual.linhas.map((l) => (l.id === linha.id ? linha : l))
    : [...atual.linhas, linha].slice(0, MAX_LINHAS_MES)
  const meses = [
    ...estado.meses.filter((m) => m.competencia !== competencia),
    { ...atual, linhas },
  ]
    .sort((a, b) => a.competencia.localeCompare(b.competencia))
    .slice(-MAX_MESES)
  return { ...estado, meses, atualizadoEm: new Date().toISOString() }
}

export function removerLinhaPj(
  estado: EstadoPjMei,
  competencia: string,
  linhaId: string,
): EstadoPjMei {
  const atual = mesPj(estado, competencia)
  const meses = estado.meses.map((m) =>
    m.competencia === competencia
      ? { ...atual, linhas: atual.linhas.filter((l) => l.id !== linhaId) }
      : m,
  )
  return { ...estado, meses, atualizadoEm: new Date().toISOString() }
}

export interface ResultadoFechamentoPj {
  competencia: string
  receitaBruta: number
  custos: number
  impostos: number
  das: number
  /** Receita − custos − impostos − DAS (antes da retirada). */
  resultadoAntesRetirada: number
  proLabore: number
  /** O que fica na empresa depois da retirada. */
  sobraNaEmpresa: number
  /** Parte da receita/retirada que já está contada na casa (não somar de novo). */
  jaContadoNaCasa: number
  /** Retirada que ainda NÃO entrou na casa: é o extra real para o orçamento. */
  extraParaCasa: number
  margemPct: number | null
  alertas: string[]
}

export function fecharMesPj(estado: EstadoPjMei, competencia: string): ResultadoFechamentoPj {
  const mes = mesPj(estado, competencia)
  const soma = (tipo: TipoLinhaPj) =>
    arredondarCentavos(mes.linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0))
  const receitaBruta = soma('receita')
  const custos = soma('custo')
  const impostos = soma('imposto')
  const das = soma('das')
  const proLabore = soma('prolabore')
  const resultadoAntesRetirada = arredondarCentavos(receitaBruta - custos - impostos - das)
  const sobraNaEmpresa = arredondarCentavos(resultadoAntesRetirada - proLabore)
  // Receita já na casa e retirada já na casa podem ser o mesmo dinheiro em
  // dois momentos: usa o maior dos dois, nunca a soma (senão conta duas vezes).
  const receitaJaContada = mes.linhas
    .filter((l) => l.jaContadaNaCasa && l.tipo === 'receita')
    .reduce((s, l) => s + l.valor, 0)
  const retiradaJaContada = mes.linhas
    .filter((l) => l.jaContadaNaCasa && l.tipo === 'prolabore')
    .reduce((s, l) => s + l.valor, 0)
  const jaContadoNaCasa = arredondarCentavos(Math.max(receitaJaContada, retiradaJaContada))
  const extraParaCasa = arredondarCentavos(
    mes.linhas
      .filter((l) => l.tipo === 'prolabore' && !l.jaContadaNaCasa)
      .reduce((s, l) => s + l.valor, 0),
  )

  const alertas: string[] = []
  const linhasDas = mes.linhas.filter((l) => l.tipo === 'das')
  const impostoComNomeDas = mes.linhas.some(
    (l) => l.tipo === 'imposto' && /\bdas\b/i.test(l.descricao),
  )
  if (estado.perfil.regime === 'mei' && receitaBruta > 0 && linhasDas.length === 0) {
    alertas.push(
      `Teve receita e nenhum DAS lançado neste mês. Se o DAS já foi pago, lance para o fechamento não ficar bonito demais${estado.perfil.dasMensalPadrao > 0 ? ` (seu padrão é ${formatBRL(estado.perfil.dasMensalPadrao)})` : ''}.`,
    )
  }
  if (linhasDas.length > 1 || (linhasDas.length >= 1 && impostoComNomeDas)) {
    alertas.push(
      'Parece haver DAS contado duas vezes (mais de uma linha de DAS, ou DAS também como imposto). Confira antes de confiar no resultado.',
    )
  }
  if (receitaBruta > 0 && custos === 0 && impostos === 0 && das === 0) {
    alertas.push(
      'Só receita, nenhum custo/imposto: o resultado está otimista. Material, transporte e imposto comem parte disso.',
    )
  }
  if (proLabore > 0 && resultadoAntesRetirada < proLabore) {
    alertas.push(
      `A retirada (${formatBRL(proLabore)}) passou do resultado do mês (${formatBRL(resultadoAntesRetirada)}): a diferença saiu da reserva da empresa ou virou dívida.`,
    )
  }
  if (jaContadoNaCasa > 0) {
    alertas.push(
      `${formatBRL(jaContadoNaCasa)} já está contado na casa (freelance/lançamento): entra no resultado da empresa, mas não soma de novo no orçamento da casa.`,
    )
  }

  return {
    competencia,
    receitaBruta,
    custos,
    impostos,
    das,
    resultadoAntesRetirada,
    proLabore,
    sobraNaEmpresa,
    jaContadoNaCasa,
    extraParaCasa,
    margemPct:
      receitaBruta > 0 ? arredondarCentavos((resultadoAntesRetirada / receitaBruta) * 100) : null,
    alertas,
  }
}

export interface AcumuladoAnoPj {
  ano: string
  receitaBruta: number
  resultadoAntesRetirada: number
  dasTotal: number
  mesesComReceita: number
  /** % do limite anual informado; null se a pessoa não informou limite. */
  pctDoLimiteInformado: number | null
  alertas: string[]
}

export function acumuladoAnoPj(estado: EstadoPjMei, ano: string): AcumuladoAnoPj {
  const meses = estado.meses.filter((m) => m.competencia.startsWith(`${ano}-`))
  const fechamentos = meses.map((m) => fecharMesPj(estado, m.competencia))
  const receitaBruta = arredondarCentavos(fechamentos.reduce((s, f) => s + f.receitaBruta, 0))
  const limite = estado.perfil.limiteAnualInformado
  const pct = limite > 0 ? arredondarCentavos((receitaBruta / limite) * 100) : null
  const alertas: string[] = []
  if (pct != null && pct >= 100) {
    alertas.push(
      `A receita do ano (${formatBRL(receitaBruta)}) alcançou o limite que você informou (${formatBRL(limite)}). Confira sua situação com um contador antes de faturar mais.`,
    )
  } else if (pct != null && pct >= 80) {
    alertas.push(
      `A receita do ano já está em ${pct}% do limite que você informou. Vale planejar os próximos meses com um contador.`,
    )
  }
  return {
    ano,
    receitaBruta,
    resultadoAntesRetirada: arredondarCentavos(
      fechamentos.reduce((s, f) => s + f.resultadoAntesRetirada, 0),
    ),
    dasTotal: arredondarCentavos(fechamentos.reduce((s, f) => s + f.das, 0)),
    mesesComReceita: fechamentos.filter((f) => f.receitaBruta > 0).length,
    pctDoLimiteInformado: pct,
    alertas,
  }
}
