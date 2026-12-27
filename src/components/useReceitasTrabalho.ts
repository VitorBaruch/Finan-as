import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Lancamento } from '../domain/types'
import { adicionarDias, chaveMes, hojeISO } from '../domain/format'
import { escolherContaPrincipal } from '../domain/revisaoDados'
import { titularPrincipal } from '../domain/titulares'
import {
  AJUSTES_TRABALHO_PADRAO,
  calcularDia,
  empresaAtualDe,
  registrosDaEmpresa,
  calcularMes,
  freelanceAReceber,
  freelanceLiquido,
  ganhoAcumuladoMes,
  metaDoMes,
  pagamentosDoMes,
  proximosPagamentos,
  type AjustesTrabalho,
  type CalculoDia,
  type EmpresaTrabalho,
  type CalculoMes,
  type Freelance,
  type PagamentoConfirmado,
  type PagamentoPrevisto,
  type RegistroPonto,
  type TipoDiaPonto,
} from '../domain/ponto'

/**
 * Ponte entre o controle de ponto (domain/ponto.ts + tabelas próprias no
 * Dexie) e as finanças da casa: transforma os próximos pagamentos e os
 * freelances a receber em receitas previstas "virtuais" (ids negativos,
 * nunca gravadas) para o livre por dia, a projeção, o simulador de atraso,
 * o fôlego e os vencimentos enxergarem o salário que está a caminho.
 *
 * Pagamento confirmado sai da lista porque proximosPagamentos já exclui
 * (casa dataPagamento + tipo + competência — por isso, ao confirmar, a UI
 * grava dataPagamento = data prevista e guarda a data real em campo extra).
 * Freelance pago também não entra.
 */

export type { AjustesTrabalho, EmpresaTrabalho, Freelance, PagamentoConfirmado, RegistroPonto, TipoDiaPonto }

/** Campos extras que a UI guarda junto da confirmação (o domínio ignora). */
export interface PagamentoConfirmadoUI extends PagamentoConfirmado {
  dataRecebimento?: string
  lancamentoId?: number
  contaId?: number
  /** Espelho do holerite linha a linha (só neste aparelho, como dataRecebimento). */
  espelho?: { rotulo: string; previsto: number; real: number; diferenca: number }[]
}

export interface PagamentoTrabalho extends PagamentoPrevisto {
  /** Identidade estável do pagamento: data|tipo|competência (a mesma chave do domínio). */
  chave: string
  rotulo: string
  confirmado: boolean
  valorReal?: number
  diferenca?: number
  confirmacao?: PagamentoConfirmadoUI
}

const ROTULOS: Record<PagamentoPrevisto['tipo'], string> = {
  adiantamento: 'Adiantamento',
  salario: 'Salário',
  excepcional: 'Primeiro pagamento',
}

export function chavePagamento(p: Pick<PagamentoPrevisto, 'data' | 'tipo' | 'competencia'>): string {
  return `${p.data}|${p.tipo}|${p.competencia}`
}

export function normalizarPagamento(
  pagamento: PagamentoPrevisto,
  confirmacoes: PagamentoConfirmado[],
): PagamentoTrabalho {
  const chave = chavePagamento(pagamento)
  const confirmacao = confirmacoes.find(
    (c) => c.dataPagamento === pagamento.data && c.tipo === pagamento.tipo && c.competencia === pagamento.competencia,
  ) as PagamentoConfirmadoUI | undefined
  return {
    ...pagamento,
    chave,
    rotulo: ROTULOS[pagamento.tipo] ?? pagamento.descricao,
    confirmado: Boolean(confirmacao),
    valorReal: confirmacao?.valorReal,
    diferenca: confirmacao ? confirmacao.valorReal - pagamento.valor : undefined,
    confirmacao,
  }
}

export function pagamentosDoMesNormalizados(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
  hoje: string,
  confirmacoes: PagamentoConfirmado[],
): PagamentoTrabalho[] {
  return pagamentosDoMes(ajustes, registros, competencia, hoje).map((p) =>
    normalizarPagamento(p, confirmacoes),
  )
}

export function diaCalculado(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  data: string,
): CalculoDia {
  return calcularDia(ajustes, registro, data, data === hojeISO() ? new Date() : undefined)
}

export function fechamentoDoMes(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  competencia: string,
): CalculoMes {
  return calcularMes(ajustes, registros, competencia)
}

export interface MetaMes {
  meta: number
  alcancado: number
  faltam: number
  horasExtrasNecessarias: number
  freelancesNecessarios: number
}

export function metaDoMesAtual(
  ajustes: AjustesTrabalho,
  registros: RegistroPonto[],
  freelances: Freelance[],
  competencia: string,
  hoje: string,
): MetaMes {
  return metaDoMes(ajustes, registros, freelances, competencia, hoje)
}

export { freelanceAReceber, freelanceLiquido }

/** Ajustes padrão prontos para gravar (linha única da tabela ajustesTrabalho). */
export function ajustesPadraoParaGravar(): AjustesTrabalho {
  return { ...AJUSTES_TRABALHO_PADRAO }
}

export interface ReceitasTrabalho {
  /** Receitas previstas virtuais (ids negativos) para somar aos lançamentos reais nos cálculos. */
  lancamentosVirtuais: Lancamento[]
  /** Já ganhou no mês: base proporcional até hoje + extras + DSR + freelance líquido recebido no mês. */
  ganhoMes: number
  proximoPagamento: PagamentoTrabalho | null
  pagamentos: PagamentoTrabalho[]
  ajustes: AjustesTrabalho | undefined
  /** Empresas cadastradas (atual + histórico) e a atual, se houver. */
  empresas: EmpresaTrabalho[]
  empresaAtual: EmpresaTrabalho | undefined
  registros: RegistroPonto[]
  freelances: Freelance[]
  confirmacoes: PagamentoConfirmado[]
  contaPadraoId: number | undefined
  carregando: boolean
}

const JANELA_VENCIDO_RECENTE_DIAS = 31

export function useReceitasTrabalho(): ReceitasTrabalho {
  const ajustesLista = useLiveQuery(() => db.ajustesTrabalho.toArray(), [])
  const registros = useLiveQuery(() => db.pontoRegistros.toArray(), [])
  const freelances = useLiveQuery(() => db.freelances.toArray(), [])
  const confirmacoes = useLiveQuery(() => db.pontoPagamentos.toArray(), [])
  const empresasLista = useLiveQuery(() => db.empresasTrabalho.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titulares = useLiveQuery(() => db.titulares.toArray(), [])

  return useMemo<ReceitasTrabalho>(() => {
    const hoje = hojeISO()
    const mes = chaveMes(hoje)
    const empresas = empresasLista ?? []
    const empresaAtual = empresaAtualDe(empresas)
    // Só a empresa atual alimenta receita prevista/ganho: os ajustes dela
    // vencem os globais (espelho) e o ponto de empresa antiga não entra.
    const ajustes = empresaAtual
      ? { ...empresaAtual.ajustes, id: ajustesLista?.[0]?.id }
      : ajustesLista?.[0]
    const regs = registros ?? []
    const regsAtual = registrosDaEmpresa(regs, empresaAtual?.id ?? 'todas', empresaAtual?.id)
    const confsAtual = registrosDaEmpresa(confirmacoes ?? [], empresaAtual?.id ?? 'todas', empresaAtual?.id)
    const frees = freelances ?? []
    const confs = confirmacoes ?? []

    // Conta principal (bancária, do titular principal, mais usada):
    // salário virtual não cai mais na Carteira de seed havendo Nubank.
    const contaPadrao = escolherContaPrincipal(contas ?? [], lancamentos ?? [], titularPrincipal(titulares ?? []))
    const categoriaSalario = (categorias ?? []).find(
      (c) => c.tipo === 'receita' && c.nome.trim().toLowerCase() === 'salário',
    )
    const categoriaFreelance = (categorias ?? []).find(
      (c) => c.tipo === 'receita' && c.nome.trim().toLowerCase().includes('freelance'),
    )

    const pagamentos = ajustes
      ? proximosPagamentos(ajustes, regsAtual, hoje, confsAtual, 3).map((p) => normalizarPagamento(p, confsAtual))
      : []
    const limiteVencido = adicionarDias(hoje, -JANELA_VENCIDO_RECENTE_DIAS)
    // Vencido e não confirmado: conta como entrando amanhã, senão o livre
    // por dia e o fôlego ignoram receita prevista com data passada.
    const dataVirtual = (data: string) => (data < hoje ? adicionarDias(hoje, 1) : data)

    let proximoIdVirtual = -1001
    const virtuais: Lancamento[] = []

    for (const pagamento of pagamentos) {
      if (pagamento.data < limiteVencido || pagamento.valor <= 0) continue
      virtuais.push({
        id: proximoIdVirtual--,
        data: dataVirtual(pagamento.data),
        descricao: `${pagamento.rotulo} (estimativa do ponto)`,
        valor: pagamento.valor,
        tipo: 'receita',
        categoriaId: categoriaSalario?.id,
        contaId: contaPadrao?.id ?? 0,
        status: 'previsto',
        observacao: [
          pagamento.data < hoje ? `Era para cair em ${pagamento.data} e ainda não foi confirmado.` : '',
          pagamento.detalhe.premissa,
          'Estimativa do controle de ponto — confirme em Meu trabalho quando cair.',
        ]
          .filter(Boolean)
          .join(' '),
      })
    }

    for (const freelance of frees) {
      if (freelance.pago) continue
      const aReceber = freelanceAReceber(freelance)
      if (aReceber <= 0 || freelance.data < limiteVencido) continue
      virtuais.push({
        id: proximoIdVirtual--,
        data: dataVirtual(freelance.data),
        descricao: `Freelance ${freelance.cliente || 'a receber'} (estimativa do ponto)`,
        valor: aReceber,
        tipo: 'receita',
        categoriaId: categoriaFreelance?.id ?? categoriaSalario?.id,
        contaId: contaPadrao?.id ?? 0,
        status: 'previsto',
        observacao:
          freelance.data < hoje
            ? 'Freelance vencido e ainda não pago — estimativa para amanhã. Marque como pago em Meu trabalho quando cair.'
            : 'Freelance a receber, do controle de ponto. Marque como pago em Meu trabalho quando cair.',
      })
    }

    const ganhoSalario = ajustes ? ganhoAcumuladoMes(ajustes, regsAtual, mes, hoje).total : 0
    const ganhoFreelance = frees
      .filter((f) => chaveMes(f.data) === mes && (f.pago || f.recebido > 0))
      .reduce((acc, f) => acc + freelanceLiquido(f), 0)

    return {
      lancamentosVirtuais: virtuais.sort((a, b) => a.data.localeCompare(b.data)),
      ganhoMes: ganhoSalario + ganhoFreelance,
      proximoPagamento: pagamentos.find((p) => p.data >= limiteVencido && p.valor > 0) ?? null,
      pagamentos,
      ajustes,
      empresas,
      empresaAtual,
      registros: regs,
      freelances: frees,
      confirmacoes: confs,
      contaPadraoId: contaPadrao?.id,
      carregando:
        ajustesLista === undefined || empresasLista === undefined || registros === undefined || freelances === undefined || confirmacoes === undefined,
    }
  }, [ajustesLista, empresasLista, registros, freelances, confirmacoes, contas, categorias, lancamentos, titulares])
}
