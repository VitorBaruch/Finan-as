import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
  OrcamentoCategoria,
} from './types'
import { adicionarDias, chaveMes, hojeISO } from './format'
import { saldoConta } from './reports'
import { arredondarCentavos } from './dinheiro'
import { moedaDaConta } from './moeda'
import { competenciaFatura, fechamentoPadrao, vencimentoFatura } from './cartao'

/**
 * "Fôlego do mês": quanto precisa ter guardado para passar o mês sem faltar.
 * É o capital de giro da família, sem o nome técnico.
 *
 * Regra (conta aberta na tela, em linguagem simples):
 * - Custo de vida do mês = contas fixas que se repetem (recorrentes ativas de
 *   despesa, incluindo parceladas em andamento) + média mensal do gasto
 *   variável essencial dos últimos 3 meses fechados (categorias marcadas como
 *   essenciais, só realizado, sem os lançamentos gerados por recorrência para
 *   não contar a conta fixa duas vezes). A média divide pelos meses da janela
 *   que têm algum gasto realizado, para quem começou a usar o app agora não
 *   ver o custo diluído por meses vazios.
 * - Se nenhuma categoria estiver marcada como essencial, o variável estimado
 *   vem dos limites de orçamento de despesa (o teto que a própria pessoa
 *   definiu). Sem marca e sem orçamento, variável = 0 e a tela avisa.
 * - Necessidade de caixa nos próximos 30 dias é simulada dia a dia: fixas
 *   caem no dia do mês delas, o variável essencial é espalhado por dia,
 *   despesas previstas já lançadas (sem recorrenteId, para não duplicar a
 *   fixa) caem na data delas — vencida conta como hoje — e receitas previstas
 *   entram na data delas. "Se nada entrar" = total que sai em 30 dias. "Com o
 *   que está previsto entrar" = maior buraco acumulado no caminho (o timing
 *   importa: salário no dia 30 não paga o aluguel do dia 5).
 * - Estresse (+10/+25/+50%): multiplica tudo que sai; receita fica igual.
 * - Fôlego atual = saldo disponível (contas comuns em BRL, não arquivadas,
 *   realizado até hoje; cartão não é saldo) dividido pelo custo diário
 *   essencial (custo do mês / 30).
 * - Sobra média mensal = média de (receitas − despesas realizadas) dos
 *   últimos 3 meses fechados com movimento; serve para estimar em quantos
 *   meses a meta de reserva chega, se a sobra for positiva.
 * - Conta em moeda estrangeira fica fora inteira, como no livre por dia.
 */

export interface LinhaFolego {
  rotulo: string
  valor: number
  detalhe?: string
}

export interface CenarioEstresse {
  percentual: number
  /** Quanto precisaria ter guardado se nada entrasse. */
  necessidadeSemReceita: number
  /** Quanto precisaria ter guardado contando com as receitas previstas. */
  necessidadeComReceita: number
  /** necessidadeComReceita − saldo atual (positivo = falta, negativo = sobra). */
  falta: number
}

export interface Folego {
  saldoDisponivel: number
  contasFixasMes: number
  variavelEssencialMes: number
  /** De onde veio o variável: média real, teto de orçamento ou nada. */
  fonteVariavel: 'media-essencial' | 'orcamento' | 'nenhuma'
  mesesMedia: number
  custoMes: number
  custoDia: number
  previstasExtras30d: number
  receitasPrevistas30d: number
  necessidadeSemReceita: number
  necessidadeComReceita: number
  /** necessidadeComReceita − saldo (positivo = falta guardar). */
  faltaHoje: number
  diasFolego: number
  mesesFolego: number
  sobraMediaMes: number | null
  metas: { meses: number; valor: number; falta: number; mesesParaChegar: number | null }[]
  cenarios: CenarioEstresse[]
  linhas: LinhaFolego[]
  tom: 'good' | 'warn' | 'bad'
}

const JANELA_DIAS = 30
const MESES_MEDIA = 3

function contaElegivel(c: ContaFinanceira): boolean {
  return c.id != null && !c.arquivada && moedaDaConta(c) === 'BRL'
}

/** Chaves yyyy-MM dos últimos N meses fechados (sem o mês corrente). */
function mesesFechados(hoje: Date, n: number): string[] {
  const meses: string[] = []
  for (let i = n; i >= 1; i--) {
    meses.push(chaveMes(hojeISO(new Date(hoje.getFullYear(), hoje.getMonth() - i, 1))))
  }
  return meses
}

/** Data da próxima ocorrência de um dia do mês dentro da janela (hoje..hoje+30). */
function ocorrenciasNaJanela(diaDoMes: number, hoje: Date, hojeIso: string, fimIso: string): string[] {
  // Pode haver duas ocorrências na janela de 30 dias (ex.: dia 5 em fevereiro:
  // 05/02 e 05/03 caem os dois) — necessidade de caixa conta as duas.
  const datas: string[] = []
  for (const desloc of [0, 1]) {
    const ano = hoje.getFullYear()
    const mes = hoje.getMonth() + desloc
    const ultimoDia = new Date(ano, mes + 1, 0).getDate()
    const dia = Math.min(Math.max(1, Math.floor(diaDoMes) || 1), ultimoDia)
    const data = hojeISO(new Date(ano, mes, dia))
    if (data >= hojeIso && data <= fimIso) datas.push(data)
  }
  return datas
}

/** Parcelada cuja última parcela já passou não é mais conta fixa do mês. */
function fixaVigente(r: LancamentoRecorrente, hoje: Date): boolean {
  if (!r.totalParcelas || r.totalParcelas <= 0) return true
  const [ano, mes] = r.dataInicio.split('-').map(Number)
  const parcelaDoMesAtual = (hoje.getFullYear() - ano) * 12 + (hoje.getMonth() + 1 - mes) + 1
  return parcelaDoMesAtual <= r.totalParcelas
}

export function calcularFolego(
  contas: ContaFinanceira[],
  categorias: Categoria[],
  lancamentos: Lancamento[],
  recorrentes: LancamentoRecorrente[] = [],
  orcamentos: OrcamentoCategoria[] = [],
  hoje: Date = new Date(),
): Folego {
  const hojeIso = hojeISO(hoje)
  const fimIso = adicionarDias(hojeIso, JANELA_DIAS)
  const comuns = contas.filter((c) => contaElegivel(c) && c.tipo !== 'cartao')
  const idsComuns = new Set(comuns.map((c) => c.id))
  const idsElegiveis = new Set(contas.filter(contaElegivel).map((c) => c.id))

  const saldoDisponivel = arredondarCentavos(
    comuns.reduce((a, c) => a + saldoConta(c, lancamentos, { status: 'realizado', ateData: hojeIso }), 0),
  )

  // Contas fixas: recorrentes ativas de despesa em conta elegível.
  const fixas = recorrentes.filter(
    (r) => r.ativo && r.tipo === 'despesa' && idsElegiveis.has(r.contaId) && fixaVigente(r, hoje),
  )
  const idsFixas = new Set(fixas.map((r) => r.id))
  const contaPorId = new Map(contas.map((c) => [c.id, c]))
  // Despesa de cartão só sai do caixa no vencimento da fatura da competência dela,
  // não na data da compra/parcela — senão o fôlego antecipa a fatura inteira.
  const dataSaida = (contaId: number, data: string): string => {
    const conta = contaPorId.get(contaId)
    if (!conta || conta.tipo !== 'cartao') return data
    const fechamento = fechamentoPadrao(conta)
    return vencimentoFatura(
      competenciaFatura(data, fechamento),
      conta.diaVencimentoFatura ?? fechamento,
      fechamento,
    )
  }
  const contasFixasMes = arredondarCentavos(fixas.reduce((a, r) => a + r.valor, 0))

  // Variável essencial: média dos últimos meses fechados.
  const meses = mesesFechados(hoje, MESES_MEDIA)
  const idsEssenciais = new Set(categorias.filter((c) => c.tipo === 'despesa' && c.essencial).map((c) => c.id))
  const realizadosJanela = lancamentos.filter(
    (l) => l.status === 'realizado' && meses.includes(chaveMes(l.data)) && idsElegiveis.has(l.contaId),
  )
  const mesesComMovimento = new Set(
    realizadosJanela.filter((l) => l.tipo === 'despesa').map((l) => chaveMes(l.data)),
  ).size

  let variavelEssencialMes = 0
  let fonteVariavel: Folego['fonteVariavel'] = 'nenhuma'
  if (idsEssenciais.size > 0 && mesesComMovimento > 0) {
    const totalEssencial = realizadosJanela
      .filter((l) => l.tipo === 'despesa' && l.categoriaId != null && idsEssenciais.has(l.categoriaId) && !l.recorrenteId)
      .reduce((a, l) => a + l.valor, 0)
    variavelEssencialMes = arredondarCentavos(totalEssencial / mesesComMovimento)
    fonteVariavel = 'media-essencial'
  } else if (orcamentos.length > 0) {
    // Limite de categoria que já é conta fixa fica fora: a fixa já entrou acima
    // e somar o teto dela de novo contaria o aluguel duas vezes.
    const idsCategoriasFixas = new Set(fixas.map((r) => r.categoriaId))
    const idsDespesa = new Set(
      categorias
        .filter((c) => c.tipo === 'despesa' && !(c.id != null && idsCategoriasFixas.has(c.id)))
        .map((c) => c.id),
    )
    variavelEssencialMes = arredondarCentavos(
      orcamentos.filter((o) => idsDespesa.has(o.categoriaId)).reduce((a, o) => a + o.valorLimite, 0),
    )
    if (variavelEssencialMes > 0) fonteVariavel = 'orcamento'
  }

  const custoMes = arredondarCentavos(contasFixasMes + variavelEssencialMes)
  const custoDia = custoMes > 0 ? arredondarCentavos(custoMes / JANELA_DIAS) : 0

  // Saídas e entradas dia a dia nos próximos 30 dias.
  const saidasPorDia = new Map<string, number>()
  const entradasPorDia = new Map<string, number>()
  const somar = (mapa: Map<string, number>, data: string, valor: number) =>
    mapa.set(data, (mapa.get(data) ?? 0) + valor)

  for (const r of fixas) {
    for (const data of ocorrenciasNaJanela(r.diaDoMes, hoje, hojeIso, fimIso)) {
      const saida = dataSaida(r.contaId, data)
      if (saida >= hojeIso && saida <= fimIso) somar(saidasPorDia, saida, r.valor)
      else if (saida < hojeIso) somar(saidasPorDia, hojeIso, r.valor) // fatura já vencida
    }
  }
  if (variavelEssencialMes > 0) {
    const porDia = variavelEssencialMes / JANELA_DIAS
    for (let i = 0; i < JANELA_DIAS; i++) somar(saidasPorDia, adicionarDias(hojeIso, i), porDia)
  }
  // Despesas previstas já lançadas (fora recorrência, que já entrou como fixa).
  let previstasExtras30d = 0
  for (const l of lancamentos) {
    if (l.status !== 'previsto' || l.tipo !== 'despesa' || !idsElegiveis.has(l.contaId)) continue
    // Prevista futura gerada por fixa vigente já entrou como fixa; a vencida é
    // a ocorrência passada ainda não paga (a fixa da janela é a próxima) e a de
    // recorrência inativa/encerrada continua sendo conta a pagar: entram aqui.
    if (l.recorrenteId != null && idsFixas.has(l.recorrenteId) && l.data >= hojeIso) continue
    const saida = dataSaida(l.contaId, l.data)
    if (saida > fimIso) continue
    somar(saidasPorDia, saida < hojeIso ? hojeIso : saida, l.valor)
    previstasExtras30d += l.valor
  }
  previstasExtras30d = arredondarCentavos(previstasExtras30d)

  let receitasPrevistas30d = 0
  for (const l of lancamentos) {
    if (l.status !== 'previsto' || l.tipo !== 'receita' || !idsComuns.has(l.contaId)) continue
    if (l.data < hojeIso || l.data > fimIso) continue // de hoje entra; vencida não
    somar(entradasPorDia, l.data, l.valor)
    receitasPrevistas30d += l.valor
  }
  receitasPrevistas30d = arredondarCentavos(receitasPrevistas30d)

  const simular = (multiplicadorSaida: number) => {
    let acumulado = 0
    let maiorBuraco = 0
    let totalSai = 0
    for (let i = 0; i <= JANELA_DIAS; i++) {
      const data = adicionarDias(hojeIso, i)
      const sai = (saidasPorDia.get(data) ?? 0) * multiplicadorSaida
      const entra = entradasPorDia.get(data) ?? 0
      totalSai += sai
      acumulado += sai - entra
      if (acumulado > maiorBuraco) maiorBuraco = acumulado
    }
    return {
      semReceita: arredondarCentavos(totalSai),
      comReceita: arredondarCentavos(Math.max(0, maiorBuraco)),
    }
  }

  const base = simular(1)
  const cenarios: CenarioEstresse[] = [10, 25, 50].map((percentual) => {
    const s = simular(1 + percentual / 100)
    return {
      percentual,
      necessidadeSemReceita: s.semReceita,
      necessidadeComReceita: s.comReceita,
      falta: arredondarCentavos(s.comReceita - saldoDisponivel),
    }
  })

  // Sem usar o custoDia arredondado: custo de R$ 1/mês viraria 0,03/dia e 33 dias de fôlego.
  const diasFolego = custoMes > 0 ? Math.max(0, Math.floor(saldoDisponivel / (custoMes / JANELA_DIAS))) : 0
  const mesesFolego = custoMes > 0 ? arredondarCentavos(Math.max(0, saldoDisponivel) / custoMes) : 0

  // Sobra média mensal dos meses fechados com movimento.
  let sobraMediaMes: number | null = null
  if (mesesComMovimento > 0) {
    const receitas = realizadosJanela.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
    const despesas = realizadosJanela.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0)
    sobraMediaMes = arredondarCentavos((receitas - despesas) / mesesComMovimento)
  }

  const metas = [1, 3].map((mesesMeta) => {
    const valor = arredondarCentavos(custoMes * mesesMeta)
    const falta = arredondarCentavos(Math.max(0, valor - saldoDisponivel))
    return {
      meses: mesesMeta,
      valor,
      falta,
      mesesParaChegar:
        falta === 0 ? 0 : sobraMediaMes != null && sobraMediaMes > 0 ? Math.ceil(falta / sobraMediaMes) : null,
    }
  })

  const faltaHoje = arredondarCentavos(base.comReceita - saldoDisponivel)
  const tom: Folego['tom'] =
    custoMes === 0 ? 'warn' : faltaHoje > 0 ? 'bad' : diasFolego >= JANELA_DIAS ? 'good' : 'warn'

  const linhas: LinhaFolego[] = [
    {
      rotulo: 'Contas fixas que se repetem',
      valor: contasFixasMes,
      detalhe: fixas.length > 0 ? `${fixas.length} conta(s) fixa(s) por mês` : 'Nenhuma conta fixa cadastrada',
    },
    {
      rotulo: 'Gasto essencial do dia a dia',
      valor: variavelEssencialMes,
      detalhe:
        fonteVariavel === 'media-essencial'
          ? `Média dos últimos ${mesesComMovimento} mês(es) fechado(s), só categorias essenciais`
          : fonteVariavel === 'orcamento'
            ? 'Estimado pelos limites de orçamento que você definiu'
            : 'Sem categoria essencial marcada e sem orçamento definido',
    },
    {
      rotulo: 'Custo de vida do mês',
      valor: custoMes,
      detalhe: custoDia > 0 ? `Cerca de ${custoDia.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por dia` : undefined,
    },
    ...(previstasExtras30d > 0
      ? [{ rotulo: 'Contas já lançadas para os próximos 30 dias', valor: previstasExtras30d, detalhe: 'Fora as fixas, que já estão na conta acima' }]
      : []),
    ...(receitasPrevistas30d > 0
      ? [{ rotulo: 'Previsto entrar nos próximos 30 dias', valor: receitasPrevistas30d, detalhe: 'Salário e outras receitas lançadas como previstas' }]
      : []),
    { rotulo: 'Saldo disponível hoje', valor: saldoDisponivel, detalhe: 'Contas comuns em reais, sem contar cartão' },
  ]

  return {
    saldoDisponivel,
    contasFixasMes,
    variavelEssencialMes,
    fonteVariavel,
    mesesMedia: mesesComMovimento,
    custoMes,
    custoDia,
    previstasExtras30d,
    receitasPrevistas30d,
    necessidadeSemReceita: base.semReceita,
    necessidadeComReceita: base.comReceita,
    faltaHoje,
    diasFolego,
    mesesFolego,
    sobraMediaMes,
    metas,
    cenarios,
    linhas,
    tom,
  }
}
