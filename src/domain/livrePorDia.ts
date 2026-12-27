import type { ContaFinanceira, Lancamento } from './types'
import { adicionarDias, diasEntre, hojeISO } from './format'
import { competenciaFatura, fechamentoPadrao, vencimentoFatura } from './cartao'
import { saldoConta } from './reports'
import { arredondarCentavos } from './dinheiro'
import { moedaDaConta } from './moeda'

/**
 * "Quanto posso gastar por dia até o próximo dinheiro entrar?" — saldo de hoje mais o que ainda
 * vai entrar, menos o que já está comprometido (contas previstas e faturas de cartão que vencem
 * até lá), dividido pelos dias até o horizonte.
 *
 * Decisões (documentadas porque a UI só consome o resultado):
 * - Só contas em Reais (moeda ausente ou 'BRL') e não arquivadas entram. Conta em moeda
 *   estrangeira fica de fora inteira — somar dólar com real sem cotação daria um número falso.
 * - Horizonte = data da próxima receita prevista futura, se ela cair em até 45 dias; senão o
 *   fim do mês corrente (se hoje é o último dia, amanhã, pra `dias` ser pelo menos 1).
 * - Despesa prevista vencida (data passada, ainda não paga) compromete igual: ela não some só
 *   porque venceu. Receita prevista vencida NÃO entra — se não caiu, não dá pra contar com ela.
 * - Fatura de cartão compromete o livre só se vence até o horizonte. Fatura vencida e não paga
 *   também compromete (já devia ter saído do bolso). Faturas futuras além do horizonte aparecem
 *   em `compromissosCartao` pra pessoa ver, mas não descontam do livre de agora — parcela que
 *   vence depois do próximo salário não aperta o dinheiro até o salário.
 * - Pagamento de fatura = transferência realizada com destino no cartão + receita realizada na
 *   conta do cartão (estorno/pagamento lançado como receita), só com data até hoje. O pagamento
 *   abate as faturas mais antigas primeiro, incluindo as vencidas. Pagamento apenas previsto
 *   não abate: a fatura continua comprometida até o dinheiro sair de verdade.
 * - Lançamento realizado com data futura em conta comum não entra (nem no saldo de hoje, nem
 *   como previsto) — quem agenda é o status 'previsto'. No cartão, despesa realizada ou
 *   prevista entra na fatura do mesmo jeito, como no resto do app.
 */

export interface CompromissoCartao {
  contaId: number
  nome: string
  competencia: string // yyyy-MM da fatura
  vencimento: string // yyyy-MM-dd
  total: number // restante da fatura depois de abater pagamentos
}

export interface ResumoLivre {
  saldoHoje: number
  receitasPrevistas: number
  despesasPrevistas: number
  comprometidoCartao: number
  compromissosCartao: CompromissoCartao[]
  livre: number
  dias: number
  /** Real, pode ser negativo: é a velocidade do aperto. Para exibir, prefira livrePorDiaSeguro + deficitAteReceita. */
  livrePorDia: number
  /** Livre por dia travado em 0: ninguém gasta "menos R$ 181 por dia". */
  livrePorDiaSeguro: number
  /** Quanto falta para fechar até a próxima receita (0 quando sobra). */
  deficitAteReceita: number
  horizonte: string // yyyy-MM-dd
  proximaReceita: { data: string; descricao: string; valor: number } | null
  /**
   * Contrato explícito (auditoria Gemini 4ª rodada): `livre`/`livrePorDia`
   * fecham o DIA da próxima receita (somam a receita e as contas daquele
   * dia). Os campos `*AntesDaReceita` são o dinheiro de hoje até a véspera
   * dela, sem contar receita que ainda não caiu. Sem receita prevista,
   * antes = livre (horizonte é o fim do mês).
   */
  contrato: 'fechando_dia_da_receita' | 'ate_fim_do_mes'
  livreAntesDaReceita: number
  livrePorDiaAntesDaReceita: number
  livrePorDiaAntesDaReceitaSeguro: number
  deficitAntesDaReceita: number
  /**
   * Divisor do "antes da receita", na MESMA convenção de `dias`
   * (dias restantes depois de hoje, incluindo o dia final do período):
   * fechando o dia da receita são `dias`; até a véspera, `dias - 1`
   * (mínimo 1 quando a receita é hoje/amanhã). Ex.: hoje 27/12 e
   * receita 08/01 ⇒ dias 12, diasAntesDaReceita 11. Contar hoje nos
   * dois (13/12) mudaria o número que a tela já mostra ("próximos
   * N dias"), então a convenção estabelecida fica.
   */
  diasAntesDaReceita: number
}

export interface LimiteCartao {
  contaId: number
  nome: string
  usado: number
  limite: number | null
  disponivel: number | null
  percentual: number | null
}

const HORIZONTE_MAXIMO_DIAS = 45

function contaElegivel(conta: ContaFinanceira): boolean {
  return conta.id != null && !conta.arquivada && moedaDaConta(conta) === 'BRL'
}

interface FaturaRestante {
  contaId: number
  nome: string
  competencia: string
  vencimento: string
  total: number
}

/**
 * Faturas de um cartão (despesas realizadas + previstas agrupadas por competência) já com os
 * pagamentos abatidos das mais antigas pras mais novas. Fatura totalmente paga sai da lista.
 */
function faturasRestantesDoCartao(
  conta: ContaFinanceira,
  lancamentos: Lancamento[],
  hojeIso: string,
): FaturaRestante[] {
  const diaFechamento = fechamentoPadrao(conta)
  const diaVencimento = conta.diaVencimentoFatura ?? diaFechamento

  const porCompetencia = new Map<string, number>()
  for (const l of lancamentos) {
    if (l.contaId !== conta.id || l.tipo !== 'despesa') continue
    const competencia = competenciaFatura(l.data, diaFechamento)
    porCompetencia.set(competencia, (porCompetencia.get(competencia) ?? 0) + l.valor)
  }

  const faturas: FaturaRestante[] = [...porCompetencia.entries()]
    .map(([competencia, total]) => ({
      contaId: conta.id!,
      nome: conta.nome,
      competencia,
      vencimento: vencimentoFatura(competencia, diaVencimento, diaFechamento),
      total,
    }))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.competencia.localeCompare(b.competencia))

  // Saldo inicial do cartão: devedor é fatura antiga já vencida (compromete o
  // livre, mesmo sem lançamento); credor abate as faturas como pagamento.
  if (conta.saldoInicial < 0) {
    faturas.unshift({
      contaId: conta.id!,
      nome: conta.nome,
      competencia: competenciaFatura(hojeIso, diaFechamento),
      vencimento: hojeIso,
      total: -conta.saldoInicial,
    })
  }

  // Pagamentos já feitos (até hoje) abatem as faturas mais antigas primeiro, vencidas inclusive.
  let pagamentos =
    Math.max(0, conta.saldoInicial) +
    lancamentos
    .filter(
      (l) =>
        l.status === 'realizado' &&
        l.data <= hojeIso &&
        ((l.tipo === 'transferencia' && l.contaDestinoId === conta.id) ||
          (l.tipo === 'receita' && l.contaId === conta.id)),
    )
      .reduce((acc, l) => acc + l.valor, 0)

  for (const fatura of faturas) {
    if (pagamentos <= 0) break
    const abatido = Math.min(fatura.total, pagamentos)
    fatura.total -= abatido
    pagamentos -= abatido
  }

  return faturas
    .map((f) => ({ ...f, total: arredondarCentavos(f.total) }))
    .filter((f) => f.total > 0)
}

function calcular(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  hoje: Date,
  horizonteForcado?: string,
): ResumoLivre {
  const hojeIso = hojeISO(hoje)
  const contasComuns = contas.filter((c) => contaElegivel(c) && c.tipo !== 'cartao')
  const cartoes = contas.filter((c) => contaElegivel(c) && c.tipo === 'cartao')
  const idsComuns = new Set(contasComuns.map((c) => c.id))

  const receitasFuturas = lancamentos
    .filter(
      (l) =>
        l.status === 'previsto' &&
        l.tipo === 'receita' &&
        l.data >= hojeIso && // de hoje ainda vai entrar; vencida, não conta
        idsComuns.has(l.contaId),
    )
    .sort((a, b) => a.data.localeCompare(b.data) || a.descricao.localeCompare(b.descricao))

  const proxima = receitasFuturas[0]
  const proximaReceita = proxima
    ? { data: proxima.data, descricao: proxima.descricao, valor: arredondarCentavos(proxima.valor) }
    : null

  let horizonte: string
  if (horizonteForcado) {
    horizonte = horizonteForcado
  } else if (proxima && diasEntre(hojeIso, proxima.data) <= HORIZONTE_MAXIMO_DIAS) {
    horizonte = proxima.data
  } else {
    const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate()
    horizonte =
      hoje.getDate() >= ultimoDia
        ? adicionarDias(hojeIso, 1)
        : hojeISO(new Date(hoje.getFullYear(), hoje.getMonth(), ultimoDia))
  }
  const dias = Math.max(1, diasEntre(hojeIso, horizonte))

  const saldoHoje = arredondarCentavos(
    contasComuns.reduce(
      (acc, conta) => acc + saldoConta(conta, lancamentos, { status: 'realizado', ateData: hojeIso }),
      0,
    ),
  )

  const receitasPrevistas = arredondarCentavos(
    receitasFuturas.filter((l) => l.data <= horizonte).reduce((acc, l) => acc + l.valor, 0),
  )

  // Despesa prevista compromete mesmo vencida: sem limite inferior de data.
  const despesasPrevistas = arredondarCentavos(
    lancamentos
      .filter(
        (l) =>
          l.status === 'previsto' &&
          l.tipo === 'despesa' &&
          l.data <= horizonte &&
          idsComuns.has(l.contaId),
      )
      .reduce((acc, l) => acc + l.valor, 0),
  )

  const faturas = cartoes.flatMap((cartao) => faturasRestantesDoCartao(cartao, lancamentos, hojeIso))
  const compromissosCartao: CompromissoCartao[] = faturas
    .filter((f) => f.vencimento > hojeIso)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.nome.localeCompare(b.nome))
    .map((f) => ({
      contaId: f.contaId,
      nome: f.nome,
      competencia: f.competencia,
      vencimento: f.vencimento,
      total: f.total,
    }))
  // Compromete: fatura vencida não paga + fatura que vence até o horizonte.
  const comprometidoCartao = arredondarCentavos(
    faturas.filter((f) => f.vencimento <= horizonte).reduce((acc, f) => acc + f.total, 0),
  )

  const livre = arredondarCentavos(saldoHoje + receitasPrevistas - despesasPrevistas - comprometidoCartao)

  // Antes da receita: até a véspera do horizonte quando ele é a data da
  // próxima receita; despesas/faturas daquele dia ainda não saíram.
  const fechaDiaDaReceita = !!proxima && horizonte === proxima.data
  const vespera = fechaDiaDaReceita ? adicionarDias(horizonte, -1) : horizonte
  const despesasAntes = fechaDiaDaReceita
    ? arredondarCentavos(
        lancamentos
          .filter(
            (l) =>
              l.status === 'previsto' &&
              l.tipo === 'despesa' &&
              l.data <= vespera &&
              idsComuns.has(l.contaId),
          )
          .reduce((acc, l) => acc + l.valor, 0),
      )
    : despesasPrevistas
  const cartaoAntes = fechaDiaDaReceita
    ? arredondarCentavos(
        faturas.filter((f) => f.vencimento <= vespera).reduce((acc, f) => acc + f.total, 0),
      )
    : comprometidoCartao
  const livreAntesDaReceita = arredondarCentavos(saldoHoje - despesasAntes - cartaoAntes)
  // Até a véspera é um dia a menos que fechando o dia da receita, na
  // mesma convenção de `dias` (depois de hoje até o fim, inclusive).
  const diasAntesDaReceita = fechaDiaDaReceita ? Math.max(1, dias - 1) : dias

  return {
    saldoHoje,
    receitasPrevistas,
    despesasPrevistas,
    comprometidoCartao,
    compromissosCartao,
    livre,
    dias,
    livrePorDia: arredondarCentavos(livre / dias),
    livrePorDiaSeguro: Math.max(0, arredondarCentavos(livre / dias)),
    deficitAteReceita: Math.max(0, arredondarCentavos(-livre)),
    horizonte,
    proximaReceita,
    contrato: fechaDiaDaReceita ? 'fechando_dia_da_receita' : 'ate_fim_do_mes',
    livreAntesDaReceita,
    livrePorDiaAntesDaReceita: arredondarCentavos(livreAntesDaReceita / diasAntesDaReceita),
    livrePorDiaAntesDaReceitaSeguro: Math.max(
      0,
      arredondarCentavos(livreAntesDaReceita / diasAntesDaReceita),
    ),
    deficitAntesDaReceita: Math.max(0, arredondarCentavos(-livreAntesDaReceita)),
    diasAntesDaReceita,
  }
}

export function calcularLivrePorDia(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  hoje: Date = new Date(),
): ResumoLivre {
  return calcular(contas, lancamentos, hoje)
}

/** "Se eu comprar isso agora, como fica meu dia?" Compra à vista, saindo do dinheiro livre. */
export function simularCompra(
  resumo: ResumoLivre,
  valor: number,
): { pode: boolean; livreApos: number; livrePorDiaApos: number } {
  const valorValido = Number.isFinite(valor) ? Math.max(0, valor) : 0
  const livreApos = arredondarCentavos(resumo.livre - valorValido)
  return {
    pode: valorValido <= resumo.livre,
    livreApos,
    livrePorDiaApos: arredondarCentavos(livreApos / resumo.dias),
  }
}

/**
 * "E se o salário atrasar / vier menor?" Desloca as receitas previstas futuras em `diasAtraso`
 * e reduz o valor em `reducaoReceitaPercentual` (0–100). O cenário é recalculado com o MESMO
 * horizonte e os mesmos dias do resumo atual — comparar maçã com maçã: se a receita atrasada
 * passa do horizonte, ela sai da conta do cenário e o livre por dia cai de verdade.
 * Atraso que continua dentro do horizonte não muda o livre (só o timing), o que é honesto:
 * o dinheiro ainda chega antes do fim do período.
 * Sem receita prevista futura não há o que atrasar: cenário = atual, diferença 0.
 */
export function simularAtraso(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  opts: { diasAtraso: number; reducaoReceitaPercentual?: number },
  hoje: Date = new Date(),
): { atual: ResumoLivre; cenario: ResumoLivre; diferencaPorDia: number } {
  const atual = calcular(contas, lancamentos, hoje)
  const hojeIso = hojeISO(hoje)
  const idsComuns = new Set(
    contas.filter((c) => contaElegivel(c) && c.tipo !== 'cartao').map((c) => c.id),
  )
  const ehReceitaFutura = (l: Lancamento) =>
    l.status === 'previsto' && l.tipo === 'receita' && l.data >= hojeIso && idsComuns.has(l.contaId)

  if (!lancamentos.some(ehReceitaFutura)) {
    return { atual, cenario: atual, diferencaPorDia: 0 }
  }

  const reducao = Math.min(100, Math.max(0, opts.reducaoReceitaPercentual ?? 0))
  const modificados = lancamentos.map((l) =>
    ehReceitaFutura(l)
      ? {
          ...l,
          data: adicionarDias(l.data, Math.max(0, Math.floor(Number.isFinite(opts.diasAtraso) ? opts.diasAtraso : 0))),
          valor: arredondarCentavos(l.valor * (1 - reducao / 100)),
        }
      : l,
  )
  const cenario = calcular(contas, modificados, hoje, atual.horizonte)
  return {
    atual,
    cenario,
    diferencaPorDia: arredondarCentavos(cenario.livrePorDia - atual.livrePorDia),
  }
}

/**
 * Quanto de cada cartão já está usado (faturas futuras restantes, depois de abater pagamentos;
 * fatura vencida não conta como "usado" aqui porque o pagamento dela já deveria ter saído —
 * mas ela consome os pagamentos primeiro, então o usado só cai depois de quitá-la).
 * `ContaFinanceira` não tem campo de limite: a UI guarda os limites (ex: localStorage) e passa
 * em `limitesPorConta`. Sem limite informado, limite/disponivel/percentual vêm null.
 */
export function limitesCartoes(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  limitesPorConta: Record<number, number> = {},
  hoje: Date = new Date(),
): LimiteCartao[] {
  const hojeIso = hojeISO(hoje)
  return contas
    .filter((c) => contaElegivel(c) && c.tipo === 'cartao')
    .map((cartao) => {
      const usado = arredondarCentavos(
        faturasRestantesDoCartao(cartao, lancamentos, hojeIso)
          .filter((f) => f.vencimento > hojeIso)
          .reduce((acc, f) => acc + f.total, 0),
      )
      const bruto = limitesPorConta[cartao.id!]
      const limite = typeof bruto === 'number' && Number.isFinite(bruto) && bruto >= 0 ? bruto : null
      return {
        contaId: cartao.id!,
        nome: cartao.nome,
        usado: Math.max(0, usado),
        limite,
        disponivel: limite === null ? null : arredondarCentavos(limite - usado),
        percentual:
          limite === null || limite === 0 ? null : arredondarCentavos((usado / limite) * 100),
      }
    })
}
