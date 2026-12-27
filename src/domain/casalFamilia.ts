import { chaveMes } from './format'
import { apenasContasBRL, moedaDaConta } from './moeda'
import { TITULAR_CASAL, saldoConta, titularEfetivo } from './reports'
import type { ContaFinanceira, Lancamento } from './types'

/**
 * Casal e família: a gestão integrada (ou não) das contas da casa.
 *
 * A tela junta o que antes ficava espalhado: quem é da família e quem
 * vê o quê, as contas de cada um e as compartilhadas, o modo de gestão
 * escolhido, quanto cada um colocou e tirou no mês, as contas da casa
 * pagas por quem e o acerto (cálculo em divisaoCasal.ts, intacto).
 *
 * O titular especial "Casal" continua existindo nos dados: é o gasto
 * compartilhado, não uma pessoa. Só a tela mudou de nome.
 */

export type ModoGestao = 'tudo-junto' | 'cada-um-acerto' | 'hibrido'

export interface DescricaoModoGestao {
  modo: ModoGestao
  titulo: string
  resumo: string
  comoFunciona: string
  privacidade: string
  /** Escopo do acerto que combina com o modo (a pessoa pode trocar depois). */
  escopoSugerido: 'tudo' | 'compartilhado'
}

export const MODOS_GESTAO: DescricaoModoGestao[] = [
  {
    modo: 'tudo-junto',
    titulo: 'Tudo junto',
    resumo: 'Um dinheiro só, da casa.',
    comoFunciona:
      'As contas são da família, sem separar de quem é cada real. O acerto vira só uma conferência: ninguém precisa transferir nada para o outro.',
    privacidade:
      'Quem está na família vê tudo o que está lançado. Não há gasto “só meu” dentro do app.',
    escopoSugerido: 'tudo',
  },
  {
    modo: 'cada-um-acerto',
    titulo: 'Cada um com o seu, com acerto',
    resumo: 'Contas separadas, contas da casa divididas.',
    comoFunciona:
      'Cada um cuida do próprio dinheiro. As despesas da casa são marcadas como compartilhadas e, no fim do mês, o acerto diz quem transfere quanto para quem.',
    privacidade:
      'O gasto individual fica marcado com o nome de quem gastou, mas quem está na família ainda enxerga o lançamento. Privado de verdade é o que não entra no app.',
    escopoSugerido: 'compartilhado',
  },
  {
    modo: 'hibrido',
    titulo: 'Híbrido, com conta da casa',
    resumo: 'Uma conta comum para a casa e o resto de cada um.',
    comoFunciona:
      'Cada um coloca sua parte na conta da casa (transferência marcada aqui) e as contas comuns saem dela. O que sobra de cada um continua individual, e o acerto só aparece se alguém pagar conta da casa do próprio bolso.',
    privacidade:
      'A conta da casa é de todo mundo e todo mundo vê. As contas individuais aparecem com o nome do dono para quem está na família.',
    escopoSugerido: 'compartilhado',
  },
]

export const MODO_GESTAO_PADRAO: ModoGestao = 'hibrido'

export function descricaoModoGestao(modo: ModoGestao): DescricaoModoGestao {
  return MODOS_GESTAO.find((m) => m.modo === modo) ?? MODOS_GESTAO[2]
}

/** Aceita só os três modos conhecidos; qualquer outra coisa cai no padrão. */
export function normalizarModoGestao(valor: unknown): ModoGestao {
  return valor === 'tudo-junto' || valor === 'cada-um-acerto' || valor === 'hibrido'
    ? valor
    : MODO_GESTAO_PADRAO
}

/** Nome de pessoa ou null quando é o titular especial compartilhado. */
function pessoaDe(nome: string | undefined): string | null {
  const limpo = nome?.trim()
  if (!limpo || limpo.toLowerCase() === TITULAR_CASAL.toLowerCase()) return null
  return limpo
}

export const ROTULO_COMPARTILHADO = 'Conta da casa (compartilhado)'

export interface GrupoContasTitular {
  /** Nome da pessoa, ou ROTULO_COMPARTILHADO para as contas comuns. */
  titular: string
  compartilhado: boolean
  contas: { conta: ContaFinanceira; saldo: number; moeda: string }[]
  /** Soma só das contas em real; moeda estrangeira fica listada à parte. */
  totalBRL: number
}

/** Contas não arquivadas agrupadas por dono, com as compartilhadas por último. */
export function contasPorTitular(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
): GrupoContasTitular[] {
  const grupos = new Map<string, GrupoContasTitular>()
  for (const conta of contas) {
    if (conta.arquivada) continue
    const pessoa = pessoaDe(conta.titular)
    const chave = pessoa ?? ROTULO_COMPARTILHADO
    const grupo =
      grupos.get(chave) ??
      { titular: chave, compartilhado: pessoa == null, contas: [], totalBRL: 0 }
    const saldo = saldoConta(conta, lancamentos)
    const moeda = moedaDaConta(conta)
    grupo.contas.push({ conta, saldo, moeda })
    if (moeda === 'BRL') grupo.totalBRL += saldo
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].sort((a, b) => {
    if (a.compartilhado !== b.compartilhado) return a.compartilhado ? 1 : -1
    return a.titular.localeCompare(b.titular, 'pt-BR')
  })
}

export interface ResumoPessoaMes {
  titular: string
  compartilhado: boolean
  /** Receitas realizadas no nome da pessoa (o que entrou para ela). */
  entrou: number
  /** Despesas realizadas pagas da conta dela (o que saiu do bolso dela). */
  pagou: number
  /** Parte das despesas da casa (compartilhadas) que ela pagou. */
  contasDaCasaPagas: number
  /** Gasto só dela, sem divisão com ninguém. */
  gastoIndividual: number
  /** Transferências dela para a conta da casa no mês. */
  colocouNaCasa: number
  /** Transferências da conta da casa para ela no mês. */
  tirouDaCasa: number
}

function resumoVazio(titular: string, compartilhado: boolean): ResumoPessoaMes {
  return {
    titular,
    compartilhado,
    entrou: 0,
    pagou: 0,
    contasDaCasaPagas: 0,
    gastoIndividual: 0,
    colocouNaCasa: 0,
    tirouDaCasa: 0,
  }
}

/**
 * O mês de cada um, só com realizado em conta de real (mesma regra do
 * acerto): o que entrou, o que cada um pagou, quanto das contas da
 * casa saiu do bolso de cada um e quanto cada um colocou ou tirou da
 * conta compartilhada por transferência.
 *
 * Quem pagou é o dono da conta de onde saiu; sem dono na conta, vale
 * o titular do lançamento; sem os dois, foi a conta da casa.
 */
export function resumoFamiliaMes(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  mes: string,
): ResumoPessoaMes[] {
  const porNome = new Map<string, ResumoPessoaMes>()
  const pegar = (titular: string, compartilhado: boolean) => {
    const atual = porNome.get(titular) ?? resumoVazio(titular, compartilhado)
    porNome.set(titular, atual)
    return atual
  }
  const contaPorId = new Map(contas.map((c) => [c.id, c]))

  for (const l of apenasContasBRL(contas, lancamentos)) {
    if (l.status !== 'realizado' || chaveMes(l.data) !== mes) continue
    const contaOrigem = contaPorId.get(l.contaId)
    const donoOrigem = pessoaDe(contaOrigem?.titular)
    const titular = pessoaDe(titularEfetivo(l, contas))

    if (l.tipo === 'receita') {
      const alvo = titular ?? ROTULO_COMPARTILHADO
      pegar(alvo, titular == null).entrou += l.valor
      continue
    }

    if (l.tipo === 'transferencia') {
      const contaDestino = l.contaDestinoId != null ? contaPorId.get(l.contaDestinoId) : undefined
      const donoDestino = pessoaDe(contaDestino?.titular)
      // Colocou na casa: saiu da conta da pessoa e entrou na compartilhada.
      if (donoOrigem && contaDestino && donoDestino == null) {
        pegar(donoOrigem, false).colocouNaCasa += l.valor
      }
      // Tirou da casa: saiu da compartilhada e entrou na conta da pessoa.
      if (contaOrigem && donoOrigem == null && donoDestino) {
        pegar(donoDestino, false).tirouDaCasa += l.valor
      }
      continue
    }

    // Despesa.
    const pagador = donoOrigem ?? titular
    const alvoPagador = pagador ?? ROTULO_COMPARTILHADO
    const resumoPagador = pegar(alvoPagador, pagador == null)
    resumoPagador.pagou += l.valor
    // Despesa da casa: divisão personalizada, titular "Casal" explícito
    // ou saída da conta compartilhada sem titular. Sem titular na conta
    // pessoal é gasto da pessoa (mesma regra do acerto).
    const titularExplicito = l.titular?.trim()
    const ehDaCasa =
      (l.divisaoPersonalizada?.length ?? 0) > 0 ||
      (titularExplicito ? pessoaDe(titularExplicito) == null : donoOrigem == null)
    if (ehDaCasa) {
      resumoPagador.contasDaCasaPagas += l.valor
    } else if (titular) {
      pegar(titular, false).gastoIndividual += l.valor
    }
  }

  return [...porNome.values()]
    .filter(
      (r) =>
        r.entrou !== 0 ||
        r.pagou !== 0 ||
        r.colocouNaCasa !== 0 ||
        r.tirouDaCasa !== 0,
    )
    .sort((a, b) => {
      if (a.compartilhado !== b.compartilhado) return a.compartilhado ? 1 : -1
      return a.titular.localeCompare(b.titular, 'pt-BR')
    })
}
