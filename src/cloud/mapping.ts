import type {
  Categoria,
  ContaFinanceira,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
  RegraCategorizacao,
  TitularCadastro,
} from '../domain/types'
import type { EstadoPlanoDividas } from '../domain/planejadorDividas'
import type { EstadoCasalProsperar } from '../domain/casalProsperarEstado'
import type {
  AjustesTrabalho,
  EmpresaTrabalho,
  Freelance,
  PagamentoConfirmado,
  RegistroPonto,
} from '../domain/ponto'

/**
 * Mapeamento Dexie (camelCase) <-> Supabase (snake_case).
 *
 * IDs: as tabelas remotas usam `id bigint` identity BY DEFAULT e, desde
 * 25/12/2026, chave primária (user_id, id): cada dono tem seu espaço de
 * ids, então id local == id remoto sem colidir com outro usuário. Na
 * família, os dados são do dono e os membros escrevem nesse espaço
 * (ver docs/familia.md).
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
  | 'ponto_registros'
  | 'freelances'
  | 'ajustes_trabalho'
  | 'ponto_pagamentos'
  | 'titulares'
  | 'empresas_trabalho'
  | 'preferencias_usuario'
  | 'plano_dividas'
  | 'casal_prosperar'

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
  // Ponto: sem FK entre si nem para as 8; ordem no fim basta.
  // Titulares: cadastro de pessoas, sem FK para as demais.
  'titulares',
  'empresas_trabalho',
  'preferencias_usuario',
  'ajustes_trabalho',
  'ponto_registros',
  'freelances',
  'ponto_pagamentos',
  // Planejador de Dívidas: linha única com o estado em jsonb, sem FK.
  'plano_dividas',
  'casal_prosperar',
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
  ponto_registros: 'pontoRegistros',
  freelances: 'freelances',
  ajustes_trabalho: 'ajustesTrabalho',
  ponto_pagamentos: 'pontoPagamentos',
  titulares: 'titulares',
  empresas_trabalho: 'empresasTrabalho',
  preferencias_usuario: 'preferenciasUsuario',
  plano_dividas: 'planoDividas',
  casal_prosperar: 'casalProsperar',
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
        arquivada: !!c.arquivada, titular: textoOuNull(c.titular), privado_de: textoOuNull(c.privadoDe),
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
        observacao: textoOuNull(l.observacao), titular: textoOuNull(l.titular), privado_de: textoOuNull(l.privadoDe),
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
    case 'ponto_registros': {
      const r = local as unknown as RegistroPonto
      return {
        ...base, empresa_id: numOuNull(r.empresaId), data: r.data, tipo: r.tipo,
        entrada: textoOuNull(r.entrada), saida_almoco: textoOuNull(r.saidaAlmoco),
        volta_almoco: textoOuNull(r.voltaAlmoco), saida: textoOuNull(r.saida),
        observacao: textoOuNull(r.observacao),
      }
    }
    case 'freelances': {
      const f = local as unknown as Freelance
      return {
        ...base, data: f.data, cliente: f.cliente, descricao: textoOuNull(f.descricao),
        horas: numOuNull(f.horas), inicio: textoOuNull(f.inicio), fim: textoOuNull(f.fim),
        valor: f.valor, recebido: f.recebido, transporte: f.transporte,
        alimentacao: f.alimentacao, pago: !!f.pago,
      }
    }
    case 'ajustes_trabalho': {
      const a = local as unknown as AjustesTrabalho
      return {
        ...base, salario_base: a.salarioBase, salario_novo: numOuNull(a.salarioNovo),
        data_salario_novo: textoOuNull(a.dataSalarioNovo), data_inicio: a.dataInicio,
        divisor: a.divisor, hora_entrada: a.horaEntrada, hora_saida: a.horaSaida,
        almoco_min: a.almocoMin, extra_dia_util_pct: a.extraDiaUtilPct,
        extra_fim_semana_pct: a.extraFimSemanaPct, dia_adiantamento: a.diaAdiantamento,
        pct_adiantamento: a.pctAdiantamento, dia_salario: a.diaSalario,
        corte_adiantamento: a.corteAdiantamento, corte_salario: a.corteSalario,
        vt_pct: a.vtPct, dependentes_irrf: a.dependentesIrrf,
        feriados: a.feriados ?? [], folgas: a.folgas ?? [],
        primeiro_pagamento_excepcional: a.primeiroPagamentoExcepcional ?? null,
        meta_mes: numOuNull(a.metaMes),
      }
    }
    case 'titulares': {
      const t = local as unknown as TitularCadastro
      return { ...base, nome: t.nome, principal: !!t.principal }
    }
    case 'empresas_trabalho': {
      const e = local as unknown as EmpresaTrabalho
      return {
        ...base, nome: e.nome, cargo: textoOuNull(e.cargo),
        inicio: textoOuNull(e.inicio), fim: textoOuNull(e.fim),
        atual: !!e.atual, ajustes: e.ajustes,
      }
    }
    case 'preferencias_usuario': {
      const pref = local as unknown as { chave: string; valor: Record<string, unknown> }
      return { ...base, chave: pref.chave, valor: pref.valor }
    }
    case 'plano_dividas': {
      const plano = local as unknown as { dados: EstadoPlanoDividas }
      return { ...base, dados: plano.dados }
    }
    case 'casal_prosperar': {
      const casal = local as unknown as { dados: EstadoCasalProsperar }
      return { ...base, dados: casal.dados }
    }
    case 'ponto_pagamentos': {
      const pg = local as unknown as PagamentoConfirmado
      return {
        ...base, empresa_id: numOuNull(pg.empresaId), data_pagamento: pg.dataPagamento, competencia: pg.competencia,
        tipo: pg.tipo, valor_previsto: pg.valorPrevisto, valor_real: pg.valorReal,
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
        arquivada: !!remoto.arquivada, titular: remoto.titular ?? undefined, privadoDe: remoto.privado_de ?? undefined,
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
        status: remoto.status, observacao: remoto.observacao ?? undefined, titular: remoto.titular ?? undefined, privadoDe: remoto.privado_de ?? undefined,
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
    case 'ponto_registros':
      return {
        id, empresaId: remoto.empresa_id == null ? undefined : num(remoto.empresa_id),
        data: remoto.data, tipo: remoto.tipo,
        entrada: remoto.entrada ?? undefined, saidaAlmoco: remoto.saida_almoco ?? undefined,
        voltaAlmoco: remoto.volta_almoco ?? undefined, saida: remoto.saida ?? undefined,
        observacao: remoto.observacao ?? undefined,
      }
    case 'freelances':
      return {
        id, data: remoto.data, cliente: remoto.cliente, descricao: remoto.descricao ?? undefined,
        horas: remoto.horas == null ? undefined : num(remoto.horas),
        inicio: remoto.inicio ?? undefined, fim: remoto.fim ?? undefined,
        valor: num(remoto.valor), recebido: num(remoto.recebido),
        transporte: num(remoto.transporte), alimentacao: num(remoto.alimentacao),
        pago: !!remoto.pago,
      }
    case 'ajustes_trabalho':
      return {
        id, salarioBase: num(remoto.salario_base),
        salarioNovo: remoto.salario_novo == null ? undefined : num(remoto.salario_novo),
        dataSalarioNovo: remoto.data_salario_novo ?? undefined, dataInicio: remoto.data_inicio,
        divisor: num(remoto.divisor), horaEntrada: remoto.hora_entrada, horaSaida: remoto.hora_saida,
        almocoMin: num(remoto.almoco_min), extraDiaUtilPct: num(remoto.extra_dia_util_pct),
        extraFimSemanaPct: num(remoto.extra_fim_semana_pct), diaAdiantamento: num(remoto.dia_adiantamento),
        pctAdiantamento: num(remoto.pct_adiantamento), diaSalario: num(remoto.dia_salario),
        corteAdiantamento: num(remoto.corte_adiantamento), corteSalario: num(remoto.corte_salario),
        vtPct: num(remoto.vt_pct), dependentesIrrf: num(remoto.dependentes_irrf),
        feriados: (remoto.feriados as string[] | null) ?? [],
        folgas: (remoto.folgas as string[] | null) ?? [],
        primeiroPagamentoExcepcional:
          (remoto.primeiro_pagamento_excepcional as AjustesTrabalho['primeiroPagamentoExcepcional']) ?? null,
        metaMes: remoto.meta_mes == null ? undefined : num(remoto.meta_mes),
      }
    case 'titulares':
      return { id, nome: remoto.nome, principal: !!remoto.principal }
    case 'empresas_trabalho':
      return {
        id, nome: remoto.nome, cargo: remoto.cargo ?? undefined,
        inicio: remoto.inicio ?? undefined, fim: remoto.fim ?? undefined,
        atual: !!remoto.atual,
        ajustes: (remoto.ajustes as EmpresaTrabalho['ajustes']) ?? {},
      }
    case 'preferencias_usuario':
      return { id, chave: remoto.chave, valor: (remoto.valor as Record<string, unknown>) ?? {} }
    case 'plano_dividas':
      return { id, dados: (remoto.dados as EstadoPlanoDividas) ?? {} }
    case 'casal_prosperar':
      return { id, dados: (remoto.dados as EstadoCasalProsperar) ?? {} }
    case 'ponto_pagamentos':
      return {
        id, empresaId: remoto.empresa_id == null ? undefined : num(remoto.empresa_id),
        dataPagamento: remoto.data_pagamento, competencia: remoto.competencia,
        tipo: remoto.tipo, valorPrevisto: num(remoto.valor_previsto), valorReal: num(remoto.valor_real),
      }
  }
}
