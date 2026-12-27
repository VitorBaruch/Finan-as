/**
 * Titular cadastrado (pessoa da casa): nome que aparece em contas,
 * lançamentos e no acerto do casal. Editável em Configurações →
 * Titulares; renomear/excluir migra os dados que usam o nome antigo
 * (ver src/domain/titulares.ts). "Casal" não entra aqui: é o titular
 * especial do gasto compartilhado, não uma pessoa.
 */
export interface TitularCadastro {
  id?: number
  nome: string
  /** Titular padrão (ex.: nome usado pelo banco conectado). Só um por casa. */
  principal?: boolean
}

export type TipoConta = 'corrente' | 'poupanca' | 'carteira' | 'cartao' | 'investimento'

/** Classificação contábil para os indicadores de liquidez: dinheiro de acesso rápido vs. imobilizado a longo prazo. */
export type ClassificacaoPatrimonial = 'circulante' | 'nao_circulante'

/** Moedas suportadas além do Real. Pensado pra contas de viagem/investimento no exterior, não pra virar uma casa de câmbio. */
export type Moeda = 'BRL' | 'USD' | 'EUR' | 'GBP'

export interface ContaFinanceira {
  id?: number
  nome: string
  tipo: TipoConta
  saldoInicial: number
  cor: string
  arquivada?: boolean
  /** Dono do dinheiro (ex: "Você", "Cônjuge"). Vazio/ausente = conta do casal. */
  titular?: string
  /** Privada: só este usuário (auth) vê na nuvem; família/consultor não. */
  privadoDe?: string
  /**
   * Se definido e não vazio, restringe despesas nesta conta a essas categorias
   * (ex: VR só pode virar despesa em "Alimentação"). Contas sem restrição aceitam qualquer categoria.
   */
  categoriasPermitidasIds?: number[]
  /** Usado nos índices de liquidez. Padrão 'circulante' (a maioria das contas do dia a dia). */
  classificacaoPatrimonial?: ClassificacaoPatrimonial
  /** Só para tipo 'cartao': dia do mês em que a fatura fecha (compras depois disso caem na fatura seguinte). */
  diaFechamentoFatura?: number
  /** Só para tipo 'cartao': dia do mês de vencimento da fatura. */
  diaVencimentoFatura?: number
  /** Ausente/'BRL' = conta em reais (o padrão de longe mais comum). Lançamentos desta conta ficam nesta moeda. */
  moeda?: Moeda
}

/** Cotação manual ou buscada online de uma moeda estrangeira para Real, usada pra converter saldos em relatórios consolidados. */
export interface Cotacao {
  id?: number
  moeda: Moeda
  paraBRL: number
  atualizadoEm: string // ISO datetime
}

export type TipoCategoria = 'receita' | 'despesa'

/** Grupo funciona como "centro de custo": agrupa categorias do plano de contas. */
export interface Categoria {
  id?: number
  nome: string
  tipo: TipoCategoria
  grupo: string
  cor: string
  ordem: number
  /** Marca despesas de juros/dívidas (cartão, empréstimos, financiamentos) para separar do resultado operacional nos indicadores. */
  financeira?: boolean
  /** Marca despesas fixas essenciais (moradia, alimentação básica, saúde) — usado na Margem de Segurança do Planejador de Dívidas. */
  essencial?: boolean
}

export type StatusLancamento = 'previsto' | 'realizado'
export type TipoLancamento = 'receita' | 'despesa' | 'transferencia'

export interface Lancamento {
  id?: number
  data: string // ISO yyyy-MM-dd
  descricao: string
  valor: number // sempre positivo
  tipo: TipoLancamento
  categoriaId?: number // obrigatório para receita/despesa, ausente em transferência
  contaId: number // conta de origem (débito na despesa/transferência, crédito na receita)
  contaDestinoId?: number // apenas em transferência
  status: StatusLancamento
  observacao?: string
  /** Sobrescreve o titular da conta para este lançamento específico. Vazio = herda da conta. */
  titular?: string
  /** Privado: só este usuário (auth) vê na nuvem; família/consultor não. */
  privadoDe?: string
  /** Presente quando este lançamento foi gerado automaticamente por uma recorrência/parcelamento. */
  recorrenteId?: number
  /** Número da parcela (ex: 3 de 12), só para lançamentos gerados a partir de uma compra parcelada. */
  numeroParcela?: number
  /**
   * Rótulos livres pra cruzar despesas além da categoria principal (ex: #mercado, #pet, #carro) — úteis quando
   * uma compra mistura tipos de item que a categoria sozinha não separa direito.
   */
  tags?: string[]
  /**
   * Quando definido, substitui o rateio padrão da Divisão de Despesas só pra este lançamento: em vez de contar
   * o valor inteiro pro titular do lançamento, distribui pelos titulares e percentuais informados aqui (que
   * devem somar 100%). Só faz sentido pra despesas.
   */
  divisaoPersonalizada?: { titular: string; percentual: number }[]
}

/**
 * Uma despesa/receita fixa (assinatura) ou parcelada, usada para gerar lançamentos futuros automaticamente.
 * Sem totalParcelas = recorrência indefinida (ex: assinatura de streaming). Com totalParcelas = compra parcelada.
 */
export interface LancamentoRecorrente {
  id?: number
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  categoriaId: number
  contaId: number
  titular?: string
  diaDoMes: number // 1-31, dia em que a ocorrência cai (ajustado para o último dia do mês quando necessário)
  dataInicio: string // ISO yyyy-MM-dd, mês/ano da primeira ocorrência
  totalParcelas?: number // ausente = assinatura indefinida; N = compra parcelada em N vezes
  ativo: boolean
}

/**
 * Limite de gastos mensal por categoria de despesa. Aplica-se a todos os meses (não precisa recadastrar
 * todo mês) até que seja editado ou removido.
 */
export interface OrcamentoCategoria {
  id?: number
  categoriaId: number
  valorLimite: number
}

export type TipoMeta = 'reserva_emergencia' | 'objetivo'

/** Meta de poupança com prazo (ex: viagem, financiamento) — o dinheiro fica guardado numa conta vinculada. */
export interface Meta {
  id?: number
  nome: string
  contaId: number
  valorAlvo: number
  dataAlvo: string // ISO yyyy-MM-dd
  cor: string
  tipo?: TipoMeta
  /** Quanto mais baixo, mais prioridade — usado para decidir pra onde vai o dinheiro primeiro no simulador de alocação. */
  prioridade: number
}

export type TipoItemPatrimonial = 'ativo' | 'passivo'
export type CategoriaItemPatrimonial = 'imovel' | 'veiculo' | 'investimento' | 'financiamento' | 'emprestimo' | 'outro'

/**
 * Patrimônio que não passa pelo fluxo de caixa do dia a dia: imóveis, veículos, financiamentos, empréstimos.
 * O valor é mantido manualmente (reavaliado de vez em quando), diferente das contas, cujo saldo vem dos lançamentos.
 */
export interface ItemPatrimonial {
  id?: number
  nome: string
  tipo: TipoItemPatrimonial
  categoria: CategoriaItemPatrimonial
  classificacao: ClassificacaoPatrimonial
  valor: number // valor de mercado (ativo) ou saldo devedor atual (passivo)
  observacao?: string
  /** Só faz sentido pra passivo: taxa de juros mensal (%) usada na estratégia Avalanche do Planejador de Dívidas. */
  taxaJurosMensal?: number
  /** Só faz sentido pra passivo: o valor da dívida quando ela começou, pra acompanhar quanto já foi pago (progresso real, não simulado). */
  valorOriginal?: number
}

/** Uma faixa de tabela progressiva (INSS ou IRRF): imposto = soma de (valor dentro de cada faixa) x alíquota da faixa. */
export interface FaixaImposto {
  ateValor: number | null // limite superior da faixa; null = sem limite (última faixa)
  aliquota: number // ex.: 0.075 = 7,5%
}

/**
 * Tabelas de desconto de folha CLT (INSS e IRRF), editáveis porque o governo revisa os valores
 * todo ano — os valores padrão são um ponto de partida, não uma fonte oficial.
 */
export interface ConfiguracaoImpostos {
  id?: number
  anoReferencia: number
  inss: FaixaImposto[]
  irrf: FaixaImposto[]
  deducaoPorDependenteIRRF: number
}

/**
 * Regra de categorização automática: se a descrição de uma transação importada contém a palavra-chave
 * (sem diferenciar maiúsculas/minúsculas), aplica a categoria automaticamente em vez da categoria padrão.
 */
export interface RegraCategorizacao {
  id?: number
  palavraChave: string
  categoriaId: number
  ativa: boolean
}

/** Comprovante (foto de recibo, nota fiscal, print de PIX) anexado a um lançamento, guardado localmente no IndexedDB. */
export interface Anexo {
  id?: number
  lancamentoId: number
  nomeArquivo: string
  tipoMime: string
  tamanho: number
  criadoEm: string // ISO datetime
  dados: Blob
}

export type AcaoAuditoria = 'criar' | 'editar' | 'excluir'
export type EntidadeAuditoria = 'lancamento' | 'conta' | 'meta' | 'itemPatrimonial'

/**
 * Registro de auditoria: gerado automaticamente (via hooks do Dexie) sempre que um lançamento, conta, meta ou
 * item de patrimônio é criado, editado ou excluído — nunca escrito manualmente pelas telas do app, pra funcionar
 * como um histórico à parte de "quem mudou o quê e quando". Não há tela nem função no app pra editar ou apagar
 * um registro já gravado aqui.
 */
export interface RegistroAuditoria {
  id?: number
  quando: string // ISO datetime
  acao: AcaoAuditoria
  entidade: EntidadeAuditoria
  entidadeId: number
  resumo: string // descrição legível, ex: "Supermercado — R$ 120,00"
  camposAlterados?: string[] // só em 'editar'
  valoresAntes?: Record<string, unknown> // em 'editar' e 'excluir'
  valoresDepois?: Record<string, unknown> // em 'criar' e 'editar'
  /**
   * Rótulo livre de quem estava usando o app no momento (definido em Configurações). Não é autenticação de
   * verdade — o app roda 100% local e qualquer pessoa com acesso ao navegador pode trocar esse rótulo.
   */
  operador: string
}

export type NivelSaudeFinanceira = 1 | 2 | 3

/**
 * Um "raio-X" financeiro salvo — log mensal do nível de saúde financeira e dos alertas encontrados naquele
 * momento (Diagnóstico). Tabela isolada, não referencia nem altera lançamentos/contas existentes.
 */
export interface DiagnosticoFinanceiro {
  id?: number
  mes: string // yyyy-MM
  nivel: NivelSaudeFinanceira
  taxaPoupancaMensal: number | null
  indiceEndividamento: number | null
  diasCoberturaReserva: number | null
  alertas: string[]
  criadoEm: string // ISO datetime
}

/**
 * Progresso do usuário na Academia CFO — uma linha por aula concluída. As aulas em si (título, conteúdo) são
 * definidas no código (src/domain/academiaConteudo.ts), não no banco; aqui só fica o registro de conclusão.
 */
export interface AulaAcademia {
  id?: number
  slug: string
  concluidaEm: string // ISO datetime
  /** Melhor pontuação já obtida no quiz de fixação dessa aula (se ela tiver um) — nunca diminui em novas tentativas. */
  pontosXp?: number
}

/** Uma simulação salva de "À Vista vs. Parcelado vs. Investido", com os dados de entrada e o resultado calculado na hora. */
export interface SimulacaoFinanciamento {
  id?: number
  nome: string
  criadoEm: string // ISO datetime
  valorBem: number
  entrada: number
  parcelas: number
  taxaJurosMensal: number
  taxaRentabilidadeMensal: number
  totalAVista: number
  totalParcelado: number
  saldoFinalSeInvestisseDiferenca: number
}

/**
 * Registro de um "cliente" no cadastro do consultor (Fase B2B). IMPORTANTE: isto é só uma lista de nomes/notas
 * — não existe isolamento de dados entre clientes (todos compartilham o mesmo banco local do navegador). Uma
 * separação de dados de verdade exigiria repensar a arquitetura de armazenamento, provavelmente com servidor.
 * Os campos financeiros abaixo são um retrato digitado manualmente pelo consultor (ex: depois de uma call) — não
 * são sincronizados automaticamente do app real da família, que roda isolado no navegador dela.
 */
export interface ConsultorTenant {
  id?: number
  nome: string
  observacao?: string
  criadoEm: string // ISO datetime
  rendaTotal?: number
  despesasFixas?: number
  gastoMoradia?: number
  jurosCartao?: number
  totalPoupado?: number
  /** Quando o retrato financeiro acima foi digitado/atualizado pela última vez. */
  atualizadoEm?: string
}

/**
 * Meta/diretriz que o consultor registra pra um cliente específico (ex: teto de gastos numa categoria). IMPORTANTE:
 * isto é só uma anotação guardada no navegador do consultor — não existe um canal de sincronização real com o
 * navegador da família cliente, então a meta não "aparece" automaticamente no app dela; serve como lembrete pro
 * consultor comunicar na próxima conversa (ou, no futuro, precisaria de um servidor pra empurrar isso de verdade).
 */
export interface ConsultorMeta {
  id?: number
  tenantId: number
  categoriaNome: string
  tetoValor: number
  descricao?: string
  criadoEm: string // ISO datetime
}

/**
 * Configuração de marca (white-label) do consultor — nome da empresa, logotipo e cor de destaque. IMPORTANTE:
 * isso reskina só o navegador de quem está com o modo consultor ativo; não existe propagação pra outros
 * dispositivos/famílias, já que o app não tem servidor.
 */
export interface ConfiguracaoConsultoria {
  id?: number
  nomeEmpresa: string
  logoUrl?: string
  corPrimaria: string
}
