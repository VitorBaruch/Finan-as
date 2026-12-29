import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  LancamentoRecorrente,
} from './types'
import { calcularLivrePorDia } from './livrePorDia'
import { contasEsperadasDoMes } from './contasEsperadas'
import { cacarVazamentos } from './cacaVazamentos'
import { diasEntre, hojeISO } from './format'
import { arredondarCentavos } from './dinheiro'

/**
 * Primeira vitória em 2 minutos — lógica pura do onboarding rápido.
 *
 * Objetivo → salário + contas principais (ou extrato/dados que já estão
 * no app) → um resultado honesto: livre hoje, contas faltantes e
 * vazamento provável quando há dados para apontar.
 *
 * Regras que esta camada garante:
 * - Nada é inventado: sem extrato/histórico, vazamento vem `null` e a
 *   tela diz que ainda não dá para apontar — nunca um número fictício.
 * - O cálculo manual é uma estimativa a partir do que a pessoa digitou
 *   (salário menos contas principais). Ele NÃO afirma saldo em conta:
 *   quem não informou quanto tem hoje não ganha um "livre hoje" falso.
 *   Por isso o resultado manual separa `sobraAposContas` (do salário) de
 *   `livreHoje` (só com dados reais do app, via `livrePorDia`).
 * - Com dados no app, reusa os domínios existentes (`livrePorDia`,
 *   `contasEsperadas`, `cacaVazamentos`) em vez de recalcular por fora:
 *   o número do onboarding é o mesmo número da tela Hoje.
 * - Esta camada não grava nada. Salvar salário/contas é decisão da
 *   pessoa, na tela, depois de ver o resultado.
 */

export type ObjetivoPrimeiraVitoria =
  | 'sair-do-vermelho'
  | 'guardar'
  | 'organizar-contas'
  | 'casa-junta'

export interface OpcaoObjetivo {
  id: ObjetivoPrimeiraVitoria
  titulo: string
  texto: string
  /** Próximo passo sugerido depois do resultado (rota existente). */
  proximoPasso: { rotulo: string; rota: string }
}

export const OBJETIVOS_PRIMEIRA_VITORIA: OpcaoObjetivo[] = [
  {
    id: 'sair-do-vermelho',
    titulo: 'Sair do vermelho',
    texto: 'Parar de fechar o mês devendo e saber quanto dá para gastar sem piorar.',
    proximoPasso: { rotulo: 'Ver o plano de dívidas', rota: '/planejador-dividas' },
  },
  {
    id: 'guardar',
    titulo: 'Guardar dinheiro',
    texto: 'Sobrar um pouco todo mês para uma reserva ou um objetivo com data.',
    proximoPasso: { rotulo: 'Criar uma meta', rota: '/metas' },
  },
  {
    id: 'organizar-contas',
    titulo: 'Organizar as contas',
    texto: 'Nunca mais ser pego de surpresa por um vencimento esquecido.',
    proximoPasso: { rotulo: 'Ver os vencimentos', rota: '/vencimentos' },
  },
  {
    id: 'casa-junta',
    titulo: 'Organizar a casa junta',
    texto: 'Casal ou família vendo os mesmos números e combinando quem paga o quê.',
    proximoPasso: { rotulo: 'Montar o combinado da casa', rota: '/casal-e-familia' },
  },
]

export function objetivoValido(valor: unknown): ObjetivoPrimeiraVitoria | null {
  return OBJETIVOS_PRIMEIRA_VITORIA.some((o) => o.id === valor)
    ? (valor as ObjetivoPrimeiraVitoria)
    : null
}

export interface ContaPrincipalEntrada {
  descricao: string
  valor: number
  /** Dia do mês em que vence (1–31). Ausente = sem dia certo. */
  dia?: number | null
}

export interface EntradaManualPrimeiraVitoria {
  objetivo: ObjetivoPrimeiraVitoria | null
  salarioValor: number
  /** Dia do mês em que o salário cai (1–31). */
  salarioDia: number
  contas: ContaPrincipalEntrada[]
  /** yyyy-MM-dd; padrão: hoje. */
  hoje?: string
}

export interface ContaFaltanteResultado {
  descricao: string
  valor: number
  /** Data esperada yyyy-MM-dd, quando conhecida. */
  dataISO: string | null
  estado: 'antes-do-salario' | 'vencida' | 'faltante' | 'pendente'
}

export interface VazamentoProvavel {
  titulo: string
  descricao: string
  /** Economia potencial mensal (teto, não promessa); null = sem valor. */
  economiaMensal: number | null
  rota: string
}

export interface ResultadoPrimeiraVitoria {
  fonte: 'manual' | 'dados-do-app'
  objetivo: ObjetivoPrimeiraVitoria | null
  /**
   * Livre de hoje até a próxima receita, com dados reais do app.
   * No manual é `null`: sem saldo informado, não existe livre de hoje
   * honesto — o número manual é a sobra do salário (abaixo).
   */
  livreHoje: number | null
  /** Livre por dia (seguro, nunca negativo) quando há dados do app. */
  livrePorDia: number | null
  /** Quanto falta para fechar o período (0 quando sobra). */
  deficit: number
  /** Salário menos contas principais (manual) ou livre do período (dados). */
  sobraAposContas: number
  /** Sobra dividida por 30: ritmo diário que o salário sustenta. */
  sobraPorDia: number
  totalContasPrincipais: number
  proximaReceita: { dataISO: string; descricao: string; valor: number } | null
  diasAteProximaReceita: number | null
  /** Contas que pedem atenção: vencem antes do salário, vencidas ou faltantes. */
  contasFaltantes: ContaFaltanteResultado[]
  totalContasFaltantes: number
  /** Só com histórico/extrato. Sem dados, `null` — nunca inventado. */
  vazamentoProvavel: VazamentoProvavel | null
  /** Frases honestas sobre o que o número é e o que ele não é. */
  avisos: string[]
  proximoPasso: { rotulo: string; rota: string }
}

const DIA_MIN = 1
const DIA_MAX = 31

function diaValido(dia: unknown): dia is number {
  return typeof dia === 'number' && Number.isInteger(dia) && dia >= DIA_MIN && dia <= DIA_MAX
}

function ultimoDiaDoMes(ano: number, mes1a12: number): number {
  return new Date(ano, mes1a12, 0).getDate()
}

/** Data yyyy-MM-dd do dia do mês, travada no último dia (31 em fevereiro vira 28/29). */
export function dataDoDiaNoMes(ano: number, mes1a12: number, dia: number): string {
  const diaReal = Math.min(dia, ultimoDiaDoMes(ano, mes1a12))
  const mm = String(mes1a12).padStart(2, '0')
  const dd = String(diaReal).padStart(2, '0')
  return `${ano}-${mm}-${dd}`
}

/**
 * Próxima data em que o salário cai, a partir de hoje (hoje conta:
 * salário que cai hoje ainda está por vir no dia). Dia 31 em mês curto
 * cai no último dia do mês, como no resto do app.
 */
export function proximaDataSalario(salarioDia: number, hoje: string): string {
  const [ano, mes, diaHoje] = hoje.split('-').map(Number)
  const nesteMes = dataDoDiaNoMes(ano, mes, salarioDia)
  if (Number(nesteMes.slice(8, 10)) >= diaHoje) return nesteMes
  const proximoMes = mes === 12 ? 1 : mes + 1
  const proximoAno = mes === 12 ? ano + 1 : ano
  return dataDoDiaNoMes(proximoAno, proximoMes, salarioDia)
}

/** Erros do formulário manual, em português comum. Vazio = pode calcular. */
export function errosEntradaManual(entrada: EntradaManualPrimeiraVitoria): string[] {
  const erros: string[] = []
  if (!entrada.objetivo) erros.push('Escolha o que você quer primeiro.')
  if (!Number.isFinite(entrada.salarioValor) || entrada.salarioValor <= 0) {
    erros.push('Informe quanto entra de salário (ou da sua renda principal) por mês.')
  }
  if (!diaValido(entrada.salarioDia)) {
    erros.push('Informe o dia do mês em que o salário cai (de 1 a 31).')
  }
  const contasPreenchidas = entrada.contas.filter(
    (c) => c.descricao.trim() !== '' || c.valor > 0,
  )
  for (const conta of contasPreenchidas) {
    if (!conta.descricao.trim()) erros.push('Dê um nome para cada conta (ex.: Aluguel).')
    if (!Number.isFinite(conta.valor) || conta.valor <= 0) {
      erros.push(`Informe o valor de “${conta.descricao.trim() || 'cada conta'}”.`)
    }
    if (conta.descricao.trim() && conta.dia != null && !diaValido(conta.dia)) {
      erros.push(`O dia de vencimento de “${conta.descricao.trim()}” vai de 1 a 31.`)
    }
  }
  return [...new Set(erros)]
}

function proximoPassoDoObjetivo(
  objetivo: ObjetivoPrimeiraVitoria | null,
): { rotulo: string; rota: string } {
  const opcao = OBJETIVOS_PRIMEIRA_VITORIA.find((o) => o.id === objetivo)
  return opcao?.proximoPasso ?? { rotulo: 'Ver a tela Hoje', rota: '/' }
}

/**
 * Resultado a partir do que a pessoa digitou. Estimativa do mês:
 * salário menos contas principais. Conta que vence antes do próximo
 * salário entra em `contasFaltantes` como atenção (é o dinheiro que
 * precisa já estar guardado), sem fingir que sabemos o saldo de hoje.
 */
export function calcularPrimeiraVitoriaManual(
  entrada: EntradaManualPrimeiraVitoria,
): ResultadoPrimeiraVitoria {
  const hoje = entrada.hoje ?? hojeISO()
  const contas = entrada.contas
    .filter((c) => c.descricao.trim() !== '' && Number.isFinite(c.valor) && c.valor > 0)
    .map((c) => ({ descricao: c.descricao.trim(), valor: arredondarCentavos(c.valor), dia: c.dia ?? null }))
  const totalContas = arredondarCentavos(contas.reduce((acc, c) => acc + c.valor, 0))
  const salario = arredondarCentavos(Math.max(0, entrada.salarioValor || 0))
  const sobra = arredondarCentavos(salario - totalContas)
  const dataSalario = diaValido(entrada.salarioDia)
    ? proximaDataSalario(entrada.salarioDia, hoje)
    : null
  const [anoHoje, mesHoje] = hoje.split('-').map(Number)

  const contasFaltantes: ContaFaltanteResultado[] = []
  if (dataSalario) {
    for (const conta of contas) {
      if (conta.dia == null) continue
      // Próximo vencimento desta conta a partir de hoje.
      let vencimento = dataDoDiaNoMes(anoHoje, mesHoje, conta.dia)
      if (vencimento < hoje) {
        const mesSeguinte = mesHoje === 12 ? 1 : mesHoje + 1
        const anoSeguinte = mesHoje === 12 ? anoHoje + 1 : anoHoje
        vencimento = dataDoDiaNoMes(anoSeguinte, mesSeguinte, conta.dia)
      }
      if (vencimento < dataSalario) {
        contasFaltantes.push({
          descricao: conta.descricao,
          valor: conta.valor,
          dataISO: vencimento,
          estado: 'antes-do-salario',
        })
      }
    }
    contasFaltantes.sort((a, b) => (a.dataISO ?? '').localeCompare(b.dataISO ?? ''))
  }

  const avisos = [
    'Estimativa com o que você digitou: salário menos as contas principais. Mercado, transporte e o resto do dia a dia ainda saem dessa sobra.',
    'Sem extrato ou histórico, ainda não dá para apontar um vazamento — o app não inventa esse número. Importe o extrato ou conecte o banco para ele aparecer.',
  ]
  if (sobra < 0) {
    avisos.push(
      'As contas principais já passam do salário. O próximo passo mostra a ordem de ataque sem sufocar a casa.',
    )
  }

  return {
    fonte: 'manual',
    objetivo: entrada.objetivo,
    livreHoje: null,
    livrePorDia: null,
    deficit: Math.max(0, arredondarCentavos(-sobra)),
    sobraAposContas: sobra,
    sobraPorDia: arredondarCentavos(sobra / 30),
    totalContasPrincipais: totalContas,
    proximaReceita: dataSalario
      ? { dataISO: dataSalario, descricao: 'Salário', valor: salario }
      : null,
    diasAteProximaReceita: dataSalario ? Math.max(0, diasEntre(hoje, dataSalario)) : null,
    contasFaltantes,
    totalContasFaltantes: arredondarCentavos(
      contasFaltantes.reduce((acc, c) => acc + c.valor, 0),
    ),
    vazamentoProvavel: null,
    avisos,
    proximoPasso: proximoPassoDoObjetivo(entrada.objetivo),
  }
}

export interface DadosAppPrimeiraVitoria {
  contas: ContaFinanceira[]
  lancamentos: Lancamento[]
  categorias?: Categoria[]
  recorrentes?: LancamentoRecorrente[]
}

/**
 * Resultado com o que já está no app (extrato importado, banco conectado
 * ou lançamentos da família). Reusa livrePorDia/contasEsperadas/
 * cacaVazamentos: livre de hoje é o de antes da próxima receita (sem
 * contar dinheiro que ainda não caiu), contas faltantes são as
 * vencidas/faltantes do mês e o vazamento é o item mais sério da
 * caça-vazamentos — só quando existe sinal de verdade.
 */
export function calcularPrimeiraVitoriaComDados(
  objetivo: ObjetivoPrimeiraVitoria | null,
  dados: DadosAppPrimeiraVitoria,
  hoje: Date = new Date(),
): ResultadoPrimeiraVitoria {
  const hojeStr = hojeISO(hoje)
  const resumo = calcularLivrePorDia(dados.contas, dados.lancamentos, hoje)
  const esperadas = contasEsperadasDoMes({
    lancamentos: dados.lancamentos,
    recorrentes: dados.recorrentes,
    contas: dados.contas,
    categorias: dados.categorias,
    hoje: hojeStr,
  })
  const contasFaltantes: ContaFaltanteResultado[] = esperadas.itens
    .filter((item) => item.estado === 'vencida' || item.estado === 'faltante')
    .map((item) => ({
      descricao: item.descricao,
      valor: arredondarCentavos(item.valorEsperadoCentavos / 100),
      dataISO: item.dataEsperadaISO,
      estado: item.estado === 'vencida' ? ('vencida' as const) : ('faltante' as const),
    }))
    .sort((a, b) => (a.dataISO ?? '').localeCompare(b.dataISO ?? ''))

  const caca = cacarVazamentos({
    lancamentos: dados.lancamentos,
    contas: dados.contas,
    categorias: dados.categorias,
    recorrentes: dados.recorrentes,
    hoje: hojeStr,
  })
  const itemVazamento = caca.itens.find(
    (item) =>
      item.tipo !== 'conta_faltante_ou_vencida' &&
      item.tipo !== 'parcelamento_acabando' &&
      (item.economiaMensalCentavos > 0 || item.severidade === 'alta'),
  )
  const vazamentoProvavel: VazamentoProvavel | null = itemVazamento
    ? {
        titulo: itemVazamento.titulo,
        descricao: itemVazamento.descricao,
        economiaMensal:
          itemVazamento.economiaMensalCentavos > 0
            ? arredondarCentavos(itemVazamento.economiaMensalCentavos / 100)
            : null,
        rota: '/caca-vazamentos',
      }
    : null

  const avisos = [
    'Número com os dados que já estão no app, sem contar receita que ainda não caiu. É o mesmo livre da tela Hoje.',
  ]
  if (!vazamentoProvavel) {
    avisos.push(
      'Nenhum vazamento provável apareceu nos dados de agora. Com mais meses de extrato, a caça-vazamentos enxerga melhor.',
    )
  }
  if (resumo.deficitAntesDaReceita > 0) {
    avisos.push(
      'Até a próxima receita, as contas já comprometem mais do que há hoje. Segure gasto novo até ela cair.',
    )
  }

  return {
    fonte: 'dados-do-app',
    objetivo,
    livreHoje: resumo.livreAntesDaReceita,
    livrePorDia: resumo.livrePorDiaAntesDaReceitaSeguro,
    deficit: resumo.deficitAntesDaReceita,
    sobraAposContas: resumo.livreAntesDaReceita,
    sobraPorDia: resumo.livrePorDiaAntesDaReceita,
    totalContasPrincipais: arredondarCentavos(
      resumo.despesasPrevistas + resumo.comprometidoCartao,
    ),
    proximaReceita: resumo.proximaReceita
      ? {
          dataISO: resumo.proximaReceita.data,
          descricao: resumo.proximaReceita.descricao,
          valor: resumo.proximaReceita.valor,
        }
      : null,
    diasAteProximaReceita: resumo.proximaReceita
      ? Math.max(0, diasEntre(hojeStr, resumo.proximaReceita.data))
      : null,
    contasFaltantes,
    totalContasFaltantes: arredondarCentavos(
      contasFaltantes.reduce((acc, c) => acc + c.valor, 0),
    ),
    vazamentoProvavel,
    avisos,
    proximoPasso: proximoPassoDoObjetivo(objetivo),
  }
}

/** Há movimento suficiente para o caminho "usar o que já está no app"? */
export function temDadosParaPrimeiraVitoria(lancamentos: Lancamento[]): boolean {
  return lancamentos.length > 0
}
