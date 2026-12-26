import type {
  Categoria,
  ContaFinanceira,
  ItemPatrimonial,
  Lancamento,
  Meta,
  OrcamentoCategoria,
} from './types'
import { calcularFolego } from './folego'
import { calcularLivrePorDia } from './livrePorDia'
import { calcularProgressoOrcamentos } from './orcamento'
import { calcularDRE, calcularProgressoMeta, saldoConta } from './reports'
import { chaveMes, formatBRL, hojeISO } from './format'
import { arredondarCentavos } from './dinheiro'

/**
 * Modo A da Academia CFO: aulas personalizadas com os números reais da casa.
 *
 * Regras de honestidade (a UI só consome, não recalcula):
 * - Sem nenhum lançamento, `temDados=false`, `nota=null` e
 *   `saude='sem-dados'` — nunca inventamos número pra preencher a tela.
 * - `nota` vai de 0 a 10 (uma casa decimal). `taxaPoupanca` e
 *   `reservaPercentual` são percentuais (12,5 = 12,5%), não frações.
 * - Fôlego vem de `calcularFolego` (sem recorrentes nesta entrada: custo do
 *   mês = média essencial dos meses fechados ou tetos de orçamento). Se não
 *   há custo do mês estimável, fôlego é `null`, não zero disfarçado.
 * - Livre por dia vem de `calcularLivrePorDia`; orçamento, de
 *   `calcularProgressoOrcamentos`; receita/despesa do mês, do DRE realizado
 *   do mês corrente (`calcularDRE`).
 */

export type SaudeAcademia = 'vermelho' | 'amarelo' | 'verde' | 'sem-dados'

export interface ResumoCasaAcademia {
  temDados: boolean
  saude: SaudeAcademia
  /** 0–10, uma casa decimal. `null` sem dados. */
  nota: number | null
  motivos: string[]
  /** Dias que o saldo disponível cobre o custo de vida. `null` sem custo estimável. */
  folegoDias: number | null
  /** O mesmo fôlego se as contas subirem 25%. Sempre ≤ `folegoDias`. */
  folegoContas25Dias: number | null
  livrePorDia: number | null
  resultadoMes: number
  receitaMes: number
  despesaMes: number
  vencidasQtd: number
  vencidasValor: number
  /** Fatura em aberto somada de todos os cartões (saldo negativo do cartão). */
  faturaCartao: number
  /** Receita do mês; se ainda não entrou nada, média dos últimos 3 meses fechados com receita. */
  rendaReferencia: number
  orcamentosEstourados: number
  /** % da meta de reserva de emergência já guardado. `null` sem meta de reserva. */
  reservaPercentual: number | null
  /** Passivos do Patrimônio + fatura de cartão + contas vencidas (sem duplicar). */
  dividasTotal: number
  /** % da receita do mês que sobrou. `null` sem receita no mês. */
  taxaPoupanca: number | null
}

export interface EntradaResumoCasa {
  contas: ContaFinanceira[]
  lancamentos: Lancamento[]
  categorias: Categoria[]
  orcamentos: OrcamentoCategoria[]
  metas: Meta[]
  itensPatrimoniais: ItemPatrimonial[]
  hoje?: Date
}

export interface MissaoAulaCasa {
  id: string
  texto: string
  ctaLabel: string
  ctaTo: string
  /** Missão pra fazer a dois (casal/família), não sozinho. */
  compartilhada: boolean
}

export type TipoSimuladorAula = 'guardar-mes' | 'contas-mais' | 'quitar-cartao' | 'atraso-salario'

export interface AulaPersonalizada {
  slug: string
  titulo: string
  resumo: string
  tema: string
  conteudo: string[]
  numeros: { rotulo: string; valor: string; detalhe?: string }[]
  missao: MissaoAulaCasa
  simulador?: {
    tipo: TipoSimuladorAula
    titulo: string
    rotuloValor: string
    valorInicial: number
    min: number
    max: number
    passo: number
  }
}

export interface DiagnosticoAcademia {
  nota: number | null
  faixa: string
  motivos: string[]
  proximoPasso: string
}

const SEM_DADO = 'Sem dado ainda'

function percentual(valor: number): string {
  return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

function diasTexto(dias: number | null): string {
  if (dias == null) return SEM_DADO
  return dias === 1 ? '1 dia' : `${dias} dias`
}

/** Média de receita realizada dos últimos 3 meses fechados que tiveram receita. */
function rendaMediaMesesFechados(lancamentos: Lancamento[], hoje: Date): number {
  const meses: string[] = []
  for (let i = 3; i >= 1; i--) {
    meses.push(chaveMes(hojeISO(new Date(hoje.getFullYear(), hoje.getMonth() - i, 1))))
  }
  const porMes = meses.map((mes) =>
    lancamentos
      .filter((l) => l.status === 'realizado' && l.tipo === 'receita' && chaveMes(l.data) === mes)
      .reduce((a, l) => a + l.valor, 0),
  )
  const comReceita = porMes.filter((v) => v > 0)
  if (comReceita.length === 0) return 0
  return arredondarCentavos(comReceita.reduce((a, v) => a + v, 0) / comReceita.length)
}

export function montarResumoCasaAcademia(e: EntradaResumoCasa): ResumoCasaAcademia {
  const hoje = e.hoje ?? new Date()
  const hojeIso = hojeISO(hoje)
  const mesAtual = chaveMes(hojeIso)
  const temDados = e.lancamentos.length > 0

  if (!temDados) {
    return {
      temDados: false,
      saude: 'sem-dados',
      nota: null,
      motivos: [
        'Ainda não há nenhum lançamento, então não dá para dar nota nem inventar número.',
        'Importe o extrato ou lance o salário e as contas do mês para a Academia enxergar a sua casa.',
      ],
      folegoDias: null,
      folegoContas25Dias: null,
      livrePorDia: null,
      resultadoMes: 0,
      receitaMes: 0,
      despesaMes: 0,
      vencidasQtd: 0,
      vencidasValor: 0,
      faturaCartao: 0,
      rendaReferencia: 0,
      orcamentosEstourados: 0,
      reservaPercentual: null,
      dividasTotal: 0,
      taxaPoupanca: null,
    }
  }

  const dre = calcularDRE(e.lancamentos, e.categorias, mesAtual)
  const receitaMes = arredondarCentavos(dre.totalReceitas)
  const despesaMes = arredondarCentavos(dre.totalDespesas)
  const resultadoMes = arredondarCentavos(dre.resultado)
  const rendaReferencia = receitaMes > 0 ? receitaMes : rendaMediaMesesFechados(e.lancamentos, hoje)
  const taxaPoupanca =
    receitaMes > 0 ? Math.round((resultadoMes / receitaMes) * 1000) / 10 : null

  const vencidas = e.lancamentos.filter(
    (l) => l.status === 'previsto' && l.tipo === 'despesa' && l.data < hojeIso,
  )
  const vencidasQtd = vencidas.length
  const vencidasValor = arredondarCentavos(vencidas.reduce((a, l) => a + l.valor, 0))

  const faturaCartao = arredondarCentavos(
    e.contas
      .filter((c) => c.tipo === 'cartao' && !c.arquivada)
      .reduce((a, c) => a + Math.max(0, -saldoConta(c, e.lancamentos)), 0),
  )

  const passivos = e.itensPatrimoniais
    .filter((i) => i.tipo === 'passivo')
    .reduce((a, i) => a + i.valor, 0)
  const dividasTotal = arredondarCentavos(passivos + faturaCartao + vencidasValor)

  const orcamentosEstourados = calcularProgressoOrcamentos(
    e.orcamentos,
    e.categorias,
    e.lancamentos,
    mesAtual,
  ).filter((p) => p.status === 'estourado').length

  const metaReserva = e.metas
    .filter((m) => m.tipo === 'reserva_emergencia')
    .sort((a, b) => a.prioridade - b.prioridade)[0]
  const reservaPercentual = metaReserva
    ? Math.round(calcularProgressoMeta(metaReserva, e.contas, e.lancamentos).percentual * 10) / 10
    : null

  // Fôlego: sem recorrentes nesta entrada, o custo do mês vem da média
  // essencial ou dos tetos de orçamento (ver folego.ts). Custo zero = sem base.
  const folego = calcularFolego(e.contas, e.categorias, e.lancamentos, [], e.orcamentos, hoje)
  const folegoDias = folego.custoMes > 0 ? folego.diasFolego : null
  const folegoContas25Dias =
    folego.custoMes > 0
      ? Math.max(0, Math.floor(folego.saldoDisponivel / ((folego.custoMes * 1.25) / 30)))
      : null

  const livrePorDia =
    e.contas.length > 0
      ? arredondarCentavos(calcularLivrePorDia(e.contas, e.lancamentos, hoje).livrePorDia)
      : null

  // Nota 0–10: começa em 10 e desconta pelo que aperta, com motivo escrito.
  let nota = 10
  const motivos: string[] = []
  const descontar = (pontos: number, motivo: string) => {
    nota -= pontos
    motivos.push(motivo)
  }

  if (vencidasQtd > 0) {
    descontar(
      vencidasValor > rendaReferencia * 0.2 && rendaReferencia > 0 ? 3 : 2,
      `${vencidasQtd} conta(s) vencida(s) somando ${formatBRL(vencidasValor)} — conta vencida costuma gerar multa e juros.`,
    )
  }
  if (resultadoMes < 0) {
    descontar(2, `Este mês saiu ${formatBRL(-resultadoMes)} a mais do que entrou.`)
  } else if (taxaPoupanca != null && taxaPoupanca < 10) {
    descontar(1, `Sobrou só ${percentual(taxaPoupanca)} do que entrou este mês — margem apertada para imprevisto.`)
  } else if (taxaPoupanca != null) {
    motivos.push(`Sobrou ${percentual(taxaPoupanca)} do que entrou este mês.`)
  }
  if (folegoDias == null) {
    descontar(0.5, 'Ainda não dá para estimar o fôlego: faltam gastos essenciais ou orçamento lançados.')
  } else if (folegoDias < 15) {
    descontar(2.5, `O fôlego é de ${diasTexto(folegoDias)}: se a renda atrasar, aperta rápido.`)
  } else if (folegoDias < 30) {
    descontar(1.5, `O fôlego é de ${diasTexto(folegoDias)}, menos de um mês de custo de vida.`)
  } else if (folegoDias < 90) {
    descontar(0.5, `Fôlego de ${diasTexto(folegoDias)} — bom começo, a meta é passar de 90 dias.`)
  } else {
    motivos.push(`Fôlego de ${diasTexto(folegoDias)}: mais de três meses de custo de vida guardados.`)
  }
  if (faturaCartao > 0) {
    if (rendaReferencia === 0 || faturaCartao > rendaReferencia * 0.5) {
      descontar(2, `A fatura em aberto do cartão é ${formatBRL(faturaCartao)}, mais da metade da renda de referência.`)
    } else if (faturaCartao > rendaReferencia * 0.3) {
      descontar(1, `A fatura em aberto do cartão é ${formatBRL(faturaCartao)} — fatia grande da renda.`)
    } else {
      descontar(0.5, `Há ${formatBRL(faturaCartao)} de fatura de cartão em aberto.`)
    }
  }
  if (orcamentosEstourados > 0) {
    descontar(
      Math.min(1.5, orcamentosEstourados * 0.5),
      `${orcamentosEstourados} categoria(s) de orçamento já estouraram o limite este mês.`,
    )
  }
  if (reservaPercentual == null) {
    descontar(1, 'Ainda não há meta de reserva de emergência cadastrada.')
  } else if (reservaPercentual < 50) {
    descontar(1, `A reserva está em ${percentual(reservaPercentual)} da meta.`)
  } else if (reservaPercentual < 100) {
    descontar(0.5, `A reserva está em ${percentual(reservaPercentual)} da meta, quase lá.`)
  } else {
    motivos.push('Reserva de emergência completa.')
  }
  if (rendaReferencia > 0 && dividasTotal > rendaReferencia * 3) {
    descontar(1.5, `As dívidas somam ${formatBRL(dividasTotal)}, mais de três meses de renda.`)
  }

  nota = Math.round(Math.min(10, Math.max(0, nota)) * 10) / 10
  const apertoGrave = vencidasQtd > 0 && folegoDias != null && folegoDias < 15
  const saude: SaudeAcademia =
    apertoGrave || nota < 4 ? 'vermelho' : nota < 7 ? 'amarelo' : 'verde'

  return {
    temDados,
    saude,
    nota,
    motivos,
    folegoDias,
    folegoContas25Dias,
    livrePorDia,
    resultadoMes,
    receitaMes,
    despesaMes,
    vencidasQtd,
    vencidasValor,
    faturaCartao,
    rendaReferencia,
    orcamentosEstourados,
    reservaPercentual,
    dividasTotal,
    taxaPoupanca,
  }
}

function numeroOuSemDado(rotulo: string, valor: string | null, detalhe?: string) {
  return { rotulo, valor: valor ?? SEM_DADO, detalhe }
}

export function gerarAulasCasa(r: ResumoCasaAcademia): AulaPersonalizada[] {
  const semDados = !r.temDados
  const guardarSugerido =
    r.rendaReferencia > 0 ? Math.max(50, Math.round((r.rendaReferencia * 0.1) / 10) * 10) : 100
  const quitarSugerido =
    r.faturaCartao > 0 ? Math.max(50, Math.round(r.faturaCartao / 6 / 10) * 10) : 200

  const orientaLancar =
    'Sem lançamento, a Academia não enxerga a casa — e não inventa número. Importe o extrato do banco ou lance o salário e as contas do mês; aí esta aula passa a usar os seus valores de verdade.'

  return [
    {
      slug: 'casa-comecar',
      titulo: 'Primeiro passo: enxergar o próprio dinheiro',
      resumo: 'Antes de qualquer plano, o dinheiro precisa aparecer: lançar ou importar.',
      tema: 'comecar',
      conteudo: [
        'Ninguém organiza o que não enxerga. O primeiro passo não é cortar gasto nem guardar: é saber quanto entra, quanto sai e para onde vai.',
        semDados
          ? orientaLancar
          : 'A sua casa já tem lançamentos, então a Academia já consegue usar números reais nas outras aulas. Vale manter o hábito: importou o extrato ou lançou na hora, o resto fica fácil.',
        'Regra simples: salário que cai vira receita, conta que vence vira despesa prevista, e o que já foi pago fica como realizado. Previsto é promessa; realizado é fato.',
      ],
      numeros: [
        numeroOuSemDado('Entrou este mês', semDados ? null : formatBRL(r.receitaMes)),
        numeroOuSemDado('Saiu este mês', semDados ? null : formatBRL(r.despesaMes)),
      ],
      missao: {
        id: 'casa-comecar-importar',
        texto: semDados
          ? 'Importe o extrato do último mês ou lance o salário e as três maiores contas.'
          : 'Confira se o extrato do mês está importado e sem lançamento duplicado.',
        ctaLabel: 'Importar extrato',
        ctaTo: '/importar',
        compartilhada: false,
      },
    },
    {
      slug: 'casa-folego',
      titulo: 'Quantos dias a casa aguenta sem entrar dinheiro',
      resumo: 'O fôlego é o tempo que o saldo guardado cobre o custo de vida — e o que acontece se as contas subirem 25%.',
      tema: 'folego',
      conteudo: [
        'Imagine que amanhã para de entrar dinheiro. Por quantos dias a casa continua pagando comida, aluguel e contas sem dever? Esse tempo é o fôlego.',
        semDados || r.folegoDias == null
          ? orientaLancar
          : `Hoje o seu fôlego é de ${diasTexto(r.folegoDias)}. Se as contas subirem 25% (mercado, energia, aluguel reajustado), ele cai para ${diasTexto(r.folegoContas25Dias)}. É esse segundo número que mostra a margem de segurança de verdade.`,
        'A referência prática: menos de 30 dias é alerta, 90 dias é uma base confortável. Depois de entender o conceito, o nome técnico disso é capital de giro — o dinheiro que mantém a casa (ou a empresa) funcionando entre um pagamento e outro.',
      ],
      numeros: [
        numeroOuSemDado('Fôlego hoje', r.folegoDias == null ? null : diasTexto(r.folegoDias)),
        numeroOuSemDado(
          'Se as contas subirem 25%',
          r.folegoContas25Dias == null ? null : diasTexto(r.folegoContas25Dias),
          'Mesmo saldo, custo de vida maior',
        ),
      ],
      missao: {
        id: 'casa-folego-ver',
        texto: 'Abra a tela Fôlego e veja a conta aberta: custo do mês, saldo e cenários.',
        ctaLabel: 'Ver meu fôlego',
        ctaTo: '/folego',
        compartilhada: false,
      },
      simulador: {
        tipo: 'contas-mais',
        titulo: 'E se as contas subirem?',
        rotuloValor: 'Aumento nas contas (%)',
        valorInicial: 25,
        min: 0,
        max: 100,
        passo: 5,
      },
    },
    {
      slug: 'casa-livre-por-dia',
      titulo: 'Quanto dá para gastar por dia sem apertar',
      resumo: 'Saldo de hoje, menos o que já está comprometido, dividido pelos dias até o próximo dinheiro entrar.',
      tema: 'livre-por-dia',
      conteudo: [
        'Saldo na conta não é dinheiro livre: parte dele já tem dono (aluguel, fatura, conta que vence). O livre por dia separa o que já está comprometido e divide o resto pelos dias até o próximo pagamento.',
        semDados || r.livrePorDia == null
          ? orientaLancar
          : r.livrePorDia >= 0
            ? `Hoje dá para gastar ${formatBRL(r.livrePorDia)} por dia sem comprometer o que já está previsto. Gastou mais que isso num dia? Os próximos dias ficam menores — é só compensar.`
            : `Hoje o livre por dia está negativo em ${formatBRL(-r.livrePorDia)}: o que já está comprometido passa do saldo. Antes de gastar, vale olhar os vencimentos e decidir o que renegociar.`,
        'É um número de decisão rápida, não de culpa: ele responde "posso comprar isso hoje?" em segundos.',
      ],
      numeros: [
        numeroOuSemDado(
          'Livre por dia',
          r.livrePorDia == null ? null : formatBRL(r.livrePorDia),
          'Até o próximo dinheiro entrar',
        ),
        numeroOuSemDado(
          'Contas vencidas',
          semDados ? null : `${r.vencidasQtd} (${formatBRL(r.vencidasValor)})`,
        ),
      ],
      missao: {
        id: 'casa-livre-conferir',
        texto: 'Confira os próximos vencimentos e veja se algum compromisso ficou fora do cálculo.',
        ctaLabel: 'Ver vencimentos',
        ctaTo: '/vencimentos',
        compartilhada: false,
      },
    },
    {
      slug: 'casa-para-onde-foi',
      titulo: 'Para onde foi o dinheiro este mês',
      resumo: 'Entrou, saiu, sobrou ou faltou: o retrato simples do mês, sem nome difícil.',
      tema: 'dre',
      conteudo: [
        'Toda casa tem três perguntas no fim do mês: quanto entrou, quanto saiu e quanto sobrou. Se saiu mais do que entrou, a diferença veio de algum lugar — reserva, cartão ou dívida.',
        semDados
          ? orientaLancar
          : `Este mês entraram ${formatBRL(r.receitaMes)} e saíram ${formatBRL(r.despesaMes)}: ${
              r.resultadoMes >= 0
                ? `sobraram ${formatBRL(r.resultadoMes)}`
                : `faltaram ${formatBRL(-r.resultadoMes)}`
            }${r.taxaPoupanca != null ? `, ou seja, ${percentual(r.taxaPoupanca)} do que entrou` : ''}.`,
        'Quando esse retrato é organizado por categoria, ele ganha o nome técnico de DRE (demonstrativo de resultado). O nome muda, a pergunta é a mesma: para onde foi?',
      ],
      numeros: [
        numeroOuSemDado('Entrou', semDados ? null : formatBRL(r.receitaMes)),
        numeroOuSemDado('Saiu', semDados ? null : formatBRL(r.despesaMes)),
        numeroOuSemDado(
          r.resultadoMes >= 0 ? 'Sobrou' : 'Faltou',
          semDados ? null : formatBRL(Math.abs(r.resultadoMes)),
        ),
        numeroOuSemDado(
          'Taxa de poupança',
          r.taxaPoupanca == null ? null : percentual(r.taxaPoupanca),
          'Fatia do que entrou que sobrou',
        ),
      ],
      missao: {
        id: 'casa-dre-olhar',
        texto: 'Abra o DRE do mês e aponte as três categorias que mais pesaram.',
        ctaLabel: 'Ver para onde foi',
        ctaTo: '/dre',
        compartilhada: true,
      },
    },
    {
      slug: 'casa-orcamento',
      titulo: 'Limite por categoria: o teto que avisa antes',
      resumo: 'Orçamento bom não é proibição: é um teto por categoria que avisa antes de estourar.',
      tema: 'orcamento',
      conteudo: [
        'Orçamento por categoria é colocar um teto em cada parte do gasto: mercado até tanto, lazer até tanto. O teto não impede de gastar; ele avisa enquanto ainda dá tempo de ajustar.',
        semDados
          ? orientaLancar
          : r.orcamentosEstourados > 0
            ? `Hoje ${r.orcamentosEstourados} categoria(s) já passaram do teto este mês. Antes de se culpar, confira: o teto era realista ou o gasto é que escapou? Às vezes o limite precisa de ajuste, não a pessoa.`
            : 'Nenhuma categoria estourou o teto este mês. Vale conferir as que estão perto do limite para o fim do mês não surpreender.',
        'Comece pelos tetos que mais pesam (moradia, mercado, transporte) e ajuste um pouco por mês. Corte pequeno e constante dura; corte radical costuma ser abandonado.',
      ],
      numeros: [
        numeroOuSemDado(
          'Categorias estouradas',
          semDados ? null : String(r.orcamentosEstourados),
          'Neste mês',
        ),
        numeroOuSemDado('Saiu este mês', semDados ? null : formatBRL(r.despesaMes)),
      ],
      missao: {
        id: 'casa-orcamento-ajustar',
        texto: 'Revise um teto: o da categoria que mais estourou ou mais apertou.',
        ctaLabel: 'Ajustar orçamento',
        ctaTo: '/orcamento',
        compartilhada: true,
      },
    },
    {
      slug: 'casa-cartao-dividas',
      titulo: 'Cartão e dívidas: sair do aperto sem promessa mágica',
      resumo: 'Fatura em aberto, conta vencida e dívida cadastrada: o tamanho real do aperto e a ordem de ataque.',
      tema: 'dividas',
      conteudo: [
        'Dívida cara é a que cresce sozinha: fatura de cartão não paga e conta vencida cobram juros e multa todo mês. Por isso elas vêm antes de guardar ou investir.',
        semDados
          ? orientaLancar
          : `Hoje a fatura em aberto do cartão é ${formatBRL(r.faturaCartao)}, as contas vencidas somam ${formatBRL(r.vencidasValor)} e o total de dívidas conhecidas é ${formatBRL(r.dividasTotal)}.`,
        'A ordem prática: primeiro parar de aumentar (não usar o cartão que está em aberto), depois atacar a dívida de juros maior, e negociar vencida antes que vire bola de neve. Sem promessa de prazo milagroso: o plano é pagar um valor fixo todo mês até zerar.',
      ],
      numeros: [
        numeroOuSemDado('Fatura em aberto', semDados ? null : formatBRL(r.faturaCartao)),
        numeroOuSemDado(
          'Contas vencidas',
          semDados ? null : `${r.vencidasQtd} (${formatBRL(r.vencidasValor)})`,
        ),
        numeroOuSemDado('Dívidas no total', semDados ? null : formatBRL(r.dividasTotal)),
      ],
      missao: {
        id: 'casa-dividas-plano',
        texto: 'Monte o plano de quitação: quanto dá para pagar por mês sem faltar o essencial.',
        ctaLabel: 'Abrir planejador de dívidas',
        ctaTo: '/planejador-dividas',
        compartilhada: false,
      },
      simulador: {
        tipo: 'quitar-cartao',
        titulo: 'E se eu pagar um valor fixo por mês?',
        rotuloValor: 'Pagamento por mês (R$)',
        valorInicial: quitarSugerido,
        min: 50,
        max: 5000,
        passo: 50,
      },
    },
    {
      slug: 'casa-reserva',
      titulo: 'Reserva: o dinheiro que compra tempo',
      resumo: 'Reserva não é sobra: é tempo comprado para imprevisto não virar dívida.',
      tema: 'reserva',
      conteudo: [
        'Reserva de emergência é dinheiro guardado para o imprevisto: renda que atrasa, conserto, saúde. Ela não serve para render muito; serve para estar lá, fácil de pegar, quando precisar.',
        semDados
          ? orientaLancar
          : r.reservaPercentual == null
            ? 'A casa ainda não tem uma meta de reserva cadastrada. O primeiro alvo pode ser pequeno: um mês de custo de vida. Depois, três.'
            : `A reserva está em ${percentual(r.reservaPercentual)} da meta. ${
                r.reservaPercentual >= 100
                  ? 'Base pronta: o próximo passo é planejar objetivos, não só se proteger.'
                  : 'Cada mês guardando um valor fixo aproxima a meta sem depender de sobra.'
              }`,
        'A referência comum é de 3 a 6 meses das despesas essenciais. Quem tem renda instável mira o teto da faixa; quem tem renda fixa pode começar pelo piso.',
      ],
      numeros: [
        numeroOuSemDado(
          'Reserva guardada',
          r.reservaPercentual == null ? null : percentual(r.reservaPercentual),
          'Da meta cadastrada',
        ),
        numeroOuSemDado('Fôlego hoje', r.folegoDias == null ? null : diasTexto(r.folegoDias)),
      ],
      missao: {
        id: 'casa-reserva-meta',
        texto:
          r.reservaPercentual == null
            ? 'Crie a meta de reserva com o primeiro alvo: um mês de custo de vida.'
            : 'Confira a meta de reserva e o valor que falta.',
        ctaLabel: 'Ver metas',
        ctaTo: '/metas',
        compartilhada: true,
      },
      simulador: {
        tipo: 'guardar-mes',
        titulo: 'E se eu guardar um valor fixo por mês?',
        rotuloValor: 'Guardar por mês (R$)',
        valorInicial: guardarSugerido,
        min: 25,
        max: 5000,
        passo: 25,
      },
    },
    {
      slug: 'casa-casal-divisao',
      titulo: 'Casal e divisão: justo não é sempre meio a meio',
      resumo: 'Dividir despesa sem briga: proporcional à renda costuma ser mais justo que metade igual.',
      tema: 'casal',
      conteudo: [
        'Quando duas rendas são diferentes, dividir tudo meio a meio pesa mais para quem ganha menos. A divisão proporcional faz cada um contribuir com a mesma fatia da própria renda.',
        semDados
          ? orientaLancar
          : `Este mês saíram ${formatBRL(r.despesaMes)} da casa. A pergunta não é só "quem pagou", e sim "a divisão combinada foi respeitada?" — o acerto do casal mostra isso sem achismo.`,
        'Combinado claro vale mais que conta perfeita: o que é da casa, o que é de cada um, e quando fazem o acerto. Dinheiro conversado briga menos.',
      ],
      numeros: [
        numeroOuSemDado('Despesa da casa no mês', semDados ? null : formatBRL(r.despesaMes)),
        numeroOuSemDado('Renda de referência', semDados ? null : formatBRL(r.rendaReferencia)),
      ],
      missao: {
        id: 'casa-casal-acerto',
        texto: 'Façam o acerto do mês juntos e combinem a regra do próximo mês.',
        ctaLabel: 'Ver divisão do casal',
        ctaTo: '/casal',
        compartilhada: true,
      },
    },
    {
      slug: 'casa-salario-ponto',
      titulo: 'Salário, ponto e o próximo pagamento',
      resumo: 'Saber quando o dinheiro cai — e o que acontece se atrasar — muda o planejamento do mês.',
      tema: 'salario',
      conteudo: [
        'Planejamento de verdade começa pelo calendário: quando o salário cai, quando as contas vencem e o que acontece no meio do caminho. Salário no dia 30 não paga aluguel do dia 5 sem fôlego.',
        semDados
          ? orientaLancar
          : `A renda de referência da casa é ${formatBRL(r.rendaReferencia)} e o fôlego atual é de ${diasTexto(r.folegoDias)}. Se o próximo pagamento atrasar, é o fôlego que segura as contas essenciais.`,
        'Hora extra, adiantamento e desconto de folha mudam o valor que cai. Registrar o ponto e conferir o holerite evita planejar com um salário que não vem.',
      ],
      numeros: [
        numeroOuSemDado('Renda de referência', semDados ? null : formatBRL(r.rendaReferencia)),
        numeroOuSemDado('Fôlego hoje', r.folegoDias == null ? null : diasTexto(r.folegoDias)),
        numeroOuSemDado(
          'Livre por dia',
          r.livrePorDia == null ? null : formatBRL(r.livrePorDia),
        ),
      ],
      missao: {
        id: 'casa-salario-ponto-conferir',
        texto: 'Confira o ponto e a previsão do próximo pagamento em Meu trabalho.',
        ctaLabel: 'Abrir meu trabalho',
        ctaTo: '/meu-trabalho',
        compartilhada: false,
      },
      simulador: {
        tipo: 'atraso-salario',
        titulo: 'E se o salário atrasar?',
        rotuloValor: 'Atraso (dias)',
        valorInicial: 5,
        min: 1,
        max: 30,
        passo: 1,
      },
    },
  ]
}

/** Ordem da trilha por tema, conforme a saúde da casa. Tema desconhecido vai pro fim, na ordem original. */
const ORDEM_POR_SAUDE: Record<SaudeAcademia, string[]> = {
  vermelho: ['dividas', 'folego', 'livre-por-dia', 'orcamento', 'dre', 'comecar', 'reserva', 'salario', 'casal'],
  amarelo: ['orcamento', 'reserva', 'folego', 'livre-por-dia', 'dre', 'dividas', 'casal', 'salario', 'comecar'],
  verde: ['reserva', 'dre', 'orcamento', 'casal', 'salario', 'folego', 'livre-por-dia', 'dividas', 'comecar'],
  'sem-dados': ['comecar', 'salario', 'folego', 'livre-por-dia', 'dre', 'orcamento', 'dividas', 'reserva', 'casal'],
}

export function ordenarTrilhaCasa(
  aulas: AulaPersonalizada[],
  r: ResumoCasaAcademia,
): AulaPersonalizada[] {
  const ordem = ORDEM_POR_SAUDE[r.saude]
  const rank = (aula: AulaPersonalizada) => {
    const i = ordem.indexOf(aula.tema)
    return i === -1 ? ordem.length : i
  }
  return aulas
    .map((aula, indice) => ({ aula, indice }))
    .sort((a, b) => rank(a.aula) - rank(b.aula) || a.indice - b.indice)
    .map(({ aula }) => aula)
}

export function simularAulaCasa(
  tipo: TipoSimuladorAula,
  r: ResumoCasaAcademia,
  valor: number,
): { titulo: string; texto: string } {
  switch (tipo) {
    case 'guardar-mes': {
      const titulo = `Guardando ${formatBRL(Math.max(0, valor))} por mês`
      const baseMes = r.despesaMes > 0 ? r.despesaMes : r.rendaReferencia
      if (!r.temDados || baseMes <= 0 || valor <= 0) {
        return {
          titulo,
          texto:
            'Ainda não há gasto ou renda lançados para estimar a reserva. Lance o mês primeiro: a meta nasce do seu custo de vida real, não de um número genérico.',
        }
      }
      const umMes = baseMes
      const tresMeses = baseMes * 3
      const mesesUm = Math.ceil(umMes / valor)
      const mesesTres = Math.ceil(tresMeses / valor)
      return {
        titulo,
        texto: `Com ${formatBRL(valor)} por mês, um mês de custo de vida (${formatBRL(umMes)}) chega em ${mesesUm} ${mesesUm === 1 ? 'mês' : 'meses'}, e a reserva de três meses (${formatBRL(tresMeses)}) em ${mesesTres} meses. É estimativa sem rendimento: guardar é o passo, render é bônus.`,
      }
    }
    case 'contas-mais': {
      const titulo = `Se as contas subirem ${percentual(Math.max(0, valor))}`
      if (!r.temDados || r.folegoDias == null) {
        return {
          titulo,
          texto:
            'Ainda não dá para estimar o fôlego sem lançamentos de gasto essencial ou orçamento. Importe o extrato e a simulação passa a usar o seu custo de vida.',
        }
      }
      const novoFolego = Math.floor(r.folegoDias / (1 + Math.max(0, valor) / 100))
      const extraMes = r.despesaMes > 0 ? (r.despesaMes * Math.max(0, valor)) / 100 : 0
      return {
        titulo,
        texto: `O fôlego cairia de ${diasTexto(r.folegoDias)} para ${diasTexto(novoFolego)}${
          extraMes > 0 ? `, e sairiam cerca de ${formatBRL(extraMes)} a mais por mês` : ''
        }. É para esse cenário que a reserva existe.`,
      }
    }
    case 'quitar-cartao': {
      const titulo = `Pagando ${formatBRL(Math.max(0, valor))} por mês no cartão`
      const divida = r.faturaCartao > 0 ? r.faturaCartao : r.dividasTotal
      if (!r.temDados) {
        return {
          titulo,
          texto:
            'Sem lançamentos, não há fatura conhecida para simular. Lance o cartão e as contas para ver o plano com o seu valor real.',
        }
      }
      if (divida <= 0) {
        return {
          titulo,
          texto: 'Não há fatura de cartão em aberto agora — nada para quitar. Manter assim é o plano.',
        }
      }
      if (valor <= 0) {
        return { titulo, texto: 'Escolha um valor mensal maior que zero para montar o plano.' }
      }
      const mesesSemJuros = Math.ceil(divida / valor)
      // Estimativa rotulada: rotativo a 10% ao mês só para ordem de grandeza.
      const taxaEstimada = 0.1
      const jurosMes = divida * taxaEstimada
      const textoJuros =
        valor <= jurosMes
          ? ` Atenção: com juros estimados de 10% ao mês (estimativa, confira a taxa real na fatura), ${formatBRL(valor)} nem cobre o juro do primeiro mês (${formatBRL(jurosMes)}) — assim a dívida não cai. Vale negociar ou aumentar o pagamento.`
          : ` Com juros estimados de 10% ao mês (estimativa, confira a taxa real na fatura), o prazo alonga para cerca de ${Math.ceil(
              -Math.log(1 - (divida * taxaEstimada) / valor) / Math.log(1 + taxaEstimada),
            )} meses. Sem promessa: a taxa real da sua fatura decide.`
      return {
        titulo,
        texto: `A dívida considerada é ${formatBRL(divida)}. Sem juros, ${formatBRL(valor)} por mês quita em ${mesesSemJuros} ${mesesSemJuros === 1 ? 'mês' : 'meses'}.${textoJuros}`,
      }
    }
    case 'atraso-salario': {
      const dias = Math.max(0, Math.round(valor))
      const titulo = `Se o salário atrasar ${diasTexto(dias)}`
      const custoDia = r.despesaMes > 0 ? r.despesaMes / 30 : 0
      if (!r.temDados || custoDia <= 0) {
        return {
          titulo,
          texto:
            'Sem gasto lançado, não dá para dizer quanto um atraso aperta. Lance as contas do mês e a simulação usa o seu custo por dia.',
        }
      }
      const precisa = custoDia * dias
      const comparacao =
        r.folegoDias == null
          ? 'O fôlego ainda não é estimável, então trate esse valor como o mínimo para guardar.'
          : r.folegoDias >= dias
            ? `O fôlego atual (${diasTexto(r.folegoDias)}) cobre esse atraso.`
            : `O fôlego atual (${diasTexto(r.folegoDias)}) não cobre: faltariam ${diasTexto(dias - r.folegoDias)} de custo de vida.`
      return {
        titulo,
        texto: `Um atraso de ${diasTexto(dias)} pede cerca de ${formatBRL(precisa)} guardados para o essencial (${formatBRL(custoDia)} por dia). ${comparacao}`,
      }
    }
  }
}

export function diagnosticarCasa(r: ResumoCasaAcademia): DiagnosticoAcademia {
  if (!r.temDados || r.nota == null) {
    return {
      nota: null,
      faixa: 'Sem dados ainda',
      motivos: r.motivos,
      proximoPasso: 'Importar o extrato ou lançar salário e contas do mês para o primeiro diagnóstico.',
    }
  }
  const faixa =
    r.saude === 'verde'
      ? 'Casa no verde'
      : r.saude === 'amarelo'
        ? 'Casa no amarelo: atenção'
        : 'Casa no vermelho: aperto'
  const proximoPasso =
    r.vencidasQtd > 0
      ? `Resolver as ${r.vencidasQtd} conta(s) vencida(s) (${formatBRL(r.vencidasValor)}): pagar ou negociar antes de multa e juros crescerem.`
      : r.faturaCartao > 0 && r.rendaReferencia > 0 && r.faturaCartao > r.rendaReferencia * 0.3
        ? `Atacar a fatura do cartão (${formatBRL(r.faturaCartao)}) com pagamento fixo mensal e pausar o uso desse cartão.`
        : r.orcamentosEstourados > 0
          ? `Revisar as ${r.orcamentosEstourados} categoria(s) de orçamento estouradas: teto realista ou gasto para ajustar.`
          : r.reservaPercentual == null
            ? 'Criar a meta de reserva de emergência com o primeiro alvo de um mês de custo de vida.'
            : r.reservaPercentual < 100
              ? `Completar a reserva (está em ${percentual(r.reservaPercentual)} da meta) guardando um valor fixo por mês.`
              : 'Base pronta: planejar o próximo objetivo e revisar o mês no fechamento.'
  return { nota: r.nota, faixa, motivos: r.motivos, proximoPasso }
}

export function compararDiagnosticos(
  anterior: DiagnosticoAcademia | null,
  atual: DiagnosticoAcademia,
): string {
  if (anterior == null || anterior.nota == null) {
    return atual.nota == null
      ? 'Ainda não há diagnóstico: lance ou importe os dados para começar a acompanhar.'
      : `Primeiro diagnóstico da casa: nota ${atual.nota.toLocaleString('pt-BR')} (${atual.faixa}). Daqui para frente dá para comparar mês a mês.`
  }
  if (atual.nota == null) {
    return 'O diagnóstico atual está sem dados, então não dá para comparar com o anterior.'
  }
  const diff = Math.round((atual.nota - anterior.nota) * 10) / 10
  const diffTexto = Math.abs(diff).toLocaleString('pt-BR', { minimumFractionDigits: 1 })
  if (diff >= 0.5) {
    return `A nota subiu de ${anterior.nota.toLocaleString('pt-BR')} para ${atual.nota.toLocaleString('pt-BR')} (+${diffTexto}). ${atual.faixa}. Próximo passo: ${atual.proximoPasso}`
  }
  if (diff <= -0.5) {
    return `A nota caiu de ${anterior.nota.toLocaleString('pt-BR')} para ${atual.nota.toLocaleString('pt-BR')} (−${diffTexto}). ${atual.faixa}. Próximo passo: ${atual.proximoPasso}`
  }
  return `A nota ficou estável em ${atual.nota.toLocaleString('pt-BR')} (${atual.faixa}). Próximo passo: ${atual.proximoPasso}`
}
