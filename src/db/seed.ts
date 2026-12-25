import { db } from './db'
import type { Categoria, ContaFinanceira } from '../domain/types'
import { CONFIGURACAO_IMPOSTOS_PADRAO } from '../domain/clt'

export const CATEGORIAS_PADRAO: Omit<Categoria, 'id'>[] = [
  // Receitas
  { nome: 'Salário', tipo: 'receita', grupo: 'Receitas Fixas', cor: '#2563eb', ordem: 1 },
  { nome: 'Freelance / Renda Extra', tipo: 'receita', grupo: 'Receitas Variáveis', cor: '#3b82f6', ordem: 2 },
  { nome: 'Rendimentos / Investimentos', tipo: 'receita', grupo: 'Receitas Variáveis', cor: '#60a5fa', ordem: 3 },
  { nome: 'Outras Receitas', tipo: 'receita', grupo: 'Receitas Variáveis', cor: '#93c5fd', ordem: 4 },

  // Despesas fixas (estrutura, como "custos fixos" de uma empresa)
  { nome: 'Moradia (aluguel/condomínio)', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#dc2626', ordem: 10 },
  { nome: 'Contas (água/luz/internet)', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#ef4444', ordem: 11 },
  { nome: 'Educação', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#f87171', ordem: 12 },
  { nome: 'Saúde / Plano de Saúde', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#fb7185', ordem: 13 },
  { nome: 'Assinaturas', tipo: 'despesa', grupo: 'Despesas Fixas', cor: '#fca5a5', ordem: 14 },

  // Despesas variáveis (operacionais)
  { nome: 'Alimentação', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#d97706', ordem: 20 },
  { nome: 'Transporte', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#f59e0b', ordem: 21 },
  { nome: 'Lazer', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#fbbf24', ordem: 22 },
  { nome: 'Vestuário', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#fcd34d', ordem: 23 },
  { nome: 'Outras Despesas', tipo: 'despesa', grupo: 'Despesas Variáveis', cor: '#fde68a', ordem: 24 },

  // Despesas financeiras (dívidas, como "despesas financeiras" no DRE)
  { nome: 'Fatura de Cartão', tipo: 'despesa', grupo: 'Despesas Financeiras', cor: '#7c3aed', ordem: 30, financeira: true },
  { nome: 'Empréstimos / Financiamentos', tipo: 'despesa', grupo: 'Despesas Financeiras', cor: '#8b5cf6', ordem: 31, financeira: true },
]

const CONTAS_PADRAO: Omit<ContaFinanceira, 'id'>[] = [
  { nome: 'Carteira', tipo: 'carteira', saldoInicial: 0, cor: '#16a34a' },
  { nome: 'Conta Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#0ea5e9' },
]

/** Palavra-chave -> nome da categoria padrão (resolvido para o id real depois que as categorias são criadas). */
export const REGRAS_PADRAO: { palavraChave: string; categoriaNome: string }[] = [
  { palavraChave: 'uber', categoriaNome: 'Transporte' },
  { palavraChave: '99', categoriaNome: 'Transporte' },
  { palavraChave: 'posto', categoriaNome: 'Transporte' },
  { palavraChave: 'combustivel', categoriaNome: 'Transporte' },
  { palavraChave: 'ifood', categoriaNome: 'Alimentação' },
  { palavraChave: 'mercado', categoriaNome: 'Alimentação' },
  { palavraChave: 'supermercado', categoriaNome: 'Alimentação' },
  { palavraChave: 'restaurante', categoriaNome: 'Alimentação' },
  { palavraChave: 'padaria', categoriaNome: 'Alimentação' },
  { palavraChave: 'farmacia', categoriaNome: 'Saúde / Plano de Saúde' },
  { palavraChave: 'drogaria', categoriaNome: 'Saúde / Plano de Saúde' },
  { palavraChave: 'netflix', categoriaNome: 'Assinaturas' },
  { palavraChave: 'spotify', categoriaNome: 'Assinaturas' },
  { palavraChave: 'amazon prime', categoriaNome: 'Assinaturas' },
]

export async function seedIfEmpty() {
  await db.transaction(
    'rw',
    db.contas,
    db.categorias,
    db.configuracoesImpostos,
    db.regrasCategorizacao,
    async () => {
      const [totalContas, totalCategorias, totalConfigImpostos, totalRegras] = await Promise.all([
        db.contas.count(),
        db.categorias.count(),
        db.configuracoesImpostos.count(),
        db.regrasCategorizacao.count(),
      ])

      if (totalContas === 0) {
        await db.contas.bulkAdd(CONTAS_PADRAO)
      }

      let idsCategorias: number[] | null = null
      if (totalCategorias === 0) {
        const chaves = await db.categorias.bulkAdd(CATEGORIAS_PADRAO, { allKeys: true })
        idsCategorias = chaves as number[]
      }

      if (totalRegras === 0 && idsCategorias) {
        const idPorNome = new Map(CATEGORIAS_PADRAO.map((c, i) => [c.nome, idsCategorias![i]]))
        const regras = REGRAS_PADRAO.filter((r) => idPorNome.has(r.categoriaNome)).map((r) => ({
          palavraChave: r.palavraChave,
          categoriaId: idPorNome.get(r.categoriaNome)!,
          ativa: true,
        }))
        await db.regrasCategorizacao.bulkAdd(regras)
      }

      if (totalConfigImpostos === 0) {
        await db.configuracoesImpostos.add(CONFIGURACAO_IMPOSTOS_PADRAO)
      }
    },
  )
}
