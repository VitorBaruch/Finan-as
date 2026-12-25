import type {
  Categoria,
  ContaFinanceira,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
  RegraCategorizacao,
} from '../domain/types'

/**
 * Mapeamento Dexie (camelCase) <-> Supabase (snake_case).
 *
 * IDs: as tabelas remotas usam `id bigint` identity BY DEFAULT (desde 25/12/2026;
 * antes era GENERATED ALWAYS e recusava o id do cliente) e chave primária
 * só em `id` — ou seja, o desenho original já era o cliente enviar o mesmo id
 * numérico do Dexie. Mantemos isso: id local == id remoto, sem tabela de
 * correspondência. Consequência conhecida: ids são globais entre usuários
 * (dois usuários com id=1 na mesma tabela colidem). Para o uso atual
 * (um usuário real) funciona; antes de abrir para outros usuários, migrar a
 * PK para (user_id, id) ou para uuid — ver docs/sincronizacao.md.
 *
 * `user_id` tem default auth.uid() no banco, mas enviamos explicitamente
 * para o upsert deixar claro de quem é a linha (o RLS confere de qualquer forma).
 */

export type TabelaNuvem =
  | 'categorias'
  | 'contas'
  | 'recorrentes'
  | 'lancamentos'
  | 'orcamentos'
  | 'metas'
  | 'regras_categorizacao'
  | 'itens_patrimoniais'

/** Ordem de envio/download respeitando as FKs remotas (categorias e contas primeiro). */
export const ORDEM_TABELAS: TabelaNuvem[] = [
  'categorias',
  'contas',
  'recorrentes',
  'lancamentos',
  'orcamentos',
  'metas',
  'regras_categorizacao',
  'itens_patrimoniais',
]

/** Nome da tabela correspondente no Dexie. */
export const TABELA_LOCAL: Record<TabelaNuvem, string> = {
  categorias: 'categorias',
  contas: 'contas',
  recorrentes: 'recorrentes',
  lancamentos: 'lancamentos',
  orcamentos: 'orcamentos',
  metas: 'metas',
  regras_categorizacao: 'regrasCategorizacao',
  itens_patrimoniais: 'itensPatrimoniais',
}

type Linha = Record<string, unknown>

const num = (v: unknown): number => (typeof v === 'string' ? Number(v) : (v as number))
const numOuNull = (v: number | undefined): number | null => (v == null ? null : v)
const textoOuNull = (v: string | undefined): string | null => (v ? v : null)

export function paraRemoto(tabela: TabelaNuvem, local: Linha, userId: string): Linha {
  const base: Linha = { id: local.id, user_id: userId }
  switch (tabela) {
    case 'categorias': {
      const c = local as unknown as Categoria
      return { ...base, nome: c.nome, tipo: c.tipo, grupo: c.grupo, cor: c.cor, ordem: c.ordem, financeira: !!c.financeira, essencial: !!c.essencial }
    }
    case 'contas': {
      const c = local as unknown as ContaFinanceira
      return {
        ...base, nome: c.nome, tipo: c.tipo, saldo_inicial: c.saldoInicial, cor: c.cor,
        arquivada: !!c.arquivada, titular: textoOuNull(c.titular),
        categorias_permitidas_ids: c.categoriasPermitidasIds?.length ? c.categoriasPermitidasIds : null,
        classificacao_patrimonial: c.classificacaoPatrimonial ?? 'circulante',
        dia_fechamento_fatura: numOuNull(c.diaFechamentoFatura),
        dia_vencimento_fatura: numOuNull(c.diaVencimentoFatura),
        moeda: c.moeda ?? 'BRL',
      }
    }
    case 'recorrentes': {
      const r = local as unknown as LancamentoRecorrente
      return {
        ...base, descricao: r.descricao, valor: r.valor, tipo: r.tipo, categoria_id: r.categoriaId,
        conta_id: r.contaId, titular: textoOuNull(r.titular), dia_do_mes: r.diaDoMes,
        data_inicio: r.dataInicio, total_parcelas: numOuNull(r.totalParcelas), ativo: r.ativo,
      }
    }
    case 'lancamentos': {
      const l = local as unknown as Lancamento
      return {
        ...base, data: l.data, descricao: l.descricao, valor: l.valor, tipo: l.tipo,
        categoria_id: numOuNull(l.categoriaId), conta_id: l.contaId,
        conta_destino_id: numOuNull(l.contaDestinoId), status: l.status,
        observacao: textoOuNull(l.observacao), titular: textoOuNull(l.titular),
        recorrente_id: numOuNull(l.recorrenteId), numero_parcela: numOuNull(l.numeroParcela),
        tags: l.tags?.length ? l.tags : null,
        divisao_personalizada: l.divisaoPersonalizada?.length ? l.divisaoPersonalizada : null,
      }
    }
    case 'orcamentos': {
      const o = local as unknown as OrcamentoCategoria
      return { ...base, categoria_id: o.categoriaId, valor_limite: o.valorLimite }
    }
    case 'metas': {
      const m = local as unknown as Meta
      return {
        ...base, nome: m.nome, conta_id: m.contaId, valor_alvo: m.valorAlvo, data_alvo: m.dataAlvo,
        cor: m.cor, tipo: m.tipo ?? 'objetivo', prioridade: m.prioridade,
      }
    }
    case 'regras_categorizacao': {
      const r = local as unknown as RegraCategorizacao
      return { ...base, palavra_chave: r.palavraChave, categoria_id: r.categoriaId, ativa: r.ativa }
    }
    case 'itens_patrimoniais': {
      const i = local as unknown as ItemPatrimonial
      return {
        ...base, nome: i.nome, tipo: i.tipo, categoria: i.categoria, classificacao: i.classificacao,
        valor: i.valor, observacao: textoOuNull(i.observacao),
        taxa_juros_mensal: numOuNull(i.taxaJurosMensal), valor_original: numOuNull(i.valorOriginal),
      }
    }
  }
}

export function paraLocal(tabela: TabelaNuvem, remoto: Linha): Linha {
  const id = num(remoto.id)
  switch (tabela) {
    case 'categorias':
      return { id, nome: remoto.nome, tipo: remoto.tipo, grupo: remoto.grupo, cor: remoto.cor, ordem: num(remoto.ordem), financeira: !!remoto.financeira, essencial: !!remoto.essencial }
    case 'contas':
      return {
        id, nome: remoto.nome, tipo: remoto.tipo, saldoInicial: num(remoto.saldo_inicial), cor: remoto.cor,
        arquivada: !!remoto.arquivada, titular: remoto.titular ?? undefined,
        categoriasPermitidasIds: (remoto.categorias_permitidas_ids as number[] | null)?.map(num) ?? undefined,
        classificacaoPatrimonial: remoto.classificacao_patrimonial ?? 'circulante',
        diaFechamentoFatura: remoto.dia_fechamento_fatura == null ? undefined : num(remoto.dia_fechamento_fatura),
        diaVencimentoFatura: remoto.dia_vencimento_fatura == null ? undefined : num(remoto.dia_vencimento_fatura),
        moeda: remoto.moeda ?? 'BRL',
      }
    case 'recorrentes':
      return {
        id, descricao: remoto.descricao, valor: num(remoto.valor), tipo: remoto.tipo,
        categoriaId: num(remoto.categoria_id), contaId: num(remoto.conta_id),
        titular: remoto.titular ?? undefined, diaDoMes: num(remoto.dia_do_mes), dataInicio: remoto.data_inicio,
        totalParcelas: remoto.total_parcelas == null ? undefined : num(remoto.total_parcelas), ativo: !!remoto.ativo,
      }
    case 'lancamentos':
      return {
        id, data: remoto.data, descricao: remoto.descricao, valor: num(remoto.valor), tipo: remoto.tipo,
        categoriaId: remoto.categoria_id == null ? undefined : num(remoto.categoria_id),
        contaId: num(remoto.conta_id),
        contaDestinoId: remoto.conta_destino_id == null ? undefined : num(remoto.conta_destino_id),
        status: remoto.status, observacao: remoto.observacao ?? undefined, titular: remoto.titular ?? undefined,
        recorrenteId: remoto.recorrente_id == null ? undefined : num(remoto.recorrente_id),
        numeroParcela: remoto.numero_parcela == null ? undefined : num(remoto.numero_parcela),
        tags: (remoto.tags as string[] | null) ?? undefined,
        divisaoPersonalizada: (remoto.divisao_personalizada as Lancamento['divisaoPersonalizada']) ?? undefined,
      }
    case 'orcamentos':
      return { id, categoriaId: num(remoto.categoria_id), valorLimite: num(remoto.valor_limite) }
    case 'metas':
      return {
        id, nome: remoto.nome, contaId: num(remoto.conta_id), valorAlvo: num(remoto.valor_alvo),
        dataAlvo: remoto.data_alvo, cor: remoto.cor, tipo: remoto.tipo ?? 'objetivo', prioridade: num(remoto.prioridade),
      }
    case 'regras_categorizacao':
      return { id, palavraChave: remoto.palavra_chave, categoriaId: num(remoto.categoria_id), ativa: !!remoto.ativa }
    case 'itens_patrimoniais':
      return {
        id, nome: remoto.nome, tipo: remoto.tipo, categoria: remoto.categoria, classificacao: remoto.classificacao,
        valor: num(remoto.valor), observacao: remoto.observacao ?? undefined,
        taxaJurosMensal: remoto.taxa_juros_mensal == null ? undefined : num(remoto.taxa_juros_mensal),
        valorOriginal: remoto.valor_original == null ? undefined : num(remoto.valor_original),
      }
  }
}
