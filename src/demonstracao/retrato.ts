import type { BancoAmpliado, EstadoBancoConectado } from '../cloud/bancoConectado'

/**
 * Retrato fictício das telas que, na conta real, dependem da nuvem.
 *
 * Nada aqui é credencial, item de banco, código de convite ou sessão:
 * são apenas os dados de exibição da família Marina/Rafael/Theo/Luna,
 * sempre rotulados como demonstração. Nenhum botão deste retrato pode
 * disparar rede, sincronização, Pluggy, Serasa, backup ou IA.
 */

export const RETRATO_DEMONSTRACAO = {
  familia: {
    nome: 'Família da Marina e do Rafael (demonstração)',
    membros: [
      { nome: 'Marina', papel: 'Dona do espaço', acesso: 'Pode ver e lançar', login: 'Fictício' },
      { nome: 'Rafael', papel: 'Família', acesso: 'Pode lançar', login: 'Fictício' },
      { nome: 'Theo', papel: 'Filho', acesso: 'Titular dos gastos', login: 'Sem login' },
      { nome: 'Luna', papel: 'Filha', acesso: 'Titular dos gastos', login: 'Sem login' },
    ],
  },
  banco: {
    nome: 'Banco Exemplo (demonstração)',
    estado: 'Somente leitura fictícia',
    ultimaAtualizacao: 'Hoje, na demonstração',
    contas: [
      { nome: 'Conta da casa', saldo: 1800 },
      { nome: 'Conta da Marina', saldo: 950 },
      { nome: 'Conta do Rafael', saldo: 1100 },
    ],
    cartao: {
      nome: 'Cartão da família',
      limite: 8000,
      faturaAtual: 1320,
      fechamentoDia: 25,
      vencimentoDia: 5,
    },
    emprestimos: [
      { nome: 'Financiamento do carro (demonstração)', saldo: 26500, parcela: 720 },
      { nome: 'Empréstimo pessoal (demonstração)', saldo: 3800, parcela: 320 },
    ],
  },
  investimentosBanco: [
    {
      id: 'demo-fundo-reserva',
      nome: 'Fundo de reserva (demonstração)',
      tipo: 'fundo',
      instituicao: 'Banco Exemplo (demonstração)',
      valor: 1200,
      objetivo: 'Reserva',
    },
    {
      id: 'demo-cdb-viagem',
      nome: 'CDB da viagem (demonstração)',
      tipo: 'cdb',
      instituicao: 'Banco Exemplo (demonstração)',
      valor: 900,
      objetivo: 'Viagem',
    },
  ],
  movimentosInvestimentos: [
    { descricao: 'Aporte no fundo de reserva (demonstração)', valor: 180 },
    { descricao: 'Aporte no CDB da viagem (demonstração)', valor: 120 },
    { descricao: 'Rendimentos do mês (demonstração)', valor: 64 },
  ],
  consultor: {
    nome: 'Helena Prado (demonstração)',
    papel: 'Planejadora financeira fictícia',
    plano: 'Plano da família fictícia: reserva, dívidas e viagem',
    proximaReuniao: 'Reunião fictícia marcada para a próxima semana',
  },
  backup: {
    ultimaCopia: 'Cópia fictícia de hoje',
    retencao: 'Na conta real, a retenção é explicada antes de ativar.',
  },
  ia: {
    estado: 'Nenhuma IA conectada na demonstração',
    detalhe: 'Nenhuma chave foi gerada e nenhum dado fictício saiu do aparelho.',
  },
} as const

export const TOTAL_INVESTIMENTOS_BANCO_DEMO = RETRATO_DEMONSTRACAO.investimentosBanco.reduce(
  (soma, posicao) => soma + posicao.valor,
  0,
)


function dataComDia(hoje: Date, dia: number, mesesAdiante = 0): string {
  const data = new Date(hoje.getFullYear(), hoje.getMonth() + mesesAdiante, dia)
  return data.toISOString().slice(0, 10)
}

function proximoDia(hoje: Date, dia: number): string {
  return hoje.getDate() <= dia ? dataComDia(hoje, dia) : dataComDia(hoje, dia, 1)
}

/** Estado fictício no mesmo formato da leitura do banco, sem conexão real. */
export function estadoBancoDemonstracao(hoje = new Date()): EstadoBancoConectado {
  const agora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 9, 0, 0).toISOString()
  return {
    conexoes: [
      {
        id: 'demo-conexao-banco-exemplo',
        userId: 'demonstracao',
        instituicao: RETRATO_DEMONSTRACAO.banco.nome,
        titular: 'Marina',
        status: 'conectado',
        ultimaSincronizacao: agora,
        ultimoErro: null,
        ehMinha: true,
        consentimentoStatus: 'fictício',
        consentimentoExpiraEm: dataComDia(hoje, 1, 11),
      },
    ],
    contas: [
      { id: 'demo-conta-casa', conexaoId: 'demo-conexao-banco-exemplo', nome: 'Conta da casa', tipoPluggy: 'CHECKING_ACCOUNT', numeroMascarado: '•••• demo', saldo: 1800, moeda: 'BRL', contaLocalId: 1, ehMinha: true },
      { id: 'demo-conta-marina', conexaoId: 'demo-conexao-banco-exemplo', nome: 'Conta da Marina', tipoPluggy: 'CHECKING_ACCOUNT', numeroMascarado: '•••• demo', saldo: 950, moeda: 'BRL', contaLocalId: 2, ehMinha: true },
      { id: 'demo-conta-rafael', conexaoId: 'demo-conexao-banco-exemplo', nome: 'Conta do Rafael', tipoPluggy: 'CHECKING_ACCOUNT', numeroMascarado: '•••• demo', saldo: 1100, moeda: 'BRL', contaLocalId: 3, ehMinha: false },
      {
        id: 'demo-cartao-familia',
        conexaoId: 'demo-conexao-banco-exemplo',
        nome: 'Cartão da família',
        tipoPluggy: 'CREDIT_CARD',
        numeroMascarado: '•••• demo',
        saldo: -1320,
        moeda: 'BRL',
        contaLocalId: 4,
        ehMinha: true,
        limiteCredito: 8000,
        limiteDisponivel: 6680,
        pagamentoMinimo: 198,
        fechamentoEm: proximoDia(hoje, 25),
        vencimentoEm: proximoDia(hoje, 5),
      },
    ],
    ultimaSincronizacao: {
      origem: 'manual',
      status: 'sucesso',
      novas: 0,
      conciliadas: 0,
      erro: null,
      iniciadaEm: agora,
      avisos: 'Retrato fictício da demonstração; nenhuma sincronização real aconteceu.',
      investimentos: 2,
      faturas: 1,
      emprestimos: 2,
    },
    tenhoCredencial: false,
  }
}

/** Posições fictícias do banco: manual R$ 1.500 + banco R$ 2.100 = conta de investimentos R$ 3.600. */
export function bancoAmpliadoDemonstracao(hoje = new Date()): BancoAmpliado {
  const agora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 9, 0, 0).toISOString()
  const diasAtras = (dias: number) =>
    new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias).toISOString().slice(0, 10)
  return {
    investimentos: [
      {
        id: 'demo-fundo-reserva',
        conexaoId: 'demo-conexao-banco-exemplo',
        nome: 'Fundo de reserva (demonstração)',
        tipoPluggy: 'MUTUAL_FUND',
        subtipoPluggy: 'Reserva',
        codigo: null,
        emissor: RETRATO_DEMONSTRACAO.banco.nome,
        saldoLiquido: 1200,
        valorBruto: 1224,
        lucro: 54,
        quantidade: null,
        precoUnitario: null,
        impostos: 24,
        moeda: 'BRL',
        statusPluggy: 'ACTIVE',
        dataVencimento: null,
        presente: true,
        atualizadaEm: agora,
        ehMinha: true,
      },
      {
        id: 'demo-cdb-viagem',
        conexaoId: 'demo-conexao-banco-exemplo',
        nome: 'CDB da viagem (demonstração)',
        tipoPluggy: 'FIXED_INCOME',
        subtipoPluggy: 'CDB',
        codigo: null,
        emissor: RETRATO_DEMONSTRACAO.banco.nome,
        saldoLiquido: 900,
        valorBruto: 918,
        lucro: 38,
        quantidade: null,
        precoUnitario: null,
        impostos: 18,
        moeda: 'BRL',
        statusPluggy: 'ACTIVE',
        dataVencimento: dataComDia(hoje, 15, 10),
        presente: true,
        atualizadaEm: agora,
        ehMinha: true,
      },
    ],
    movimentosInvestimento: [
      { id: 'demo-mov-1', investimentoId: 'demo-fundo-reserva', data: diasAtras(6), descricao: 'Aporte no fundo de reserva (demonstração)', tipoPluggy: 'BUY', valor: 180, quantidade: null, moeda: 'BRL' },
      { id: 'demo-mov-2', investimentoId: 'demo-cdb-viagem', data: diasAtras(6), descricao: 'Aporte no CDB da viagem (demonstração)', tipoPluggy: 'BUY', valor: 120, quantidade: null, moeda: 'BRL' },
      { id: 'demo-mov-3', investimentoId: 'demo-fundo-reserva', data: diasAtras(2), descricao: 'Rendimentos do mês (demonstração)', tipoPluggy: 'INTEREST', valor: 64, quantidade: null, moeda: 'BRL' },
    ],
    faturas: [
      {
        id: 'demo-fatura-cartao',
        conexaoId: 'demo-conexao-banco-exemplo',
        bancoContaId: 'demo-cartao-familia',
        vencimento: proximoDia(hoje, 5),
        fechamento: proximoDia(hoje, 25),
        total: 1320,
        minimo: 198,
        encargos: 0,
        pagamentos: 0,
        paga: false,
        status: 'aberta',
        moeda: 'BRL',
        ehMinha: true,
      },
    ],
    emprestimos: [
      {
        id: 'demo-financiamento-carro',
        conexaoId: 'demo-conexao-banco-exemplo',
        nome: 'Financiamento do carro (demonstração)',
        tipoPluggy: 'AUTO_LOAN',
        saldoDevedor: 26500,
        valorContratado: 42000,
        cetAnual: 19.4,
        taxaJuros: 1.49,
        parcelasTotal: 48,
        parcelasPagas: 18,
        parcelasRestantes: 30,
        valorParcela: 720,
        proximoVencimento: proximoDia(hoje, 17),
        statusPluggy: 'ACTIVE',
        moeda: 'BRL',
        presente: true,
        ehMinha: false,
      },
      {
        id: 'demo-emprestimo-pessoal',
        conexaoId: 'demo-conexao-banco-exemplo',
        nome: 'Empréstimo pessoal (demonstração)',
        tipoPluggy: 'PERSONAL_LOAN',
        saldoDevedor: 3800,
        valorContratado: 6000,
        cetAnual: 29.8,
        taxaJuros: 2.2,
        parcelasTotal: 24,
        parcelasPagas: 10,
        parcelasRestantes: 14,
        valorParcela: 320,
        proximoVencimento: proximoDia(hoje, 21),
        statusPluggy: 'ACTIVE',
        moeda: 'BRL',
        presente: true,
        ehMinha: true,
      },
    ],
  }
}
