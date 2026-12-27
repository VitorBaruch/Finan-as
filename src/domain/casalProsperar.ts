import { arredondarCentavos, dividirProporcional } from './dinheiro'

/**
 * Casal prosperar: calculadoras puras de planejamento a dois.
 *
 * Convenções de todo o módulo:
 * - dinheiro em reais (number), sempre arredondado a centavos na saída;
 * - campos `*Percentual*` são pontos percentuais (12,5 = 12,5%), nunca fração;
 * - entradas inválidas (NaN, Infinity, negativo onde não faz sentido) são
 *   tratadas como 0 em vez de propagar NaN para a tela;
 * - nenhuma função lê relógio, rede ou banco: tudo vem por parâmetro, para a
 *   mesma conta poder ser refeita na tela, no relatório e no teste.
 *
 * Onde existe uma regra de bolso (e não uma conta fechada), o retorno traz o
 * rótulo `heuristica` dizendo isso com todas as letras — a pessoa decide,
 * a heurística só sugere um ponto de partida.
 */

export type PessoaCasal = 'A' | 'B'

export interface Heuristica {
  /** Sempre começa com "Heurística" para a tela não vender chute como regra. */
  rotulo: string
  descricao: string
}

/* ------------------------------------------------------------------ */
/* Utilidades internas                                                 */
/* ------------------------------------------------------------------ */

function numero(valor: number | undefined | null): number {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0
}

/** Dinheiro não-negativo em centavos exatos. */
function centavos(valor: number | undefined | null): number {
  return Math.round(arredondarCentavos(Math.max(0, numero(valor))) * 100)
}

/** Dinheiro que pode ser negativo (sobra, saldo), em centavos exatos. */
function centavosComSinal(valor: number | undefined | null): number {
  return Math.round(arredondarCentavos(numero(valor)) * 100)
}

function reais(cent: number): number {
  return cent / 100
}

function dinheiro(valor: number): number {
  return arredondarCentavos(numero(valor))
}

function naoNegativo(valor: number | undefined | null): number {
  return reais(centavos(valor))
}

/** Pontos percentuais de `parte` sobre `total`; null quando não há base. */
function percentualDe(parte: number, total: number): number | null {
  if (total <= 0) return null
  return Math.round((parte / total) * 10000) / 100
}

function limitarPercentual(valor: number | undefined | null, padrao: number): number {
  const bruto = valor == null || !Number.isFinite(valor) ? padrao : valor
  return Math.min(100, Math.max(0, bruto))
}

function arredondar2(valor: number): number {
  return Math.round(numero(valor) * 100) / 100
}

/**
 * Valor presente de pagamentos mensais/anuais iguais ao fim de cada período.
 * `taxaPercentualPeriodo` em pontos percentuais por período (mês ou ano,
 * conforme o chamador). Taxa 0 vira multiplicação simples.
 */
function valorPresenteAnuidade(
  pagamentoPorPeriodo: number,
  periodos: number,
  taxaPercentualPeriodo: number,
): number {
  const pagamento = Math.max(0, numero(pagamentoPorPeriodo))
  const n = Math.max(0, Math.floor(numero(periodos)))
  if (pagamento === 0 || n === 0) return 0
  const taxa = Math.max(-99, numero(taxaPercentualPeriodo)) / 100
  if (taxa === 0) return dinheiro(pagamento * n)
  return dinheiro(pagamento * ((1 - Math.pow(1 + taxa, -n)) / taxa))
}

/* ------------------------------------------------------------------ */
/* 1) Simulador de arranjo / rateio                                    */
/* ------------------------------------------------------------------ */

export type TipoArranjoRateio = 'proporcional' | 'cinquenta-cinquenta' | 'sobra-igual'

export interface PessoaNoArranjo {
  pessoa: PessoaCasal
  nome: string
  rendaMensal: number
  /** Quanto coloca nas despesas compartilhadas (negativo = recebe transferência no arranjo sobra-igual). */
  contribuicao: number
  /** Contribuição como % da própria renda; null quando a renda é zero. */
  percentualDaRenda: number | null
  percentualDasDespesas: number | null
  /** Renda menos contribuição: o que sobra para a vida individual. */
  sobra: number
}

export interface ArranjoRateio {
  tipo: TipoArranjoRateio
  rotulo: string
  pessoas: [PessoaNoArranjo, PessoaNoArranjo]
  /** Diferença absoluta entre as sobras dos dois. */
  diferencaDeSobra: number
  observacao: string
}

export interface CenarioRateio {
  rendaMensalA: number
  rendaMensalB: number
  rendaTotal: number
  despesasCompartilhadas: number
  sobraTotal: number
  /** True quando a renda total cobre as despesas compartilhadas. */
  cobreDespesas: boolean
  deficit: number
  arranjos: ArranjoRateio[]
}

export interface EntradaSimuladorRateio {
  rendaMensalA: number
  rendaMensalB: number
  despesasCompartilhadas: number
  nomeA?: string
  nomeB?: string
}

export interface ResultadoSimuladorRateio extends CenarioRateio {
  /** Mesmo cenário com a renda de A zerada (perda de emprego, licença sem renda etc.). */
  estresseRendaAZero: CenarioRateio
}

function montarArranjo(
  tipo: TipoArranjoRateio,
  rotulo: string,
  rendasCent: [number, number],
  contribuicoesCent: [number, number],
  despesasCent: number,
  nomes: [string, string],
  observacaoBase: string,
): ArranjoRateio {
  const pessoas = ([0, 1] as const).map((i): PessoaNoArranjo => {
    const renda = reais(rendasCent[i])
    const contribuicao = reais(contribuicoesCent[i])
    return {
      pessoa: i === 0 ? 'A' : 'B',
      nome: nomes[i],
      rendaMensal: renda,
      contribuicao,
      percentualDaRenda: percentualDe(contribuicao, renda),
      percentualDasDespesas: percentualDe(contribuicao, reais(despesasCent)),
      sobra: reais(rendasCent[i] - contribuicoesCent[i]),
    }
  }) as [PessoaNoArranjo, PessoaNoArranjo]

  const sobraNegativa = pessoas.some((p) => p.sobra < 0)
  const transferencia = pessoas.some((p) => p.contribuicao < 0)
  const observacao = sobraNegativa
    ? `${observacaoBase} Neste cenário a contribuição passa da renda de alguém: falta dinheiro, não é só questão de divisão.`
    : transferencia
      ? `${observacaoBase} A contribuição negativa é uma transferência combinada para igualar as sobras.`
      : observacaoBase

  return {
    tipo,
    rotulo,
    pessoas,
    diferencaDeSobra: dinheiro(Math.abs(pessoas[0].sobra - pessoas[1].sobra)),
    observacao,
  }
}

function montarCenarioRateio(
  rendaACent: number,
  rendaBCent: number,
  despesasCent: number,
  nomes: [string, string],
): CenarioRateio {
  const rendaTotalCent = rendaACent + rendaBCent
  const sobraTotalCent = rendaTotalCent - despesasCent
  const despesas = reais(despesasCent)

  // Proporcional: cada um paga na proporção da renda. Sem renda nenhuma,
  // cai para 50/50 só para a conta fechar (e a observação avisa).
  const pesosProporcionais: [number, number] =
    rendaTotalCent > 0 ? [rendaACent, rendaBCent] : [1, 1]
  const prop = dividirProporcional(despesas, pesosProporcionais)
  const meio = dividirProporcional(despesas, [1, 1])

  // Sobra igual: reparte a sobra total ao meio e a contribuição é o que
  // falta para cada um chegar nela. Pode gerar contribuição negativa
  // (transferência) quando as rendas são muito diferentes.
  const sobrasIguais = dividirProporcional(reais(sobraTotalCent), [1, 1])
  const contribuicoesSobraIgual: [number, number] = [
    rendaACent - centavosComSinal(sobrasIguais[0]),
    rendaBCent - centavosComSinal(sobrasIguais[1]),
  ]

  const arranjos: ArranjoRateio[] = [
    montarArranjo(
      'proporcional',
      'Proporcional à renda',
      [rendaACent, rendaBCent],
      [centavosComSinal(prop[0]), centavosComSinal(prop[1])],
      despesasCent,
      nomes,
      rendaTotalCent > 0
        ? 'Cada um compromete o mesmo percentual da própria renda.'
        : 'Sem renda informada, a divisão proporcional cai para 50/50.',
    ),
    montarArranjo(
      'cinquenta-cinquenta',
      '50/50',
      [rendaACent, rendaBCent],
      [centavosComSinal(meio[0]), centavosComSinal(meio[1])],
      despesasCent,
      nomes,
      'Mesmo valor para os dois, independente da renda de cada um.',
    ),
    montarArranjo(
      'sobra-igual',
      'Sobra igual',
      [rendaACent, rendaBCent],
      contribuicoesSobraIgual,
      despesasCent,
      nomes,
      'Depois das contas da casa, sobra o mesmo valor livre para cada um.',
    ),
  ]

  return {
    rendaMensalA: reais(rendaACent),
    rendaMensalB: reais(rendaBCent),
    rendaTotal: reais(rendaTotalCent),
    despesasCompartilhadas: despesas,
    sobraTotal: reais(sobraTotalCent),
    cobreDespesas: sobraTotalCent >= 0,
    deficit: reais(Math.max(0, -sobraTotalCent)),
    arranjos,
  }
}

/**
 * Compara os três arranjos clássicos de rateio e repete a conta no estresse
 * de a renda de A zerar. As contribuições de cada arranjo somam exatamente
 * as despesas compartilhadas, ao centavo.
 */
export function simularArranjosRateio(entrada: EntradaSimuladorRateio): ResultadoSimuladorRateio {
  const nomes: [string, string] = [
    entrada.nomeA?.trim() || 'Pessoa A',
    entrada.nomeB?.trim() || 'Pessoa B',
  ]
  const rendaACent = centavos(entrada.rendaMensalA)
  const rendaBCent = centavos(entrada.rendaMensalB)
  const despesasCent = centavos(entrada.despesasCompartilhadas)

  return {
    ...montarCenarioRateio(rendaACent, rendaBCent, despesasCent, nomes),
    estresseRendaAZero: montarCenarioRateio(0, rendaBCent, despesasCent, nomes),
  }
}

/* ------------------------------------------------------------------ */
/* 2) Dinheiro livre igual sugerido                                    */
/* ------------------------------------------------------------------ */

export type FaseDinheiroLivre = 'divida' | 'estavel'

export interface EntradaDinheiroLivre {
  rendaMensalA: number
  rendaMensalB: number
  despesasCompartilhadas: number
  fase: FaseDinheiroLivre
  /** Sobrescreve o % da sobra da heurística (pontos percentuais). */
  percentualDaSobra?: number
  /** Teto como % da renda total do casal (pontos percentuais). */
  percentualMaximoDaRenda?: number
}

export interface ResultadoDinheiroLivre {
  fase: FaseDinheiroLivre
  sobraTotal: number
  /** Valor igual para cada um (a diferença de 1 centavo, se houver, vai para A). */
  valorPorPessoa: number
  valorTotal: number
  pessoas: { pessoa: PessoaCasal; valor: number }[]
  percentualDaSobra: number | null
  percentualDaRendaTotal: number | null
  sobraAposDinheiroLivre: number
  /** False quando não há sobra: a sugestão é zero, sem fingir que dá. */
  viavel: boolean
  heuristica: Heuristica & {
    percentualDaSobraAplicado: number
    percentualMaximoDaRendaAplicado: number
  }
}

const DINHEIRO_LIVRE_PADRAO: Record<
  FaseDinheiroLivre,
  { percentualDaSobra: number; percentualMaximoDaRenda: number }
> = {
  // Em fase de dívida o valor é pequeno de propósito: mantém um respiro sem
  // competir com a quitação.
  divida: { percentualDaSobra: 10, percentualMaximoDaRenda: 5 },
  estavel: { percentualDaSobra: 20, percentualMaximoDaRenda: 10 },
}

/**
 * Sugere um valor de "dinheiro livre" igual para os dois, sem prestação de
 * contas. É heurística rotulada: fase de dívida usa fatia menor da sobra.
 */
export function sugerirDinheiroLivreIgual(entrada: EntradaDinheiroLivre): ResultadoDinheiroLivre {
  const padrao = DINHEIRO_LIVRE_PADRAO[entrada.fase]
  const percentualDaSobraAplicado = limitarPercentual(
    entrada.percentualDaSobra,
    padrao.percentualDaSobra,
  )
  const percentualMaximoDaRendaAplicado = limitarPercentual(
    entrada.percentualMaximoDaRenda,
    padrao.percentualMaximoDaRenda,
  )

  const rendaTotalCent = centavos(entrada.rendaMensalA) + centavos(entrada.rendaMensalB)
  const sobraCent = rendaTotalCent - centavos(entrada.despesasCompartilhadas)

  let totalCent = 0
  if (sobraCent > 0) {
    const pelaSobra = Math.floor((sobraCent * percentualDaSobraAplicado) / 100)
    const peloTeto = Math.floor((rendaTotalCent * percentualMaximoDaRendaAplicado) / 100)
    totalCent = Math.max(0, Math.min(pelaSobra, peloTeto, sobraCent))
  }

  const [valorA, valorB] = dividirProporcional(reais(totalCent), [1, 1])

  return {
    fase: entrada.fase,
    sobraTotal: reais(sobraCent),
    valorPorPessoa: valorA,
    valorTotal: reais(totalCent),
    pessoas: [
      { pessoa: 'A', valor: valorA },
      { pessoa: 'B', valor: valorB },
    ],
    percentualDaSobra: percentualDe(reais(totalCent), reais(Math.max(0, sobraCent))),
    percentualDaRendaTotal: percentualDe(reais(totalCent), reais(rendaTotalCent)),
    sobraAposDinheiroLivre: reais(sobraCent - totalCent),
    viavel: totalCent > 0,
    heuristica: {
      rotulo:
        entrada.fase === 'divida'
          ? 'Heurística: respiro pequeno enquanto há dívida'
          : 'Heurística: fatia da sobra para gasto livre igual',
      descricao:
        entrada.fase === 'divida'
          ? 'Sugestão de partida: 10% da sobra (teto de 5% da renda) dividido igual, para não zerar o lazer nem atrasar a quitação. Ajustem ao combinado de vocês.'
          : 'Sugestão de partida: 20% da sobra (teto de 10% da renda) dividido igual, sem prestação de contas. Ajustem ao combinado de vocês.',
      percentualDaSobraAplicado,
      percentualMaximoDaRendaAplicado,
    },
  }
}

/* ------------------------------------------------------------------ */
/* 3) Motor do próximo real (waterfall)                                */
/* ------------------------------------------------------------------ */

export interface DividaProximoReal {
  id: string
  nome: string
  saldo: number
  /** Custo efetivo total ao ano, em pontos percentuais. */
  cetPercentualAnual: number
}

export interface MetaProximoReal {
  id: string
  nome: string
  valorAlvo: number
  jaGuardado?: number
  /** Prazo em meses; metas mais perto do vencimento vêm antes. */
  prazoMeses?: number
}

export interface EntradaProximoReal {
  valorAAlocar: number
  /** Quanto falta para essenciais e pagamentos mínimos do mês (0 = já cobertos). */
  essenciaisEMinimosFaltantes?: number
  despesasEssenciaisMensais: number
  reservaAtual: number
  /** Alvo final da reserva em meses de essenciais (padrão 6). */
  mesesAlvoReserva?: number
  /** Quanto falta aportar para capturar o match completo do empregador. */
  matchEmpregadorFaltante?: number
  /** Valor que o empregador coloca junto (só para a justificativa). */
  matchEmpregadorValor?: number
  dividas?: DividaProximoReal[]
  /** Retorno líquido de uma aplicação segura, % ao ano. */
  retornoSeguroLiquidoPercentualAnual?: number
  /** Margem acima do retorno seguro para a dívida contar como cara (pontos percentuais, padrão 2). */
  margemDividaCaraPercentualPontos?: number
  /** Quanto falta para fechar a proteção combinada (ex.: prêmio do seguro). */
  protecaoFaltante?: number
  metas?: MetaProximoReal[]
  /**
   * Teto do aporte de aposentadoria neste rateio. Sem informar, a
   * aposentadoria absorve o restante; informando, o que passar vira "livre".
   */
  aposentadoriaFaltante?: number | null
}

export type DestinoProximoReal =
  | 'essenciais-e-minimos'
  | 'mini-reserva'
  | 'match-empregador'
  | 'divida-cara'
  | 'reserva-completa'
  | 'protecao'
  | 'meta'
  | 'aposentadoria'
  | 'livre'

export interface DivisaoProximoReal {
  destino: DestinoProximoReal
  referenciaId?: string
  rotulo: string
  valor: number
  justificativa: string
  necessidadeAntes: number | null
  necessidadeDepois: number | null
}

export interface ResultadoProximoReal {
  valorAAlocar: number
  totalAlocado: number
  /** Sempre 0: o motor distribui o valor inteiro, nem um centavo a mais. */
  naoAlocado: number
  essenciaisJaCobertos: boolean
  /** Dívida só entra no waterfall com CET acima deste limiar (% ao ano). */
  limiarDividaCaraPercentualAnual: number
  divisoes: DivisaoProximoReal[]
  dividasForaDoCorte: { id: string; nome: string; cetPercentualAnual: number; motivo: string }[]
}

/**
 * Distribui um valor (sobra do mês, bônus, venda de algo) na ordem do
 * waterfall: essenciais/mínimos → mini-reserva de 1 mês → match do
 * empregador → dívidas com CET acima do retorno seguro + margem → completar
 * a reserva → proteção → metas por prazo → aposentadoria → livre.
 * Nunca aloca além do valor e a soma das divisões é exata ao centavo.
 */
export function alocarProximoReal(entrada: EntradaProximoReal): ResultadoProximoReal {
  const totalCent = centavos(entrada.valorAAlocar)
  let restanteCent = totalCent
  const divisoes: DivisaoProximoReal[] = []

  const retornoSeguro = Math.max(0, numero(entrada.retornoSeguroLiquidoPercentualAnual))
  const margem =
    entrada.margemDividaCaraPercentualPontos == null
      ? 2
      : Math.max(0, numero(entrada.margemDividaCaraPercentualPontos))
  const limiar = arredondar2(retornoSeguro + margem)

  function alocar(
    destino: DestinoProximoReal,
    rotulo: string,
    necessidadeCent: number | null,
    justificativa: string,
    referenciaId?: string,
  ): number {
    if (restanteCent <= 0) return 0
    const valorCent =
      necessidadeCent == null ? restanteCent : Math.min(restanteCent, Math.max(0, necessidadeCent))
    if (valorCent <= 0) return 0
    restanteCent -= valorCent
    divisoes.push({
      destino,
      ...(referenciaId ? { referenciaId } : {}),
      rotulo,
      valor: reais(valorCent),
      justificativa,
      necessidadeAntes: necessidadeCent == null ? null : reais(necessidadeCent),
      necessidadeDepois: necessidadeCent == null ? null : reais(necessidadeCent - valorCent),
    })
    return valorCent
  }

  // 1) Essenciais e mínimos.
  const essenciaisFaltantesCent = centavos(entrada.essenciaisEMinimosFaltantes)
  alocar(
    'essenciais-e-minimos',
    'Essenciais e pagamentos mínimos',
    essenciaisFaltantesCent,
    'Antes de qualquer plano: manter a casa funcionando e nenhum mínimo atrasado.',
  )

  // 2) Mini-reserva de 1 mês de essenciais.
  const essenciaisMensaisCent = centavos(entrada.despesasEssenciaisMensais)
  const reservaAtualCent = centavos(entrada.reservaAtual)
  const miniReservaFaltanteCent = Math.max(0, essenciaisMensaisCent - reservaAtualCent)
  const alocadoMiniCent = alocar(
    'mini-reserva',
    'Mini-reserva (1 mês de essenciais)',
    miniReservaFaltanteCent,
    'Um mês de essenciais guardado evita que o primeiro imprevisto vire dívida.',
  )

  // 3) Match do empregador: é retorno imediato sobre o aporte.
  const matchFaltanteCent = centavos(entrada.matchEmpregadorFaltante)
  if (matchFaltanteCent > 0) {
    const matchValor = naoNegativo(entrada.matchEmpregadorValor)
    alocar(
      'match-empregador',
      'Match do empregador',
      matchFaltanteCent,
      matchValor > 0
        ? `Completar o aporte que libera o match de R$ ${matchValor.toFixed(2).replace('.', ',')} do empregador.`
        : 'Completar o aporte que libera o match completo do empregador.',
    )
  }

  // 4) Dívidas caras: CET acima do retorno seguro líquido + margem.
  const dividas = entrada.dividas ?? []
  const caras = dividas
    .filter((d) => numero(d.cetPercentualAnual) > limiar && centavos(d.saldo) > 0)
    .sort(
      (a, b) =>
        numero(b.cetPercentualAnual) - numero(a.cetPercentualAnual) ||
        centavos(a.saldo) - centavos(b.saldo),
    )
  const dividasForaDoCorte = dividas
    .filter((d) => !(numero(d.cetPercentualAnual) > limiar && centavos(d.saldo) > 0))
    .map((d) => ({
      id: d.id,
      nome: d.nome,
      cetPercentualAnual: arredondar2(numero(d.cetPercentualAnual)),
      motivo:
        centavos(d.saldo) <= 0
          ? 'Saldo zerado.'
          : `CET de ${arredondar2(numero(d.cetPercentualAnual))}% ao ano não passa do limiar de ${limiar}% (retorno seguro + margem).`,
    }))
  for (const divida of caras) {
    alocar(
      'divida-cara',
      `Quitar ${divida.nome}`,
      centavos(divida.saldo),
      `CET de ${arredondar2(numero(divida.cetPercentualAnual))}% ao ano: quitar rende mais que a aplicação segura.`,
      divida.id,
    )
  }

  // 5) Completar a reserva até os meses-alvo (descontando a mini-reserva
  //    que acabou de ser alocada, para não contar duas vezes).
  const mesesAlvo =
    entrada.mesesAlvoReserva == null ? 6 : Math.max(0, numero(entrada.mesesAlvoReserva))
  const alvoReservaCent = Math.round(essenciaisMensaisCent * mesesAlvo)
  const reservaProjetadaCent = reservaAtualCent + alocadoMiniCent
  alocar(
    'reserva-completa',
    `Completar a reserva (${arredondar2(mesesAlvo)} meses)`,
    Math.max(0, alvoReservaCent - reservaProjetadaCent),
    'Reserva cheia compra tempo para decidir sem pressa numa perda de renda.',
  )

  // 6) Proteção.
  alocar(
    'protecao',
    'Proteção combinada',
    centavos(entrada.protecaoFaltante),
    'Fechar a proteção que o casal combinou antes de acelerar metas.',
  )

  // 7) Metas, da mais perto do prazo para a mais longe.
  const metas = [...(entrada.metas ?? [])].sort((a, b) => {
    const prazoA = a.prazoMeses == null ? Number.POSITIVE_INFINITY : Math.max(0, numero(a.prazoMeses))
    const prazoB = b.prazoMeses == null ? Number.POSITIVE_INFINITY : Math.max(0, numero(b.prazoMeses))
    return prazoA - prazoB
  })
  for (const meta of metas) {
    const faltanteCent = Math.max(0, centavos(meta.valorAlvo) - centavos(meta.jaGuardado))
    alocar(
      'meta',
      `Meta: ${meta.nome}`,
      faltanteCent,
      meta.prazoMeses == null
        ? 'Meta sem prazo definido, depois das com prazo.'
        : `Meta com prazo de ${Math.max(0, Math.round(numero(meta.prazoMeses)))} meses.`,
      meta.id,
    )
  }

  // 8) Aposentadoria (com ou sem teto) e, se sobrar, livre.
  if (entrada.aposentadoriaFaltante == null) {
    alocar(
      'aposentadoria',
      'Aposentadoria',
      null,
      'O restante vai para o futuro de longo prazo dos dois.',
    )
  } else {
    alocar(
      'aposentadoria',
      'Aposentadoria',
      centavos(entrada.aposentadoriaFaltante),
      'Aporte de aposentadoria até o teto combinado neste rateio.',
    )
    alocar(
      'livre',
      'Livre para o casal decidir',
      null,
      'Todas as necessidades do waterfall estão cobertas; o restante é decisão do casal.',
    )
  }

  const totalAlocadoCent = totalCent - restanteCent
  return {
    valorAAlocar: reais(totalCent),
    totalAlocado: reais(totalAlocadoCent),
    naoAlocado: reais(restanteCent),
    essenciaisJaCobertos: essenciaisFaltantesCent <= 0,
    limiarDividaCaraPercentualAnual: limiar,
    divisoes,
    dividasForaDoCorte,
  }
}

/* ------------------------------------------------------------------ */
/* 4) Reserva por cenário de perda de renda                            */
/* ------------------------------------------------------------------ */

export type CenarioPerdaRenda = 'perda-renda-a' | 'perda-renda-b' | 'perda-ambas' | 'licenca'

export interface EntradaReservaCenarios {
  despesasEssenciaisMensais: number
  reservaAtual: number
  rendaMensalA: number
  rendaMensalB: number
  /** Meses de cobertura desejados em cada cenário (padrão 6). */
  mesesAlvo?: number
  licenca?: {
    pessoa: PessoaCasal
    /** Renda mensal durante a licença (benefício, salário parcial etc.). */
    rendaMensalDuranteLicenca?: number
    /** Alternativa: % da renda da pessoa que se mantém na licença. */
    percentualRendaMantido?: number
  }
}

export interface CenarioReserva {
  cenario: CenarioPerdaRenda
  rotulo: string
  rendaRestanteMensal: number
  /** Quanto falta por mês para cobrir os essenciais nesse cenário. */
  deficitMensal: number
  alvoReserva: number
  faltamParaAlvo: number
  /** Meses que a reserva atual cobre o déficit; null quando não há déficit. */
  mesesCoberturaAtual: number | null
  coberturaCompleta: boolean
  observacao: string
}

export interface ResultadoReservaCenarios {
  mesesAlvo: number
  cenarios: CenarioReserva[]
  /** Maior alvo entre os cenários: a reserva que cobre todos eles. */
  maiorAlvoEntreCenarios: number
}

export function calcularReservaPorCenarios(
  entrada: EntradaReservaCenarios,
): ResultadoReservaCenarios {
  const despesasCent = centavos(entrada.despesasEssenciaisMensais)
  const reservaCent = centavos(entrada.reservaAtual)
  const rendaACent = centavos(entrada.rendaMensalA)
  const rendaBCent = centavos(entrada.rendaMensalB)
  const mesesAlvo = entrada.mesesAlvo == null ? 6 : Math.max(0, numero(entrada.mesesAlvo))

  const pessoaLicenca = entrada.licenca?.pessoa ?? 'A'
  const rendaPessoaLicencaCent = pessoaLicenca === 'A' ? rendaACent : rendaBCent
  const outraRendaCent = pessoaLicenca === 'A' ? rendaBCent : rendaACent
  let rendaLicencaCent: number
  let observacaoLicenca: string
  if (entrada.licenca?.rendaMensalDuranteLicenca != null) {
    rendaLicencaCent = centavos(entrada.licenca.rendaMensalDuranteLicenca)
    observacaoLicenca = 'Usa a renda de licença informada (benefício ou salário parcial).'
  } else if (entrada.licenca?.percentualRendaMantido != null) {
    const percentual = limitarPercentual(entrada.licenca.percentualRendaMantido, 0)
    rendaLicencaCent = Math.round((rendaPessoaLicencaCent * percentual) / 100)
    observacaoLicenca = `Assume ${percentual}% da renda mantidos durante a licença.`
  } else {
    rendaLicencaCent = 0
    observacaoLicenca =
      'Sem renda de licença informada: o cenário assume benefício zero. Informem o valor esperado para refinar.'
  }

  const definicoes: { cenario: CenarioPerdaRenda; rotulo: string; rendaRestanteCent: number; observacao: string }[] = [
    {
      cenario: 'perda-renda-a',
      rotulo: 'Perda da renda de A',
      rendaRestanteCent: rendaBCent,
      observacao: 'Só a renda de B sustenta os essenciais.',
    },
    {
      cenario: 'perda-renda-b',
      rotulo: 'Perda da renda de B',
      rendaRestanteCent: rendaACent,
      observacao: 'Só a renda de A sustenta os essenciais.',
    },
    {
      cenario: 'perda-ambas',
      rotulo: 'Perda das duas rendas',
      rendaRestanteCent: 0,
      observacao: 'A reserva banca os essenciais sozinha.',
    },
    {
      cenario: 'licenca',
      rotulo: `Licença de ${pessoaLicenca}`,
      rendaRestanteCent: outraRendaCent + rendaLicencaCent,
      observacao: observacaoLicenca,
    },
  ]

  const cenarios = definicoes.map((def): CenarioReserva => {
    const deficitCent = Math.max(0, despesasCent - def.rendaRestanteCent)
    const alvoCent = Math.round(deficitCent * mesesAlvo)
    return {
      cenario: def.cenario,
      rotulo: def.rotulo,
      rendaRestanteMensal: reais(def.rendaRestanteCent),
      deficitMensal: reais(deficitCent),
      alvoReserva: reais(alvoCent),
      faltamParaAlvo: reais(Math.max(0, alvoCent - reservaCent)),
      mesesCoberturaAtual:
        deficitCent > 0 ? arredondar2(reservaCent / deficitCent) : null,
      coberturaCompleta: reservaCent >= alvoCent,
      observacao:
        deficitCent === 0
          ? `${def.observacao} A renda restante já cobre os essenciais.`
          : def.observacao,
    }
  })

  return {
    mesesAlvo: arredondar2(mesesAlvo),
    cenarios,
    maiorAlvoEntreCenarios: Math.max(...cenarios.map((c) => c.alvoReserva)),
  }
}

/* ------------------------------------------------------------------ */
/* 5) Calculador de proteção por necessidades                          */
/* ------------------------------------------------------------------ */

export interface EntradaProtecaoPessoa {
  nome: string
  /** Quanto a família precisa por ano se esta pessoa faltar. */
  necessidadeAnualDaFamilia: number
  /** Renda anual de quem fica (desconta da necessidade). */
  rendaAnualDeQuemFica?: number
  anosDeDependencia: number
  dividasAQuitar?: number
  custosFinaisEObjetivos?: number
  /** Patrimônio líquido que a família poderia usar. */
  recursosDisponiveis?: number
  coberturaVidaAtual?: number
  invalidez?: {
    necessidadeAnual: number
    beneficioAnualAtual?: number
    anos: number
    custosAdaptacaoUnicos?: number
  }
  /** Taxa real de desconto do capital (% ao ano, padrão 0 = soma simples). */
  taxaDescontoRealPercentualAnual?: number
}

export interface ResultadoProtecaoPessoa {
  nome: string
  necessidadeAnualLiquida: number
  capitalParaDependentes: number
  capitalNecessarioBruto: number
  capitalNecessarioLiquido: number
  coberturaVidaAtual: number
  /** Quanto falta de cobertura de vida além da atual. */
  gapVida: number
  invalidez: {
    gapAnual: number
    capitalGapInvalidez: number
  } | null
}

export interface ResultadoProtecaoCasal {
  pessoas: ResultadoProtecaoPessoa[]
  gapVidaTotal: number
  gapInvalidezTotal: number
}

/**
 * Método das necessidades: capital que, somado aos recursos e à cobertura
 * atual, sustenta a família pelo período de dependência, quita dívidas e
 * cobre objetivos únicos. Invalidez é calculada à parte (gap anual
 * capitalizado + adaptação), sem descontar os mesmos recursos duas vezes.
 */
export function calcularProtecaoPorNecessidades(
  pessoas: EntradaProtecaoPessoa[],
): ResultadoProtecaoCasal {
  const resultados = pessoas.map((pessoa): ResultadoProtecaoPessoa => {
    const taxa = numero(pessoa.taxaDescontoRealPercentualAnual)
    const necessidadeAnualLiquida = naoNegativo(
      numero(pessoa.necessidadeAnualDaFamilia) - numero(pessoa.rendaAnualDeQuemFica),
    )
    const capitalParaDependentes = valorPresenteAnuidade(
      necessidadeAnualLiquida,
      numero(pessoa.anosDeDependencia),
      taxa,
    )
    const capitalNecessarioBruto = dinheiro(
      capitalParaDependentes +
        naoNegativo(pessoa.dividasAQuitar) +
        naoNegativo(pessoa.custosFinaisEObjetivos),
    )
    const capitalNecessarioLiquido = naoNegativo(
      capitalNecessarioBruto - naoNegativo(pessoa.recursosDisponiveis),
    )
    const coberturaVidaAtual = naoNegativo(pessoa.coberturaVidaAtual)

    let invalidez: ResultadoProtecaoPessoa['invalidez'] = null
    if (pessoa.invalidez) {
      const gapAnual = naoNegativo(
        numero(pessoa.invalidez.necessidadeAnual) -
          numero(pessoa.invalidez.beneficioAnualAtual),
      )
      invalidez = {
        gapAnual,
        capitalGapInvalidez: dinheiro(
          valorPresenteAnuidade(gapAnual, numero(pessoa.invalidez.anos), taxa) +
            naoNegativo(pessoa.invalidez.custosAdaptacaoUnicos),
        ),
      }
    }

    return {
      nome: pessoa.nome,
      necessidadeAnualLiquida,
      capitalParaDependentes,
      capitalNecessarioBruto,
      capitalNecessarioLiquido,
      coberturaVidaAtual,
      gapVida: naoNegativo(capitalNecessarioLiquido - coberturaVidaAtual),
      invalidez,
    }
  })

  return {
    pessoas: resultados,
    gapVidaTotal: dinheiro(resultados.reduce((soma, p) => soma + p.gapVida, 0)),
    gapInvalidezTotal: dinheiro(
      resultados.reduce((soma, p) => soma + (p.invalidez?.capitalGapInvalidez ?? 0), 0),
    ),
  }
}

/* ------------------------------------------------------------------ */
/* 6) Aposentadoria a dois + PGBL por CPF                              */
/* ------------------------------------------------------------------ */

export interface EntradaAposentadoriaCasal {
  anosAteAposentadoria: number
  /** Longevidade planejada depois de aposentar (anos de gasto). */
  anosNaAposentadoria: number
  gastoMensalDesejado: number
  beneficioInssMensalA?: number
  beneficioInssMensalB?: number
  outrasRendasMensais?: number
  patrimonioAtual?: number
  /** Retorno real (acima da inflação), % ao ano. */
  retornoRealPercentualAnual?: number
  aporteMensalAtual?: number
}

export interface ResultadoAposentadoriaCasal {
  rendaPrevidenciariaMensal: number
  /** Gasto desejado menos INSS dos dois e outras rendas. */
  lacunaMensal: number
  lacunaAnual: number
  /** Patrimônio necessário no dia de aposentar para bancar a lacuna. */
  patrimonioAlvo: number
  patrimonioAtualProjetado: number
  faltanteNaAposentadoria: number
  aporteMensalNecessario: number
  aporteMensalAtual: number
  /** Quanto falta (ou sobra, se negativo) no aporte mensal de hoje. */
  gapAporteMensal: number
  premissas: {
    anosAteAposentadoria: number
    anosNaAposentadoria: number
    retornoRealPercentualAnual: number
  }
}

export function calcularAposentadoriaCasal(
  entrada: EntradaAposentadoriaCasal,
): ResultadoAposentadoriaCasal {
  const anosAte = Math.max(0, numero(entrada.anosAteAposentadoria))
  const anosNa = Math.max(0, numero(entrada.anosNaAposentadoria))
  const retornoAnual = Math.max(-99, numero(entrada.retornoRealPercentualAnual))
  const taxaMensal = Math.pow(1 + retornoAnual / 100, 1 / 12) - 1

  const rendaPrevidenciariaMensal = dinheiro(
    naoNegativo(entrada.beneficioInssMensalA) +
      naoNegativo(entrada.beneficioInssMensalB) +
      naoNegativo(entrada.outrasRendasMensais),
  )
  const lacunaMensal = naoNegativo(numero(entrada.gastoMensalDesejado) - rendaPrevidenciariaMensal)

  // Lacuna sacada no fim de cada mês (anuidade ordinária) e aporte também no
  // fim de cada mês: as duas pontas usam a mesma convenção, sem um mês de
  // rendimento fantasma entre elas. Taxa mensal é a equivalente da anual
  // ((1+anual)^(1/12)-1), não anual/12.
  const patrimonioAlvo = valorPresenteAnuidade(
    lacunaMensal,
    Math.round(anosNa * 12),
    taxaMensal * 100,
  )
  const patrimonioAtualProjetado = dinheiro(
    naoNegativo(entrada.patrimonioAtual) * Math.pow(1 + retornoAnual / 100, anosAte),
  )
  const faltanteNaAposentadoria = naoNegativo(patrimonioAlvo - patrimonioAtualProjetado)

  const mesesAte = Math.round(anosAte * 12)
  let aporteMensalNecessario: number
  if (faltanteNaAposentadoria <= 0) {
    aporteMensalNecessario = 0
  } else if (mesesAte <= 0) {
    // Sem prazo, o "aporte" é o faltante inteiro, agora.
    aporteMensalNecessario = faltanteNaAposentadoria
  } else if (taxaMensal === 0) {
    aporteMensalNecessario = dinheiro(faltanteNaAposentadoria / mesesAte)
  } else {
    aporteMensalNecessario = dinheiro(
      (faltanteNaAposentadoria * taxaMensal) / (Math.pow(1 + taxaMensal, mesesAte) - 1),
    )
  }

  const aporteMensalAtual = naoNegativo(entrada.aporteMensalAtual)
  return {
    rendaPrevidenciariaMensal,
    lacunaMensal,
    lacunaAnual: dinheiro(lacunaMensal * 12),
    patrimonioAlvo,
    patrimonioAtualProjetado,
    faltanteNaAposentadoria,
    aporteMensalNecessario,
    aporteMensalAtual,
    gapAporteMensal: dinheiro(aporteMensalNecessario - aporteMensalAtual),
    premissas: {
      anosAteAposentadoria: arredondar2(anosAte),
      anosNaAposentadoria: arredondar2(anosNa),
      retornoRealPercentualAnual: arredondar2(retornoAnual),
    },
  }
}

export type TipoDeclaracaoIr = 'completa' | 'simplificada'

export interface EntradaPgblPessoa {
  nome: string
  rendaBrutaTributavelAnual: number
  aportePgblAnualAtual?: number
  /** Alíquota marginal do IRPF, em pontos percentuais (ex.: 27,5). */
  aliquotaMarginalPercentual: number
  tipoDeclaracao: TipoDeclaracaoIr
}

export interface ResultadoPgblPessoa {
  nome: string
  tipoDeclaracao: TipoDeclaracaoIr
  /** Teto dedutível: 12% da renda bruta tributável, por CPF. */
  limiteDedutivelAnual: number
  aporteAtual: number
  /** Quanto ainda cabe aportar para usar o limite (0 na simplificada). */
  aporteAdicionalSugerido: number
  /** Economia fiscal estimada só do aporte adicional sugerido. */
  economiaFiscalDoAdicional: number
  /** Economia estimada se aportar o limite inteiro (só na completa). */
  economiaFiscalNoLimite: number
  alerta: string | null
}

export interface ResultadoPgblCasal {
  pessoas: ResultadoPgblPessoa[]
  aporteAdicionalTotalSugerido: number
  economiaFiscalTotalDoAdicional: number
  observacao: string
}

/**
 * PGBL por CPF: o limite de 12% é individual e não transfere entre o casal.
 * Na declaração simplificada não há dedução — o aporte sugerido por motivo
 * fiscal é zero e o alerta explica (poupar continua válido, só não deduz).
 * A economia é diferimento: no resgate, o IR incide sobre o valor total.
 */
export function calcularPgblPorCpf(pessoas: EntradaPgblPessoa[]): ResultadoPgblCasal {
  const resultados = pessoas.map((pessoa): ResultadoPgblPessoa => {
    const limiteCent = Math.floor((centavos(pessoa.rendaBrutaTributavelAnual) * 12) / 100)
    const aporteAtualCent = centavos(pessoa.aportePgblAnualAtual)
    const aliquota = limitarPercentual(pessoa.aliquotaMarginalPercentual, 0)
    const completa = pessoa.tipoDeclaracao === 'completa'
    const adicionalCent = completa ? Math.max(0, limiteCent - aporteAtualCent) : 0

    return {
      nome: pessoa.nome,
      tipoDeclaracao: pessoa.tipoDeclaracao,
      limiteDedutivelAnual: reais(limiteCent),
      aporteAtual: reais(aporteAtualCent),
      aporteAdicionalSugerido: reais(adicionalCent),
      economiaFiscalDoAdicional: dinheiro((reais(adicionalCent) * aliquota) / 100),
      economiaFiscalNoLimite: completa
        ? dinheiro((reais(limiteCent) * aliquota) / 100)
        : 0,
      alerta: completa
        ? 'A economia é diferimento: no resgate do PGBL o IR incide sobre o valor total resgatado.'
        : 'Na declaração simplificada o PGBL não deduz nada: aportar por motivo fiscal não compensa. Se a renda tributável crescer, reavaliem a completa.',
    }
  })

  return {
    pessoas: resultados,
    aporteAdicionalTotalSugerido: dinheiro(
      resultados.reduce((soma, p) => soma + p.aporteAdicionalSugerido, 0),
    ),
    economiaFiscalTotalDoAdicional: dinheiro(
      resultados.reduce((soma, p) => soma + p.economiaFiscalDoAdicional, 0),
    ),
    observacao:
      'O limite de 12% é por CPF e não transfere entre o casal: cada um usa o próprio, na própria declaração completa.',
  }
}

/* ------------------------------------------------------------------ */
/* 7) Simulador de evento de vida                                      */
/* ------------------------------------------------------------------ */

export interface EntradaEventoDeVida {
  /** Renda mensal total do casal antes do evento (opcional, limita a queda). */
  rendaMensalTotalAtual?: number
  quedaRendaMensal: number
  duracaoMeses: number
  custoUnico?: number
  custoRecorrenteMensal?: number
  beneficiosMensais?: number
  beneficioUnico?: number
  reservaAtual?: number
  despesasEssenciaisMensais?: number
}

export interface ResultadoEventoDeVida {
  duracaoMeses: number
  quedaRendaMensalConsiderada: number
  impactoQuedaRenda: number
  custoUnico: number
  impactoCustoRecorrente: number
  beneficiosTotais: number
  /** Queda + custos − benefícios no período (pode ser negativo se o benefício cobre tudo). */
  impactoLiquido: number
  reservaNecessaria: number
  reservaAtual: number
  faltamReserva: number
  /** Saldo mensal durante o evento; null sem renda/despesas informadas. */
  saldoMensalDuranteEvento: number | null
  alertas: string[]
}

export function simularEventoDeVida(entrada: EntradaEventoDeVida): ResultadoEventoDeVida {
  const meses = Math.max(0, numero(entrada.duracaoMeses))
  const alertas: string[] = []

  let quedaCent = centavos(entrada.quedaRendaMensal)
  if (entrada.rendaMensalTotalAtual != null) {
    const rendaCent = centavos(entrada.rendaMensalTotalAtual)
    if (quedaCent > rendaCent) {
      quedaCent = rendaCent
      alertas.push('A queda informada passava da renda total: foi limitada à renda do casal.')
    }
  }

  const impactoQuedaCent = Math.round(quedaCent * meses)
  const custoUnicoCent = centavos(entrada.custoUnico)
  const impactoRecorrenteCent = Math.round(centavos(entrada.custoRecorrenteMensal) * meses)
  const beneficiosCent =
    Math.round(centavos(entrada.beneficiosMensais) * meses) + centavos(entrada.beneficioUnico)

  const impactoLiquidoCent =
    impactoQuedaCent + custoUnicoCent + impactoRecorrenteCent - beneficiosCent
  const reservaNecessariaCent = Math.max(0, impactoLiquidoCent)
  const reservaAtualCent = centavos(entrada.reservaAtual)

  let saldoMensalDuranteEvento: number | null = null
  if (entrada.rendaMensalTotalAtual != null && entrada.despesasEssenciaisMensais != null) {
    saldoMensalDuranteEvento = reais(
      centavos(entrada.rendaMensalTotalAtual) -
        quedaCent +
        centavos(entrada.beneficiosMensais) -
        centavos(entrada.despesasEssenciaisMensais) -
        centavos(entrada.custoRecorrenteMensal),
    )
  }

  if (impactoLiquidoCent < 0) {
    alertas.push('Os benefícios cobrem o impacto estimado: não é preciso reserva extra para este evento.')
  }

  return {
    duracaoMeses: arredondar2(meses),
    quedaRendaMensalConsiderada: reais(quedaCent),
    impactoQuedaRenda: reais(impactoQuedaCent),
    custoUnico: reais(custoUnicoCent),
    impactoCustoRecorrente: reais(impactoRecorrenteCent),
    beneficiosTotais: reais(beneficiosCent),
    impactoLiquido: reais(impactoLiquidoCent),
    reservaNecessaria: reais(reservaNecessariaCent),
    reservaAtual: reais(reservaAtualCent),
    faltamReserva: reais(Math.max(0, reservaNecessariaCent - reservaAtualCent)),
    saldoMensalDuranteEvento,
    alertas,
  }
}

/* ------------------------------------------------------------------ */
/* 8) Pré-compromisso de aumento / bônus                               */
/* ------------------------------------------------------------------ */

export interface DestinoPreCompromisso {
  destino: string
  percentual: number
}

export interface EntradaPreCompromisso {
  tipo: 'aumento' | 'bonus'
  /** Aumento mensal ou valor do bônus, conforme o tipo. */
  valor: number
  /** % do valor comprometido com o futuro antes de ele cair na conta. */
  percentualParaFuturo: number
  /** Como a parte do futuro se divide; sem informar, usa a heurística padrão. */
  divisaoFuturo?: DestinoPreCompromisso[]
}

export interface ResultadoPreCompromisso {
  tipo: 'aumento' | 'bonus'
  valorTotal: number
  percentualParaFuturo: number
  valorParaFuturo: number
  valorLivreAgora: number
  divisoes: { destino: string; percentual: number; valor: number }[]
  /** True quando os percentuais informados não somavam 100 e foram normalizados. */
  percentuaisNormalizados: boolean
  heuristica: Heuristica | null
}

const DIVISAO_FUTURO_PADRAO: DestinoPreCompromisso[] = [
  { destino: 'reserva', percentual: 50 },
  { destino: 'metas', percentual: 30 },
  { destino: 'aposentadoria', percentual: 20 },
]

export function calcularPreCompromisso(entrada: EntradaPreCompromisso): ResultadoPreCompromisso {
  const totalCent = centavos(entrada.valor)
  const percentualParaFuturo = limitarPercentual(entrada.percentualParaFuturo, 0)
  const futuroCent = Math.round((totalCent * percentualParaFuturo) / 100)

  const divisaoInformada = (entrada.divisaoFuturo ?? []).filter(
    (d) => d.destino.trim() !== '' && numero(d.percentual) > 0,
  )
  const usaPadrao = divisaoInformada.length === 0
  const divisao = usaPadrao ? DIVISAO_FUTURO_PADRAO : divisaoInformada
  const somaPercentuais = divisao.reduce((soma, d) => soma + numero(d.percentual), 0)
  const valores = dividirProporcional(
    reais(futuroCent),
    divisao.map((d) => numero(d.percentual)),
  )

  return {
    tipo: entrada.tipo,
    valorTotal: reais(totalCent),
    percentualParaFuturo,
    valorParaFuturo: reais(futuroCent),
    valorLivreAgora: reais(totalCent - futuroCent),
    divisoes: divisao.map((d, i) => ({
      destino: d.destino,
      percentual:
        somaPercentuais > 0 ? arredondar2((numero(d.percentual) / somaPercentuais) * 100) : 0,
      valor: valores[i],
    })),
    percentuaisNormalizados: !usaPadrao && Math.abs(somaPercentuais - 100) > 0.001,
    heuristica: usaPadrao
      ? {
          rotulo: 'Heurística: divisão padrão da parte do futuro',
          descricao:
            'Sem divisão combinada, a sugestão de partida é 50% reserva, 30% metas e 20% aposentadoria. O importante do pré-compromisso é decidir o percentual antes de o dinheiro cair.',
        }
      : null,
  }
}

/* ------------------------------------------------------------------ */
/* 9) Compensação de cuidado                                           */
/* ------------------------------------------------------------------ */

export interface EntradaCompensacaoCuidado {
  nomeCuidador?: string
  rendaMensalAntes: number
  rendaMensalDuranteCuidado: number
  mesesCuidado: number
  /** % da renda perdida que vira aporte de compensação (padrão heurístico 20). */
  percentualDaRendaPerdida?: number
  /** Divisão do aporte sugerido entre previdência e reserva (padrão 75/25). */
  percentualParaPrevidencia?: number
  /** Quanto o cuidador já aporta hoje (previdência + reserva) por mês. */
  aporteMensalAtualDoCuidador?: number
}

export interface ResultadoCompensacaoCuidado {
  nomeCuidador: string
  rendaPerdidaMensal: number
  rendaPerdidaTotal: number
  mesesCuidado: number
  aporteMensalSugerido: number
  aportePrevidenciaMensal: number
  aporteReservaMensal: number
  aporteMensalAtualDoCuidador: number
  /** Diferença entre o sugerido e o que já é aportado, por mês. */
  lacunaMensal: number
  lacunaTotalNoPeriodo: number
  heuristica: Heuristica & { percentualDaRendaPerdidaAplicado: number }
}

/**
 * Quem reduz a renda para cuidar (filho, pai, mãe) não deveria pagar a conta
 * sozinho no futuro: a compensação é um aporte em nome do cuidador,
 * proporcional à renda perdida no período.
 */
export function calcularCompensacaoCuidado(
  entrada: EntradaCompensacaoCuidado,
): ResultadoCompensacaoCuidado {
  const meses = Math.max(0, numero(entrada.mesesCuidado))
  const rendaPerdidaMensalCent = Math.max(
    0,
    centavos(entrada.rendaMensalAntes) - centavos(entrada.rendaMensalDuranteCuidado),
  )
  const percentualAplicado = limitarPercentual(entrada.percentualDaRendaPerdida, 20)
  const percentualPrevidencia = limitarPercentual(entrada.percentualParaPrevidencia, 75)

  const aporteSugeridoCent = Math.round((rendaPerdidaMensalCent * percentualAplicado) / 100)
  const [previdencia, reserva] = dividirProporcional(reais(aporteSugeridoCent), [
    percentualPrevidencia,
    100 - percentualPrevidencia,
  ])
  const aporteAtualCent = centavos(entrada.aporteMensalAtualDoCuidador)
  const lacunaMensalCent = Math.max(0, aporteSugeridoCent - aporteAtualCent)

  return {
    nomeCuidador: entrada.nomeCuidador?.trim() || 'Quem cuida',
    rendaPerdidaMensal: reais(rendaPerdidaMensalCent),
    rendaPerdidaTotal: reais(Math.round(rendaPerdidaMensalCent * meses)),
    mesesCuidado: arredondar2(meses),
    aporteMensalSugerido: reais(aporteSugeridoCent),
    aportePrevidenciaMensal: previdencia,
    aporteReservaMensal: reserva,
    aporteMensalAtualDoCuidador: reais(aporteAtualCent),
    lacunaMensal: reais(lacunaMensalCent),
    lacunaTotalNoPeriodo: reais(Math.round(lacunaMensalCent * meses)),
    heuristica: {
      rotulo: 'Heurística: compensação proporcional à renda perdida',
      descricao:
        'Sugestão de partida: aportar 20% da renda mensal perdida em nome de quem cuida (75% previdência, 25% reserva), para o cuidado de hoje não virar lacuna de aposentadoria amanhã. O percentual é do casal.',
      percentualDaRendaPerdidaAplicado: percentualAplicado,
    },
  }
}

/* ------------------------------------------------------------------ */
/* 10) Compra grande: duas chaves                                      */
/* ------------------------------------------------------------------ */

export interface EntradaCompraGrande {
  valorCompra: number
  /** A partir deste valor, a compra pede o sim dos dois. */
  limiarDuasChaves: number
  aporteMensalMeta: number
  rendaMensalTotal: number
  despesasMensais: number
  reservaAtual?: number
  /** Queda de renda do teste de estresse (padrão 30%). */
  percentualQuedaRendaTeste?: number
  nomeMeta?: string
}

export interface CriterioCompraGrande {
  nome: string
  aprovado: boolean | null
  detalhe: string
}

export interface ResultadoCompraGrande {
  valorCompra: number
  limiarDuasChaves: number
  exigeDuasChaves: boolean
  /** Meses de aporte que a compra consome; null sem aporte informado. */
  mesesAtrasoMeta: number | null
  esperaEscalonada: {
    diasSugeridos: number
    rotulo: string
    heuristica: Heuristica
  }
  testeQuedaRenda: {
    percentualQueda: number
    rendaAposQueda: number
    saldoMensalAposQueda: number
    reservaAposCompra: number | null
    mesesReservaAposCompra: number | null
    criterios: CriterioCompraGrande[]
    passa: boolean
  }
  percentualDaRendaMensal: number | null
  decisaoSugerida: 'pode-seguir-combinado' | 'duas-chaves-e-espera' | 'revisar-antes'
  resumo: string
}

export function avaliarCompraGrandeDuasChaves(
  entrada: EntradaCompraGrande,
): ResultadoCompraGrande {
  const valorCent = centavos(entrada.valorCompra)
  const limiarCent = centavos(entrada.limiarDuasChaves)
  const exigeDuasChaves = limiarCent > 0 && valorCent >= limiarCent

  const aporteCent = centavos(entrada.aporteMensalMeta)
  const mesesAtrasoMeta = aporteCent > 0 ? arredondar2(valorCent / aporteCent) : null

  const razaoLimiar = limiarCent > 0 ? valorCent / limiarCent : 0
  const diasSugeridos =
    razaoLimiar < 1 ? 0 : razaoLimiar < 2 ? 7 : razaoLimiar < 5 ? 30 : 90

  const percentualQueda = limitarPercentual(entrada.percentualQuedaRendaTeste, 30)
  const rendaCent = centavos(entrada.rendaMensalTotal)
  const despesasCent = centavos(entrada.despesasMensais)
  const rendaAposQuedaCent = Math.round(rendaCent * (1 - percentualQueda / 100))
  const saldoAposQuedaCent = rendaAposQuedaCent - despesasCent

  const temReserva = entrada.reservaAtual != null
  const reservaAposCompraCent = temReserva ? centavos(entrada.reservaAtual) - valorCent : null
  const mesesReservaAposCompra =
    reservaAposCompraCent != null && despesasCent > 0
      ? arredondar2(reservaAposCompraCent / despesasCent)
      : null

  const criterios: CriterioCompraGrande[] = [
    {
      nome: `Saldo mensal com renda ${percentualQueda}% menor`,
      aprovado: saldoAposQuedaCent >= 0,
      detalhe:
        saldoAposQuedaCent >= 0
          ? 'Mesmo com a queda, a renda cobre as despesas do mês.'
          : 'Com a queda, as despesas passam da renda: a compra aperta o mês ruim.',
    },
    {
      nome: 'Reserva depois da compra',
      aprovado: reservaAposCompraCent == null ? null : reservaAposCompraCent >= 0,
      detalhe:
        reservaAposCompraCent == null
          ? 'Reserva não informada: este critério ficou de fora do teste.'
          : reservaAposCompraCent >= 0
            ? 'A compra não zera a reserva.'
            : 'A compra passaria da reserva atual.',
    },
  ]
  const passa = criterios.every((c) => c.aprovado !== false)

  const decisaoSugerida: ResultadoCompraGrande['decisaoSugerida'] = !passa
    ? 'revisar-antes'
    : exigeDuasChaves
      ? 'duas-chaves-e-espera'
      : 'pode-seguir-combinado'

  const nomeMeta = entrada.nomeMeta?.trim()
  const resumo = !passa
    ? 'No teste de queda de renda a conta não fecha: vale revisar valor, prazo ou reserva antes de decidir.'
    : exigeDuasChaves
      ? `Passa do limiar combinado: pede o sim dos dois e ${diasSugeridos} dias de espera${
          mesesAtrasoMeta != null
            ? `, e atrasa ${nomeMeta ? `a meta ${nomeMeta}` : 'a meta'} em cerca de ${mesesAtrasoMeta} meses de aporte`
            : ''
        }.`
      : 'Abaixo do limiar combinado e passa no teste de queda: segue o combinado de vocês.'

  return {
    valorCompra: reais(valorCent),
    limiarDuasChaves: reais(limiarCent),
    exigeDuasChaves,
    mesesAtrasoMeta,
    esperaEscalonada: {
      diasSugeridos,
      rotulo:
        diasSugeridos === 0
          ? 'Sem espera obrigatória pelo combinado'
          : `Esperar ${diasSugeridos} dias antes de fechar`,
      heuristica: {
        rotulo: 'Heurística: espera escalonada pelo tamanho da compra',
        descricao:
          'Sugestão de partida: até 2× o limiar, 7 dias; até 5×, 30 dias; acima, 90 dias. A espera é para a vontade passar pelo filtro do mês, não um castigo.',
      },
    },
    testeQuedaRenda: {
      percentualQueda,
      rendaAposQueda: reais(rendaAposQuedaCent),
      saldoMensalAposQueda: reais(saldoAposQuedaCent),
      reservaAposCompra: reservaAposCompraCent == null ? null : reais(reservaAposCompraCent),
      mesesReservaAposCompra,
      criterios,
      passa,
    },
    percentualDaRendaMensal: percentualDe(reais(valorCent), reais(rendaCent)),
    decisaoSugerida,
    resumo,
  }
}

/* ------------------------------------------------------------------ */
/* 11) Pauta de reunião guiada                                         */
/* ------------------------------------------------------------------ */

export interface VariacaoPauta {
  rotulo: string
  valorAtual: number
  valorAnterior?: number
  variacaoPercentual?: number
}

export interface MetaPauta {
  nome: string
  percentualConcluido?: number
  faltam?: number
  prazoMeses?: number
}

export interface DividaPauta {
  nome: string
  saldo: number
  cetPercentualAnual?: number
  pagamentoMinimo?: number
}

export interface DecisaoPendentePauta {
  titulo: string
  descricao?: string
  urgencia?: 'alta' | 'media' | 'baixa'
}

export interface EntradaPautaReuniao {
  variacoes?: VariacaoPauta[]
  metas?: MetaPauta[]
  dividas?: DividaPauta[]
  decisoesPendentes?: DecisaoPendentePauta[]
  /** Quem apresentou o primeiro item da reunião anterior (rodízio). */
  apresentadorAnterior?: PessoaCasal
  nomeA?: string
  nomeB?: string
  /** CET a partir do qual a dívida vira item prioritário (padrão 30% ao ano). */
  cetAltoPercentualAnual?: number
}

export type TipoItemPauta = 'abertura' | 'decisao' | 'divida' | 'variacao' | 'meta' | 'fechamento'

export interface ItemPauta {
  ordem: number
  tipo: TipoItemPauta
  titulo: string
  perguntaGuia: string
  prioridade: 'alta' | 'media' | 'baixa'
  apresentador: PessoaCasal
  nomeApresentador: string
}

interface ItemPautaBruto {
  tipo: TipoItemPauta
  titulo: string
  perguntaGuia: string
  prioridade: 'alta' | 'media' | 'baixa'
  pontos: number
  indiceOriginal: number
}

/**
 * Monta a pauta a partir do que mudou: decisões pendentes e dívida cara
 * primeiro, depois variações grandes e metas perto do prazo. Quem apresenta
 * alterna item a item e a reunião seguinte começa com o outro.
 */
export function gerarPautaReuniaoCasal(entrada: EntradaPautaReuniao): ItemPauta[] {
  const nomes: Record<PessoaCasal, string> = {
    A: entrada.nomeA?.trim() || 'Pessoa A',
    B: entrada.nomeB?.trim() || 'Pessoa B',
  }
  const cetAlto =
    entrada.cetAltoPercentualAnual == null
      ? 30
      : Math.max(0, numero(entrada.cetAltoPercentualAnual))

  const itens: ItemPautaBruto[] = []
  let indice = 0

  for (const decisao of entrada.decisoesPendentes ?? []) {
    const urgencia = decisao.urgencia ?? 'media'
    itens.push({
      tipo: 'decisao',
      titulo: `Decisão pendente: ${decisao.titulo}`,
      perguntaGuia: decisao.descricao?.trim()
        ? `${decisao.descricao.trim()} O que decidimos hoje, e quem fica com o próximo passo?`
        : 'O que decidimos hoje, e quem fica com o próximo passo?',
      prioridade: urgencia,
      pontos: urgencia === 'alta' ? 100 : urgencia === 'media' ? 60 : 30,
      indiceOriginal: indice++,
    })
  }

  for (const divida of entrada.dividas ?? []) {
    if (centavos(divida.saldo) <= 0) continue
    const cet = divida.cetPercentualAnual == null ? null : numero(divida.cetPercentualAnual)
    const cara = cet != null && cet >= cetAlto
    itens.push({
      tipo: 'divida',
      titulo: `Dívida: ${divida.nome}`,
      perguntaGuia: cara
        ? `O CET está em ${arredondar2(cet)}% ao ano. Vale acelerar a quitação com a próxima sobra?`
        : 'O pagamento está em dia e o plano de quitação continua fazendo sentido?',
      prioridade: cara ? 'alta' : 'media',
      pontos: cara ? 90 : 45,
      indiceOriginal: indice++,
    })
  }

  for (const variacao of entrada.variacoes ?? []) {
    const percentual =
      variacao.variacaoPercentual != null
        ? numero(variacao.variacaoPercentual)
        : variacao.valorAnterior != null && numero(variacao.valorAnterior) !== 0
          ? ((numero(variacao.valorAtual) - numero(variacao.valorAnterior)) /
              Math.abs(numero(variacao.valorAnterior))) *
            100
          : null
    if (percentual == null) continue
    const magnitude = Math.abs(percentual)
    if (magnitude < 10) continue
    itens.push({
      tipo: 'variacao',
      titulo: `Variação: ${variacao.rotulo} (${percentual > 0 ? '+' : ''}${arredondar2(percentual)}%)`,
      perguntaGuia:
        percentual > 0
          ? 'O que puxou essa alta: foi pontual ou virou o novo normal do mês?'
          : 'O que fez cair: é economia de verdade ou só mudou de mês?',
      prioridade: magnitude >= 25 ? 'alta' : 'media',
      pontos: magnitude >= 25 ? 70 : 40,
      indiceOriginal: indice++,
    })
  }

  for (const meta of entrada.metas ?? []) {
    const prazo = meta.prazoMeses == null ? null : Math.max(0, numero(meta.prazoMeses))
    const perto = prazo != null && prazo <= 3
    const quaseLa =
      meta.percentualConcluido != null && numero(meta.percentualConcluido) >= 90
    itens.push({
      tipo: 'meta',
      titulo: `Meta: ${meta.nome}`,
      perguntaGuia: quaseLa
        ? 'Está quase lá: o que falta para fechar, e qual é o próximo passo depois dela?'
        : perto
          ? 'O prazo está perto: o aporte atual fecha a meta ou ajustamos valor/prazo?'
          : 'O ritmo de aporte continua cabendo no mês dos dois?',
      prioridade: perto || quaseLa ? 'alta' : 'baixa',
      pontos: perto || quaseLa ? 65 : 20,
      indiceOriginal: indice++,
    })
  }

  itens.sort((a, b) => b.pontos - a.pontos || a.indiceOriginal - b.indiceOriginal)

  const brutos: ItemPautaBruto[] = [
    {
      tipo: 'abertura',
      titulo: 'Abertura: uma vitória do mês',
      perguntaGuia: 'O que funcionou bem neste mês e merece continuar?',
      prioridade: 'baixa',
      pontos: 0,
      indiceOriginal: -1,
    },
    ...itens,
    {
      tipo: 'fechamento',
      titulo: 'Fechamento: decisões e próximos passos',
      perguntaGuia: 'O que ficou decidido, quem faz o quê, e até quando?',
      prioridade: 'media',
      pontos: 0,
      indiceOriginal: Number.MAX_SAFE_INTEGER,
    },
  ]

  const primeiro: PessoaCasal = entrada.apresentadorAnterior === 'A' ? 'B' : 'A'
  return brutos.map((item, i) => {
    const apresentador: PessoaCasal =
      i % 2 === 0 ? primeiro : primeiro === 'A' ? 'B' : 'A'
    return {
      ordem: i + 1,
      tipo: item.tipo,
      titulo: item.titulo,
      perguntaGuia: item.perguntaGuia,
      prioridade: item.prioridade,
      apresentador,
      nomeApresentador: nomes[apresentador],
    }
  })
}

/* ------------------------------------------------------------------ */
/* 12) Aula por momento + revisão anual fiscal                         */
/* ------------------------------------------------------------------ */

export type MomentoAula =
  | 'divida-cara'
  | 'sem-reserva'
  | 'reserva-curta'
  | 'rateio-injusto'
  | 'sem-combinado'

export interface EntradaSugestaoAula {
  temDividaCara?: boolean
  cetMaiorPercentualAnual?: number
  /** CET a partir do qual a dívida conta como cara (padrão 20% ao ano). */
  limiarCetDividaCaraPercentualAnual?: number
  mesesReserva?: number
  rateioInjusto?: boolean
  /** Diferença de sobra entre os dois como % da renda total. */
  diferencaSobraPercentualDaRenda?: number
  /** False = ainda não há combinado do casal registrado. */
  temCombinadoCasal?: boolean
}

export interface SugestaoAula {
  momento: MomentoAula
  /** Slug de uma aula existente da Academia. */
  slugAula: string
  /** 1 = olhar primeiro. */
  prioridade: number
  nivel: 'alta' | 'media' | 'baixa'
  /** Convite curto e não invasivo, sem apontar culpado. */
  texto: string
}

export function sugerirAulasPorMomento(entrada: EntradaSugestaoAula): SugestaoAula[] {
  const sugestoes: SugestaoAula[] = []
  const limiarCet =
    entrada.limiarCetDividaCaraPercentualAnual == null
      ? 20
      : Math.max(0, numero(entrada.limiarCetDividaCaraPercentualAnual))

  const dividaCara =
    entrada.temDividaCara === true ||
    (entrada.cetMaiorPercentualAnual != null &&
      numero(entrada.cetMaiorPercentualAnual) > limiarCet)
  if (dividaCara) {
    sugestoes.push({
      momento: 'divida-cara',
      slugAula: 'sair-do-rotativo',
      prioridade: 1,
      nivel: 'alta',
      texto:
        'Quando quiserem, esta aula mostra caminhos para sair do juro caro sem apertar o mês de ninguém.',
    })
  }

  if (entrada.mesesReserva != null) {
    const meses = Math.max(0, numero(entrada.mesesReserva))
    if (meses < 1) {
      sugestoes.push({
        momento: 'sem-reserva',
        slugAula: 'reserva-de-emergencia',
        prioridade: 2,
        nivel: 'alta',
        texto:
          'Uma aula curtinha sobre montar a primeira reserva, no ritmo que couber para vocês.',
      })
    } else if (meses < 3) {
      sugestoes.push({
        momento: 'reserva-curta',
        slugAula: 'reserva-de-emergencia',
        prioridade: 4,
        nivel: 'media',
        texto:
          'A reserva já começou. Se fizer sentido, esta aula ajuda a pensar o próximo tamanho dela.',
      })
    }
  }

  const rateioInjusto =
    entrada.rateioInjusto === true ||
    (entrada.diferencaSobraPercentualDaRenda != null &&
      Math.abs(numero(entrada.diferencaSobraPercentualDaRenda)) >= 10)
  if (rateioInjusto) {
    sugestoes.push({
      momento: 'rateio-injusto',
      slugAula: 'zero-divisao-proporcional',
      prioridade: 3,
      nivel: 'media',
      texto:
        'Esta aula compara jeitos de dividir as contas da casa. Pode ser um bom ponto de partida para conversar, sem pressa.',
    })
  }

  if (entrada.temCombinadoCasal === false) {
    sugestoes.push({
      momento: 'sem-combinado',
      slugAula: 'zero-casal-conversa',
      prioridade: 5,
      nivel: 'baixa',
      texto:
        'Quando tiverem um momento tranquilo, esta aula traz um roteiro leve para o primeiro combinado a dois.',
    })
  }

  return sugestoes.sort((a, b) => a.prioridade - b.prioridade)
}

export interface EntradaRevisaoAnualFiscal {
  /** Data de referência ISO (AAAA-MM-DD); sem ela, usa `mesAtual`. */
  dataReferencia?: string
  mesAtual?: number
  temPgbl?: boolean
  tipoDeclaracao?: TipoDeclaracaoIr
  fgts?: {
    optouSaqueAniversario?: boolean
    querVoltarSaqueRescisao?: boolean
    /** Meses desde o pedido de retorno ao saque-rescisão, se já pediu. */
    mesesDesdePedidoRetorno?: number
  }
  investimentosPorInstituicao?: { instituicao: string; valor: number }[]
  temLciLca?: boolean
  lciLcaVencimentoProximo?: boolean
  beneficiariosAtualizados?: boolean
  houveMudancaFamilia?: boolean
}

export interface ItemRevisaoAnualFiscal {
  id: 'pgbl-dezembro' | 'fgts-dois-anos' | 'fgc' | 'lci-lca' | 'beneficiarios'
  titulo: string
  quando: string
  aplicavel: boolean
  prioridade: 'alta' | 'media' | 'baixa'
  acao: string
  motivo: string
}

const LIMITE_FGC_POR_INSTITUICAO = 250_000

export function gerarChecklistRevisaoAnualFiscal(
  entrada: EntradaRevisaoAnualFiscal,
): ItemRevisaoAnualFiscal[] {
  let mes = entrada.mesAtual == null ? null : Math.round(numero(entrada.mesAtual))
  if (entrada.dataReferencia) {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entrada.dataReferencia.trim())
    if (partes) {
      const mesData = Number(partes[2])
      if (mesData >= 1 && mesData <= 12) mes = mesData
    }
  }
  const mesValido = mes != null && mes >= 1 && mes <= 12 ? mes : null

  const itens: ItemRevisaoAnualFiscal[] = []

  // PGBL: o aporte dedutível precisa cair dentro do ano-calendário.
  const pgblAplicavel = entrada.temPgbl === true || entrada.tipoDeclaracao === 'completa'
  itens.push({
    id: 'pgbl-dezembro',
    titulo: 'PGBL: fechar o aporte dedutível do ano',
    quando: 'Novembro a dezembro, antes de virar o ano',
    aplicavel: pgblAplicavel,
    prioridade:
      mesValido != null && mesValido >= 11 ? 'alta' : mesValido != null && mesValido >= 9 ? 'media' : 'baixa',
    acao:
      entrada.tipoDeclaracao === 'simplificada'
        ? 'Na simplificada o PGBL não deduz: reavaliem se a completa passa a valer antes de aportar por motivo fiscal.'
        : 'Conferir, por CPF, quanto falta para os 12% da renda bruta tributável e aportar a diferença ainda neste ano.',
    motivo:
      'A dedução do PGBL é por ano-calendário e por CPF: o que não entrar até 31 de dezembro não deduz na declaração do ano seguinte.',
  })

  // FGTS: voltar do saque-aniversário para o saque-rescisão leva 2 anos.
  const fgts = entrada.fgts
  const fgtsAplicavel =
    fgts?.optouSaqueAniversario === true || fgts?.querVoltarSaqueRescisao === true
  const mesesDesdePedido = fgts?.mesesDesdePedidoRetorno
  itens.push({
    id: 'fgts-dois-anos',
    titulo: 'FGTS: saque-aniversário e a carência de 2 anos',
    quando: 'Ao pensar em trocar de modalidade',
    aplicavel: fgtsAplicavel,
    prioridade: fgts?.querVoltarSaqueRescisao ? 'media' : 'baixa',
    acao:
      mesesDesdePedido != null
        ? `Pedido de retorno feito há ${Math.max(0, Math.round(numero(mesesDesdePedido)))} meses: faltam cerca de ${Math.max(0, 24 - Math.round(numero(mesesDesdePedido)))} meses para o saque-rescisão voltar a valer.`
        : 'Se pretendem voltar ao saque-rescisão, o pedido precisa ser feito com antecedência: a troca só vale depois de 2 anos.',
    motivo:
      'Quem está no saque-aniversário e é demitido sem justa causa não saca o saldo todo; a volta ao saque-rescisão tem carência de 24 meses do pedido.',
  })

  // FGC: teto por CPF e instituição/conglomerado.
  const investimentos = entrada.investimentosPorInstituicao ?? []
  const maiorExposicao = investimentos.reduce(
    (maior, inv) => Math.max(maior, naoNegativo(inv.valor)),
    0,
  )
  const acimaDoFgc = maiorExposicao > LIMITE_FGC_POR_INSTITUICAO
  itens.push({
    id: 'fgc',
    titulo: 'FGC: exposição por instituição',
    quando: 'Na revisão anual e ao aportar valor alto',
    aplicavel: investimentos.length > 0,
    prioridade: acimaDoFgc ? 'alta' : 'baixa',
    acao: acimaDoFgc
      ? 'Há instituição acima de R$ 250 mil por CPF: avaliem espalhar o excedente para outra instituição.'
      : 'Conferir se nenhuma instituição passou de R$ 250 mil por CPF (principal + rendimentos).',
    motivo:
      'A cobertura do FGC é de até R$ 250 mil por CPF e instituição/conglomerado, com teto global de R$ 1 milhão a cada 4 anos.',
  })

  // LCI/LCA: isenção para pessoa física, carência e vencimento.
  itens.push({
    id: 'lci-lca',
    titulo: 'LCI/LCA: vencimento, carência e isenção',
    quando: 'Perto do vencimento e na revisão anual',
    aplicavel: entrada.temLciLca === true,
    prioridade: entrada.lciLcaVencimentoProximo ? 'media' : 'baixa',
    acao: entrada.lciLcaVencimentoProximo
      ? 'Há vencimento perto: decidam antes para onde vai o valor, para não ficar parado na conta.'
      : 'Conferir vencimentos e carências, e comparar a taxa isenta com alternativas tributadas na mesma liquidez.',
    motivo:
      'LCI e LCA são isentas de IR para pessoa física e têm cobertura do FGC, mas costumam ter carência: o dinheiro não sai antes do prazo combinado.',
  })

  // Beneficiários de previdência e seguros.
  const beneficiariosDesatualizados =
    entrada.beneficiariosAtualizados === false || entrada.houveMudancaFamilia === true
  itens.push({
    id: 'beneficiarios',
    titulo: 'Beneficiários de previdência e seguros',
    quando: 'Na revisão anual e a cada mudança na família',
    aplicavel: true,
    prioridade: beneficiariosDesatualizados ? 'alta' : 'baixa',
    acao:
      'Conferir quem está como beneficiário em cada previdência e seguro, e os percentuais de cada um.',
    motivo:
      'Beneficiário desatualizado (casamento, filho, separação) manda o dinheiro para a pessoa errada, fora do inventário.',
  })

  const peso = { alta: 0, media: 1, baixa: 2 } as const
  return itens
    .map((item, indice) => ({ item, indice }))
    .sort(
      (a, b) =>
        Number(b.item.aplicavel) - Number(a.item.aplicavel) ||
        peso[a.item.prioridade] - peso[b.item.prioridade] ||
        a.indice - b.indice,
    )
    .map(({ item }) => item)
}
