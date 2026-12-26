import Dexie, { type EntityTable } from 'dexie'
import type {
  Anexo,
  AulaAcademia,
  Categoria,
  ConfiguracaoConsultoria,
  ConfiguracaoImpostos,
  ConsultorMeta,
  ConsultorTenant,
  ContaFinanceira,
  Cotacao,
  DiagnosticoFinanceiro,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
  RegistroAuditoria,
  RegraCategorizacao,
  SimulacaoFinanciamento,
} from '../domain/types'
import type {
  AjustesTrabalho,
  Freelance,
  PagamentoConfirmado,
  RegistroPonto,
} from '../domain/ponto'

/**
 * Progresso local da Academia CFO (modos 'casa' e 'zero'), uma linha por
 * modo + aula. É o espelho local de src/cloud/academia.ts: sem login, é
 * aqui que o progresso fica; com login, a tela sincroniza com a nuvem.
 * Não substitui cfoAulas (histórico antigo, preservado).
 */
export interface ProgressoAcademiaLocal {
  id?: number
  modo: 'casa' | 'zero'
  aulaSlug: string
  status: 'em-andamento' | 'concluida' | 'missao-concluida'
  xp: number
  quizPontos?: number | null
  missaoStatus?: string | null
  membroNome?: string | null
  concluidaEm?: string | null
  atualizadoEm: string // ISO datetime
}

export const db = new Dexie('financas-familiares') as Dexie & {
  contas: EntityTable<ContaFinanceira, 'id'>
  categorias: EntityTable<Categoria, 'id'>
  lancamentos: EntityTable<Lancamento, 'id'>
  metas: EntityTable<Meta, 'id'>
  itensPatrimoniais: EntityTable<ItemPatrimonial, 'id'>
  configuracoesImpostos: EntityTable<ConfiguracaoImpostos, 'id'>
  recorrentes: EntityTable<LancamentoRecorrente, 'id'>
  orcamentos: EntityTable<OrcamentoCategoria, 'id'>
  regrasCategorizacao: EntityTable<RegraCategorizacao, 'id'>
  anexos: EntityTable<Anexo, 'id'>
  cotacoes: EntityTable<Cotacao, 'id'>
  auditoria: EntityTable<RegistroAuditoria, 'id'>
  // Tabelas novas e isoladas da "Academia CFO" — nenhuma delas referencia ou altera as tabelas acima.
  cfoDiagnosticos: EntityTable<DiagnosticoFinanceiro, 'id'>
  cfoAulas: EntityTable<AulaAcademia, 'id'>
  cfoSimulacoes: EntityTable<SimulacaoFinanciamento, 'id'>
  consultorTenants: EntityTable<ConsultorTenant, 'id'>
  consultorMetas: EntityTable<ConsultorMeta, 'id'>
  consultorConfig: EntityTable<ConfiguracaoConsultoria, 'id'>
  // Controle de ponto (frente ponto): registros do dia, freelances,
  // ajustes do emprego (linha unica) e pagamentos confirmados.
  pontoRegistros: EntityTable<RegistroPonto, 'id'>
  freelances: EntityTable<Freelance, 'id'>
  ajustesTrabalho: EntityTable<AjustesTrabalho, 'id'>
  pontoPagamentos: EntityTable<PagamentoConfirmado, 'id'>
  // Academia CFO (frente nuvem/consultor): progresso local dos dois modos.
  academiaProgresso: EntityTable<ProgressoAcademiaLocal, 'id'>
}

db.version(1).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status',
})

db.version(2).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status',
  metas: '++id, nome, contaId',
})

db.version(3).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
})

db.version(4).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
})

db.version(5).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
})

db.version(6).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
})

db.version(7).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
})

db.version(8).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
  cotacoes: '++id, moeda',
  auditoria: '++id, entidade, entidadeId, quando',
})

// Tabelas isoladas da Academia CFO (diagnóstico, aulas, simulações) e do cadastro de clientes do consultor.
// Não alteram nenhuma tabela existente acima.
db.version(9).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
  cotacoes: '++id, moeda',
  auditoria: '++id, entidade, entidadeId, quando',
  cfoDiagnosticos: '++id, mes',
  cfoAulas: '++id, slug',
  cfoSimulacoes: '++id',
  consultorTenants: '++id',
})

// Tabelas isoladas do painel White-Label do consultor: metas/diretrizes por cliente e configuração de marca.
// Não alteram nenhuma tabela existente acima.
db.version(10).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
  cotacoes: '++id, moeda',
  auditoria: '++id, entidade, entidadeId, quando',
  cfoDiagnosticos: '++id, mes',
  cfoAulas: '++id, slug',
  cfoSimulacoes: '++id',
  consultorTenants: '++id',
  consultorMetas: '++id, tenantId',
  consultorConfig: '++id',
})

// Controle de ponto: nao altera nenhuma tabela existente acima.
db.version(11).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
  cotacoes: '++id, moeda',
  auditoria: '++id, entidade, entidadeId, quando',
  cfoDiagnosticos: '++id, mes',
  cfoAulas: '++id, slug',
  cfoSimulacoes: '++id',
  consultorTenants: '++id',
  consultorMetas: '++id, tenantId',
  consultorConfig: '++id',
  pontoRegistros: '++id, data',
  freelances: '++id, data',
  ajustesTrabalho: '++id',
  pontoPagamentos: '++id, dataPagamento, competencia',
})

// Academia CFO: progresso local dos modos 'casa' e 'zero' (espelho de
// src/cloud/academia.ts). Só acrescenta a tabela nova; cfoAulas e todas
// as outras ficam exatamente como estavam.
db.version(12).stores({
  contas: '++id, nome, tipo, arquivada',
  categorias: '++id, nome, tipo, grupo, ordem',
  lancamentos: '++id, data, tipo, categoriaId, contaId, contaDestinoId, status, recorrenteId',
  metas: '++id, nome, contaId',
  itensPatrimoniais: '++id, nome, tipo, categoria, classificacao',
  configuracoesImpostos: '++id',
  recorrentes: '++id, categoriaId, contaId',
  orcamentos: '++id, categoriaId',
  regrasCategorizacao: '++id, categoriaId',
  anexos: '++id, lancamentoId',
  cotacoes: '++id, moeda',
  auditoria: '++id, entidade, entidadeId, quando',
  cfoDiagnosticos: '++id, mes',
  cfoAulas: '++id, slug',
  cfoSimulacoes: '++id',
  consultorTenants: '++id',
  consultorMetas: '++id, tenantId',
  consultorConfig: '++id',
  pontoRegistros: '++id, data',
  freelances: '++id, data',
  ajustesTrabalho: '++id',
  pontoPagamentos: '++id, dataPagamento, competencia',
  academiaProgresso: '++id, [modo+aulaSlug], modo, aulaSlug',
})
