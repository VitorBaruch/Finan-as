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
import { ehMovimentoEntrePessoas } from './revisaoDados'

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
 *   ver o custo diluído por meses vazios. Dentro das fixas, parcela finita
 *   (totalParcelas) é separada da conta fixa eterna nos campos/linhas
 *   (parcelasTemporariasMes + detalhe com a última parcela), para a tela não
 *   tratar compra parcelada como custo para sempre — o total contasFixasMes
 *   e o custoMes não mudam com a separação.
 * - Se nenhuma categoria estiver marcada como essencial, o variável estimado
 *   vem dos limites de orçamento de despesa (o teto que a própria pessoa
 *   definiu). Sem marca e sem orçamento, variável = 0 e a tela avisa.
 * - Necessidade de caixa nos próximos 30 dias é simulada dia a dia: fixas
 *   caem no dia do mês delas (parcelada só até o mês da última parcela), o
 *   variável essencial é espalhado por dia, despesas previstas já lançadas
 *   caem na data delas e receitas previstas entram na data delas. Prevista
 *   gerada por fixa vigente não duplica a fixa; prevista MANUAL futura que
 *   duplica uma ocorrência da fixa na janela (mesma categoria, mesmo valor
 *   e mesma data da ocorrência) também não conta duas vezes — uma manual
 *   por ocorrência, para um segundo gasto igual de verdade continuar
 *   contando. Prevista vencida conta como saída de hoje, mas rotulada à
 *   parte em atrasadas30d (não misturada nas previstas futuras).
 *   "Se nada entrar" = total que sai em 30 dias. "Com o
 *   que está previsto entrar" = maior buraco acumulado no caminho (o timing
 *   importa: salário no dia 30 não paga o aluguel do dia 5).
 * - Estresse (+10/+25/+50%): multiplica o custo que pode subir; conta
 *   atrasada é boleto já vencido de valor fixo e NÃO multiplica, receita
 *   fica igual. Simulação em centavos inteiros: necessidade sem receita
 *   menos receitas fecha ao centavo com a necessidade com receita.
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

/** Parcela finita em andamento (totalParcelas): custo do mês com data para acabar. */
export interface ParcelaTemporariaFolego {
  descricao: string
  valor: number
  /** Parcela do mês corrente (1..totalParcelas). */
  parcelaAtual: number
  totalParcelas: number
  /** Data da última parcela (yyyy-MM-dd). */
  ultimaParcela: string
  /** Parcelas que ainda faltam, contando a do mês corrente. */
  mesesRestantes: number
}

export interface Folego {
  saldoDisponivel: number
  /** Total das fixas do mês: eternas + parcelas temporárias. */
  contasFixasMes: number
  /** Só as fixas sem prazo para acabar (sem totalParcelas). */
  contasFixasEternasMes: number
  /** Só as parcelas finitas em andamento (com totalParcelas). */
  parcelasTemporariasMes: number
  parcelasTemporarias: ParcelaTemporariaFolego[]
  variavelEssencialMes: number
  /** De onde veio o variável: média real, teto de orçamento ou nada. */
  fonteVariavel: 'media-essencial' | 'orcamento' | 'nenhuma'
  mesesMedia: number
  custoMes: number
  custoDia: number
  /** Despesas previstas futuras (não vencidas) dos próximos 30 dias, fora fixas e duplicatas manuais de fixa. */
  previstasExtras30d: number
  /** Despesas previstas já vencidas: entram na necessidade como saída de hoje, rotuladas à parte. */
  atrasadas30d: number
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

function ehParcelada(r: LancamentoRecorrente): boolean {
  return !!r.totalParcelas && r.totalParcelas > 0
}

/** Onde a parcelada está: parcela do mês corrente e data da última. */
function infoParcela(r: LancamentoRecorrente, hoje: Date): ParcelaTemporariaFolego {
  const totalParcelas = r.totalParcelas ?? 0
  const [ano, mes] = r.dataInicio.split('-').map(Number)
  const parcelaAtual = Math.min(
    totalParcelas,
    Math.max(1, (hoje.getFullYear() - ano) * 12 + (hoje.getMonth() + 1 - mes) + 1),
  )
  const mesUltima = new Date(ano, mes - 1 + totalParcelas - 1, 1)
  const ultimoDia = new Date(mesUltima.getFullYear(), mesUltima.getMonth() + 1, 0).getDate()
  const dia = Math.min(Math.max(1, Math.floor(r.diaDoMes) || 1), ultimoDia)
  return {
    descricao: r.descricao,
    valor: arredondarCentavos(r.valor),
    parcelaAtual,
    totalParcelas,
    ultimaParcela: hojeISO(new Date(mesUltima.getFullYear(), mesUltima.getMonth(), dia)),
    mesesRestantes: totalParcelas - parcelaAtual + 1,
  }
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
  // Separação só de apresentação: eternas + parcelas = contasFixasMes.
  const fixasEternas = fixas.filter((r) => !ehParcelada(r))
  const fixasParceladas = fixas.filter(ehParcelada)
  const contasFixasEternasMes = arredondarCentavos(fixasEternas.reduce((a, r) => a + r.valor, 0))
  const parcelasTemporariasMes = arredondarCentavos(contasFixasMes - contasFixasEternasMes)
  const parcelasTemporarias = fixasParceladas
    .map((r) => infoParcela(r, hoje))
    .sort((a, b) => (a.ultimaParcela < b.ultimaParcela ? -1 : a.ultimaParcela > b.ultimaParcela ? 1 : 0))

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
      .filter((l) => l.tipo === 'despesa' && l.categoriaId != null && idsEssenciais.has(l.categoriaId) && !l.recorrenteId && !ehMovimentoEntrePessoas(l))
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

  // Ocorrências das fixas na janela. Parcelada só ocorre entre o mês da
  // primeira e o da última parcela: sem isso, a parcela que acabou este
  // mês ainda geraria saída no mês que vem dentro da janela.
  const ocorrenciasFixas: { recorrente: LancamentoRecorrente; data: string }[] = []
  for (const r of fixas) {
    const ultimaParcela = ehParcelada(r) ? infoParcela(r, hoje).ultimaParcela : null
    for (const data of ocorrenciasNaJanela(r.diaDoMes, hoje, hojeIso, fimIso)) {
      if (ultimaParcela && (chaveMes(data) < chaveMes(r.dataInicio) || chaveMes(data) > chaveMes(ultimaParcela))) {
        continue
      }
      ocorrenciasFixas.push({ recorrente: r, data })
      const saida = dataSaida(r.contaId, data)
      if (saida >= hojeIso && saida <= fimIso) somar(saidasPorDia, saida, r.valor)
      else if (saida < hojeIso) somar(saidasPorDia, hojeIso, r.valor) // fatura já vencida
    }
  }
  // Chaves das ocorrências para reconhecer prevista manual que duplica a
  // fixa (mesma categoria, mesmo valor, mesma data da ocorrência). É
  // contagem: cada ocorrência absorve no máximo uma manual.
  const duplicatasManuais = new Map<string, number>()
  for (const { recorrente: r, data } of ocorrenciasFixas) {
    const chave = `${r.categoriaId}|${arredondarCentavos(r.valor)}|${data}`
    duplicatasManuais.set(chave, (duplicatasManuais.get(chave) ?? 0) + 1)
  }
  if (variavelEssencialMes > 0) {
    // Distribui em centavos inteiros somando exatamente o mês: fração de
    // centavo por dia gerava diferença de R$ 0,01 nos cenários.
    const totalCentavos = Math.round(variavelEssencialMes * 100)
    const baseCentavos = Math.floor(totalCentavos / JANELA_DIAS)
    const restoCentavos = totalCentavos - baseCentavos * JANELA_DIAS
    for (let i = 0; i < JANELA_DIAS; i++) {
      somar(saidasPorDia, adicionarDias(hojeIso, i), (baseCentavos + (i < restoCentavos ? 1 : 0)) / 100)
    }
  }
  // Despesas previstas já lançadas (fora recorrência, que já entrou como fixa).
  let previstasExtras30d = 0
  let atrasadas30d = 0
  for (const l of lancamentos) {
    if (l.status !== 'previsto' || l.tipo !== 'despesa' || !idsElegiveis.has(l.contaId) || ehMovimentoEntrePessoas(l)) continue
    // Prevista futura gerada por fixa vigente já entrou como fixa; a vencida é
    // a ocorrência passada ainda não paga (a fixa da janela é a próxima) e a de
    // recorrência inativa/encerrada continua sendo conta a pagar: entram aqui.
    if (l.recorrenteId != null && idsFixas.has(l.recorrenteId) && l.data >= hojeIso) continue
    // Prevista manual futura que duplica a ocorrência de uma fixa na janela
    // (mesma categoria, valor igual, data da ocorrência) é a mesma conta
    // lançada à mão: a fixa já entrou acima, não conta de novo.
    if (l.recorrenteId == null && l.categoriaId != null && l.data >= hojeIso && l.data <= fimIso) {
      const chave = `${l.categoriaId}|${arredondarCentavos(l.valor)}|${l.data}`
      const restantes = duplicatasManuais.get(chave) ?? 0
      if (restantes > 0) {
        duplicatasManuais.set(chave, restantes - 1)
        continue
      }
    }
    const saida = dataSaida(l.contaId, l.data)
    if (saida > fimIso) continue
    if (saida < hojeIso) {
      // Vencida: sai hoje na simulação, mas rotulada como atrasada.
      somar(saidasPorDia, hojeIso, l.valor)
      atrasadas30d += l.valor
    } else {
      somar(saidasPorDia, saida, l.valor)
      previstasExtras30d += l.valor
    }
  }
  previstasExtras30d = arredondarCentavos(previstasExtras30d)
  atrasadas30d = arredondarCentavos(atrasadas30d)

  let receitasPrevistas30d = 0
  for (const l of lancamentos) {
    if (l.status !== 'previsto' || l.tipo !== 'receita' || !idsComuns.has(l.contaId) || ehMovimentoEntrePessoas(l)) continue
    if (l.data < hojeIso || l.data > fimIso) continue // de hoje entra; vencida não
    somar(entradasPorDia, l.data, l.valor)
    receitasPrevistas30d += l.valor
  }
  receitasPrevistas30d = arredondarCentavos(receitasPrevistas30d)

  const simular = (multiplicadorSaida: number) => {
    // Centavos inteiros: sem receita − receitas = com receita, ao centavo.
    // Atrasada (boleto vencido, valor fixo) não entra no multiplicador de
    // estresse: ela já venceu, não vai ficar 25% mais cara por hipótese.
    let acumuladoCentavos = 0
    let maiorBuracoCentavos = 0
    let totalSaiCentavos = 0
    const atrasadasCentavos = Math.round(atrasadas30d * 100)
    // Estresse por dia em centavos com resto distribuído: arredondar dia a
    // dia sem compensar somava centavos que não existem no total.
    const diasSimulacao = Array.from({ length: JANELA_DIAS + 1 }, (_, i) => adicionarDias(hojeIso, i))
    const exatos = diasSimulacao.map((data) => {
      const saiCentavos = Math.round((saidasPorDia.get(data) ?? 0) * 100)
      const fixoCentavos = data === hojeIso ? Math.min(atrasadasCentavos, saiCentavos) : 0
      return { data, fixoCentavos, estresseExato: (saiCentavos - fixoCentavos) * multiplicadorSaida }
    })
    const totalEstresseCentavos = Math.round(exatos.reduce((a, d) => a + d.estresseExato, 0))
    const estresseCentavos = exatos.map((d) => Math.floor(d.estresseExato))
    let resto = totalEstresseCentavos - estresseCentavos.reduce((a, v) => a + v, 0)
    const ordemResto = exatos
      .map((d, i) => ({ i, fracao: d.estresseExato - Math.floor(d.estresseExato) }))
      .sort((a, b) => b.fracao - a.fracao)
    for (const { i } of ordemResto) {
      if (resto <= 0) break
      estresseCentavos[i]++
      resto--
    }
    for (let i = 0; i <= JANELA_DIAS; i++) {
      const data = diasSimulacao[i]
      const saiEstresseCentavos = exatos[i].fixoCentavos + estresseCentavos[i]
      const entraCentavos = Math.round((entradasPorDia.get(data) ?? 0) * 100)
      totalSaiCentavos += saiEstresseCentavos
      acumuladoCentavos += saiEstresseCentavos - entraCentavos
      if (acumuladoCentavos > maiorBuracoCentavos) maiorBuracoCentavos = acumuladoCentavos
    }
    return {
      semReceita: totalSaiCentavos / 100,
      comReceita: Math.max(0, maiorBuracoCentavos) / 100,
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
    const receitas = realizadosJanela.filter((l) => l.tipo === 'receita' && !ehMovimentoEntrePessoas(l)).reduce((a, l) => a + l.valor, 0)
    const despesas = realizadosJanela.filter((l) => l.tipo === 'despesa' && !ehMovimentoEntrePessoas(l)).reduce((a, l) => a + l.valor, 0)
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
    ...(fixasEternas.length > 0 || fixasParceladas.length === 0
      ? [
          {
            rotulo: 'Contas fixas que se repetem',
            valor: contasFixasEternasMes,
            detalhe:
              fixasEternas.length > 0
                ? `${fixasEternas.length} conta(s) fixa(s) sem prazo para acabar, por mês`
                : 'Nenhuma conta fixa cadastrada',
          },
        ]
      : []),
    ...(fixasParceladas.length > 0
      ? [
          {
            rotulo: 'Parcelas com data para acabar',
            valor: parcelasTemporariasMes,
            detalhe: parcelasTemporarias
              .map(
                (p) =>
                  `${p.descricao}: parcela ${p.parcelaAtual} de ${p.totalParcelas}, ` +
                  `última em ${p.ultimaParcela.slice(8, 10)}/${p.ultimaParcela.slice(5, 7)}/${p.ultimaParcela.slice(0, 4)}`,
              )
              .join('; '),
          },
        ]
      : []),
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
    ...(atrasadas30d > 0
      ? [
          {
            rotulo: 'Contas atrasadas (já venceram)',
            valor: atrasadas30d,
            detalhe: 'Entram como saída de hoje na necessidade dos próximos 30 dias',
          },
        ]
      : []),
    ...(previstasExtras30d > 0
      ? [{ rotulo: 'Contas já lançadas para os próximos 30 dias', valor: previstasExtras30d, detalhe: 'Fora as fixas e as atrasadas, que já estão nas linhas acima' }]
      : []),
    ...(receitasPrevistas30d > 0
      ? [{ rotulo: 'Previsto entrar nos próximos 30 dias', valor: receitasPrevistas30d, detalhe: 'Salário e outras receitas lançadas como previstas' }]
      : []),
    { rotulo: 'Saldo disponível hoje', valor: saldoDisponivel, detalhe: 'Contas comuns em reais, sem contar cartão' },
  ]

  return {
    saldoDisponivel,
    contasFixasMes,
    contasFixasEternasMes,
    parcelasTemporariasMes,
    parcelasTemporarias,
    variavelEssencialMes,
    fonteVariavel,
    mesesMedia: mesesComMovimento,
    custoMes,
    custoDia,
    previstasExtras30d,
    atrasadas30d,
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
