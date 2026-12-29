import { db, type CasalProsperarLocal, type PlanoDividasLocal, type PreferenciaUsuario, type ProgressoAcademiaLocal } from '../db/db'
import { CATEGORIAS_PADRAO, REGRAS_PADRAO } from '../db/seed'
import { CONFIGURACAO_IMPOSTOS_PADRAO } from '../domain/clt'
import { ESTADO_AVANCADO_PADRAO, type EstadoAvancado } from '../domain/avancadoEstado'
import { ESTADO_CASAL_PADRAO, type EstadoCasalProsperar } from '../domain/casalProsperarEstado'
import type { EstadoPlanoDividas } from '../domain/planejadorDividas'
import { PERFIL_PRESTADOR_PADRAO, type PerfilPrestador } from '../domain/prestadorServico'
import type {
  AjustesTrabalho,
  EmpresaTrabalho,
  Freelance,
  PagamentoConfirmado,
  RegistroPonto,
} from '../domain/ponto'
import type {
  AulaAcademia,
  Categoria,
  ConfiguracaoImpostos,
  ContaFinanceira,
  DiagnosticoFinanceiro,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
  RegraCategorizacao,
  SimulacaoFinanciamento,
  TitularCadastro,
} from '../domain/types'
import { demonstracaoAtiva, NOME_BANCO_DEMONSTRACAO } from './modo'

/**
 * Família fictícia completa da demonstração.
 *
 * Tudo é montado a partir da data de hoje: seis meses completos de
 * histórico, mês atual vivo, vencimentos próximos e recorrências
 * futuras. Os saldos desejados são o ponto de partida e o
 * `saldoInicial` de cada conta é ajustado depois de gerar os
 * lançamentos, para a conta aberta fechar exatamente no saldo
 * mostrado — sem saldo negativo artificial escondido.
 *
 * Nada aqui conhece a conta real: a gravação só acontece no banco
 * Dexie separado da demonstração e recusa rodar fora dele.
 */

export const VERSAO_SEED_DEMONSTRACAO = 2
export const TITULARES_DEMONSTRACAO = ['Marina', 'Rafael', 'Theo', 'Luna'] as const
export const PARTICIPANTES_ACERTO_DEMONSTRACAO = ['Marina', 'Rafael'] as const

export interface DadosDemonstracao {
  hoje: string
  contas: ContaFinanceira[]
  categorias: Categoria[]
  lancamentos: Lancamento[]
  metas: Meta[]
  itensPatrimoniais: ItemPatrimonial[]
  configuracoesImpostos: ConfiguracaoImpostos[]
  recorrentes: LancamentoRecorrente[]
  orcamentos: OrcamentoCategoria[]
  regrasCategorizacao: RegraCategorizacao[]
  titulares: TitularCadastro[]
  pontoRegistros: RegistroPonto[]
  freelances: Freelance[]
  ajustesTrabalho: AjustesTrabalho[]
  pontoPagamentos: PagamentoConfirmado[]
  empresasTrabalho: EmpresaTrabalho[]
  academiaProgresso: ProgressoAcademiaLocal[]
  cfoAulas: AulaAcademia[]
  cfoDiagnosticos: DiagnosticoFinanceiro[]
  cfoSimulacoes: SimulacaoFinanciamento[]
  preferenciasUsuario: PreferenciaUsuario[]
  planoDividas: PlanoDividasLocal[]
  casalProsperar: CasalProsperarLocal[]
  estadoAvancado: EstadoAvancado
  /** Preferências fictícias que vivem em localStorage (isoladas pelo snapshot). */
  extrasLocalStorage: Record<string, string>
}

const pad = (n: number) => String(n).padStart(2, '0')
const centavos = (valor: number) => Math.round(valor * 100) / 100

function isoLocal(data: Date): string {
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`
}

function somarDias(hoje: Date, dias: number): string {
  const data = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias)
  return isoLocal(data)
}

function dataMes(hoje: Date, deslocamentoMeses: number, dia: number): string {
  const primeiro = new Date(hoje.getFullYear(), hoje.getMonth() + deslocamentoMeses, 1)
  const ultimoDia = new Date(primeiro.getFullYear(), primeiro.getMonth() + 1, 0).getDate()
  return isoLocal(new Date(primeiro.getFullYear(), primeiro.getMonth(), Math.min(dia, ultimoDia)))
}

function competencia(hoje: Date, deslocamentoMeses: number): string {
  return dataMes(hoje, deslocamentoMeses, 1).slice(0, 7)
}

function variacao(base: number, semente: number, amplitude = 0.06): number {
  const onda = Math.sin(semente * 12.9898) * 43758.5453
  const fracao = onda - Math.floor(onda)
  return centavos(base * (1 + (fracao * 2 - 1) * amplitude))
}

const CONTA = {
  casa: 1,
  marina: 2,
  rafael: 3,
  cartao: 4,
  reserva: 5,
  viagem: 6,
  carro: 7,
  investimentos: 8,
  carteira: 9,
  theo: 10,
  luna: 11,
} as const

const CAT = {
  salario: 1,
  freelance: 2,
  rendimentos: 3,
  outrasReceitas: 4,
  moradia: 5,
  contas: 6,
  educacao: 7,
  saude: 8,
  assinaturas: 9,
  alimentacao: 10,
  transporte: 11,
  lazer: 12,
  vestuario: 13,
  outrasDespesas: 14,
  fatura: 15,
  emprestimos: 16,
  filhos: 17,
  pets: 18,
  manutencao: 19,
  impostos: 20,
} as const

const divisaoFilhos = [
  { titular: 'Marina', percentual: 55 },
  { titular: 'Rafael', percentual: 45 },
]

export function montarDadosDemonstracao(hoje = new Date()): DadosDemonstracao {
  const hojeStr = isoLocal(hoje)
  const agoraIso = new Date(
    hoje.getFullYear(),
    hoje.getMonth(),
    hoje.getDate(),
    9,
    0,
    0,
  ).toISOString()

  const categorias: Categoria[] = [
    ...CATEGORIAS_PADRAO.map((categoria, indice) => ({
      ...categoria,
      id: indice + 1,
      essencial: [CAT.moradia, CAT.contas, CAT.educacao, CAT.saude, CAT.alimentacao, CAT.transporte].includes(
        (indice + 1) as never,
      ),
    })),
    { id: CAT.filhos, nome: 'Filhos', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#0ea5e9', ordem: 25, essencial: true },
    { id: CAT.pets, nome: 'Pets', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#84cc16', ordem: 26 },
    { id: CAT.manutencao, nome: 'Manutenção da casa', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#a16207', ordem: 27 },
    { id: CAT.impostos, nome: 'Impostos e taxas', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#475569', ordem: 28 },
  ]

  const idCategoriaPorNome = new Map(categorias.map((c) => [c.nome, c.id!]))
  const regrasExtras: { palavraChave: string; categoriaId: number }[] = [
    { palavraChave: 'escola', categoriaId: CAT.educacao },
    { palavraChave: 'material escolar', categoriaId: CAT.filhos },
    { palavraChave: 'plano de saude', categoriaId: CAT.saude },
    { palavraChave: 'academia', categoriaId: CAT.saude },
    { palavraChave: 'pet shop', categoriaId: CAT.pets },
    { palavraChave: 'racao', categoriaId: CAT.pets },
    { palavraChave: 'aluguel', categoriaId: CAT.moradia },
    { palavraChave: 'condominio', categoriaId: CAT.moradia },
    { palavraChave: 'energia', categoriaId: CAT.contas },
    { palavraChave: 'internet', categoriaId: CAT.contas },
    { palavraChave: 'celular', categoriaId: CAT.contas },
    { palavraChave: 'financiamento', categoriaId: CAT.emprestimos },
    { palavraChave: 'emprestimo', categoriaId: CAT.emprestimos },
    { palavraChave: 'encanador', categoriaId: CAT.manutencao },
    { palavraChave: 'manutencao', categoriaId: CAT.manutencao },
    { palavraChave: 'ipva', categoriaId: CAT.impostos },
    { palavraChave: 'iptu', categoriaId: CAT.impostos },
    { palavraChave: 'salario', categoriaId: CAT.salario },
    { palavraChave: 'freelance', categoriaId: CAT.freelance },
    { palavraChave: 'servico', categoriaId: CAT.freelance },
    { palavraChave: 'feira', categoriaId: CAT.alimentacao },
    { palavraChave: 'lanche', categoriaId: CAT.lazer },
    { palavraChave: 'cinema', categoriaId: CAT.lazer },
    { palavraChave: 'passeio', categoriaId: CAT.lazer },
    { palavraChave: 'livro', categoriaId: CAT.filhos },
    { palavraChave: 'brinquedo', categoriaId: CAT.filhos },
    { palavraChave: 'esporte', categoriaId: CAT.filhos },
    { palavraChave: 'danca', categoriaId: CAT.filhos },
    { palavraChave: 'presente', categoriaId: CAT.outrasDespesas },
    { palavraChave: 'seguro', categoriaId: CAT.transporte },
    { palavraChave: 'assinatura', categoriaId: CAT.assinaturas },
    { palavraChave: 'agua', categoriaId: CAT.contas },
    { palavraChave: 'luz', categoriaId: CAT.contas },
    { palavraChave: 'telefone', categoriaId: CAT.contas },
    { palavraChave: 'revisao do carro', categoriaId: CAT.transporte },
    { palavraChave: 'taxa', categoriaId: CAT.impostos },
  ]
  const regrasCategorizacao: RegraCategorizacao[] = [
    ...REGRAS_PADRAO.map((regra, indice) => ({
      id: indice + 1,
      palavraChave: regra.palavraChave,
      categoriaId: idCategoriaPorNome.get(regra.categoriaNome)!,
      ativa: true,
    })),
    ...regrasExtras.map((regra, indice) => ({
      id: REGRAS_PADRAO.length + indice + 1,
      ...regra,
      ativa: true,
    })),
  ]

  const saldosDesejados = new Map<number, number>([
    [CONTA.casa, 1800],
    [CONTA.marina, 950],
    [CONTA.rafael, 1100],
    [CONTA.cartao, -1320],
    [CONTA.reserva, 3600],
    [CONTA.viagem, 1300],
    [CONTA.carro, 1800],
    [CONTA.investimentos, 3600],
    [CONTA.carteira, 130],
    [CONTA.theo, 260],
    [CONTA.luna, 210],
  ])

  const contas: ContaFinanceira[] = [
    { id: CONTA.casa, nome: 'Conta da casa', tipo: 'corrente', saldoInicial: 0, cor: '#7c3aed' },
    { id: CONTA.marina, nome: 'Conta da Marina', tipo: 'corrente', saldoInicial: 0, cor: '#ec4899', titular: 'Marina' },
    { id: CONTA.rafael, nome: 'Conta do Rafael', tipo: 'corrente', saldoInicial: 0, cor: '#0ea5e9', titular: 'Rafael' },
    {
      id: CONTA.cartao,
      nome: 'Cartão da família',
      tipo: 'cartao',
      saldoInicial: 0,
      cor: '#f97316',
      diaFechamentoFatura: 25,
      diaVencimentoFatura: 5,
    },
    { id: CONTA.reserva, nome: 'Reserva de emergência', tipo: 'poupanca', saldoInicial: 0, cor: '#84cc16' },
    { id: CONTA.viagem, nome: 'Viagem em família', tipo: 'poupanca', saldoInicial: 0, cor: '#06b6d4' },
    { id: CONTA.carro, nome: 'Entrada do carro', tipo: 'poupanca', saldoInicial: 0, cor: '#f59e0b' },
    {
      id: CONTA.investimentos,
      nome: 'Investimentos da família',
      tipo: 'investimento',
      saldoInicial: 0,
      cor: '#2563eb',
      classificacaoPatrimonial: 'nao_circulante',
    },
    { id: CONTA.carteira, nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#16a34a' },
    { id: CONTA.theo, nome: 'Cofrinho do Theo', tipo: 'poupanca', saldoInicial: 0, cor: '#38bdf8', titular: 'Theo' },
    { id: CONTA.luna, nome: 'Cofrinho da Luna', tipo: 'poupanca', saldoInicial: 0, cor: '#f472b6', titular: 'Luna' },
  ]

  const recorrentes: LancamentoRecorrente[] = [
    { id: 1, descricao: 'Aluguel', valor: 1750, tipo: 'despesa', categoriaId: CAT.moradia, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 10, dataInicio: dataMes(hoje, -12, 10), ativo: true },
    { id: 2, descricao: 'Condomínio', valor: 320, tipo: 'despesa', categoriaId: CAT.moradia, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 12, dataInicio: dataMes(hoje, -12, 12), ativo: true },
    { id: 3, descricao: 'Energia elétrica', valor: 238, tipo: 'despesa', categoriaId: CAT.contas, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 15, dataInicio: dataMes(hoje, -12, 15), ativo: true },
    { id: 4, descricao: 'Água', valor: 118, tipo: 'despesa', categoriaId: CAT.contas, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 18, dataInicio: dataMes(hoje, -12, 18), ativo: true },
    { id: 5, descricao: 'Internet da casa', valor: 119, tipo: 'despesa', categoriaId: CAT.contas, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 20, dataInicio: dataMes(hoje, -12, 20), ativo: true },
    { id: 6, descricao: 'Celulares Marina e Rafael', valor: 159, tipo: 'despesa', categoriaId: CAT.contas, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 22, dataInicio: dataMes(hoje, -12, 22), ativo: true },
    { id: 7, descricao: 'Escola do Theo e da Luna', valor: 1050, tipo: 'despesa', categoriaId: CAT.educacao, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 8, dataInicio: dataMes(hoje, -12, 8), ativo: true },
    { id: 8, descricao: 'Plano de saúde da família', valor: 560, tipo: 'despesa', categoriaId: CAT.saude, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 16, dataInicio: dataMes(hoje, -12, 16), ativo: true },
    { id: 9, descricao: 'Assinaturas da casa', valor: 74, tipo: 'despesa', categoriaId: CAT.assinaturas, contaId: CONTA.cartao, titular: 'Casal', diaDoMes: 14, dataInicio: dataMes(hoje, -12, 14), ativo: true },
    { id: 10, descricao: 'Seguro do carro', valor: 178, tipo: 'despesa', categoriaId: CAT.transporte, contaId: CONTA.rafael, titular: 'Rafael', diaDoMes: 24, dataInicio: dataMes(hoje, -12, 24), ativo: true },
    { id: 11, descricao: 'Financiamento do carro', valor: 720, tipo: 'despesa', categoriaId: CAT.emprestimos, contaId: CONTA.rafael, titular: 'Rafael', diaDoMes: 17, dataInicio: dataMes(hoje, -18, 17), ativo: true },
    { id: 12, descricao: 'Empréstimo pessoal', valor: 320, tipo: 'despesa', categoriaId: CAT.emprestimos, contaId: CONTA.marina, titular: 'Marina', diaDoMes: 21, dataInicio: dataMes(hoje, -10, 21), ativo: true },
    { id: 13, descricao: 'Academia Marina e Rafael', valor: 150, tipo: 'despesa', categoriaId: CAT.saude, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 6, dataInicio: dataMes(hoje, -12, 6), ativo: true },
    { id: 14, descricao: 'Plano pet', valor: 95, tipo: 'despesa', categoriaId: CAT.pets, contaId: CONTA.casa, titular: 'Casal', diaDoMes: 26, dataInicio: dataMes(hoje, -12, 26), ativo: true },
    { id: 15, descricao: 'Salário Rafael', valor: 4550, tipo: 'receita', categoriaId: CAT.salario, contaId: CONTA.rafael, titular: 'Rafael', diaDoMes: 7, dataInicio: dataMes(hoje, -12, 7), ativo: true },
    { id: 16, descricao: 'Geladeira nova', valor: 189, tipo: 'despesa', categoriaId: CAT.manutencao, contaId: CONTA.cartao, titular: 'Casal', diaDoMes: 14, dataInicio: dataMes(hoje, -5, 14), totalParcelas: 10, ativo: true },
    { id: 17, descricao: 'Notebook de trabalho', valor: 249, tipo: 'despesa', categoriaId: CAT.outrasDespesas, contaId: CONTA.cartao, titular: 'Marina', diaDoMes: 19, dataInicio: dataMes(hoje, -7, 19), totalParcelas: 12, ativo: true },
    { id: 18, descricao: 'Viagem de fim de semana', valor: 320, tipo: 'despesa', categoriaId: CAT.lazer, contaId: CONTA.cartao, titular: 'Casal', diaDoMes: 27, dataInicio: dataMes(hoje, -2, 27), totalParcelas: 6, ativo: true },
  ]

  const lancamentos: Lancamento[] = []
  const adicionar = (lancamento: Omit<Lancamento, 'id'>) => {
    lancamentos.push({ ...lancamento, valor: centavos(lancamento.valor) })
  }

  // Recorrências: passado realizado, futuro previsto, sempre com a
  // data exata que o gerador espera (nada duplica ao abrir o app).
  for (const recorrente of recorrentes) {
    const inicio = new Date(`${recorrente.dataInicio}T12:00:00`)
    const primeiroMes = (inicio.getFullYear() - hoje.getFullYear()) * 12 + inicio.getMonth() - hoje.getMonth()
    for (let deslocamento = Math.max(primeiroMes, -6); deslocamento <= 2; deslocamento++) {
      const parcela = deslocamento - primeiroMes + 1
      if (recorrente.totalParcelas && parcela > recorrente.totalParcelas) continue
      const data = dataMes(hoje, deslocamento, recorrente.diaDoMes)
      adicionar({
        data,
        descricao:
          recorrente.totalParcelas && parcela
            ? `${recorrente.descricao} (${parcela}/${recorrente.totalParcelas})`
            : recorrente.descricao,
        valor: recorrente.valor,
        tipo: recorrente.tipo,
        categoriaId: recorrente.categoriaId,
        contaId: recorrente.contaId,
        status: data <= hojeStr ? 'realizado' : 'previsto',
        titular: recorrente.titular,
        recorrenteId: recorrente.id,
        numeroParcela: recorrente.totalParcelas ? parcela : undefined,
        tags: recorrente.id === 7 ? ['theo', 'luna'] : undefined,
        divisaoPersonalizada: recorrente.id === 7 ? divisaoFilhos : undefined,
      })
    }
  }

  const freelances: Freelance[] = []
  let proximoFreelanceId = 1
  const clientesServico = [
    'Padaria Horizonte (demonstração)',
    'Clínica Vitta (demonstração)',
    'Loja Prisma (demonstração)',
    'Escritório Lume (demonstração)',
  ]

  for (let deslocamento = -6; deslocamento <= 0; deslocamento++) {
    const semente = deslocamento + 20
    const statusMes = (data: string): Lancamento['status'] => (data <= hojeStr ? 'realizado' : 'previsto')

    const salarioMarinaData = dataMes(hoje, deslocamento, 5)
    if (salarioMarinaData <= hojeStr) {
      adicionar({
        data: salarioMarinaData,
        descricao: 'Salário Marina',
        valor: variacao(5450, semente, 0.015),
        tipo: 'receita',
        categoriaId: CAT.salario,
        contaId: CONTA.marina,
        status: 'realizado',
        titular: 'Marina',
      })
    }

    const servicoData = dataMes(hoje, deslocamento, deslocamento % 2 === 0 ? 12 : 18)
    const servicoValor = variacao(680, semente + 3, 0.22)
    if (servicoData <= hojeStr) {
      const cliente = clientesServico[Math.abs(deslocamento) % clientesServico.length]
      freelances.push({
        id: proximoFreelanceId++,
        data: servicoData,
        cliente,
        descricao: 'Organização de planilhas e relatórios (demonstração)',
        horas: 4,
        valor: servicoValor,
        recebido: servicoValor,
        transporte: 24,
        alimentacao: 0,
        pago: true,
      })
      adicionar({
        data: servicoData,
        descricao: `Serviço recebido — ${cliente}`,
        valor: servicoValor,
        tipo: 'receita',
        categoriaId: CAT.freelance,
        contaId: CONTA.marina,
        status: 'realizado',
        titular: 'Marina',
        tags: ['servico', 'demonstracao'],
      })
    }

    const rendimentosData = dataMes(hoje, deslocamento, 28)
    adicionar({
      data: rendimentosData,
      descricao: 'Rendimentos dos investimentos',
      valor: variacao(64, semente + 5, 0.18),
      tipo: 'receita',
      categoriaId: CAT.rendimentos,
      contaId: CONTA.investimentos,
      status: statusMes(rendimentosData),
      titular: 'Casal',
    })

    if (deslocamento === -4 || deslocamento === -1) {
      adicionar({
        data: dataMes(hoje, deslocamento, 23),
        descricao: 'Reembolso do plano de saúde',
        valor: 180,
        tipo: 'receita',
        categoriaId: CAT.outrasReceitas,
        contaId: CONTA.marina,
        status: 'realizado',
        titular: 'Marina',
      })
    }

    // Transferências que organizam a casa sem virar receita/despesa nova.
    const transferencias: {
      dia: number
      descricao: string
      valor: number
      origem: number
      destino: number
      titular: string
      tags?: string[]
    }[] = [
      { dia: 6, descricao: 'Marina colocou na conta da casa', valor: 2600, origem: CONTA.marina, destino: CONTA.casa, titular: 'Marina' },
      { dia: 8, descricao: 'Rafael colocou na conta da casa', valor: 2100, origem: CONTA.rafael, destino: CONTA.casa, titular: 'Rafael' },
      { dia: 9, descricao: 'Aporte na reserva de emergência', valor: 400, origem: CONTA.casa, destino: CONTA.reserva, titular: 'Casal', tags: ['meta', 'reserva'] },
      { dia: 9, descricao: 'Aporte na viagem em família', valor: 200, origem: CONTA.casa, destino: CONTA.viagem, titular: 'Casal', tags: ['meta', 'viagem'] },
      { dia: 9, descricao: 'Aporte na entrada do carro', valor: 250, origem: CONTA.casa, destino: CONTA.carro, titular: 'Casal', tags: ['meta', 'carro'] },
      { dia: 11, descricao: 'Aporte Marina nos investimentos', valor: 180, origem: CONTA.marina, destino: CONTA.investimentos, titular: 'Marina', tags: ['investimento'] },
      { dia: 11, descricao: 'Aporte Rafael nos investimentos', valor: 120, origem: CONTA.rafael, destino: CONTA.investimentos, titular: 'Rafael', tags: ['investimento'] },
      { dia: 13, descricao: 'Pix de acerto Rafael para Marina', valor: 220, origem: CONTA.rafael, destino: CONTA.marina, titular: 'Rafael', tags: ['acerto-entre-pessoas', 'pessoa:marina'] },
      { dia: 5, descricao: 'Pagamento da fatura do cartão', valor: variacao(1240, semente + 7, 0.08), origem: CONTA.casa, destino: CONTA.cartao, titular: 'Casal', tags: ['fatura'] },
    ]
    for (const transferencia of transferencias) {
      const data = dataMes(hoje, deslocamento, transferencia.dia)
      if (data > hojeStr) continue
      adicionar({
        data,
        descricao: transferencia.descricao,
        valor: transferencia.valor,
        tipo: 'transferencia',
        contaId: transferencia.origem,
        contaDestinoId: transferencia.destino,
        status: 'realizado',
        titular: transferencia.titular,
        tags: transferencia.tags,
      })
    }

    const variaveis: {
      dia: number
      descricao: string
      valor: number
      categoriaId: number
      contaId: number
      titular: string
      tags?: string[]
      divisaoPersonalizada?: typeof divisaoFilhos
      meses?: number[]
    }[] = [
      { dia: 3, descricao: 'Mercado grande do mês', valor: 620, categoriaId: CAT.alimentacao, contaId: CONTA.casa, titular: 'Casal', tags: ['mercado'] },
      { dia: 17, descricao: 'Mercado de reposição', valor: 430, categoriaId: CAT.alimentacao, contaId: CONTA.cartao, titular: 'Casal', tags: ['mercado'] },
      { dia: 11, descricao: 'Feira da semana', valor: 145, categoriaId: CAT.alimentacao, contaId: CONTA.marina, titular: 'Marina', tags: ['feira'] },
      { dia: 9, descricao: 'Padaria', valor: 68, categoriaId: CAT.alimentacao, contaId: CONTA.rafael, titular: 'Rafael' },
      { dia: 23, descricao: 'Padaria e café', valor: 54, categoriaId: CAT.alimentacao, contaId: CONTA.marina, titular: 'Marina' },
      { dia: 19, descricao: 'Restaurante em família', valor: 210, categoriaId: CAT.alimentacao, contaId: CONTA.cartao, titular: 'Casal' },
      { dia: 26, descricao: 'Lanche em família', valor: 132, categoriaId: CAT.lazer, contaId: CONTA.rafael, titular: 'Rafael' },
      { dia: 7, descricao: 'Combustível', valor: 260, categoriaId: CAT.transporte, contaId: CONTA.rafael, titular: 'Rafael', tags: ['carro'] },
      { dia: 21, descricao: 'Combustível', valor: 230, categoriaId: CAT.transporte, contaId: CONTA.rafael, titular: 'Rafael', tags: ['carro'] },
      { dia: 14, descricao: 'Transporte por aplicativo', valor: 64, categoriaId: CAT.transporte, contaId: CONTA.marina, titular: 'Marina' },
      { dia: 28, descricao: 'Transporte por aplicativo', valor: 58, categoriaId: CAT.transporte, contaId: CONTA.rafael, titular: 'Rafael' },
      { dia: 15, descricao: 'Farmácia da família', valor: 138, categoriaId: CAT.saude, contaId: CONTA.marina, titular: 'Marina' },
      { dia: 24, descricao: 'Roupa da Marina', valor: 180, categoriaId: CAT.vestuario, contaId: CONTA.cartao, titular: 'Marina' },
      { dia: 25, descricao: 'Roupa do Rafael', valor: 150, categoriaId: CAT.vestuario, contaId: CONTA.rafael, titular: 'Rafael' },
      { dia: 20, descricao: 'Cinema em família', valor: 96, categoriaId: CAT.lazer, contaId: CONTA.cartao, titular: 'Casal' },
      { dia: 27, descricao: 'Passeio com Theo e Luna', valor: 160, categoriaId: CAT.lazer, contaId: CONTA.casa, titular: 'Casal', tags: ['theo', 'luna'], divisaoPersonalizada: divisaoFilhos },
      { dia: 12, descricao: 'Material do Theo', valor: 145, categoriaId: CAT.filhos, contaId: CONTA.casa, titular: 'Theo', tags: ['theo'], divisaoPersonalizada: divisaoFilhos },
      { dia: 22, descricao: 'Livros da Luna', valor: 95, categoriaId: CAT.filhos, contaId: CONTA.marina, titular: 'Luna', tags: ['luna'], divisaoPersonalizada: divisaoFilhos },
      { dia: 16, descricao: 'Esporte do Theo', valor: 120, categoriaId: CAT.filhos, contaId: CONTA.rafael, titular: 'Theo', tags: ['theo'], divisaoPersonalizada: divisaoFilhos },
      { dia: 18, descricao: 'Dança da Luna', valor: 110, categoriaId: CAT.filhos, contaId: CONTA.marina, titular: 'Luna', tags: ['luna'], divisaoPersonalizada: divisaoFilhos },
      { dia: 13, descricao: 'Ração e pet shop', valor: 165, categoriaId: CAT.pets, contaId: CONTA.casa, titular: 'Casal', tags: ['pet'] },
      { dia: 27, descricao: 'Banho do pet', valor: 85, categoriaId: CAT.pets, contaId: CONTA.marina, titular: 'Marina', tags: ['pet'] },
      { dia: 24, descricao: 'Manutenção da casa', valor: 180, categoriaId: CAT.manutencao, contaId: CONTA.casa, titular: 'Casal', meses: [-5, -2, 0] },
      { dia: 21, descricao: 'Presente de aniversário', valor: 120, categoriaId: CAT.outrasDespesas, contaId: CONTA.marina, titular: 'Marina', meses: [-6, -3, -1] },
      { dia: 15, descricao: 'IPVA parcelado', valor: 420, categoriaId: CAT.impostos, contaId: CONTA.rafael, titular: 'Rafael', meses: [-4] },
      { dia: 15, descricao: 'Taxas municipais', valor: 180, categoriaId: CAT.impostos, contaId: CONTA.casa, titular: 'Casal', meses: [-1] },
      { dia: 29, descricao: 'Pequenos gastos da casa', valor: 75, categoriaId: CAT.outrasDespesas, contaId: CONTA.carteira, titular: 'Casal' },
    ]

    variaveis.forEach((item, indice) => {
      if (item.meses && !item.meses.includes(deslocamento)) return
      const data = dataMes(hoje, deslocamento, item.dia)
      adicionar({
        data,
        descricao: item.descricao,
        valor: variacao(item.valor, semente * 31 + indice, 0.07),
        tipo: 'despesa',
        categoriaId: item.categoriaId,
        contaId: item.contaId,
        status: statusMes(data),
        titular: item.titular,
        tags: item.tags,
        divisaoPersonalizada: item.divisaoPersonalizada,
      })
    })
  }

  // Hoje não nasce vazio, em qualquer dia do mês.
  const servicoHojeId = proximoFreelanceId++
  freelances.push({
    id: servicoHojeId,
    data: hojeStr,
    cliente: 'Loja Prisma (demonstração)',
    descricao: 'Relatório rápido de vendas (demonstração)',
    horas: 2,
    valor: 280,
    recebido: 280,
    transporte: 18,
    alimentacao: 0,
    pago: true,
  })
  adicionar({
    data: hojeStr,
    descricao: 'Serviço recebido — Loja Prisma (demonstração)',
    valor: 280,
    tipo: 'receita',
    categoriaId: CAT.freelance,
    contaId: CONTA.marina,
    status: 'realizado',
    titular: 'Marina',
    tags: ['servico', 'demonstracao'],
  })
  adicionar({
    data: hojeStr,
    descricao: 'Mercado de hoje',
    valor: 86,
    tipo: 'despesa',
    categoriaId: CAT.alimentacao,
    contaId: CONTA.casa,
    status: 'realizado',
    titular: 'Casal',
    tags: ['mercado'],
  })
  adicionar({
    data: hojeStr,
    descricao: 'Farmácia da Luna',
    valor: 42,
    tipo: 'despesa',
    categoriaId: CAT.saude,
    contaId: CONTA.marina,
    status: 'realizado',
    titular: 'Luna',
    tags: ['luna'],
    divisaoPersonalizada: divisaoFilhos,
  })

  // Empréstimo familiar fictício: entrou, parte voltou, parte ainda deve.
  adicionar({
    data: dataMes(hoje, -3, 14),
    descricao: 'Transferência recebida|Mãe da Marina',
    valor: 900,
    tipo: 'receita',
    categoriaId: CAT.outrasReceitas,
    contaId: CONTA.casa,
    status: 'realizado',
    titular: 'Casal',
    tags: ['emprestimo-familiar', 'pessoa:mae-da-marina'],
    observacao: 'Empréstimo familiar fictício da demonstração.',
  })
  for (const deslocamento of [-2, -1]) {
    adicionar({
      data: dataMes(hoje, deslocamento, 14),
      descricao: 'Transferência enviada pelo Pix|Mãe da Marina',
      valor: 250,
      tipo: 'despesa',
      categoriaId: CAT.outrasDespesas,
      contaId: CONTA.casa,
      status: 'realizado',
      titular: 'Casal',
      tags: ['devolucao-emprestimo', 'pessoa:mae-da-marina'],
      observacao: 'Devolução fictícia da demonstração.',
    })
  }
  for (const dias of [12, 42]) {
    adicionar({
      data: somarDias(hoje, dias),
      descricao: 'Devolução para a mãe da Marina',
      valor: 200,
      tipo: 'despesa',
      categoriaId: CAT.outrasDespesas,
      contaId: CONTA.casa,
      status: 'previsto',
      titular: 'Casal',
      tags: ['devolucao-emprestimo', 'pessoa:mae-da-marina'],
      observacao: 'Devolução fictícia da demonstração.',
    })
  }

  // Uma vencida pequena e explicável + próximos vencimentos não recorrentes.
  adicionar({
    data: somarDias(hoje, -3),
    descricao: 'Taxa de coleta',
    valor: 86,
    tipo: 'despesa',
    categoriaId: CAT.impostos,
    contaId: CONTA.casa,
    status: 'previsto',
    titular: 'Casal',
    observacao: 'Conta fictícia vencida para mostrar o alerta.',
  })
  const futuros: Omit<Lancamento, 'id'>[] = [
    { data: somarDias(hoje, 4), descricao: 'Revisão do carro', valor: 480, tipo: 'despesa', categoriaId: CAT.transporte, contaId: CONTA.rafael, status: 'previsto', titular: 'Rafael', tags: ['carro'] },
    { data: somarDias(hoje, 9), descricao: 'Aniversário da Luna', valor: 260, tipo: 'despesa', categoriaId: CAT.filhos, contaId: CONTA.casa, status: 'previsto', titular: 'Luna', tags: ['luna'], divisaoPersonalizada: divisaoFilhos },
    { data: somarDias(hoje, 13), descricao: 'Imposto e taxa do mês', valor: 310, tipo: 'despesa', categoriaId: CAT.impostos, contaId: CONTA.casa, status: 'previsto', titular: 'Casal' },
    { data: somarDias(hoje, 18), descricao: 'Reembolso de saúde previsto', valor: 240, tipo: 'receita', categoriaId: CAT.outrasReceitas, contaId: CONTA.marina, status: 'previsto', titular: 'Marina' },
    { data: somarDias(hoje, 24), descricao: 'Material escolar do próximo ciclo', valor: 380, tipo: 'despesa', categoriaId: CAT.filhos, contaId: CONTA.casa, status: 'previsto', titular: 'Casal', tags: ['theo', 'luna'], divisaoPersonalizada: divisaoFilhos },
  ]
  futuros.forEach(adicionar)

  const servicoFuturo1 = proximoFreelanceId++
  const servicoFuturo2 = proximoFreelanceId++
  freelances.push(
    {
      id: servicoFuturo1,
      data: somarDias(hoje, 6),
      cliente: 'Clínica Vitta (demonstração)',
      descricao: 'Fechamento mensal de planilhas (demonstração)',
      horas: 5,
      valor: 650,
      recebido: 0,
      transporte: 24,
      alimentacao: 0,
      pago: false,
    },
    {
      id: servicoFuturo2,
      data: somarDias(hoje, 16),
      cliente: 'Escritório Lume (demonstração)',
      descricao: 'Relatório de custos (demonstração)',
      horas: 4,
      valor: 480,
      recebido: 0,
      transporte: 20,
      alimentacao: 0,
      pago: false,
    },
  )


  // Frente 1.4.0 na demonstração: assinatura esquecida (tag do carro
  // antigo), duplicidade parecida, trial que virou cobrança, conta
  // esperada que ainda não chegou e Pix entre contas próprias para parear.
  for (let deslocamento = -5; deslocamento <= 0; deslocamento++) {
    const data = dataMes(hoje, deslocamento, 11)
    if (data <= hojeStr) {
      adicionar({ data, descricao: 'Tag de pedágio do carro antigo', valor: 34.9, tipo: 'despesa', categoriaId: CAT.transporte, contaId: CONTA.cartao, status: 'realizado', titular: 'Rafael', tags: ['demonstracao'] })
      adicionar({ data: dataMes(hoje, deslocamento, 13), descricao: 'Streaming de filmes', valor: deslocamento === 0 ? 44.9 : 39.9, tipo: 'despesa', categoriaId: CAT.assinaturas, contaId: CONTA.cartao, status: dataMes(hoje, deslocamento, 13) <= hojeStr ? 'realizado' : 'previsto', titular: 'Casal', tags: ['demonstracao'] })
    }
  }
  for (let deslocamento = -3; deslocamento <= 0; deslocamento++) {
    const data = dataMes(hoje, deslocamento, 16)
    if (data <= hojeStr) {
      adicionar({ data, descricao: 'Aplicativo de música', valor: 21.9, tipo: 'despesa', categoriaId: CAT.assinaturas, contaId: CONTA.cartao, status: 'realizado', titular: 'Marina', tags: ['demonstracao'] })
      adicionar({ data, descricao: 'App de música premium', valor: 21.9, tipo: 'despesa', categoriaId: CAT.assinaturas, contaId: CONTA.marina, status: 'realizado', titular: 'Marina', tags: ['demonstracao'] })
    }
  }
  // Conta de água do mês corrente some de propósito quando o dia já passou:
  // vira "ainda não chegou" nas contas esperadas. O previsto futuro fica.
  for (let i = lancamentos.length - 1; i >= 0; i--) {
    const l = lancamentos[i]
    if (l.recorrenteId === 4 && l.data.startsWith(hojeStr.slice(0, 7)) && l.data <= hojeStr) lancamentos.splice(i, 1)
  }
  // Pix entre contas próprias (sai da Marina, entra na casa) sem parear.
  adicionar({ data: somarDias(hoje, -2), descricao: 'Pix enviado Marina', valor: 500, tipo: 'despesa', categoriaId: CAT.outrasDespesas, contaId: CONTA.marina, status: 'realizado', titular: 'Marina', tags: ['demonstracao'] })
  adicionar({ data: somarDias(hoje, -2), descricao: 'Pix recebido Marina', valor: 500, tipo: 'receita', categoriaId: CAT.outrasReceitas, contaId: CONTA.casa, status: 'realizado', titular: 'Casal', tags: ['demonstracao'] })

  lancamentos.sort((a, b) => a.data.localeCompare(b.data) || a.descricao.localeCompare(b.descricao))
  lancamentos.forEach((lancamento, indice) => {
    lancamento.id = indice + 1
  })

  // Fecha cada saldo exatamente no valor desejado.
  for (const conta of contas) {
    let movimento = 0
    for (const lancamento of lancamentos) {
      if (lancamento.status !== 'realizado') continue
      if (lancamento.tipo === 'transferencia') {
        if (lancamento.contaId === conta.id) movimento -= lancamento.valor
        if (lancamento.contaDestinoId === conta.id) movimento += lancamento.valor
      } else if (lancamento.contaId === conta.id) {
        movimento += lancamento.tipo === 'receita' ? lancamento.valor : -lancamento.valor
      }
    }
    conta.saldoInicial = centavos((saldosDesejados.get(conta.id!) ?? 0) - movimento)
  }

  const metas: Meta[] = [
    { id: 1, nome: 'Reserva de emergência', contaId: CONTA.reserva, valorAlvo: 24000, dataAlvo: dataMes(hoje, 18, 1), cor: '#84cc16', tipo: 'reserva_emergencia', prioridade: 1 },
    { id: 2, nome: 'Viagem em família', contaId: CONTA.viagem, valorAlvo: 7500, dataAlvo: dataMes(hoje, 10, 15), cor: '#06b6d4', tipo: 'objetivo', prioridade: 2 },
    { id: 3, nome: 'Entrada do carro', contaId: CONTA.carro, valorAlvo: 15000, dataAlvo: dataMes(hoje, 24, 1), cor: '#f59e0b', tipo: 'objetivo', prioridade: 3 },
  ]

  const itensPatrimoniais: ItemPatrimonial[] = [
    { id: 1, nome: 'Carro da família', tipo: 'ativo', categoria: 'veiculo', classificacao: 'nao_circulante', valor: 54000, observacao: 'Valor fictício da demonstração.' },
    { id: 2, nome: 'Equipamentos de trabalho', tipo: 'ativo', categoria: 'outro', classificacao: 'nao_circulante', valor: 6500, observacao: 'Notebook e equipamentos fictícios.' },
    { id: 3, nome: 'Financiamento do carro', tipo: 'passivo', categoria: 'financiamento', classificacao: 'nao_circulante', valor: 26500, valorOriginal: 42000, taxaJurosMensal: 1.49, observacao: 'Saldo fictício; parcela recorrente de R$ 720.' },
    { id: 4, nome: 'Empréstimo pessoal', tipo: 'passivo', categoria: 'emprestimo', classificacao: 'circulante', valor: 3800, valorOriginal: 6000, taxaJurosMensal: 2.2, observacao: 'Saldo fictício; parcela recorrente de R$ 320.' },
  ]

  const orcamentos: OrcamentoCategoria[] = [
    [CAT.moradia, 2250],
    [CAT.contas, 850],
    [CAT.educacao, 1150],
    [CAT.saude, 850],
    [CAT.assinaturas, 90],
    [CAT.alimentacao, 1750],
    [CAT.transporte, 1150],
    [CAT.lazer, 950],
    [CAT.vestuario, 420],
    [CAT.outrasDespesas, 400],
    [CAT.emprestimos, 1100],
    [CAT.filhos, 650],
    [CAT.pets, 380],
    [CAT.manutencao, 420],
    [CAT.impostos, 450],
  ].map(([categoriaId, valorLimite], indice) => ({ id: indice + 1, categoriaId, valorLimite }))

  const diaUtilAtras = (inicio: number, fim: number) => {
    for (let dias = inicio; dias <= fim; dias++) {
      const data = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias)
      if (data.getDay() !== 0 && data.getDay() !== 6) return isoLocal(data)
    }
    return somarDias(hoje, -inicio)
  }
  const dataFolga = diaUtilAtras(10, 14)
  const dataAtestado = diaUtilAtras(17, 21)

  const ajustesAtual: Omit<AjustesTrabalho, 'id'> = {
    salarioBase: 6400,
    dataInicio: dataMes(hoje, -26, 3),
    divisor: 220,
    horaEntrada: '08:30',
    horaSaida: '17:30',
    almocoMin: 60,
    extraDiaUtilPct: 50,
    extraFimSemanaPct: 100,
    diaAdiantamento: 20,
    pctAdiantamento: 40,
    diaSalario: 5,
    corteAdiantamento: 15,
    corteSalario: 25,
    vtPct: 0,
    dependentesIrrf: 2,
    feriados: [],
    folgas: [dataFolga],
    primeiroPagamentoExcepcional: null,
    metaMes: 6500,
  }
  const ajustesAnterior: Omit<AjustesTrabalho, 'id'> = {
    ...ajustesAtual,
    salarioBase: 4200,
    dataInicio: dataMes(hoje, -60, 3),
    horaEntrada: '08:00',
    horaSaida: '17:00',
    diaAdiantamento: 15,
    diaSalario: 30,
    dependentesIrrf: 0,
    folgas: [],
    metaMes: 4500,
  }

  const pontoRegistros: RegistroPonto[] = []
  let pontoId = 1
  for (let diasAtras = 35; diasAtras >= 0; diasAtras--) {
    const data = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - diasAtras)
    const diaSemana = data.getDay()
    if (diaSemana === 0 || diaSemana === 6) continue
    const dataStr = isoLocal(data)
    if (dataStr === dataFolga) {
      pontoRegistros.push({ id: pontoId++, empresaId: 1, data: dataStr, tipo: 'folga', observacao: 'Folga fictícia da demonstração.' })
      continue
    }
    if (dataStr === dataAtestado) {
      pontoRegistros.push({ id: pontoId++, empresaId: 1, data: dataStr, tipo: 'atestado', observacao: 'Atestado fictício da demonstração.' })
      continue
    }
    const extra = diasAtras % 9 === 0 || diasAtras % 13 === 0
    pontoRegistros.push({
      id: pontoId++,
      empresaId: 1,
      data: dataStr,
      tipo: 'trabalho',
      entrada: diasAtras % 5 === 0 ? '08:24' : '08:30',
      saidaAlmoco: '12:30',
      voltaAlmoco: '13:30',
      saida: diasAtras === 0 ? undefined : extra ? '18:20' : '17:30',
      observacao: extra ? 'Hora extra fictícia para mostrar o cálculo.' : undefined,
    })
  }

  const pontoPagamentos: PagamentoConfirmado[] = []
  let pagamentoId = 1
  for (const deslocamento of [-3, -2, -1]) {
    pontoPagamentos.push(
      {
        id: pagamentoId++,
        empresaId: 1,
        dataPagamento: dataMes(hoje, deslocamento, 20),
        competencia: competencia(hoje, deslocamento),
        tipo: 'adiantamento',
        valorPrevisto: 2176,
        valorReal: 2176,
        dataRecebimento: dataMes(hoje, deslocamento, 20),
      },
      {
        id: pagamentoId++,
        empresaId: 1,
        dataPagamento: dataMes(hoje, deslocamento + 1, 5),
        competencia: competencia(hoje, deslocamento),
        tipo: 'salario',
        valorPrevisto: 3274,
        valorReal: 3298,
        dataRecebimento: dataMes(hoje, deslocamento + 1, 5),
      },
    )
  }

  if (hoje.getDate() >= 20) {
    pontoPagamentos.push({
      id: pagamentoId++,
      empresaId: 1,
      dataPagamento: dataMes(hoje, 0, 20),
      competencia: competencia(hoje, 0),
      tipo: 'adiantamento',
      valorPrevisto: 2176,
      valorReal: 2176,
      dataRecebimento: dataMes(hoje, 0, 20),
    })
  }

  const academiaProgresso: ProgressoAcademiaLocal[] = [
    ...['casa-comecar', 'casa-folego', 'casa-livre-por-dia', 'casa-orcamento', 'casa-reserva', 'casa-casal-divisao'].map(
      (aulaSlug, indice) => ({
        id: indice + 1,
        modo: 'casa' as const,
        aulaSlug,
        status: indice % 3 === 0 ? ('missao-concluida' as const) : ('concluida' as const),
        xp: 50,
        quizPontos: 4,
        missaoStatus: 'feita',
        membroNome: indice % 2 === 0 ? 'Marina' : 'Rafael',
        concluidaEm: `${somarDias(hoje, -30 + indice * 4)}T19:00:00.000Z`,
        atualizadoEm: agoraIso,
      }),
    ),
    ...[
      'zero-entra-sai-sobra',
      'zero-fluxo-de-caixa',
      'zero-fixo-variavel',
      'zero-teto-por-categoria',
      'zero-cartao-fechamento-vencimento',
      'casal-rateio-proporcional',
    ].map((aulaSlug, indice) => ({
      id: indice + 7,
      modo: 'zero' as const,
      aulaSlug,
      status: 'concluida' as const,
      xp: 40,
      quizPontos: 5,
      missaoStatus: null,
      membroNome: indice % 2 === 0 ? 'Rafael' : 'Marina',
      concluidaEm: `${somarDias(hoje, -24 + indice * 3)}T20:00:00.000Z`,
      atualizadoEm: agoraIso,
    })),
  ]

  const estadoAvancado: EstadoAvancado = {
    ...structuredClone(ESTADO_AVANCADO_PADRAO),
    investimentos: [
      {
        id: 'demo-manual-tesouro',
        nome: 'Tesouro Selic (demonstração)',
        tipo: 'tesouro',
        instituicao: 'Banco Exemplo (demonstração)',
        valorAplicado: 820,
        valorAtual: 900,
        objetivo: 'Reserva',
        vencimento: dataMes(hoje, 24, 1),
        dataAplicacao: dataMes(hoje, -8, 10),
      },
      {
        id: 'demo-manual-previdencia',
        nome: 'Previdência da família (demonstração)',
        tipo: 'previdencia',
        instituicao: 'Previdência Exemplo (demonstração)',
        valorAplicado: 540,
        valorAtual: 600,
        objetivo: 'Aposentadoria',
        vencimento: '',
        dataAplicacao: dataMes(hoje, -12, 10),
      },
    ],
    investimentosBanco: {
      objetivos: {
        'demo-fundo-reserva': 'Reserva',
        'demo-cdb-viagem': 'Viagem',
      },
      paresDistintos: [],
    },
    aposentadoria: {
      ...ESTADO_AVANCADO_PADRAO.aposentadoria,
      idadeAtual: 34,
      idadeAlvo: 62,
      anosRenda: 25,
      rendaDesejadaMensal: 7000,
      salarioContribuicaoMensal: 6400,
      anosContribuicao: 12,
      patrimonioAtual: 9400,
      aporteAtualMensal: 600,
      retornoRealAnualPct: 4,
      rendaBrutaTributavelAnual: 76800,
      aportePrevidenciaAnual: 6000,
      declaracaoCompleta: true,
      aliquotaMarginalPct: 27.5,
      anosAportePrevidencia: 28,
      aliquotaResgatePct: 10,
    },
    irpf: {
      ...structuredClone(ESTADO_AVANCADO_PADRAO.irpf),
      rendaTributavelAnual: 120000,
      inssAnual: 9000,
      dependentes: 2,
      saudeAnual: 6720,
      educacaoAnual: 12600,
      pgblAnual: 6000,
      outrasDeducoes: 1200,
      irRetidoFonteAnual: 6500,
      carneLeao: {
        receitaMensalFreelance: 700,
        despesasLivroCaixaMensal: 80,
        inssMensal: 120,
        dependentes: 2,
      },
    },
    protecao: {
      seguros: [
        { id: 'demo-seguro-marina', tipo: 'vida', seguradora: 'Seguradora Exemplo (demonstração)', pessoa: 'Marina', capital: 300000, premioMensal: 86, beneficiario: 'Rafael', vencimento: dataMes(hoje, 10, 1) },
        { id: 'demo-seguro-rafael', tipo: 'vida', seguradora: 'Seguradora Exemplo (demonstração)', pessoa: 'Rafael', capital: 250000, premioMensal: 72, beneficiario: 'Marina', vencimento: dataMes(hoje, 10, 1) },
        { id: 'demo-seguro-auto', tipo: 'auto', seguradora: 'Seguradora Exemplo (demonstração)', pessoa: 'Família', capital: 54000, premioMensal: 178, beneficiario: 'Marina e Rafael', vencimento: dataMes(hoje, 8, 24) },
        { id: 'demo-seguro-casa', tipo: 'residencial', seguradora: 'Seguradora Exemplo (demonstração)', pessoa: 'Família', capital: 120000, premioMensal: 38, beneficiario: 'Marina e Rafael', vencimento: dataMes(hoje, 11, 1) },
      ],
      bens: [
        { id: 'demo-bem-carro', nome: 'Carro da família', tipo: 'Veículo', valor: 54000, ondeEsta: 'Garagem (demonstração)', beneficiario: 'Marina e Rafael' },
        { id: 'demo-bem-equipamentos', nome: 'Equipamentos de trabalho', tipo: 'Equipamentos', valor: 6500, ondeEsta: 'Escritório em casa (demonstração)', beneficiario: 'Marina' },
      ],
      documentos: [
        { id: 'demo-doc-seguros', nome: 'Apólices e documentos da família', ondeEsta: 'Pasta fictícia da demonstração', quemSabe: 'Marina e Rafael' },
        { id: 'demo-doc-escola', nome: 'Documentos da escola das crianças', ondeEsta: 'Pasta fictícia da demonstração', quemSabe: 'Marina' },
      ],
      necessidadeMensalFamilia: 8500,
      rendaQuemFicaMensal: 4550,
      anosDependencia: 12,
      dividasAQuitar: 31950,
      custosFinais: 15000,
      recursosDisponiveis: 3600,
    },
    cenarios: {
      emprego: { salarioAtual: 6400, beneficiosAtual: 600, salarioNovo: 7200, beneficiosNovo: 450, custoExtraMensal: 250, custoUnicoTroca: 800, mesesSemRenda: 1, mesesAvaliacao: 24 },
      imovel: { valorImovel: 520000, entrada: 104000, taxaFinanciamentoAnualPct: 10.5, anosFinanciamento: 30, aluguelMensal: 1750, reajusteAluguelAnualPct: 5, valorizacaoImovelAnualPct: 4, custosCompraPct: 5, retornoInvestimentoAnualPct: 9 },
      filho: { custoUnico: 12000, custoMensal: 1400, anosCusto: 18, quedaRendaMensal: 1800, mesesQuedaRenda: 6, beneficioMensal: 600, reservaAtual: 3600 },
      empresa: { investimentoInicial: 25000, receitaMensalEsperada: 9000, custosMensais: 4200, rendaAtualASubstituir: 5450, mesesParaEmplacar: 8, reservaAtual: 3600 },
    },
    envelopes: [
      { id: 'demo-envelope-alimentacao', nome: 'Alimentação', limiteMensal: 1650, categoriaId: CAT.alimentacao },
      { id: 'demo-envelope-lazer', nome: 'Lazer', limiteMensal: 650, categoriaId: CAT.lazer },
      { id: 'demo-envelope-filhos', nome: 'Filhos', limiteMensal: 650, categoriaId: CAT.filhos },
    ],
    alertas: { sensibilidadePct: 25, minimoReais: 120, mesesBase: 3 },
    atualizadoEm: agoraIso,
  }

  const estadoCasal: EstadoCasalProsperar = {
    ...structuredClone(ESTADO_CASAL_PADRAO),
    constituicoes: [
      {
        versao: 1,
        criadaEm: somarDias(hoje, -75),
        arranjo: 'hibrido',
        criterioRateio: 'proporcional',
        dinheiroLivreCadaUm: 350,
        limiarDuasChaves: 600,
        despesasComuns: 'moradia, contas, alimentação, filhos, metas e dívidas da casa',
        revisaoEmEvento: 'troca de emprego, filho, doença, herança ou imóvel',
        aceites: ['Marina', 'Rafael'],
      },
    ],
    dinheiroLivreMes: competencia(hoje, 0),
    dinheiroLivreUsado: { Marina: 180, Rafael: 140 },
    dinheiroLivreAcumulado: { Marina: 420, Rafael: 390 },
    mapa: [
      { id: 'demo-mapa-casa', pessoa: 'Marina e Rafael', tipo: 'conta', descricao: 'Conta da casa e cartão da família', instituicao: 'Banco Exemplo (demonstração)', visibilidade: 'detalhe', beneficiario: 'Família', ondeEsta: 'Aplicativo (demonstração)' },
      { id: 'demo-mapa-reserva', pessoa: 'Marina e Rafael', tipo: 'investimento', descricao: 'Reserva, viagem, carro e investimentos', instituicao: 'Banco Exemplo (demonstração)', visibilidade: 'total', beneficiario: 'Família', ondeEsta: 'Aplicativo (demonstração)' },
      { id: 'demo-mapa-divida', pessoa: 'Marina e Rafael', tipo: 'divida', descricao: 'Financiamento do carro e empréstimo pessoal', instituicao: 'Banco Exemplo (demonstração)', visibilidade: 'total', ondeEsta: 'Planejador de dívidas (demonstração)' },
      { id: 'demo-mapa-seguro', pessoa: 'Marina', tipo: 'seguro', descricao: 'Seguro de vida', instituicao: 'Seguradora Exemplo (demonstração)', visibilidade: 'total', beneficiario: 'Rafael', ondeEsta: 'Pasta fictícia da demonstração' },
      { id: 'demo-mapa-doc', pessoa: 'Rafael', tipo: 'documento', descricao: 'Documentos importantes da família', instituicao: 'Casa', visibilidade: 'total', beneficiario: 'Marina', ondeEsta: 'Pasta fictícia da demonstração' },
    ],
    compras: [
      {
        id: 'demo-compra-sofa',
        descricao: 'Sofá novo para a sala',
        valor: 2400,
        custoMensalExtra: 0,
        pedidaPor: 'Marina',
        pedidaEm: somarDias(hoje, -4),
        esperaAte: somarDias(hoje, 3),
        aprovacoes: ['Marina'],
        status: 'aguardando',
      },
    ],
    reunioes: [
      {
        id: 'demo-reuniao-1',
        data: somarDias(hoje, -38),
        apresentou: 'Marina',
        decisoes: ['Manter rateio proporcional 55/45', 'Aportar na reserva antes da viagem'],
        tarefas: [{ texto: 'Conferir fatura e parceladas', dono: 'Rafael', prazo: somarDias(hoje, -31), feita: true }],
      },
      {
        id: 'demo-reuniao-2',
        data: somarDias(hoje, -10),
        apresentou: 'Rafael',
        decisoes: ['Revisar orçamento de alimentação', 'Manter dinheiro livre igual'],
        tarefas: [{ texto: 'Separar documentos dos seguros', dono: 'Marina', prazo: somarDias(hoje, 5), feita: false }],
      },
    ],
    retornoSeguroLiquidoAnualPct: 10.5,
    margemDividaPct: 2.5,
    mesesReservaAlvo: 3,
    reservaAtual: 3600,
    matchEmpregadorMensal: 150,
    protecao: { gastoReporMensal: 8500, anos: 12, custosPontuais: 15000, segurosExistentes: 550000 },
    aposentadoria: {
      rendaDesejadaMensal: 7000,
      inssEstimadoA: 3200,
      inssEstimadoB: 2800,
      patrimonioAtual: 9400,
      anosAteAposentar: 28,
      retornoRealAnualPct: 4,
      anosRenda: 25,
      rendaBrutaTributavelA: 76800,
      rendaBrutaTributavelB: 54600,
      aliquotaMarginalPct: 27.5,
      declaracaoCompletaA: true,
      declaracaoCompletaB: false,
    },
    eventoVida: { quedaRendaMensal: 1800, meses: 6, custoUnico: 12000, custoRecorrenteMensal: 600, beneficiosMensais: 600 },
    preCompromisso: { pctFuturo: 50, ultimoAumento: 400 },
    cuidado: { pessoa: 'Marina', rendaPerdidaMensal: 1200, meses: 6, pctCompensacao: 30 },
    revisaoFeita: { beneficiarios: somarDias(hoje, -20), seguros: somarDias(hoje, -20) },
    atualizadoEm: agoraIso,
  }

  const planoDividas: EstadoPlanoDividas = {
    dividasManuais: [
      {
        id: 'demo-crediario',
        nome: 'Crediário da loja (demonstração)',
        saldoDevedor: 750,
        taxaJurosMensal: 2.9,
        parcelaMensal: 150,
        vencimento: somarDias(hoje, 8),
        valorOriginal: 1200,
      },
    ],
    reservaMensal: 300,
    estrategia: 'avalanche',
    aporteExtraMensal: 250,
    aporteUnico: 0,
    aporteUnicoMes: 1,
    excluidas: [],
    taxasOverride: { 'conta-4': 0 },
    essenciaisDispensadas: [],
    pagamentos: [
      { chave: 'manual-demo-crediario', mes: competencia(hoje, -1), valor: 150, data: dataMes(hoje, -1, 12) },
    ],
    atualizadoEm: agoraIso,
  }

  const perfilPrestador: PerfilPrestador = {
    ...PERFIL_PRESTADOR_PADRAO,
    metaMes: 900,
    regime: 'mei',
    modo: 'cpf',
    diasTrabalhaveisMes: 20,
    ocupacaoPct: 60,
    horasPorServico: 3,
    deslocamentoMinPadrao: 30,
    materialMedio: 20,
    transporteMedio: 25,
    margemPct: 25,
    reservaMensal: 200,
  }

  const extrasLocalStorage: Record<string, string> = {
    'financas-familia:limites-cartao': JSON.stringify({ [CONTA.cartao]: 8000 }),
    'financas-familia:avancado:v1': JSON.stringify(estadoAvancado),
    'financas-familiares:prestador-perfil': JSON.stringify(perfilPrestador),
    'financas-familiares:prestador-extras': JSON.stringify({
      [servicoHojeId]: { material: 10, deslocamentoMin: 30 },
      [servicoFuturo1]: { material: 20, deslocamentoMin: 40 },
      [servicoFuturo2]: { material: 15, deslocamentoMin: 30 },
    }),
    'financas-familiares:prestador-ativo': '1',
    'financas-familia:academia-diagnostico-v1': JSON.stringify({
      nota: 68,
      faixa: 'Organizando a casa',
      motivos: ['Reserva em construção', 'Orçamento acompanhado', 'Dívidas com plano'],
      proximoPasso: 'Manter o aporte da reserva e revisar o cartão.',
      criadoEm: `${somarDias(hoje, -30)}T19:00:00.000Z`,
    }),
    'financas-familia:avisos-mostrados': JSON.stringify({ demonstracao: hojeStr }),
  }

  return {
    hoje: hojeStr,
    contas,
    categorias,
    lancamentos,
    metas,
    itensPatrimoniais,
    configuracoesImpostos: [{ ...structuredClone(CONFIGURACAO_IMPOSTOS_PADRAO), id: 1 }],
    recorrentes,
    orcamentos,
    regrasCategorizacao,
    titulares: [
      { id: 1, nome: 'Marina', principal: true },
      { id: 2, nome: 'Rafael' },
      { id: 3, nome: 'Theo' },
      { id: 4, nome: 'Luna' },
    ],
    pontoRegistros,
    freelances,
    ajustesTrabalho: [{ ...ajustesAtual, id: 1 }],
    pontoPagamentos,
    empresasTrabalho: [
      {
        id: 1,
        nome: 'Horizonte Serviços (demonstração)',
        cargo: 'Coordenadora administrativa',
        inicio: dataMes(hoje, -26, 3),
        atual: true,
        ajustes: ajustesAtual,
      },
      {
        id: 2,
        nome: 'Arquivo Vivo (demonstração)',
        cargo: 'Assistente administrativa',
        inicio: dataMes(hoje, -60, 3),
        fim: dataMes(hoje, -27, 28),
        atual: false,
        ajustes: ajustesAnterior,
      },
    ],
    academiaProgresso,
    cfoAulas: [
      { id: 1, slug: 'reserva-de-emergencia', concluidaEm: `${somarDias(hoje, -45)}T19:00:00.000Z`, pontosXp: 50 },
      { id: 2, slug: 'orcamento-por-categoria', concluidaEm: `${somarDias(hoje, -38)}T19:00:00.000Z`, pontosXp: 50 },
      { id: 3, slug: 'patrimonio-liquido', concluidaEm: `${somarDias(hoje, -31)}T19:00:00.000Z`, pontosXp: 50 },
    ],
    cfoDiagnosticos: [-2, -1, 0].map((deslocamento, indice) => ({
      id: indice + 1,
      mes: competencia(hoje, deslocamento),
      nivel: 2 as const,
      taxaPoupancaMensal: 0.12 + indice * 0.02,
      indiceEndividamento: 0.34 - indice * 0.03,
      diasCoberturaReserva: 18 + indice * 7,
      alertas: indice === 2 ? ['Reserva ainda abaixo de três meses'] : ['Orçamento em acompanhamento'],
      criadoEm: `${dataMes(hoje, deslocamento, 20)}T19:00:00.000Z`,
    })),
    cfoSimulacoes: [
      {
        id: 1,
        nome: 'Trocar a geladeira à vista ou parcelada (demonstração)',
        criadoEm: `${somarDias(hoje, -20)}T19:00:00.000Z`,
        valorBem: 1890,
        entrada: 0,
        parcelas: 10,
        taxaJurosMensal: 0,
        taxaRentabilidadeMensal: 0.8,
        totalAVista: 1790,
        totalParcelado: 1890,
        saldoFinalSeInvestisseDiferenca: 1855,
      },
    ],
    preferenciasUsuario: [
      {
        id: 1,
        chave: 'apresentacao',
        valor: {
          versao: 2,
          situacao: 'vista',
          telaAtual: 8,
          vistaEm: agoraIso,
          passos: {
            titular: 'feito',
            familia: 'feito',
            dados: 'feito',
            avisos: 'feito',
            'conta-pagar': 'feito',
            meta: 'feito',
            tour: 'feito',
            dividas: 'feito',
            'casal-prosperar': 'feito',
            academia: 'feito',
            'meus-dados': 'feito',
          },
          checklistDispensado: true,
          perfil: 'familia',
          tour: { situacao: 'feito', passoAtual: 0 },
          ajudasDispensadas: [],
        },
      },
      {
        id: 2,
        chave: 'casal-familia',
        valor: {
          modoGestao: 'hibrido',
          percentuaisDivisao: { Marina: 55, Rafael: 45, Theo: 0, Luna: 0 },
        },
      },
      {
        id: 3,
        chave: 'seguranca',
        valor: {
          dispensadas: {},
          ultimaDispensaEm: hojeStr,
          emailMensal: false,
          checklistManual: { 'senha-unica': true, 'celular-bloqueado': true },
        },
      },
      {
        id: 4,
        chave: 'demonstracao',
        valor: { versao: VERSAO_SEED_DEMONSTRACAO, criadaEm: agoraIso, familia: 'Marina, Rafael, Theo e Luna' },
      },
      {
        // Serasa/Registrato fictícios da demonstração (banco isolado):
        // score com histórico e uma dívida de exemplo, sem documento.
        id: 5,
        chave: 'credito-oficial-v1',
        valor: {
          versao: 1,
          retratos: [
            {
              id: 'demo-serasa-anterior',
              fonte: 'serasa',
              titular: 'Marina',
              visibilidade: 'privado',
              dataReferencia: dataMes(hoje, -1, 15),
              importadoEm: agoraIso,
              metodo: 'manual',
              score: { valor: 618, data: dataMes(hoje, -1, 15) },
              itens: [
                {
                  id: 'demo-item-loja',
                  credor: 'Loja Exemplo (demonstração)',
                  valor: 349.9,
                  vencimento: dataMes(hoje, -2, 10),
                  situacao: 'negativada',
                },
              ],
            },
            {
              id: 'demo-serasa-atual',
              fonte: 'serasa',
              titular: 'Marina',
              visibilidade: 'privado',
              dataReferencia: hojeStr,
              importadoEm: agoraIso,
              metodo: 'manual',
              score: { valor: 642, data: hojeStr },
              itens: [
                {
                  id: 'demo-item-loja-atual',
                  credor: 'Loja Exemplo (demonstração)',
                  valor: 349.9,
                  vencimento: dataMes(hoje, -2, 10),
                  situacao: 'negativada',
                },
              ],
            },
            {
              id: 'demo-registrato',
              fonte: 'registrato',
              titular: 'Marina',
              visibilidade: 'privado',
              dataReferencia: hojeStr,
              importadoEm: agoraIso,
              metodo: 'manual',
              itens: [],
              resumo: { totalDividas: 349.9, vencidas: 349.9, limiteCredito: 5000 },
            },
          ],
        },
      },
      {
        // Fechamento PJ/MEI fictício da demonstração.
        id: 6,
        chave: 'pj-mei-manual-v1',
        valor: {
          versao: 1,
          perfil: {
            nomeEmpresa: 'Empresa da Marina (demonstração)',
            regime: 'mei',
            atividade: 'Serviços (demonstração)',
            dasMensalPadrao: 80,
            diaVencimentoDas: 20,
            limiteAnualInformado: 0,
            proLaborePadrao: 0,
          },
          meses: [
            {
              competencia: competencia(hoje, 0),
              linhas: [
                {
                  id: 'demo-pj-receita',
                  tipo: 'receita',
                  descricao: 'Serviços já registrados no app (demonstração)',
                  valor: 1800,
                  jaContadaNaCasa: true,
                },
                {
                  id: 'demo-pj-custo',
                  tipo: 'custo',
                  descricao: 'Material (demonstração)',
                  valor: 300,
                  jaContadaNaCasa: false,
                },
                {
                  id: 'demo-pj-das',
                  tipo: 'das',
                  descricao: 'DAS do mês (demonstração)',
                  valor: 80,
                  jaContadaNaCasa: false,
                },
                {
                  id: 'demo-pj-retirada',
                  tipo: 'prolabore',
                  descricao: 'Retirada (demonstração)',
                  valor: 1200,
                  jaContadaNaCasa: false,
                },
              ],
            },
          ],
        },
      },
    ],
    planoDividas: [{ id: 1, dados: planoDividas }],
    casalProsperar: [{ id: 1, dados: estadoCasal }],
    estadoAvancado,
    extrasLocalStorage,
  }
}

export function contagensDemonstracao(dados: DadosDemonstracao) {
  return {
    contas: dados.contas.length,
    categorias: dados.categorias.length,
    regras: dados.regrasCategorizacao.length,
    titulares: dados.titulares.length,
    lancamentos: dados.lancamentos.length,
    realizados: dados.lancamentos.filter((l) => l.status === 'realizado').length,
    previstos: dados.lancamentos.filter((l) => l.status === 'previsto').length,
    recorrentes: dados.recorrentes.length,
    orcamentos: dados.orcamentos.length,
    metas: dados.metas.length,
    itensPatrimoniais: dados.itensPatrimoniais.length,
    pontoRegistros: dados.pontoRegistros.length,
    freelances: dados.freelances.length,
    academiaProgresso: dados.academiaProgresso.length,
  }
}

function exigirBancoDemonstracao() {
  if (!demonstracaoAtiva() || db.name !== NOME_BANCO_DEMONSTRACAO) {
    throw new Error('A demonstração só pode gravar no banco separado da família fictícia.')
  }
}

/**
 * Grava a família fictícia somente no Dexie da demonstração.
 * A auditoria fica fora da transação de propósito, como na restauração
 * de backup: semear não deve gerar centenas de registros de "criar".
 */
export async function gravarDadosDemonstracao(dados = montarDadosDemonstracao()): Promise<void> {
  exigirBancoDemonstracao()
  const tabelas = [
    db.contas,
    db.categorias,
    db.lancamentos,
    db.metas,
    db.itensPatrimoniais,
    db.configuracoesImpostos,
    db.recorrentes,
    db.orcamentos,
    db.regrasCategorizacao,
    db.anexos,
    db.cotacoes,
    db.cfoDiagnosticos,
    db.cfoAulas,
    db.cfoSimulacoes,
    db.consultorTenants,
    db.consultorMetas,
    db.consultorConfig,
    db.pontoRegistros,
    db.freelances,
    db.ajustesTrabalho,
    db.pontoPagamentos,
    db.academiaProgresso,
    db.titulares,
    db.empresasTrabalho,
    db.preferenciasUsuario,
    db.planoDividas,
    db.casalProsperar,
    db.syncOutbox,
    db.cacheNuvem,
  ]
  await db.transaction('rw', tabelas, async () => {
    await Promise.all(tabelas.map((tabela) => tabela.clear()))
    await db.contas.bulkPut(dados.contas)
    await db.categorias.bulkPut(dados.categorias)
    await db.lancamentos.bulkPut(dados.lancamentos)
    await db.metas.bulkPut(dados.metas)
    await db.itensPatrimoniais.bulkPut(dados.itensPatrimoniais)
    await db.configuracoesImpostos.bulkPut(dados.configuracoesImpostos)
    await db.recorrentes.bulkPut(dados.recorrentes)
    await db.orcamentos.bulkPut(dados.orcamentos)
    await db.regrasCategorizacao.bulkPut(dados.regrasCategorizacao)
    await db.cfoDiagnosticos.bulkPut(dados.cfoDiagnosticos)
    await db.cfoAulas.bulkPut(dados.cfoAulas)
    await db.cfoSimulacoes.bulkPut(dados.cfoSimulacoes)
    await db.pontoRegistros.bulkPut(dados.pontoRegistros)
    await db.freelances.bulkPut(dados.freelances)
    await db.ajustesTrabalho.bulkPut(dados.ajustesTrabalho)
    await db.pontoPagamentos.bulkPut(dados.pontoPagamentos)
    await db.academiaProgresso.bulkPut(dados.academiaProgresso)
    await db.titulares.bulkPut(dados.titulares)
    await db.empresasTrabalho.bulkPut(dados.empresasTrabalho)
    await db.preferenciasUsuario.bulkPut(dados.preferenciasUsuario)
    await db.planoDividas.bulkPut(dados.planoDividas)
    await db.casalProsperar.bulkPut(dados.casalProsperar)
  })
}

/** Primeira entrada (ou banco antigo/parcial): semeia uma vez e preserva edições depois. */
export async function garantirDemonstracao(): Promise<void> {
  exigirBancoDemonstracao()
  const marcador = await db.preferenciasUsuario.where('chave').equals('demonstracao').first()
  const versao = Number((marcador?.valor as { versao?: unknown } | undefined)?.versao ?? 0)
  const temFamilia = (await db.titulares.where('nome').equals('Marina').count()) > 0
  if (versao === VERSAO_SEED_DEMONSTRACAO && temFamilia) return
  await gravarDadosDemonstracao()
}

/** Recomeça só a família fictícia; nunca toca no banco real. */
export async function restaurarDemonstracao(): Promise<DadosDemonstracao> {
  const dados = montarDadosDemonstracao()
  await gravarDadosDemonstracao(dados)
  return dados
}
