import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
  OrcamentoCategoria,
} from './types'
import { chaveMes, diasEntre, formatBRL, formatMesAno, hojeISO } from './format'
import { proximasOcorrencias } from './recorrencia'
import { projetarSaldoDiario } from './projecao'
import { calcularLivrePorDia } from './livrePorDia'
import { calcularFolego } from './folego'
import { arredondarCentavos } from './dinheiro'
import { moedaDaConta } from './moeda'
import { saldoTotal } from './reports'

/**
 * "Vale a pena quitar as parcelas antes?"
 *
 * Antecipar sem desconto não cria dinheiro do nada — mas libera caixa nos
 * meses seguintes. Esta conta mostra os dois lados, com os dados reais:
 * - mês a mês: saldo projetado continuando × quitando hoje (receitas e
 *   contas previstas do app entram nos dois cenários);
 * - caixa liberado: quanto sobra a mais em cada mês sem a parcela, e o
 *   alívio por dia nesses meses;
 * - livre por dia e fôlego (dias de custo essencial guardados) antes/depois,
 *   com alerta se quitar deixar a reserva abaixo de 1 mês de custo essencial;
 * - o outro lado: se o dinheiro ficasse guardado rendendo X% ao mês
 *   (estimativa editável) e pagasse as parcelas no vencimento, quanto
 *   sobraria no fim — é o "custo de oportunidade", sem o nome assustando;
 * - desconto mínimo para empatar com guardar rendendo (ponto de equilíbrio);
 * - se a pessoa informar o preço à vista original, a taxa mensal escondida
 *   no parcelamento (taxa implícita) — o app nunca inventa taxa do credor;
 * - dá para antecipar só as últimas parcelas (1, 2, 3...), que é como o
 *   credor costuma abater.
 */

export interface OpcoesQuitacao {
  descontoPercentual?: number
  /** Estimativa de rendimento se o dinheiro ficasse guardado. Padrão conservador. */
  rendimentoMensalPercentual?: number
  /** Preço à vista na época da compra (opcional, para revelar a taxa escondida). */
  valorAVistaOriginal?: number
  /** Quantas parcelas antecipar (as últimas primeiro). Ausente = todas as restantes. */
  parcelasAntecipar?: number
}

export interface MesComparativo {
  chave: string // yyyy-MM
  rotulo: string
  /** Quanto a parcela não sai mais neste mês (caixa liberado). */
  caixaLiberado: number
  saldoContinuando: number
  saldoQuitando: number
  diferenca: number
}

export interface OpcaoParcial {
  parcelas: number
  valorAPagarHoje: number
  descontoValor: number
  caixaLiberadoPorMes: number
  saldoDepois: number
  diasFolegoDepois: number
  /** Sobraria guardando e pagando no vencimento (positivo = guardar ganha). */
  sobraSeGuardar: number
}

export type TipoVeredito =
  | 'vale-pelo-desconto'
  | 'vale-mas-custa-reserva'
  | 'alivio-sem-ganho'
  | 'nao-vale'

export interface AnaliseQuitacao {
  parcelasRestantes: number
  parcelasAntecipadas: number
  valorParcela: number
  valorTotalRestante: number
  valorTotalAntecipado: number
  descontoPercentual: number
  descontoValor: number
  valorAPagarHoje: number
  moeda: 'BRL' | 'USD' | 'EUR' | 'GBP'
  meses: MesComparativo[]
  caixaLiberadoTotal: number
  /** Alívio por dia nos meses em que a parcela some. */
  alivioPorDia: number
  livrePorDiaAntes: number
  livrePorDiaDepois: number
  saldoHoje: number
  saldoDepois: number
  custoEssencialMes: number
  diasFolegoAntes: number
  diasFolegoDepois: number
  /** Quitar deixa menos de 1 mês de custo essencial guardado (ou saldo negativo). */
  reservaComprometida: boolean
  rendimentoMensalPercentual: number
  /** Se guardasse o valor de hoje rendendo e pagasse no vencimento, sobraria isto no fim. */
  sobraSeGuardar: number
  /** Quanto o dinheiro renderia guardado até a última parcela antecipada. */
  rendimentoSeGuardar: number
  /** Desconto % mínimo para quitar empatar com guardar rendendo. */
  descontoMinimoPercentual: number
  taxaImplicitaMensalPercentual: number | null
  jurosTotaisParcelamento: number | null
  veredito: { tipo: TipoVeredito; frase: string; motivos: string[] }
  opcoesParciais: OpcaoParcial[]
  projecaoAtual: { data: string; saldoProjetado: number }[]
  projecaoComQuitacao: { data: string; saldoProjetado: number }[]
}

export const RENDIMENTO_PADRAO_PERCENTUAL = 0.5

function mesesAte(dataIso: string, hoje: Date): number {
  const [ano, mes, dia] = dataIso.split('-').map(Number)
  const meses = (ano - hoje.getFullYear()) * 12 + (mes - 1 - hoje.getMonth())
  return Math.max(0, meses + (dia - hoje.getDate()) / 30)
}

/** Taxa mensal escondida: preço à vista = parcela × série de pagamentos. Bisseção, sem inventar. */
export function taxaImplicitaMensal(
  valorAVista: number,
  valorParcela: number,
  totalParcelas: number,
): number | null {
  if (!(valorAVista > 0) || !(valorParcela > 0) || !(totalParcelas > 0)) return null
  if (valorParcela * totalParcelas <= valorAVista) return 0
  const presente = (r: number) =>
    valorParcela * ((1 - Math.pow(1 + r, -totalParcelas)) / r)
  let baixo = 0.000001
  let alto = 1
  // Parcelamento muito caro pode passar de 100% a.m.: abre o teto até cercar a taxa.
  while (presente(alto) > valorAVista && alto < 1024) alto *= 2
  for (let i = 0; i < 200; i++) {
    const meio = (baixo + alto) / 2
    if (presente(meio) > valorAVista) baixo = meio
    else alto = meio
  }
  return arredondarCentavos(((baixo + alto) / 2) * 100 * 100) / 100
}

interface Nucleo {
  pagarHoje: number
  descontoValor: number
  sobraSeGuardar: number
  rendimentoSeGuardar: number
  descontoMinimoPercentual: number
}

function nucleo(
  datasAntecipadas: string[],
  valorParcela: number,
  descontoPercentual: number,
  rendimentoPercentual: number,
  hoje: Date,
): Nucleo {
  const total = datasAntecipadas.length * valorParcela
  const descontoValor = arredondarCentavos(total * (descontoPercentual / 100))
  const pagarHoje = arredondarCentavos(total - descontoValor)
  const r = rendimentoPercentual / 100

  // Guardar o valor de hoje rendendo e pagar cada parcela no vencimento:
  // o que sobrar no fim é o ganho de NÃO antecipar.
  let fundo = pagarHoje
  let mesAnterior = 0
  let rendimento = 0
  for (const data of datasAntecipadas) {
    const m = mesesAte(data, hoje)
    const ganho = fundo * (Math.pow(1 + r, Math.max(0, m - mesAnterior)) - 1)
    rendimento += ganho
    fundo += ganho - valorParcela
    mesAnterior = m
  }

  // Equilíbrio: pagar hoje o valor presente das parcelas rendendo r.
  const presente = datasAntecipadas.reduce(
    (acc, data) => acc + valorParcela / Math.pow(1 + r, mesesAte(data, hoje)),
    0,
  )
  const descontoMinimo = total > 0 ? Math.max(0, (1 - presente / total) * 100) : 0

  return {
    pagarHoje,
    descontoValor,
    sobraSeGuardar: arredondarCentavos(fundo),
    rendimentoSeGuardar: arredondarCentavos(rendimento),
    descontoMinimoPercentual: arredondarCentavos(descontoMinimo * 100) / 100,
  }
}

export function analisarQuitacaoAntecipada(
  rec: LancamentoRecorrente,
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  categorias: Categoria[] = [],
  recorrentes: LancamentoRecorrente[] = [],
  orcamentos: OrcamentoCategoria[] = [],
  opcoes: OpcoesQuitacao = {},
  hoje: Date = new Date(),
): AnaliseQuitacao | null {
  if (!rec.totalParcelas || !(rec.valor > 0)) return null
  const hojeIso = hojeISO(hoje)
  const finito = (v: number | undefined, padrao: number) =>
    v != null && Number.isFinite(v) ? v : padrao
  const descontoPercentual = Math.max(0, Math.min(100, finito(opcoes.descontoPercentual, 0)))
  const rendimentoPercentual = Math.max(
    0,
    finito(opcoes.rendimentoMensalPercentual, RENDIMENTO_PADRAO_PERCENTUAL),
  )

  // Parcelas restantes de verdade: ocorrência cuja parcela já foi paga (realizado) não conta.
  const pagas = new Set(
    lancamentos
      .filter((l) => l.recorrenteId === rec.id && l.status === 'realizado' && l.numeroParcela != null)
      .map((l) => l.numeroParcela),
  )
  const ocorrencias = proximasOcorrencias(rec, rec.totalParcelas, hoje).filter(
    (o) => o.numeroParcela == null || !pagas.has(o.numeroParcela),
  )
  if (ocorrencias.length === 0) return null

  const k = Math.max(
    1,
    Math.min(ocorrencias.length, Math.floor(finito(opcoes.parcelasAntecipar, ocorrencias.length)) || 1),
  )
  const antecipadas = ocorrencias.slice(-k) // últimas primeiro, como o credor abate
  const datasAntecipadas = antecipadas.map((o) => o.data)
  const numerosAntecipados = new Set(antecipadas.map((o) => o.numeroParcela))
  const n = nucleo(datasAntecipadas, rec.valor, descontoPercentual, rendimentoPercentual, hoje)

  // Cenários com dados reais. Parcelas futuras ainda não geradas como lançamento
  // entram sintetizadas nos dois cenários, para a projeção não "esquecer" a dívida.
  const previstasRec = lancamentos.filter(
    (l) => l.recorrenteId === rec.id && l.status === 'previsto',
  )
  const existentes = new Set(previstasRec.map((l) => l.numeroParcela))
  const datasExistentes = new Set(previstasRec.map((l) => l.data))
  const sinteticas: Lancamento[] = ocorrencias
    .filter(
      (o) =>
        !(o.numeroParcela != null && existentes.has(o.numeroParcela)) &&
        !datasExistentes.has(o.data),
    )
    .map((o, i) => ({
      id: -1000 - i,
      data: o.data,
      descricao: rec.descricao,
      valor: rec.valor,
      tipo: 'despesa' as const,
      categoriaId: rec.categoriaId,
      contaId: rec.contaId,
      status: 'previsto' as const,
      recorrenteId: rec.id,
      numeroParcela: o.numeroParcela,
    }))
  const lancContinuando = [...lancamentos, ...sinteticas]
  const lancQuitando = [
    ...lancContinuando.filter(
      (l) =>
        !(
          l.recorrenteId === rec.id &&
          l.status === 'previsto' &&
          l.numeroParcela != null &&
          numerosAntecipados.has(l.numeroParcela)
        ),
    ),
    {
      id: -1,
      data: hojeIso,
      descricao: `Quitação antecipada: ${rec.descricao}`,
      valor: n.pagarHoje,
      tipo: 'despesa' as const,
      categoriaId: rec.categoriaId,
      contaId: rec.contaId,
      status: 'realizado' as const,
    },
  ]

  const ultimaData = ocorrencias[ocorrencias.length - 1].data
  const diasProjecao = Math.max(30, diasEntre(hojeIso, ultimaData) + 31)
  const projAtual = projetarSaldoDiario(contas, lancContinuando, diasProjecao, hoje)
  const projQuit = projetarSaldoDiario(contas, lancQuitando, diasProjecao, hoje)

  // Mês a mês até a última parcela: saldo no fim de cada mês nos dois caminhos.
  const liberadoPorMes = new Map<string, number>()
  for (const data of datasAntecipadas) {
    liberadoPorMes.set(chaveMes(data), (liberadoPorMes.get(chaveMes(data)) ?? 0) + rec.valor)
  }
  const meses: MesComparativo[] = []
  const cursor = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  const fim = new Date(Number(ultimaData.slice(0, 4)), Number(ultimaData.slice(5, 7)) - 1, 1)
  while (cursor <= fim) {
    const chave = chaveMes(hojeISO(cursor))
    const ultimoDia = hojeISO(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0))
    const saldoEm = (proj: typeof projAtual, lancs: Lancamento[]) => {
      const pontos = proj.filter((p) => p.data <= ultimoDia)
      // Mês corrente no último dia: a projeção começa amanhã, o saldo do mês é o de hoje.
      return arredondarCentavos(
        pontos.length
          ? pontos[pontos.length - 1].saldoProjetado
          : saldoTotal(contas, lancs, { status: 'realizado', ateData: hojeIso }),
      )
    }
    const sc = saldoEm(projAtual, lancContinuando)
    const sq = saldoEm(projQuit, lancQuitando)
    meses.push({
      chave,
      rotulo: formatMesAno(chave),
      caixaLiberado: arredondarCentavos(liberadoPorMes.get(chave) ?? 0),
      saldoContinuando: sc,
      saldoQuitando: sq,
      diferenca: arredondarCentavos(sq - sc),
    })
    cursor.setMonth(cursor.getMonth() + 1)
  }

  const livreAntes = calcularLivrePorDia(contas, lancContinuando, hoje)
  const livreDepois = calcularLivrePorDia(contas, lancQuitando, hoje)

  const folegoAntes = calcularFolego(contas, categorias, lancContinuando, recorrentes, orcamentos, hoje)
  // Quitando tudo, a parcela sai das contas fixas; parcial, ela continua existindo por ora.
  const recorrentesDepois =
    k >= ocorrencias.length ? recorrentes.filter((r) => r.id !== rec.id) : recorrentes
  const folegoDepois = calcularFolego(contas, categorias, lancQuitando, recorrentesDepois, orcamentos, hoje)

  const saldoHoje = folegoAntes.saldoDisponivel
  const saldoDepois = folegoDepois.saldoDisponivel
  const custoEssencialMes = folegoDepois.custoMes
  const reservaComprometida =
    saldoDepois < 0 || (custoEssencialMes > 0 && saldoDepois < custoEssencialMes)

  const taxaImplicita =
    opcoes.valorAVistaOriginal && opcoes.valorAVistaOriginal > 0
      ? taxaImplicitaMensal(opcoes.valorAVistaOriginal, rec.valor, rec.totalParcelas)
      : null
  const jurosTotais =
    opcoes.valorAVistaOriginal && opcoes.valorAVistaOriginal > 0
      ? arredondarCentavos(Math.max(0, rec.valor * rec.totalParcelas - opcoes.valorAVistaOriginal))
      : null

  const caixaLiberadoTotal = arredondarCentavos(k * rec.valor)
  const mesesLiberados = Math.max(1, liberadoPorMes.size)
  const alivioPorDia = arredondarCentavos(caixaLiberadoTotal / mesesLiberados / 30)

  const guardarGanha = n.sobraSeGuardar > 0.005
  const motivos: string[] = [
    `Quitando, somem ${formatBRL(rec.valor)} por mês em ${mesesLiberados} mês(es) — cerca de ${formatBRL(alivioPorDia)} a mais livres por dia nesses meses.`,
    n.descontoValor > 0
      ? `O desconto economiza ${formatBRL(n.descontoValor)} de verdade.`
      : 'Sem desconto, o total pago é o mesmo — só muda quando o dinheiro sai.',
    guardarGanha
      ? `Guardando os ${formatBRL(n.pagarHoje)} rendendo ${rendimentoPercentual}% ao mês (estimativa) e pagando no vencimento, sobrariam ${formatBRL(n.sobraSeGuardar)} no fim.`
      : `Guardando rendendo ${rendimentoPercentual}% ao mês (estimativa), o dinheiro não cobriria as parcelas — faltariam ${formatBRL(-n.sobraSeGuardar)}.`,
    `Fôlego: de ${folegoAntes.diasFolego} para ${folegoDepois.diasFolego} dia(s) de custo essencial guardados.`,
  ]
  if (reservaComprometida) {
    motivos.push(
      `Atenção: depois de quitar sobram ${formatBRL(saldoDepois)}, menos de 1 mês de custo essencial (${formatBRL(custoEssencialMes)}).`,
    )
  }

  const veredito: AnaliseQuitacao['veredito'] = !guardarGanha && !reservaComprometida
    ? {
        tipo: 'vale-pelo-desconto',
        frase: 'Vale a pena quitar: o desconto ganha do rendimento e a reserva aguenta.',
        motivos,
      }
    : !guardarGanha && reservaComprometida
      ? {
          tipo: 'vale-mas-custa-reserva',
          frase: 'Financeiramente vale, mas custa a reserva — o alívio mensal vem com menos fôlego hoje.',
          motivos,
        }
      : guardarGanha && reservaComprometida
        ? {
            tipo: 'nao-vale',
            frase: 'Não vale agora: guardar rende mais e mantém seu fôlego.',
            motivos,
          }
        : {
            tipo: 'alivio-sem-ganho',
            frase: 'Pelo dinheiro não ganha, mas libera o mês — é uma escolha de alívio, não de economia.',
            motivos,
          }

  const opcoesParciais: OpcaoParcial[] = [1, 2, 3]
    .filter((q) => q < ocorrencias.length)
    .concat(ocorrencias.length > 3 ? [ocorrencias.length] : [])
    .map((q) => {
      const datas = ocorrencias.slice(-q).map((o) => o.data)
      const nn = nucleo(datas, rec.valor, descontoPercentual, rendimentoPercentual, hoje)
      const saldoApos = arredondarCentavos(saldoHoje - nn.pagarHoje)
      const custo = q >= ocorrencias.length ? folegoDepois.custoMes : folegoAntes.custoMes
      return {
        parcelas: q,
        valorAPagarHoje: nn.pagarHoje,
        descontoValor: nn.descontoValor,
        caixaLiberadoPorMes: rec.valor,
        saldoDepois: saldoApos,
        diasFolegoDepois: custo > 0 ? Math.max(0, Math.floor(saldoApos / (custo / 30))) : 0,
        sobraSeGuardar: nn.sobraSeGuardar,
      }
    })

  const conta = contas.find((c) => c.id === rec.contaId)
  return {
    parcelasRestantes: ocorrencias.length,
    parcelasAntecipadas: k,
    valorParcela: rec.valor,
    valorTotalRestante: arredondarCentavos(ocorrencias.length * rec.valor),
    valorTotalAntecipado: caixaLiberadoTotal,
    descontoPercentual,
    descontoValor: n.descontoValor,
    valorAPagarHoje: n.pagarHoje,
    moeda: moedaDaConta(conta),
    meses,
    caixaLiberadoTotal,
    alivioPorDia,
    livrePorDiaAntes: livreAntes.livrePorDia,
    livrePorDiaDepois: livreDepois.livrePorDia,
    saldoHoje,
    saldoDepois,
    custoEssencialMes,
    diasFolegoAntes: folegoAntes.diasFolego,
    diasFolegoDepois: folegoDepois.diasFolego,
    reservaComprometida,
    rendimentoMensalPercentual: rendimentoPercentual,
    sobraSeGuardar: n.sobraSeGuardar,
    rendimentoSeGuardar: n.rendimentoSeGuardar,
    descontoMinimoPercentual: n.descontoMinimoPercentual,
    taxaImplicitaMensalPercentual: taxaImplicita,
    jurosTotaisParcelamento: jurosTotais,
    veredito,
    opcoesParciais,
    projecaoAtual: projAtual.map((p) => ({ data: p.data, saldoProjetado: p.saldoProjetado })),
    projecaoComQuitacao: projQuit.map((p) => ({ data: p.data, saldoProjetado: p.saldoProjetado })),
  }
}
