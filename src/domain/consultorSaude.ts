import type {
  Categoria,
  ContaFinanceira,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
} from './types'
import { adicionarDias, chaveMes, diasEntre, formatBRL } from './format'
import { saldoConta } from './reports'
import { arredondarCentavos } from './dinheiro'
import { moedaDaConta } from './moeda'

/**
 * Saúde financeira de uma família para o painel do consultor (multi-famílias).
 *
 * Conta aberta / simplificações honestas (é um semáforo de triagem, não um
 * balanço auditado — para isso existem balanco.ts/folego.ts/livrePorDia.ts,
 * cujos horizontes próprios não casam com o contrato daqui):
 * - Mês corrente = mês de `hojeISO`; receita/despesa/resultado do mês só
 *   contam lançamento 'realizado' (transferência fora). Previsto vencido =
 *   despesa 'previsto' com data < hoje.
 * - Saldo = saldoInicial das contas não-cartão em BRL (não arquivadas) +
 *   realizados nelas (via saldoConta, que trata transferência entre contas).
 *   Conta em moeda estrangeira fica fora: somar dólar com real sem cotação
 *   daria número falso. Despesa realizada no cartão não abate o saldo (só
 *   sai quando a fatura é paga) — limitação conhecida do patrimônio líquido.
 * - Fôlego (dias) = saldo / custo diário essencial estimado. Custo mensal
 *   estimado = média mensal da despesa realizada dos últimos 3 meses
 *   fechados que tiveram despesa (só categorias marcadas `essencial`, se
 *   houver alguma marcada; senão toda despesa, como aproximação). Sem mês
 *   fechado com despesa, usa a despesa realizada do mês corrente; sem ela,
 *   a soma das recorrentes ativas de despesa. Custo diário = mensal / 30.
 *   Sem custo estimável, fôlego = null (não inventa número).
 * - Fatura do cartão = despesas previstas em contas cartão com data de hoje
 *   até hoje+30 dias (vencida de cartão aparece em vencidas, não aqui).
 * - Dívidas = passivos patrimoniais + fatura do cartão (acima).
 *   Endividamento = dívidas / receita do mês (null sem receita).
 *   Patrimônio líquido = saldo + ativos patrimoniais − dívidas.
 * - Livre por dia (simplificado) = (saldo + receitas previstas nos próximos
 *   30 dias − despesas previstas nos próximos 30 dias) / 30. Não simula o
 *   dia a dia nem o fechamento da fatura como livrePorDia.ts.
 * - Taxa de poupança = resultado do mês / receita do mês (null sem receita).
 * - Dias sem lançar = dias desde o último lançamento realizado (qualquer
 *   tipo); null se nunca houve realizado.
 * - Meta atrasada = dataAlvo passada e saldo da conta vinculada abaixo do
 *   valor alvo (sem conta vinculada conhecida, considera atrasada).
 *
 * Pontuação 0–100, começa em 100 e perde pontos (motivos em pt-BR):
 * resultado negativo −25; vencidas −20 (−10 a mais se somam mais que a
 * receita do mês); fôlego < 15 dias −20 (15–29 dias −5); endividamento
 * > 1 −20 (> 3, −10 a mais; > 0,5, −10); orçamento estourado −10 cada
 * (teto −20); dados parados > 15 dias −15 (8–15 dias −5; sem nenhum
 * realizado −15); fatura maior que a receita do mês −15; saldo negativo
 * −15; poupança positiva abaixo de 10% da receita −5; meta atrasada −5
 * cada (teto −10). Semáforo: ≥ 75 verde, ≥ 45 amarelo, senão vermelho.
 * Sem nenhum lançamento: 'sem_dados', pontuação 0.
 */

export interface DadosFamiliaAnalise {
  lancamentos: Lancamento[]
  contas: ContaFinanceira[]
  categorias: Categoria[]
  orcamentos: OrcamentoCategoria[]
  metas: Meta[]
  itensPatrimoniais: ItemPatrimonial[]
  recorrentes: LancamentoRecorrente[]
}

export type Semaforo = 'verde' | 'amarelo' | 'vermelho' | 'sem_dados'

export interface AlertaFamilia {
  chave: string
  titulo: string
  descricao: string
  urgencia: 'alta' | 'media' | 'baixa'
}

export interface AnaliseFamilia {
  semaforo: Semaforo
  pontuacao: number
  motivos: string[]
  alertas: AlertaFamilia[]
  indicadores: {
    receitaMes: number
    despesaMes: number
    resultadoMes: number
    taxaPoupanca: number | null
    vencidasQtd: number
    vencidasValor: number
    folegoDias: number | null
    endividamento: number | null
    orcamentosEstourados: { categoria: string; limite: number; gasto: number }[]
    diasSemLancar: number | null
    faturaCartao: number
    livrePorDia: number | null
    saldo: number
    patrimonioLiquido: number
    evolucao6m: { mes: string; receita: number; despesa: number; resultado: number }[]
    maioresCategorias: { categoria: string; valor: number }[]
    dividas: number
  }
}

const JANELA_DIAS = 30

function arredondar4(valor: number): number {
  return Math.round(valor * 10000) / 10000
}

function soma(valores: number[]): number {
  return arredondarCentavos(valores.reduce((a, v) => a + v, 0))
}

/** Chaves yyyy-MM dos `n` meses terminando no mês de hojeISO (ordem cronológica). */
function ultimosMeses(hojeISO: string, n: number): string[] {
  const [ano, mes] = hojeISO.split('-').map(Number)
  const meses: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1)
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return meses
}

export function analisarFamilia(dados: DadosFamiliaAnalise, hojeISO: string): AnaliseFamilia {
  const { lancamentos, contas, categorias, orcamentos, metas, itensPatrimoniais, recorrentes } = dados
  const mesCorrente = chaveMes(hojeISO)
  const fimJanela = adicionarDias(hojeISO, JANELA_DIAS)
  const categoriaPorId = new Map(categorias.map((c) => [c.id, c]))

  const realizados = lancamentos.filter((l) => l.status === 'realizado')
  const doMes = realizados.filter((l) => chaveMes(l.data) === mesCorrente)
  const receitaMes = soma(doMes.filter((l) => l.tipo === 'receita').map((l) => l.valor))
  const despesaMes = soma(doMes.filter((l) => l.tipo === 'despesa').map((l) => l.valor))
  const resultadoMes = arredondarCentavos(receitaMes - despesaMes)
  const taxaPoupanca = receitaMes > 0 ? arredondar4(resultadoMes / receitaMes) : null

  const vencidas = lancamentos.filter(
    (l) => l.status === 'previsto' && l.tipo === 'despesa' && l.data < hojeISO,
  )
  const vencidasValor = soma(vencidas.map((l) => l.valor))

  const contasComuns = contas.filter(
    (c) => c.id != null && !c.arquivada && c.tipo !== 'cartao' && moedaDaConta(c) === 'BRL',
  )
  const saldo = soma(contasComuns.map((c) => saldoConta(c, lancamentos)))

  const idsCartao = new Set(
    contas
      .filter((c) => c.id != null && !c.arquivada && c.tipo === 'cartao' && moedaDaConta(c) === 'BRL')
      .map((c) => c.id),
  )
  const faturaCartao = soma(
    lancamentos
      .filter(
        (l) =>
          l.status === 'previsto' &&
          l.tipo === 'despesa' &&
          idsCartao.has(l.contaId) &&
          l.data >= hojeISO &&
          l.data <= fimJanela,
      )
      .map((l) => l.valor),
  )

  const ativos = soma(itensPatrimoniais.filter((i) => i.tipo === 'ativo').map((i) => i.valor))
  const passivos = soma(itensPatrimoniais.filter((i) => i.tipo === 'passivo').map((i) => i.valor))
  const dividas = arredondarCentavos(passivos + faturaCartao)
  const patrimonioLiquido = arredondarCentavos(saldo + ativos - dividas)
  const endividamento = receitaMes > 0 ? arredondar4(dividas / receitaMes) : null

  // Fôlego: custo mensal essencial estimado (ver cabeçalho).
  const idsEssenciais = new Set(
    categorias.filter((c) => c.tipo === 'despesa' && c.essencial).map((c) => c.id),
  )
  const despesaEssencial = (l: Lancamento) =>
    l.tipo === 'despesa' && (idsEssenciais.size === 0 || (l.categoriaId != null && idsEssenciais.has(l.categoriaId)))
  const mesesFechados = ultimosMeses(hojeISO, 4).slice(0, 3)
  const despesasFechadas = realizados.filter((l) => mesesFechados.includes(chaveMes(l.data)) && despesaEssencial(l))
  const mesesComDespesa = new Set(despesasFechadas.map((l) => chaveMes(l.data))).size
  let custoMensal = 0
  if (mesesComDespesa > 0) {
    custoMensal = soma(despesasFechadas.map((l) => l.valor)) / mesesComDespesa
  } else if (despesaMes > 0) {
    custoMensal = soma(doMes.filter(despesaEssencial).map((l) => l.valor))
  }
  if (custoMensal <= 0) {
    custoMensal = soma(recorrentes.filter((r) => r.ativo && r.tipo === 'despesa').map((r) => r.valor))
  }
  const folegoDias =
    custoMensal > 0 ? Math.round((saldo / (custoMensal / JANELA_DIAS)) * 10) / 10 : null

  // Livre por dia simplificado (ver cabeçalho).
  const previstasJanela = (tipo: 'receita' | 'despesa') =>
    soma(
      lancamentos
        .filter(
          (l) => l.status === 'previsto' && l.tipo === tipo && l.data >= hojeISO && l.data <= fimJanela,
        )
        .map((l) => l.valor),
    )
  const livrePorDia = arredondarCentavos(
    (saldo + previstasJanela('receita') - previstasJanela('despesa')) / JANELA_DIAS,
  )

  // Orçamentos estourados no mês corrente (gasto realizado).
  const gastoPorCategoria = new Map<number, number>()
  for (const l of doMes) {
    if (l.tipo !== 'despesa' || l.categoriaId == null) continue
    gastoPorCategoria.set(l.categoriaId, (gastoPorCategoria.get(l.categoriaId) ?? 0) + l.valor)
  }
  const orcamentosEstourados = orcamentos
    .map((o) => ({
      categoria: categoriaPorId.get(o.categoriaId)?.nome ?? 'Sem categoria',
      limite: arredondarCentavos(o.valorLimite),
      gasto: arredondarCentavos(gastoPorCategoria.get(o.categoriaId) ?? 0),
    }))
    .filter((o) => o.gasto > o.limite)
    .sort((a, b) => b.gasto - b.limite - (a.gasto - a.limite))

  const maioresCategorias = [...gastoPorCategoria.entries()]
    .map(([categoriaId, valor]) => ({
      categoria: categoriaPorId.get(categoriaId)?.nome ?? 'Sem categoria',
      valor: arredondarCentavos(valor),
    }))
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 5)

  const evolucao6m = ultimosMeses(hojeISO, 6).map((mes) => {
    const doMesEvolucao = realizados.filter((l) => chaveMes(l.data) === mes)
    const receita = soma(doMesEvolucao.filter((l) => l.tipo === 'receita').map((l) => l.valor))
    const despesa = soma(doMesEvolucao.filter((l) => l.tipo === 'despesa').map((l) => l.valor))
    return { mes, receita, despesa, resultado: arredondarCentavos(receita - despesa) }
  })

  const ultimoRealizado = realizados.map((l) => l.data).sort().at(-1)
  const diasSemLancar = ultimoRealizado ? Math.max(0, diasEntre(ultimoRealizado, hojeISO)) : null

  const metasAtrasadas = metas.filter((m) => {
    if (m.dataAlvo >= hojeISO) return false
    const conta = contas.find((c) => c.id === m.contaId)
    return !conta || saldoConta(conta, lancamentos) < m.valorAlvo
  })

  const indicadores: AnaliseFamilia['indicadores'] = {
    receitaMes,
    despesaMes,
    resultadoMes,
    taxaPoupanca,
    vencidasQtd: vencidas.length,
    vencidasValor,
    folegoDias,
    endividamento,
    orcamentosEstourados,
    diasSemLancar,
    faturaCartao,
    livrePorDia,
    saldo,
    patrimonioLiquido,
    evolucao6m,
    maioresCategorias,
    dividas,
  }

  if (lancamentos.length === 0) {
    return {
      semaforo: 'sem_dados',
      pontuacao: 0,
      motivos: ['Sem lançamentos para analisar: a família ainda não registrou receitas nem despesas.'],
      alertas: [
        {
          chave: 'dados-parados',
          titulo: 'Sem dados',
          descricao: 'Nenhum lançamento registrado. Peça para a família começar a lançar receitas e despesas.',
          urgencia: 'alta',
        },
      ],
      indicadores,
    }
  }

  let pontuacao = 100
  const motivos: string[] = []
  const alertas: AlertaFamilia[] = []
  const penalizar = (pontos: number, motivo: string) => {
    pontuacao -= pontos
    motivos.push(motivo)
  }

  if (resultadoMes < 0) {
    penalizar(25, `Gastou ${formatBRL(-resultadoMes)} a mais do que ganhou neste mês.`)
    alertas.push({
      chave: 'resultado-negativo',
      titulo: 'Mês no vermelho',
      descricao: `Despesas de ${formatBRL(despesaMes)} contra receitas de ${formatBRL(receitaMes)} neste mês.`,
      urgencia: receitaMes === 0 || despesaMes > receitaMes * 1.2 ? 'alta' : 'media',
    })
  } else if (receitaMes > 0) {
    motivos.push(`Sobrou ${formatBRL(resultadoMes)} neste mês.`)
    if (taxaPoupanca != null && taxaPoupanca < 0.1) {
      penalizar(5, 'A sobra do mês é menor que 10% da receita: margem apertada para imprevistos.')
    }
  }

  if (vencidas.length > 0) {
    penalizar(
      20,
      `${vencidas.length} conta(s) vencida(s) somando ${formatBRL(vencidasValor)}.`,
    )
    if (vencidasValor > receitaMes) {
      penalizar(10, 'O total vencido passa a receita deste mês.')
    }
    alertas.push({
      chave: 'vencidas',
      titulo: 'Contas vencidas',
      descricao: `${vencidas.length} conta(s) vencida(s) e não paga(s), somando ${formatBRL(vencidasValor)}.`,
      urgencia: 'alta',
    })
  } else {
    motivos.push('Nenhuma conta vencida em aberto.')
  }

  if (saldo < 0) {
    penalizar(15, `Saldo negativo de ${formatBRL(saldo)} nas contas.`)
    alertas.push({
      chave: 'saldo-negativo',
      titulo: 'Saldo negativo',
      descricao: `As contas estão em ${formatBRL(saldo)}.`,
      urgencia: 'alta',
    })
  }

  if (folegoDias != null) {
    if (folegoDias < 15) {
      penalizar(20, `O saldo cobre só ${Math.max(0, Math.floor(folegoDias))} dia(s) do custo de vida estimado.`)
      alertas.push({
        chave: 'folego-baixo',
        titulo: 'Pouco fôlego',
        descricao: `Saldo de ${formatBRL(saldo)} cobre cerca de ${Math.max(0, Math.floor(folegoDias))} dia(s) do custo de vida estimado.`,
        urgencia: folegoDias < 7 ? 'alta' : 'media',
      })
    } else if (folegoDias < 30) {
      penalizar(5, `O saldo cobre cerca de ${Math.floor(folegoDias)} dias do custo de vida estimado, menos de um mês.`)
    } else {
      motivos.push(`O saldo cobre cerca de ${Math.floor(folegoDias)} dias do custo de vida estimado.`)
    }
  }

  if (endividamento != null) {
    if (endividamento > 1) {
      penalizar(20, `As dívidas (${formatBRL(dividas)}) passam a receita do mês.`)
      if (endividamento > 3) penalizar(10, 'As dívidas passam de três vezes a receita do mês.')
      alertas.push({
        chave: 'endividamento-alto',
        titulo: 'Dívidas altas',
        descricao: `Dívidas de ${formatBRL(dividas)} contra receita de ${formatBRL(receitaMes)} neste mês.`,
        urgencia: endividamento > 2 ? 'alta' : 'media',
      })
    } else if (endividamento > 0.5) {
      penalizar(10, `As dívidas (${formatBRL(dividas)}) já passam metade da receita do mês.`)
    }
  }

  if (orcamentosEstourados.length > 0) {
    penalizar(
      Math.min(20, orcamentosEstourados.length * 10),
      `Orçamento estourado em ${orcamentosEstourados.map((o) => o.categoria).join(', ')}.`,
    )
    for (const o of orcamentosEstourados) {
      alertas.push({
        chave: `orcamento:${o.categoria}`,
        titulo: `Orçamento de ${o.categoria} estourado`,
        descricao: `Gasto de ${formatBRL(o.gasto)} para um limite de ${formatBRL(o.limite)} neste mês.`,
        urgencia: o.gasto > o.limite * 1.5 ? 'alta' : 'media',
      })
    }
  }

  if (faturaCartao > 0 && faturaCartao > receitaMes) {
    penalizar(15, `A fatura do cartão dos próximos 30 dias (${formatBRL(faturaCartao)}) passa a receita do mês.`)
    alertas.push({
      chave: 'fatura-renda',
      titulo: 'Fatura maior que a renda',
      descricao: `Fatura prevista de ${formatBRL(faturaCartao)} nos próximos 30 dias, contra receita de ${formatBRL(receitaMes)} neste mês.`,
      urgencia: 'alta',
    })
  }

  if (diasSemLancar == null) {
    penalizar(15, 'Nenhum lançamento realizado registrado: não dá para saber a situação real.')
    alertas.push({
      chave: 'dados-parados',
      titulo: 'Sem lançamentos realizados',
      descricao: 'Só há previsões registradas. Peça para a família confirmar o que já entrou e saiu.',
      urgencia: 'media',
    })
  } else if (diasSemLancar > 15) {
    penalizar(15, `Faz ${diasSemLancar} dias que nada é lançado: os números podem estar velhos.`)
    alertas.push({
      chave: 'dados-parados',
      titulo: 'Dados parados',
      descricao: `Último lançamento há ${diasSemLancar} dias. Peça para a família atualizar os lançamentos.`,
      urgencia: diasSemLancar > 30 ? 'alta' : 'media',
    })
  } else if (diasSemLancar > 7) {
    penalizar(5, `Faz ${diasSemLancar} dias que nada é lançado.`)
  }

  if (metasAtrasadas.length > 0) {
    penalizar(
      Math.min(10, metasAtrasadas.length * 5),
      `Meta(s) com prazo vencido: ${metasAtrasadas.map((m) => m.nome).join(', ')}.`,
    )
    for (const m of metasAtrasadas) {
      alertas.push({
        chave: `meta-atrasada:${m.nome}`,
        titulo: `Meta "${m.nome}" atrasada`,
        descricao: `O prazo era ${m.dataAlvo} e o valor alvo de ${formatBRL(m.valorAlvo)} ainda não foi alcançado.`,
        urgencia: 'media',
      })
    }
  }

  pontuacao = Math.max(0, Math.min(100, Math.round(pontuacao)))
  const semaforo: Semaforo = pontuacao >= 75 ? 'verde' : pontuacao >= 45 ? 'amarelo' : 'vermelho'

  const pesoUrgencia = { alta: 0, media: 1, baixa: 2 }
  alertas.sort(
    (a, b) => pesoUrgencia[a.urgencia] - pesoUrgencia[b.urgencia] || a.chave.localeCompare(b.chave),
  )

  return { semaforo, pontuacao, motivos, alertas, indicadores }
}

const ROTULO_SEMAFORO: Record<Semaforo, string> = {
  verde: '🟢 Verde',
  amarelo: '🟡 Amarelo',
  vermelho: '🔴 Vermelho',
  sem_dados: '⚪ Sem dados',
}

/** Resumo curto para mandar no WhatsApp da família (negrito com *…*, como no app). */
export function resumoWhatsAppConsultor(
  nomeFamilia: string,
  analise: AnaliseFamilia,
  proximoPasso?: string,
): string {
  const i = analise.indicadores
  const linhas: string[] = [
    `*Resumo financeiro — ${nomeFamilia}*`,
    `Situação: ${ROTULO_SEMAFORO[analise.semaforo]} (${analise.pontuacao}/100)`,
    '',
    `Receitas do mês: ${formatBRL(i.receitaMes)}`,
    `Despesas do mês: ${formatBRL(i.despesaMes)}`,
    `Resultado do mês: ${formatBRL(i.resultadoMes)}`,
    `Saldo nas contas: ${formatBRL(i.saldo)}`,
  ]
  if (i.taxaPoupanca != null) {
    const percentual = (i.taxaPoupanca * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
    linhas.push(`Poupança do mês: ${percentual}% da receita`)
  }
  if (i.folegoDias != null) {
    linhas.push(`Fôlego do saldo: cerca de ${Math.max(0, Math.floor(i.folegoDias))} dia(s)`)
  }
  if (i.livrePorDia != null) {
    linhas.push(`Livre por dia (próximos 30 dias): ${formatBRL(i.livrePorDia)}`)
  }
  if (i.faturaCartao > 0) {
    linhas.push(`Fatura do cartão (próximos 30 dias): ${formatBRL(i.faturaCartao)}`)
  }
  if (i.vencidasQtd > 0) {
    linhas.push(`Contas vencidas: ${i.vencidasQtd} somando ${formatBRL(i.vencidasValor)}`)
  }
  if (i.dividas > 0) {
    linhas.push(`Dívidas: ${formatBRL(i.dividas)}`)
  }

  linhas.push('')
  if (analise.alertas.length > 0) {
    linhas.push('*Pontos de atenção:*')
    for (const alerta of analise.alertas.slice(0, 3)) {
      linhas.push(`• ${alerta.titulo}: ${alerta.descricao}`)
    }
  } else {
    linhas.push('Sem alertas no momento. Continuem lançando tudo direitinho.')
  }

  const passo =
    proximoPasso ??
    (analise.alertas.length > 0
      ? `vamos começar por: ${analise.alertas[0].titulo.toLowerCase()}.`
      : 'manter os lançamentos em dia e revisar de novo no mês que vem.')
  linhas.push('', `*Próximo passo:* ${passo}`)

  return linhas.join('\n')
}
