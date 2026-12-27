import type { ContaFinanceira, Cotacao, ItemPatrimonial, Lancamento, Meta } from './types'
import { calcularPatrimonio } from './indicadores'
import { saldoConta, ultimosMeses } from './reports'
import { converterParaBRL, moedaDaConta } from './moeda'
import { arredondarCentavos } from './dinheiro'
import { hojeISO } from './format'
import { saldosComPessoas } from './revisaoDados'

/**
 * Balanço patrimonial da família: "o que a gente tem e o que a gente deve?"
 *
 * Base é `calcularPatrimonio` (o mesmo cálculo dos Indicadores): saldo
 * realizado das contas (positivo = ativo, negativo = dívida, ex. fatura de
 * cartão em aberto) + itens patrimoniais cadastrados, com moeda estrangeira
 * convertida pela cotação. Sobre essa base, o balanço acrescenta o que o
 * cálculo antigo não via:
 *
 * - Contas previstas a pagar (despesa 'previsto', vencida ou a vencer, em
 *   qualquer conta, inclusive cartão): ainda não saíram do saldo realizado,
 *   então são obrigação conhecida e entram no passivo circulante. Despesa
 *   prevista de cartão NÃO duplica a fatura: a fatura do passivo base só tem
 *   despesa realizada (saldoConta conta só 'realizado').
 * - Receitas previstas NÃO entram no patrimônio líquido (dinheiro que ainda
 *   não caiu não é ativo); aparecem como linha informativa "a receber".
 * - Dinheiro guardado para metas já está dentro do saldo da conta vinculada,
 *   ou seja, já é ativo: aparece como detalhe "dentro do ativo", nunca somado
 *   de novo.
 * - Dívidas do Planejador (itens passivos + fatura em aberto) já estão no
 *   passivo base; aqui só ganham detalhe em linhas próprias.
 *
 * Evolução: patrimônio líquido reconstruído no fim de cada mês só com o saldo
 * realizado das contas (itens e previstas de hoje não têm histórico), por
 * isso a série é rotulada como aproximação na tela.
 */

export interface LinhaBalanco {
  rotulo: string
  valor: number
  detalhe?: string
}

export interface Balanco {
  ativoCirculante: number
  ativoNaoCirculante: number
  ativoTotal: number
  passivoCirculante: number
  passivoNaoCirculante: number
  passivoTotal: number
  patrimonioLiquido: number
  /** Linhas do ativo, da mais líquida pra menos líquida. */
  linhasAtivo: LinhaBalanco[]
  /** Linhas do passivo, do mais urgente pro mais distante. */
  linhasPassivo: LinhaBalanco[]
  /** Dentro do ativo: saldo guardado nas contas vinculadas a metas (não somar de novo). */
  guardadoMetas: number
  /** Informativo, fora do PL: receitas previstas ainda não recebidas. */
  aReceberPrevisto: number
  /** Obrigações previstas já vencidas e não pagas (parte do passivo circulante). */
  previstasVencidas: number
  /** PL aproximado no fim dos últimos meses (só saldo realizado das contas). */
  evolucao: { mes: string; patrimonioLiquido: number }[]
}

export function calcularBalanco(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  itens: ItemPatrimonial[],
  metas: Meta[] = [],
  cotacoes: Cotacao[] = [],
  hoje: Date = new Date(),
): Balanco {
  const base = calcularPatrimonio(contas, lancamentos, itens, cotacoes)
  const hojeIso = hojeISO(hoje)
  const contaPorId = new Map(contas.map((c) => [c.id, c]))

  const converter = (l: Lancamento) => {
    const conta = contaPorId.get(l.contaId)
    return converterParaBRL(l.valor, conta ? moedaDaConta(conta) : 'BRL', cotacoes)
  }

  const previstas = lancamentos.filter((l) => l.status === 'previsto' && l.tipo === 'despesa')
  const previstasVencidas = arredondarCentavos(
    previstas.filter((l) => l.data < hojeIso).reduce((a, l) => a + converter(l), 0),
  )
  const previstasAVencer = arredondarCentavos(
    previstas.filter((l) => l.data >= hojeIso).reduce((a, l) => a + converter(l), 0),
  )
  const aReceberPrevisto = arredondarCentavos(
    lancamentos
      .filter((l) => l.status === 'previsto' && l.tipo === 'receita')
      .reduce((a, l) => a + converter(l), 0),
  )

  // Guardado para metas: saldo positivo das contas vinculadas (já está no ativo).
  const idsContasMeta = new Set(metas.map((m) => m.contaId))
  const guardadoMetas = arredondarCentavos(
    contas
      .filter((c) => c.id != null && idsContasMeta.has(c.id))
      .reduce((a, c) => {
        const saldo = converterParaBRL(saldoConta(c, lancamentos), moedaDaConta(c), cotacoes)
        return a + Math.max(0, saldo)
      }, 0),
  )

  // Identidade ao centavo: cada total nasce da soma das partes já arredondadas
  // e o PL é o resíduo (ativo − passivo), então ativo = passivo + PL sempre,
  // sem o centavo de diferença que arredondar cada total por fora criava.
  // Empréstimo familiar classificado: dinheiro recebido já está no saldo
  // (ativo), o que falta devolver é passivo; empréstimo feito é a receber.
  const saldosPessoas = saldosComPessoas(lancamentos)
  const deveParaPessoas = arredondarCentavos(
    saldosPessoas.reduce((a, x) => a + Math.max(0, x.deveParaPessoa), 0),
  )
  const pessoasDevem = arredondarCentavos(
    saldosPessoas.reduce((a, x) => a + Math.max(0, x.pessoaDeve), 0),
  )
  const ativoCirculante = arredondarCentavos(base.ativoCirculante + pessoasDevem)
  const ativoNaoCirculante = arredondarCentavos(base.ativoNaoCirculante)
  const ativoTotal = arredondarCentavos(ativoCirculante + ativoNaoCirculante)
  const passivoNaoCirculante = arredondarCentavos(base.passivoNaoCirculante)
  const passivoCirculante = arredondarCentavos(base.passivoCirculante + previstasVencidas + previstasAVencer + deveParaPessoas)
  const passivoTotal = arredondarCentavos(passivoCirculante + passivoNaoCirculante)
  const patrimonioLiquido = arredondarCentavos(ativoTotal - passivoTotal)
  const itensPassivos = itensPassivosCirculantes(itens)

  const linhasAtivo: LinhaBalanco[] = [
    {
      rotulo: 'Dinheiro na mão e no banco',
      valor: arredondarCentavos(base.disponibilidades),
      detalhe: 'Carteira e conta corrente com saldo positivo',
    },
    {
      rotulo: 'Outros ativos de curto prazo',
      valor: arredondarCentavos(ativoCirculante - arredondarCentavos(base.disponibilidades) - pessoasDevem),
      detalhe: 'Poupança, investimentos líquidos e itens de curto prazo',
    },
    {
      rotulo: 'Empréstimo familiar a receber',
      valor: pessoasDevem,
      detalhe: 'Valor emprestado para pessoa da família, ainda não devolvido',
    },
    {
      rotulo: 'Bens e investimentos de longo prazo',
      valor: ativoNaoCirculante,
      detalhe: 'Imóveis, veículos e o que não vira dinheiro rápido',
    },
  ].filter((l) => l.valor !== 0)

  const linhasPassivo: LinhaBalanco[] = [
    {
      rotulo: 'Contas vencidas e não pagas',
      valor: previstasVencidas,
      detalhe: 'Despesa prevista com data passada, ainda em aberto',
    },
    {
      rotulo: 'Faturas e saldos negativos',
      valor: arredondarCentavos(passivoCirculante - previstasVencidas - previstasAVencer - itensPassivos - deveParaPessoas),
      detalhe: 'Cartão em aberto e conta no vermelho',
    },
    {
      rotulo: 'Contas previstas a vencer',
      valor: previstasAVencer,
      detalhe: 'O que já está lançado para pagar nos próximos meses',
    },
    {
      rotulo: 'Empréstimo familiar a devolver',
      valor: deveParaPessoas,
      detalhe: 'Pix de mãe/família classificado como empréstimo, ainda não devolvido',
    },
    {
      rotulo: 'Dívidas cadastradas de curto prazo',
      valor: itensPassivos,
      detalhe: 'Empréstimos e financiamentos do Patrimônio',
    },
    {
      rotulo: 'Dívidas de longo prazo',
      valor: passivoNaoCirculante,
      detalhe: 'Financiamentos e empréstimos longos do Patrimônio',
    },
  ].filter((l) => l.valor !== 0)

  const evolucao = ultimosMeses(6, hoje).map((mes) => {
    const [ano, mesNum] = mes.split('-').map(Number)
    const ultimoDia = new Date(ano, mesNum, 0).getDate()
    const ateData = `${mes}-${String(ultimoDia).padStart(2, '0')}`
    const saldoContas = contas.reduce(
      (a, c) =>
        a + converterParaBRL(saldoConta(c, lancamentos, { ateData }), moedaDaConta(c), cotacoes),
      0,
    )
    return { mes, patrimonioLiquido: arredondarCentavos(saldoContas) }
  })

  return {
    ativoCirculante,
    ativoNaoCirculante,
    ativoTotal,
    passivoCirculante,
    passivoNaoCirculante,
    passivoTotal,
    patrimonioLiquido,
    linhasAtivo,
    linhasPassivo,
    guardadoMetas,
    aReceberPrevisto,
    previstasVencidas,
    evolucao,
  }
}

function itensPassivosCirculantes(itens: ItemPatrimonial[]): number {
  return arredondarCentavos(
    itens.filter((i) => i.tipo === 'passivo' && i.classificacao === 'circulante').reduce((a, i) => a + i.valor, 0),
  )
}
